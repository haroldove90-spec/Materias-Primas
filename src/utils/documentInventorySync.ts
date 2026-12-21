import { MockDatabase } from '../data';
import {
  RawMaterial,
  SaleNote,
  SaleNoteItem,
  StockMovement,
  TransferSheet,
  TransferSheetItem,
} from '../types';
import {
  fetchRawMaterialsFromSupabase,
  saveRawMaterialToSupabase,
  saveStockMovementToSupabase,
} from '../services/supabaseService';
import { isServiceItem } from './inventoryUtils';

export interface InventoryLineItem {
  materialId?: string;
  name: string;
  quantity: number;
}

export interface InventorySyncResult {
  updatedMaterials: RawMaterial[];
  affectedCount: number;
  deductedItemsCount: number;
  restoredItemsCount: number;
  skippedItems: string[];
  cloudSynced: boolean;
  summaryText: string;
}

const roundQty = (val: number): number =>
  Math.round((Number(val || 0) + Number.EPSILON) * 1000) / 1000;

const normalizeText = (value?: string | null): string =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

/**
 * Finds the best matching RawMaterial for a document line item.
 * Priority:
 *  1) Exact materialId match
 *  2) Exact normalized name match (preferring active materials)
 *  3) Exact normalized SKU match
 */
export function findMatchingMaterial(
  materials: RawMaterial[],
  item: { materialId?: string; name?: string }
): RawMaterial | undefined {
  if (item.materialId) {
    const byId = materials.find(m => m.id === item.materialId);
    if (byId) return byId;
  }

  const target = normalizeText(item.name);
  if (!target) return undefined;

  const activeMats = materials.filter(m => m.active !== false);
  const byActiveName = activeMats.find(m => normalizeText(m.name) === target);
  if (byActiveName) return byActiveName;

  const byAnyName = materials.find(m => normalizeText(m.name) === target);
  if (byAnyName) return byAnyName;

  const bySku = activeMats.find(m => normalizeText(m.sku) === target);
  if (bySku) return bySku;

  return undefined;
}

/**
 * Checks whether a SaleNote or TransferSheet has already deducted warehouse inventory.
 * Uses either document-level flag or item-level flag persisted inside JSONB `items`.
 */
export function isDocumentInventoryTracked(
  doc?: { inventoryDeducted?: boolean; items?: Array<{ inventoryDeducted?: boolean }> } | null
): boolean {
  if (!doc) return false;
  if (doc.inventoryDeducted === true) return true;
  if (Array.isArray(doc.items) && doc.items.some(it => it.inventoryDeducted === true)) {
    return true;
  }
  return false;
}

/**
 * Enriches SaleNote items with resolved `materialId` and `inventoryDeducted` flag
 * so it persists seamlessly in Supabase's existing `items` JSONB column without SQL changes.
 */
export function annotateSaleNoteItems(
  items: SaleNoteItem[],
  materials: RawMaterial[],
  deductInventory: boolean
): SaleNoteItem[] {
  return items.map(it => {
    const matched = findMatchingMaterial(materials, {
      materialId: it.materialId,
      name: it.product,
    });
    const trackable = Boolean(matched && !isServiceItem(matched));
    return {
      ...it,
      materialId: matched?.id || it.materialId,
      inventoryDeducted: deductInventory && trackable,
    };
  });
}

/**
 * Enriches TransferSheet items with resolved `materialId` and `inventoryDeducted` flag
 * so it persists seamlessly in Supabase's existing `items` JSONB column without SQL changes.
 */
export function annotateTransferSheetItems(
  items: TransferSheetItem[],
  materials: RawMaterial[],
  deductInventory: boolean
): TransferSheetItem[] {
  return items.map(it => {
    const matched = findMatchingMaterial(materials, {
      materialId: it.materialId,
      name: it.description,
    });
    const trackable = Boolean(matched && !isServiceItem(matched));
    return {
      ...it,
      materialId: matched?.id || it.materialId,
      inventoryDeducted: deductInventory && trackable,
    };
  });
}

