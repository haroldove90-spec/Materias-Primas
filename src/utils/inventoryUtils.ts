import { RawMaterial, RawMaterialCategory } from '../types';

export const INVENTORY_CATEGORIES: RawMaterialCategory[] = [
  'Materia Prima',
  'Producto Terminado',
  'Jarcería',
  'Servicios Varios',
];

export const CONTAINER_TYPE_OPTIONS: string[] = [
  'Botella 1L',
  'Botella 500ml',
  'Galón 4L',
  'Galón 5L',
  'Porrón 10L',
  'Bidón 20L',
  'Cubeta 19L',
  'Tambor 200L',
  'Bolsa 1kg',
  'Saco 25kg',
  'Caja',
  'Pieza / Suelto',
  'A granel',
  'Sin envase',
];

export interface InventoryCategoryMeta {
  label: RawMaterialCategory;
  shortLabel: string;
  skuPrefix: string;
  defaultUnit: string;
  badgeClass: string;
  description: string;
}

export const INVENTORY_CATEGORY_META: Record<RawMaterialCategory, InventoryCategoryMeta> = {
  'Materia Prima': {
    label: 'Materia Prima',
    shortLabel: 'Materia Prima',
    skuPrefix: 'MP',
    defaultUnit: 'kg',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    description: 'Insumos químicos, bases, esencias y envases para producción',
  },
  'Producto Terminado': {
    label: 'Producto Terminado',
    shortLabel: 'Prod. Terminado',
    skuPrefix: 'PT',
    defaultUnit: 'L',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    description: 'Productos elaborados listos para venta y distribución',
  },
  'Jarcería': {
    label: 'Jarcería',
    shortLabel: 'Jarcería',
    skuPrefix: 'JAR',
    defaultUnit: 'pzas',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    description: 'Escobas, trapeadores, cubetas, jergas, fibras y accesorios de limpieza',
  },
  'Servicios Varios': {
    label: 'Servicios Varios',
    shortLabel: 'Servicios',
    skuPrefix: 'SRV',
    defaultUnit: 'servicio',
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
    description: 'Fletes, maniobras, maquila u otros servicios (sin alerta de stock)',
  },
};

const CATEGORY_NOTE_REGEX = /\[\[CAT:(Materia Prima|Producto Terminado|Jarcería|Servicios Varios)\]\]\s*/g;

export function isValidInventoryCategory(val: unknown): val is RawMaterialCategory {
  return (
    val === 'Materia Prima' ||
    val === 'Producto Terminado' ||
    val === 'Jarcería' ||
    val === 'Servicios Varios'
  );
}

/**
 * Strips any hidden fallback category tag from notes before showing them in UI.
 */
export function cleanMaterialNotes(notes?: string | null): string {
  if (!notes) return '';
  return String(notes).replace(CATEGORY_NOTE_REGEX, '').trim();
}

/**
 * Encodes a fallback category tag in notes only when needed for legacy schemas
 * without a dedicated `category` column.
 */
export function encodeCategoryInNotes(notes: string | undefined | null, category: RawMaterialCategory): string {
  const clean = cleanMaterialNotes(notes);
  if (category === 'Materia Prima') return clean;
  return clean ? `[[CAT:${category}]] ${clean}` : `[[CAT:${category}]]`;
}

/**
 * Resolves the effective category of any RawMaterial item safely across
 * explicit column values, legacy fallback tags, and legacy SKU/ID conventions.
 */
export function resolveMaterialCategory(material?: Partial<RawMaterial> | null): RawMaterialCategory {
  if (!material) return 'Materia Prima';

  if (isValidInventoryCategory(material.category)) {
    return material.category;
  }

  // Fallback tag in notes (if saved before SQL column existed)
  if (material.notes) {
    const match = String(material.notes).match(
      /\[\[CAT:(Materia Prima|Producto Terminado|Jarcería|Servicios Varios)\]\]/
    );
    if (match && isValidInventoryCategory(match[1])) {
      return match[1];
    }
  }

  const id = String(material.id || '').toLowerCase();
  const sku = String(material.sku || '').toUpperCase();
  const unit = String(material.unit || '').toLowerCase();

  if (sku.startsWith('SRV-') || unit === 'servicio' || unit === 'servicios') {
    return 'Servicios Varios';
  }
  if (sku.startsWith('JAR-')) {
    return 'Jarcería';
  }
  if (id.startsWith('pt') || sku.startsWith('PT-')) {
    return 'Producto Terminado';
  }

  return 'Materia Prima';
}

/**
 * Returns true if the inventory item is categorized as "Servicios Varios".
 * Service items never trigger "Sin stock" or "Stock bajo" alerts.
 */
export function isServiceItem(material?: Partial<RawMaterial> | null): boolean {
  return resolveMaterialCategory(material) === 'Servicios Varios';
}

/**
 * Generates a clean suggested SKU matching the selected category prefix.
 */
export function buildSuggestedSkuForCategory(category: RawMaterialCategory): string {
  const prefix = INVENTORY_CATEGORY_META[category]?.skuPrefix || 'MP';
  const rand = Math.floor(100 + Math.random() * 900);
  return `${prefix}-${rand}`;
}