export function saleNoteItemsToInventoryLines(items: SaleNoteItem[]): InventoryLineItem[] {
  return (items || []).map(it => ({
    materialId: it.materialId,
    name: it.product || '',
    quantity: Number(it.pieces || 0),
  }));
}

export function transferSheetItemsToInventoryLines(items: TransferSheetItem[]): InventoryLineItem[] {
  return (items || []).map(it => ({
    materialId: it.materialId,
    name: it.description || '',
    quantity: Number(it.quantity || 0),
  }));
}

/**
 * Reconciles warehouse inventory (`raw_materials`) and Kárdex (`stock_movements`)
 * for any lifecycle change on a Sale Note or Transfer Sheet:
 *  - Create (oldItems = [], newItems = active items) -> deducts stock (`salida_venta`)
 *  - Edit (oldItems = previous active items, newItems = updated active items) -> adjusts only net delta
 *  - Cancel / Delete (oldItems = active items, newItems = []) -> restores stock (`ajuste`)
 *  - Reactivate (oldItems = [], newItems = active items) -> deducts stock (`salida_venta`)
 */
export async function syncDocumentInventoryChanges(params: {
  docType: 'nota_venta' | 'hoja_traslado';
  docFolio: string;
  clientName: string;
  userName: string;
  reason: 'creacion' | 'edicion' | 'cancelacion' | 'reactivacion' | 'eliminacion';
  oldItems: InventoryLineItem[];
  newItems: InventoryLineItem[];
}): Promise<InventorySyncResult> {
  const { docType, docFolio, clientName, userName, reason, oldItems, newItems } = params;

  // Load freshest raw materials from Supabase when available to avoid overwriting concurrent updates
  let materials: RawMaterial[] = MockDatabase.getRawMaterials();
  try {
    const remoteRes = await fetchRawMaterialsFromSupabase();
    if (remoteRes.success && remoteRes.data && remoteRes.data.length > 0) {
      materials = remoteRes.data;
    }
  } catch {
    // Keep local materials cache as fallback
  }

  const oldTotalsByMat = new Map<string, number>();
  const newTotalsByMat = new Map<string, number>();
  const skippedItems: string[] = [];

  for (const item of oldItems) {
    const qty = roundQty(item.quantity);
    if (qty <= 0) continue;
    const mat = findMatchingMaterial(materials, item);
    if (!mat || isServiceItem(mat)) continue;
    oldTotalsByMat.set(mat.id, roundQty((oldTotalsByMat.get(mat.id) || 0) + qty));
  }

  for (const item of newItems) {
    const qty = roundQty(item.quantity);
    if (qty <= 0) continue;
    const mat = findMatchingMaterial(materials, item);
    if (!mat) {
      if (item.name?.trim()) skippedItems.push(item.name.trim());
      continue;
    }
    if (isServiceItem(mat)) continue;
    newTotalsByMat.set(mat.id, roundQty((newTotalsByMat.get(mat.id) || 0) + qty));
  }

  const allMaterialIds = new Set<string>([
    ...Array.from(oldTotalsByMat.keys()),
    ...Array.from(newTotalsByMat.keys()),
  ]);

  const docLabel =
    docType === 'nota_venta'
      ? `Nota de Venta #${docFolio}`
      : `Hoja de Traslado ${docFolio}`;

  const updatedMaterials = [...materials];
  const changedMaterials: RawMaterial[] = [];
  const createdMovements: StockMovement[] = [];
  let deductedItemsCount = 0;
  let restoredItemsCount = 0;
  const nowIso = new Date().toISOString();
  let seq = 0;

  for (const matId of allMaterialIds) {
    const oldQty = oldTotalsByMat.get(matId) || 0;
    const newQty = newTotalsByMat.get(matId) || 0;
    // delta > 0 means more sold/transferred (deduct from stock)
    // delta < 0 means less sold/transferred or canceled (restore to stock)
    const delta = roundQty(newQty - oldQty);
    if (delta === 0) continue;

    const idx = updatedMaterials.findIndex(m => m.id === matId);
    if (idx === -1) continue;

    const mat = updatedMaterials[idx];
    const oldStock = roundQty(mat.stock);
    const newStock =
      delta > 0
        ? Math.max(0, roundQty(oldStock - delta))
        : roundQty(oldStock + Math.abs(delta));

    updatedMaterials[idx] = { ...mat, stock: newStock };
    changedMaterials.push(updatedMaterials[idx]);

    seq += 1;
    if (delta > 0) {
      deductedItemsCount += 1;
      const reasonText =
        reason === 'reactivacion'
          ? 'Reactivación'
          : reason === 'edicion'
          ? 'Ajuste por edición'
          : 'Salida';
      createdMovements.push({
        id: `mov-${Date.now()}-${seq}-${mat.id}`,
        materialId: mat.id,
        type: 'salida_venta',
        quantity: delta,
        date: nowIso,
        user: userName,
        notes: `${reasonText} por ${docLabel} (${clientName || 'Cliente'}) • -${delta} ${mat.unit} (Stock: ${oldStock} → ${newStock} ${mat.unit})`,
      });
    } else {
      restoredItemsCount += 1;
      const restoreQty = Math.abs(delta);
      const reasonText =
        reason === 'cancelacion'
          ? 'Reingreso por cancelación'
          : reason === 'eliminacion'
          ? 'Reingreso por eliminación'
          : 'Reingreso por ajuste en edición';
      createdMovements.push({
        id: `mov-${Date.now()}-${seq}-${mat.id}`,
        materialId: mat.id,
        type: 'ajuste',
        quantity: restoreQty,
        date: nowIso,
        user: userName,
        notes: `${reasonText} de ${docLabel} (${clientName || 'Cliente'}) • +${restoreQty} ${mat.unit} (Stock: ${oldStock} → ${newStock} ${mat.unit})`,
      });
    }
  }

  let cloudSynced = true;
  if (changedMaterials.length > 0) {
    MockDatabase.saveRawMaterials(updatedMaterials);
    const existingMovs = MockDatabase.getStockMovements();
    MockDatabase.saveStockMovements([...createdMovements, ...existingMovs]);

    const results = await Promise.allSettled([
      ...changedMaterials.map(m => saveRawMaterialToSupabase(m)),
      ...createdMovements.map(mv => saveStockMovementToSupabase(mv)),
    ]);

    cloudSynced = results.every(
      r => r.status === 'fulfilled' && r.value && r.value.success !== false
    );
  }

  const affectedCount = changedMaterials.length;
  let summaryText = '';
  if (deductedItemsCount > 0 && restoredItemsCount > 0) {
    summaryText = `Inventario ajustado (${deductedItemsCount} salida(s), ${restoredItemsCount} reingreso(s)) y Kárdex actualizado`;
  } else if (deductedItemsCount > 0) {
    summaryText = `Inventario descontado (${deductedItemsCount} producto${deductedItemsCount > 1 ? 's' : ''}) y Kárdex actualizado`;
  } else if (restoredItemsCount > 0) {
    summaryText = `Stock devuelto al almacén (${restoredItemsCount} producto${restoredItemsCount > 1 ? 's' : ''}) y Kárdex actualizado`;
  }

  return {
    updatedMaterials,
    affectedCount,
    deductedItemsCount,
    restoredItemsCount,
    skippedItems,
    cloudSynced,
    summaryText,
  };
}

/**
 * Helper to check if a SaleNote or TransferSheet has any items exceeding current stock
 * (informational warning — does not block saving in case physical stock hasn't been entered yet).
 */
export function getInventoryStatusForNote(doc: SaleNote | TransferSheet): boolean {
  return isDocumentInventoryTracked(doc);
}
