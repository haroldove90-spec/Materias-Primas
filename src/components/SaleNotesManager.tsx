import React, { useState, useEffect, useMemo } from 'react';
import { 
  Receipt, Plus, Search, Eye, Edit, Trash2, Printer, Download, Save, 
  X, CheckCircle, AlertTriangle, Phone, MapPin, Calendar, User as UserIcon,
  RefreshCw, Check, Clock, AlertCircle, FileText, Filter, Truck
} from 'lucide-react';
import { MockDatabase } from '../data';
import { DeliveryRoute, PriceTier, RawMaterial, SaleNote, SaleNoteItem, User } from '../types';
import { 
  exportToExcel, 
  exportToPDF, 
  exportSaleNoteToPDF, 
  printSaleNoteReceipt, 
  printTableReport,
  MIAULOO_ADDRESS
} from '../utils/exportUtils';
import { recordSaveTelemetry } from '../services/supabaseTelemetry';
import { 
  fetchSaleNotesFromSupabase, 
  saveSaleNoteToSupabase, 
  deleteSaleNoteInSupabase,
  fetchDeliveryRoutesFromSupabase,
  fetchRawMaterialsFromSupabase
} from '../services/supabaseService';
import {
  PRICE_TIER_OPTIONS,
  getMaterialPrices,
  getMaterialPriceByTier,
  getPriceTierLabel,
  computeTotalsWithDiscount
} from '../utils/pricingUtils';
import { CONTAINER_TYPE_OPTIONS, isServiceItem } from '../utils/inventoryUtils';
import {
  annotateSaleNoteItems,
  findMatchingMaterial,
  isDocumentInventoryTracked,
  saleNoteItemsToInventoryLines,
  syncDocumentInventoryChanges
} from '../utils/documentInventorySync';
import { DistinguishedDiscountControl } from './DistinguishedDiscountControl';
import {
  AssignDriverModal,
  AssignDriverTarget,
  findRouteForSource,
  getRouteStatusChip
} from './AssignDriverModal';

const MIAULOO_LOGO = 'https://mwtzisudncwrlsizmgap.supabase.co/storage/v1/object/public/logo/miauloo.png';

interface SaleNotesManagerProps {
  currentUser: User;
  onRefreshParent?: () => void;
}

export function SaleNotesManager({ currentUser, onRefreshParent }: SaleNotesManagerProps) {
  // Database States
  const [notes, setNotes] = useState<SaleNote[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);

  // Search and Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [dateFilter, setDateFilter] = useState('');

  // Modals
  const [showViewModal, setShowViewModal] = useState(false);
  const [selectedNote, setSelectedNote] = useState<SaleNote | null>(null);

  const [showEditModal, setShowEditModal] = useState(false);
  const [editingNote, setEditingNote] = useState<SaleNote | null>(null);
  const [editIncludeIva, setEditIncludeIva] = useState(false);
  const [editPriceTier, setEditPriceTier] = useState<PriceTier>('menudeo');
  const [editDiscountPercent, setEditDiscountPercent] = useState<number>(0);
  const [editDeductInventory, setEditDeductInventory] = useState<boolean>(true);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createIncludeIva, setCreateIncludeIva] = useState(false);
  const [createPriceTier, setCreatePriceTier] = useState<PriceTier>('menudeo');
  const [createDiscountPercent, setCreateDiscountPercent] = useState<number>(0);
  const [createDeductInventory, setCreateDeductInventory] = useState<boolean>(true);

  // Catalog materials for 4-tier pricing selection
  const [catalogMaterials, setCatalogMaterials] = useState<RawMaterial[]>([]);

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletingNote, setDeletingNote] = useState<SaleNote | null>(null);

  // Delivery Driver Assignment States
  const [deliveryRoutes, setDeliveryRoutes] = useState<DeliveryRoute[]>([]);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [assignTarget, setAssignTarget] = useState<AssignDriverTarget | null>(null);
  const [assignExistingRoute, setAssignExistingRoute] = useState<DeliveryRoute | null>(null);

  const roundCurrency = (val: number) => Math.round((val + Number.EPSILON) * 100) / 100;

  // Create Form State
  const [createNoteNo, setCreateNoteNo] = useState('');
  const [createDate, setCreateDate] = useState(new Date().toISOString().split('T')[0]);
  const [createClientName, setCreateClientName] = useState('');
  const [createPhone, setCreatePhone] = useState('4271169640');
  const [createCity, setCreateCity] = useState('San Juan del Río, Qro.');
  const [createNotes, setCreateNotes] = useState('');
  const [createItems, setCreateItems] = useState<SaleNoteItem[]>([
    { pieces: 1, product: '', containerType: '', unitPrice: 0, total: 0 }
  ]);

  // Helper to guarantee all numerical fields are clean JavaScript numbers
  const normalizeNotes = (notesList: SaleNote[]): SaleNote[] => {
    return (notesList || []).map(n => ({
      ...n,
      subtotal: Number(n.subtotal || 0),
      discountPercent: Number(n.discountPercent || 0),
      discountAmount: Number(n.discountAmount || 0),
      tax: Number(n.tax || 0),
      total: Number(n.total || 0),
      items: (n.items || []).map(it => ({
        ...it,
        pieces: Number(it.pieces || 0),
        containerType: String(it.containerType || ''),
        unitPrice: Number(it.unitPrice || 0),
        total: Number(it.total || (Number(it.pieces || 0) * Number(it.unitPrice || 0)))
      }))
    }));
  };

  // Load from local MockDatabase and synchronize with Supabase Cloud
  const loadData = async (showLoadingSpinner = false) => {
    if (showLoadingSpinner) setIsLoading(true);
    const local = normalizeNotes(MockDatabase.getSaleNotes());
    setNotes(local);
    setDeliveryRoutes(MockDatabase.getDeliveryRoutes());
    setCatalogMaterials(MockDatabase.getRawMaterials().filter(m => m.active !== false));

    try {
      setIsSyncing(true);
      const [res, routesRes, matsRes] = await Promise.all([
        fetchSaleNotesFromSupabase(),
        fetchDeliveryRoutesFromSupabase().catch(() => ({ success: false, data: [] as DeliveryRoute[] })),
        fetchRawMaterialsFromSupabase().catch(() => ({ success: false, data: [] as RawMaterial[] }))
      ]);
      if (res.success && res.data && res.data.length > 0) {
        // Merge Supabase notes with local
        const mergedMap = new Map<string, SaleNote>();
        local.forEach(n => mergedMap.set(n.id, n));
        normalizeNotes(res.data).forEach(sn => mergedMap.set(sn.id, sn));
        const merged = Array.from(mergedMap.values()).sort((a, b) => 
          new Date(b.date || b.createdAt).getTime() - new Date(a.date || a.createdAt).getTime()
        );
        MockDatabase.saveSaleNotes(merged);
        setNotes(merged);
        setSyncStatus('Sincronizado con Supabase');
      }
      if (routesRes.success && routesRes.data) {
        MockDatabase.saveDeliveryRoutes(routesRes.data);
        setDeliveryRoutes(routesRes.data);
      }
      if (matsRes.success && matsRes.data && matsRes.data.length > 0) {
        MockDatabase.saveRawMaterials(matsRes.data);
        setCatalogMaterials(matsRes.data.filter(m => m.active !== false));
      }
    } catch (e: any) {
      console.warn('Error sincronizando notas de venta:', e);
    } finally {
      setIsSyncing(false);
      if (showLoadingSpinner) setIsLoading(false);
      setTimeout(() => setSyncStatus(null), 4000);
    }
  };

  const handleOpenAssignDriver = (note: SaleNote) => {
    const existing = findRouteForSource(deliveryRoutes, 'sale_note', note.id, note.noteNo) || null;
    const matchedClient = MockDatabase.getClients().find(
      c => (c.name || '').trim().toLowerCase() === (note.clientName || '').trim().toLowerCase()
    );
    const resolvedAddress = matchedClient?.address
      ? [matchedClient.address, note.city].filter(Boolean).join(', ')
      : (note.city || '');
    const itemsSummary = (note.items || [])
      .map(it => `${it.pieces} ${it.product}${it.containerType ? ` (${it.containerType})` : ''}`)
      .join(', ');

    setAssignTarget({
      sourceType: 'sale_note',
      sourceId: note.id,
      sourceFolio: note.noteNo,
      sourceLabel: `Nota de Venta #${note.noteNo}`,
      clientName: note.clientName,
      address: resolvedAddress,
      phone: note.phone || matchedClient?.phone || '',
      itemsSummary,
      totalAmount: Number(note.total || 0),
      defaultScheduledDate: note.date || new Date().toISOString().split('T')[0],
      defaultNotes: note.notes || `Pedido confirmado - Nota de Venta #${note.noteNo}`
    });
    setAssignExistingRoute(existing);
    setShowAssignModal(true);
  };

  const handleDriverAssigned = (route: DeliveryRoute, cloudSynced: boolean, errorMsg?: string) => {
    setDeliveryRoutes(prev => {
      const exists = prev.some(r => r.id === route.id);
      return exists ? prev.map(r => (r.id === route.id ? route : r)) : [route, ...prev];
    });
    setSyncStatus(
      cloudSynced
        ? `Pedido asignado a ${route.driverName} y enviado a Reparto (${route.id})`
        : `Asignado localmente a ${route.driverName} (aviso nube: ${errorMsg || 'revisar conexión'})`
    );
    setTimeout(() => setSyncStatus(null), 5000);
  };

  useEffect(() => {
    loadData(true);
  }, []);

  // Filtered Notes
  const filteredNotes = useMemo(() => {
    return notes.filter(note => {
      const term = searchTerm.toLowerCase();
      const matchSearch = 
        note.noteNo.toLowerCase().includes(term) ||
        note.clientName.toLowerCase().includes(term) ||
        (note.city && note.city.toLowerCase().includes(term)) ||
        (note.phone && note.phone.toLowerCase().includes(term)) ||
        note.items.some(i =>
          i.product.toLowerCase().includes(term) ||
          (i.containerType && i.containerType.toLowerCase().includes(term))
        );

      const matchStatus = 
        statusFilter === 'all' ? true :
        statusFilter === 'active' ? (note.active !== false) :
        (note.active === false);

      const matchDate = dateFilter ? note.date.startsWith(dateFilter) : true;

      return matchSearch && matchStatus && matchDate;
    });
  }, [notes, searchTerm, statusFilter, dateFilter]);

  // Totals of filtered
  const totalAmountFiltered = useMemo(() => {
    return filteredNotes.reduce((acc, n) => acc + (n.total || 0), 0);
  }, [filteredNotes]);

  const recalcEditingNote = (
    note: SaleNote,
    items: SaleNoteItem[],
    includeIva: boolean,
    discountPct: number,
    tier: PriceTier
  ): SaleNote => {
    const rawSub = roundCurrency(items.reduce((acc, it) => acc + (Number(it.total) || 0), 0));
    const calc = computeTotalsWithDiscount(rawSub, discountPct, includeIva);
    return {
      ...note,
      items,
      priceTier: tier,
      subtotal: calc.subtotal,
      discountPercent: calc.discountPercent,
      discountAmount: calc.discountAmount,
      tax: calc.tax,
      total: calc.total
    };
  };

  // Open Edit Modal
  const handleOpenEditModal = (note: SaleNote) => {
    const cloned: SaleNote = JSON.parse(JSON.stringify(note));
    setEditIncludeIva(Number(cloned.tax || 0) > 0);
    setEditPriceTier(cloned.priceTier || 'menudeo');
    setEditDiscountPercent(Number(cloned.discountPercent || 0));
    setEditDeductInventory(isDocumentInventoryTracked(cloned));
    setEditingNote(cloned);
    setShowEditModal(true);
  };

  // Toggle IVA in Edit Modal
  const handleToggleEditIva = (includeIva: boolean) => {
    setEditIncludeIva(includeIva);
    if (!editingNote) return;
    setEditingNote(recalcEditingNote(editingNote, editingNote.items, includeIva, editDiscountPercent, editPriceTier));
  };

  const handleChangeEditDiscount = (nextPct: number) => {
    setEditDiscountPercent(nextPct);
    if (!editingNote) return;
    setEditingNote(recalcEditingNote(editingNote, editingNote.items, editIncludeIva, nextPct, editPriceTier));
  };

  const handleChangeEditPriceTier = (nextTier: PriceTier) => {
    setEditPriceTier(nextTier);
    if (!editingNote) return;
    const repriced = editingNote.items.map((it) => {
      const mat = catalogMaterials.find((m) => m.name.toLowerCase() === (it.product || '').trim().toLowerCase());
      if (!mat) return it;
      const newUnitPrice = getMaterialPriceByTier(mat, nextTier);
      return {
        ...it,
        unitPrice: newUnitPrice,
        total: roundCurrency(Number(it.pieces || 0) * newUnitPrice)
      };
    });
    setEditingNote(recalcEditingNote(editingNote, repriced, editIncludeIva, editDiscountPercent, nextTier));
  };

  const handlePickCatalogProductEdit = (index: number, materialId: string) => {
    if (!editingNote || !materialId) return;
    const mat = catalogMaterials.find((m) => m.id === materialId);
    if (!mat) return;
    const updatedItems = [...editingNote.items];
    const current = { ...updatedItems[index] };
    const unitPrice = getMaterialPriceByTier(mat, editPriceTier);
    current.materialId = mat.id;
    current.product = mat.name;
    current.unitPrice = unitPrice;
    current.total = roundCurrency(Number(current.pieces || 1) * unitPrice);
    updatedItems[index] = current;
    setEditingNote(recalcEditingNote(editingNote, updatedItems, editIncludeIva, editDiscountPercent, editPriceTier));
  };

  // Update Editing Note Field
  const handleUpdateEditingField = (field: keyof SaleNote, value: any) => {
    if (!editingNote) return;
    setEditingNote({ ...editingNote, [field]: value });
  };

  // Editing Items Handlers
  const handleAddEditingItem = () => {
    if (!editingNote) return;
    setEditingNote({
      ...editingNote,
      items: [...editingNote.items, { pieces: 1, product: '', containerType: '', unitPrice: 0, total: 0 }]
    });
  };

  const handleUpdateEditingItem = (index: number, field: keyof SaleNoteItem, value: any) => {
    if (!editingNote) return;
    const updatedItems = [...editingNote.items];
    const current = { ...updatedItems[index] };
    
    if (field === 'pieces') {
      current.pieces = Number(value) || 0;
    } else if (field === 'unitPrice') {
      current.unitPrice = Number(value) || 0;
    } else if (field === 'product') {
      current.product = value;
      const matched = findMatchingMaterial(catalogMaterials, { name: value });
      current.materialId = matched?.id;
    } else if (field === 'containerType') {
      current.containerType = value;
    }
    current.total = roundCurrency(Number(current.pieces || 0) * Number(current.unitPrice || 0));
    
    updatedItems[index] = current;
    setEditingNote(recalcEditingNote(editingNote, updatedItems, editIncludeIva, editDiscountPercent, editPriceTier));
  };

  const handleRemoveEditingItem = (index: number) => {
    if (!editingNote || editingNote.items.length <= 1) {
      alert('La nota de venta debe tener al menos una partida de producto.');
      return;
    }
    const updatedItems = editingNote.items.filter((_, idx) => idx !== index);
    setEditingNote(recalcEditingNote(editingNote, updatedItems, editIncludeIva, editDiscountPercent, editPriceTier));
  };

  // Save Edited Note
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNote) return;

    if (!editingNote.clientName.trim() || !editingNote.noteNo.trim()) {
      alert('El cliente y el número de nota son obligatorios.');
      return;
    }

    if (editingNote.items.some(i => !i.product.trim() || Number(i.pieces || 0) <= 0)) {
      alert('Por favor verifique que todas las partidas tengan descripción y cantidad válida.');
      return;
    }

    const originalNote = notes.find(n => n.id === editingNote.id);
    const wasTrackedActive = Boolean(
      originalNote && originalNote.active !== false && isDocumentInventoryTracked(originalNote)
    );
    const willBeTrackedActive = editingNote.active !== false && editDeductInventory;

    const rawSanitizedItems = editingNote.items.map(it => ({
      ...it,
      pieces: Number(it.pieces || 0),
      product: it.product.trim(),
      containerType: (it.containerType || '').trim(),
      unitPrice: Number(it.unitPrice || 0),
      total: roundCurrency(Number(it.pieces || 0) * Number(it.unitPrice || 0))
    }));
    const sanitizedItems = annotateSaleNoteItems(rawSanitizedItems, catalogMaterials, editDeductInventory);

    const calc = computeTotalsWithDiscount(
      sanitizedItems.reduce((acc, it) => acc + it.total, 0),
      editDiscountPercent,
      editIncludeIva
    );

    const sanitizedNote: SaleNote = {
      ...editingNote,
      priceTier: editPriceTier,
      subtotal: calc.subtotal,
      discountPercent: calc.discountPercent,
      discountAmount: calc.discountAmount,
      tax: calc.tax,
      total: calc.total,
      items: sanitizedItems,
      inventoryDeducted: editDeductInventory && sanitizedItems.some(it => it.inventoryDeducted === true)
    };

    const updatedNotes = notes.map(n => n.id === sanitizedNote.id ? sanitizedNote : n);
    MockDatabase.saveSaleNotes(updatedNotes);
    setNotes(updatedNotes);

    // Reconciliar diferencia de inventario y Kárdex si aplica
    let invSummary = '';
    if (wasTrackedActive || willBeTrackedActive) {
      const invRes = await syncDocumentInventoryChanges({
        docType: 'nota_venta',
        docFolio: sanitizedNote.noteNo,
        clientName: sanitizedNote.clientName,
        userName: currentUser.name,
        reason: 'edicion',
        oldItems: wasTrackedActive && originalNote ? saleNoteItemsToInventoryLines(originalNote.items) : [],
        newItems: willBeTrackedActive ? saleNoteItemsToInventoryLines(sanitizedItems) : []
      });
      setCatalogMaterials(invRes.updatedMaterials.filter(m => m.active !== false));
      invSummary = invRes.summaryText;
    }

    MockDatabase.addAuditLog(
      currentUser.name,
      `Modificó Nota de Venta No. ${sanitizedNote.noteNo}`,
      'Notas de Venta',
      `Folio: ${sanitizedNote.noteNo}, Cliente: ${sanitizedNote.clientName}, Total: $${Number(sanitizedNote.total || 0).toFixed(2)}${invSummary ? ` • ${invSummary}` : ''}`
    );

    // Sync to Supabase
    try {
      await saveSaleNoteToSupabase(sanitizedNote);
      recordSaveTelemetry({
        table: 'sale_notes',
        folio: `NOTA-${sanitizedNote.noteNo}`,
        action: 'Nota de Venta Modificada',
        countBefore: notes.length,
        countAfter: notes.length,
        status: 'success',
        payloadSummary: `Cliente: ${sanitizedNote.clientName} • Total: $${Number(sanitizedNote.total || 0).toFixed(2)} (Actualizada)`,
        source: 'cloud_sync'
      });
    } catch (err) {
      console.error('Error guardando en Supabase:', err);
    }

    if (invSummary) {
      setSyncStatus(`Nota #${sanitizedNote.noteNo} actualizada • ${invSummary}`);
      setTimeout(() => setSyncStatus(null), 5000);
    }

    setShowEditModal(false);
    setEditingNote(null);
    if (onRefreshParent) onRefreshParent();
  };

  // Open Delete Modal
  const handleOpenDeleteModal = (note: SaleNote) => {
    setDeletingNote(note);
    setShowDeleteModal(true);
  };

  // Confirm Delete
  const handleConfirmDelete = async () => {
    if (!deletingNote) return;

    const remaining = notes.filter(n => n.id !== deletingNote.id);
    MockDatabase.saveSaleNotes(remaining);
    setNotes(remaining);

    let invSummary = '';
    if (deletingNote.active !== false && isDocumentInventoryTracked(deletingNote)) {
      const invRes = await syncDocumentInventoryChanges({
        docType: 'nota_venta',
        docFolio: deletingNote.noteNo,
        clientName: deletingNote.clientName,
        userName: currentUser.name,
        reason: 'eliminacion',
        oldItems: saleNoteItemsToInventoryLines(deletingNote.items),
        newItems: []
      });
      setCatalogMaterials(invRes.updatedMaterials.filter(m => m.active !== false));
      invSummary = invRes.summaryText;
    }

    MockDatabase.addAuditLog(
      currentUser.name,
      `Eliminó Nota de Venta No. ${deletingNote.noteNo}`,
      'Notas de Venta',
      `Folio eliminado: ${deletingNote.noteNo}. Cliente: ${deletingNote.clientName}. Importe: $${deletingNote.total.toFixed(2)}${invSummary ? ` • ${invSummary}` : ''}`
    );

    // Delete in Supabase
    try {
      await deleteSaleNoteInSupabase(deletingNote.id);
      recordSaveTelemetry({
        table: 'sale_notes',
        folio: `NOTA-${deletingNote.noteNo}`,
        action: 'Nota de Venta Eliminada',
        countBefore: notes.length,
        countAfter: remaining.length,
        status: 'success',
        payloadSummary: `Eliminó nota ${deletingNote.noteNo} de ${deletingNote.clientName}`,
        source: 'cloud_sync'
      });
    } catch (err) {
      console.error('Error borrando en Supabase:', err);
    }

    if (invSummary) {
      setSyncStatus(`Nota #${deletingNote.noteNo} eliminada • ${invSummary}`);
      setTimeout(() => setSyncStatus(null), 5000);
    }

    setShowDeleteModal(false);
    setDeletingNote(null);
    if (onRefreshParent) onRefreshParent();
  };

  // Toggle Active / Cancel Status
  const handleToggleActiveStatus = async (note: SaleNote) => {
    const newStatus = note.active === false ? true : false;
    const updated: SaleNote = {
      ...note,
      active: newStatus
    };

    const updatedNotes = notes.map(n => n.id === note.id ? updated : n);
    MockDatabase.saveSaleNotes(updatedNotes);
    setNotes(updatedNotes);

    let invSummary = '';
    if (isDocumentInventoryTracked(note)) {
      const invRes = await syncDocumentInventoryChanges({
        docType: 'nota_venta',
        docFolio: note.noteNo,
        clientName: note.clientName,
        userName: currentUser.name,
        reason: newStatus ? 'reactivacion' : 'cancelacion',
        oldItems: newStatus ? [] : saleNoteItemsToInventoryLines(note.items),
        newItems: newStatus ? saleNoteItemsToInventoryLines(note.items) : []
      });
      setCatalogMaterials(invRes.updatedMaterials.filter(m => m.active !== false));
      invSummary = invRes.summaryText;
    }

    MockDatabase.addAuditLog(
      currentUser.name,
      newStatus ? `Reactivó Nota No. ${note.noteNo}` : `Canceló/Archivó Nota No. ${note.noteNo}`,
      'Notas de Venta',
      `Estado cambiado a: ${newStatus ? 'Activa' : 'Cancelada'}${invSummary ? ` • ${invSummary}` : ''}`
    );

    await saveSaleNoteToSupabase(updated);

    if (invSummary) {
      setSyncStatus(`Nota #${note.noteNo} ${newStatus ? 'reactivada' : 'cancelada'} • ${invSummary}`);
      setTimeout(() => setSyncStatus(null), 5000);
    }
    if (onRefreshParent) onRefreshParent();
  };

  // Open Create Modal
  const handleOpenCreateModal = () => {
    // Generate next suggested note number
    const maxNumber = notes.reduce((max, n) => {
      const num = parseInt(n.noteNo.replace(/\D/g, ''), 10);
      return !isNaN(num) && num > max ? num : max;
    }, 5075);

    setCreateNoteNo(String(maxNumber + 1));
    setCreateDate(new Date().toISOString().split('T')[0]);
    setCreateClientName('');
    setCreatePhone('4271169640');
    setCreateCity('San Juan del Río, Qro.');
    setCreateNotes('');
    setCreateItems([
      { pieces: 1, product: '', containerType: '', unitPrice: 0, total: 0 }
    ]);
    setCreateIncludeIva(false);
    setCreatePriceTier('menudeo');
    setCreateDiscountPercent(0);
    setCreateDeductInventory(true);
    setShowCreateModal(true);
  };

  const handleChangeCreatePriceTier = (nextTier: PriceTier) => {
    setCreatePriceTier(nextTier);
    setCreateItems(prev => prev.map(it => {
      const mat = findMatchingMaterial(catalogMaterials, { materialId: it.materialId, name: it.product });
      if (!mat) return it;
      const newUnitPrice = getMaterialPriceByTier(mat, nextTier);
      return {
        ...it,
        materialId: mat.id,
        unitPrice: newUnitPrice,
        total: roundCurrency(Number(it.pieces || 0) * newUnitPrice)
      };
    }));
  };

  const handlePickCatalogProductCreate = (index: number, materialId: string) => {
    if (!materialId) return;
    const mat = catalogMaterials.find(m => m.id === materialId);
    if (!mat) return;
    const updated = [...createItems];
    const current = { ...updated[index] };
    const unitPrice = getMaterialPriceByTier(mat, createPriceTier);
    current.materialId = mat.id;
    current.product = mat.name;
    current.unitPrice = unitPrice;
    current.total = roundCurrency(Number(current.pieces || 1) * unitPrice);
    updated[index] = current;
    setCreateItems(updated);
  };

  // Create Items Handlers
  const handleAddCreateItem = () => {
    setCreateItems([...createItems, { pieces: 1, product: '', containerType: '', unitPrice: 0, total: 0 }]);
  };

  const handleUpdateCreateItem = (index: number, field: keyof SaleNoteItem, value: any) => {
    const updated = [...createItems];
    const current = { ...updated[index] };
    if (field === 'pieces') {
      current.pieces = Number(value) || 0;
    } else if (field === 'unitPrice') {
      current.unitPrice = Number(value) || 0;
    } else if (field === 'product') {
      current.product = value;
      const matched = findMatchingMaterial(catalogMaterials, { name: value });
      current.materialId = matched?.id;
    } else if (field === 'containerType') {
      current.containerType = value;
    }
    current.total = roundCurrency(Number(current.pieces || 0) * Number(current.unitPrice || 0));
    updated[index] = current;
    setCreateItems(updated);
  };

  const handleRemoveCreateItem = (index: number) => {
    if (createItems.length <= 1) return;
    setCreateItems(createItems.filter((_, idx) => idx !== index));
  };

  // Save Created Note
  const handleSaveCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createClientName.trim() || !createNoteNo.trim()) {
      alert('Por favor ingrese el nombre del cliente y el número de nota.');
      return;
    }

    if (createItems.some(i => !i.product.trim() || Number(i.pieces || 0) <= 0)) {
      alert('Asegúrese de ingresar una descripción y cantidad para cada producto.');
      return;
    }

    const rawSanitizedItems = createItems.map(it => ({
      ...it,
      pieces: Number(it.pieces || 0),
      product: it.product.trim(),
      containerType: (it.containerType || '').trim(),
      unitPrice: Number(it.unitPrice || 0),
      total: roundCurrency(Number(it.pieces || 0) * Number(it.unitPrice || 0))
    }));
    const sanitizedItems = annotateSaleNoteItems(rawSanitizedItems, catalogMaterials, createDeductInventory);

    const calc = computeTotalsWithDiscount(
      sanitizedItems.reduce((acc, it) => acc + (it.total || 0), 0),
      createDiscountPercent,
      createIncludeIva
    );
    const tax = calc.tax;
    const total = calc.total;
    const subtotal = calc.subtotal;
    const newNote: SaleNote = {
      id: `sn-${Date.now()}`,
      noteNo: createNoteNo,
      date: createDate,
      clientName: createClientName,
      phone: createPhone,
      city: createCity,
      items: sanitizedItems,
      priceTier: createPriceTier,
      subtotal,
      discountPercent: calc.discountPercent,
      discountAmount: calc.discountAmount,
      tax,
      total,
      createdAt: new Date().toISOString(),
      active: true,
      inventoryDeducted: createDeductInventory && sanitizedItems.some(it => it.inventoryDeducted === true),
      notes: createNotes || undefined
    };

    const updated = [newNote, ...notes];
    MockDatabase.saveSaleNotes(updated);
    setNotes(updated);

    let invSummary = '';
    if (createDeductInventory) {
      const invRes = await syncDocumentInventoryChanges({
        docType: 'nota_venta',
        docFolio: createNoteNo,
        clientName: createClientName,
        userName: currentUser.name,
        reason: 'creacion',
        oldItems: [],
        newItems: saleNoteItemsToInventoryLines(sanitizedItems)
      });
      setCatalogMaterials(invRes.updatedMaterials.filter(m => m.active !== false));
      invSummary = invRes.summaryText;
    }

    MockDatabase.addAuditLog(
      currentUser.name,
      `Creó Nota de Venta No. ${createNoteNo}`,
      'Notas de Venta',
      `Cliente: ${createClientName}, IVA: $${tax.toFixed(2)}, Total: $${total.toFixed(2)}${invSummary ? ` • ${invSummary}` : ''}`
    );

    try {
      await saveSaleNoteToSupabase(newNote);
      recordSaveTelemetry({
        table: 'sale_notes',
        folio: `NOTA-${createNoteNo}`,
        action: 'Nueva Nota de Venta',
        countBefore: notes.length,
        countAfter: updated.length,
        status: 'success',
        payloadSummary: `Cliente: ${createClientName} • Total: $${Number(subtotal || 0).toFixed(2)}`,
        source: 'cloud_sync'
      });
    } catch (err) {
      console.error('Error guardando en Supabase:', err);
    }

    if (invSummary) {
      setSyncStatus(`Nota #${createNoteNo} guardada • ${invSummary}`);
      setTimeout(() => setSyncStatus(null), 5000);
    }

    setShowCreateModal(false);
    setSelectedNote(newNote);
    setShowViewModal(true);
    if (onRefreshParent) onRefreshParent();
  };

  // Export Table
  const handleExportExcel = () => {
    const dataToExport = filteredNotes.map(n => ({
      'No. Nota': n.noteNo,
      'Fecha': n.date,
      'Cliente': n.clientName,
      'Teléfono': n.phone || '',
      'Ciudad': n.city || '',
      'Partidas': n.items.map(i => `${i.pieces} pzs ${i.product}${i.containerType ? ` [${i.containerType}]` : ''}`).join('; '),
      'Total ($ MXN)': n.total,
      'Estatus': n.active !== false ? 'Activa' : 'Cancelada'
    }));
    exportToExcel(dataToExport, 'Notas_de_Venta_Miauloo');
  };

  const handleExportPDF = () => {
    const headers = ['No. Nota', 'Fecha', 'Cliente', 'Ciudad', 'Partidas', 'Total ($ MXN)', 'Estatus'];
    const rows = filteredNotes.map(n => [
      `No. ${n.noteNo}`,
      n.date,
      n.clientName,
      n.city || 'S/D',
      `${n.items.length} prod. (${n.items.reduce((s, i) => s + i.pieces, 0)} pzs)`,
      `$${n.total.toFixed(2)}`,
      n.active !== false ? 'ACTIVA' : 'CANCELADA'
    ]);
    exportToPDF('Listado Oficial de Notas de Venta - Miauloo', headers, rows);
  };

  return (
    <div className="space-y-6">
      {/* Header and Control Bar */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-black text-slate-900 tracking-tight">
                  Control de Notas de Venta
                </h2>
                <span className="bg-purple-100 text-purple-800 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">
                  Oficial Miauloo
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Edición, consulta, modificación y cancelación de notas de venta comerciales.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
          {syncStatus && (
            <span className="text-xs text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200 flex items-center">
              <Check className="w-3.5 h-3.5 mr-1" /> {syncStatus}
            </span>
          )}

          <button
            onClick={() => loadData(true)}
            disabled={isSyncing}
            className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-xl text-xs font-bold flex items-center transition-all cursor-pointer"
            title="Sincronizar con Supabase Cloud"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isSyncing ? 'animate-spin text-purple-600' : ''}`} />
            {isSyncing ? 'Sincronizando...' : 'Recargar'}
          </button>

          <button
            onClick={handleExportExcel}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 rounded-xl text-xs font-bold flex items-center transition-all shadow-xs cursor-pointer"
            title="Exportar listado a Excel (.csv con UTF-8)"
          >
            <Download className="w-3.5 h-3.5 mr-1.5" /> Excel
          </button>

          <button
            onClick={handleExportPDF}
            className="bg-red-600 hover:bg-red-700 text-white px-3 py-2 rounded-xl text-xs font-bold flex items-center transition-all shadow-xs cursor-pointer"
            title="Descargar archivo PDF con todas las notas de venta"
          >
            <FileText className="w-3.5 h-3.5 mr-1.5" /> Exportar Todo a PDF
          </button>

          <button
            onClick={() => {
              const headers = ['No. Nota', 'Fecha', 'Cliente', 'Ciudad', 'Partidas', 'Total ($ MXN)', 'Estatus'];
              const rows = filteredNotes.map(n => [
                `No. ${n.noteNo}`,
                n.date,
                n.clientName,
                n.city || 'S/D',
                `${n.items.length} prod. (${n.items.reduce((s, i) => s + i.pieces, 0)} pzs)`,
                `$${n.total.toFixed(2)}`,
                n.active !== false ? 'ACTIVA' : 'CANCELADA'
              ]);
              printTableReport('Listado Oficial de Notas de Venta - Miauloo', headers, rows, 'Listado_Notas_Venta_Miauloo');
            }}
            className="bg-purple-600 hover:bg-purple-700 text-white px-3 py-2 rounded-xl text-xs font-bold flex items-center transition-all shadow-xs cursor-pointer"
            title="Imprimir listado en papel o guardar en PDF del navegador"
          >
            <Printer className="w-3.5 h-3.5 mr-1.5" /> Imprimir Listado
          </button>

          <button
            onClick={handleOpenCreateModal}
            className="bg-purple-600 hover:bg-purple-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center transition-all shadow-sm cursor-pointer ml-auto lg:ml-0"
          >
            <Plus className="w-4 h-4 mr-1.5" /> Nueva Nota
          </button>
        </div>
      </div>

      {/* Metrics Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Notas Registradas</p>
          <p className="text-2xl font-black text-slate-900 mt-1">{notes.length}</p>
          <p className="text-[10px] text-slate-400 mt-0.5">En base de datos local y cloud</p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Notas Activas</p>
          <p className="text-2xl font-black text-emerald-600 mt-1">
            {notes.filter(n => n.active !== false).length}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5">Vigentes para cobro y entrega</p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Notas Canceladas / Bajas</p>
          <p className="text-2xl font-black text-slate-400 mt-1">
            {notes.filter(n => n.active === false).length}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5">Archivadas o anuladas</p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Importe Total Filtrado</p>
          <p className="text-2xl font-black text-purple-700 mt-1">
            ${totalAmountFiltered.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5">Suma de notas visibles</p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col md:flex-row gap-3 items-center justify-between">
        <div className="relative w-full md:w-96">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Buscar por no. nota, cliente, producto, teléfono..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 focus:bg-white"
          />
        </div>

        <div className="flex items-center gap-2.5 w-full md:w-auto">
          <div className="flex items-center gap-1.5 text-xs text-slate-600">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <span>Estatus:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-purple-500"
            >
              <option value="all">Todas</option>
              <option value="active">Activas</option>
              <option value="inactive">Canceladas</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-600">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span>Fecha:</span>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
            {dateFilter && (
              <button 
                onClick={() => setDateFilter('')}
                className="text-slate-400 hover:text-slate-600 text-xs p-1"
                title="Limpiar fecha"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                <th className="p-3.5 w-24">No. Nota</th>
                <th className="p-3.5 w-28">Fecha</th>
                <th className="p-3.5">Cliente</th>
                <th className="p-3.5">Ciudad / Teléfono</th>
                <th className="p-3.5">Partidas / Productos</th>
                <th className="p-3.5 text-right w-28">Total ($ MXN)</th>
                <th className="p-3.5 text-center w-24">Estatus</th>
                <th className="p-3.5 text-center w-44">Reparto / Chofer</th>
                <th className="p-3.5 text-right w-44">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredNotes.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-slate-400 italic">
                    No se encontraron notas de venta con los criterios seleccionados.
                  </td>
                </tr>
              ) : (
                filteredNotes.map(note => {
                  const isActive = note.active !== false;
                  const assignedRoute = findRouteForSource(deliveryRoutes, 'sale_note', note.id, note.noteNo);
                  const routeChip = assignedRoute ? getRouteStatusChip(assignedRoute.status) : null;
                  return (
                    <tr 
                      key={note.id} 
                      className={`hover:bg-purple-50/40 transition-colors ${!isActive ? 'opacity-60 bg-slate-50/50' : ''}`}
                    >
                      <td className="p-3.5 font-bold font-mono text-purple-950">
                        <span className="bg-purple-50 text-purple-700 px-2 py-0.5 rounded border border-purple-200">
                          #{note.noteNo}
                        </span>
                      </td>
                      <td className="p-3.5 text-slate-600 font-medium">
                        {note.date}
                      </td>
                      <td className="p-3.5 font-bold text-slate-900">
                        {note.clientName}
                        {note.notes && (
                          <span className="block text-[10px] text-slate-400 font-normal italic truncate max-w-xs">
                            {note.notes}
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 text-slate-600">
                        <div>{note.city || 'San Juan del Río, Qro.'}</div>
                        {note.phone && <div className="text-[10px] text-slate-400">{note.phone}</div>}
                      </td>
                      <td className="p-3.5 text-slate-700">
                        <span className="font-semibold text-slate-800">
                          {note.items.length} {note.items.length === 1 ? 'partida' : 'partidas'}
                        </span>
                        <div className="text-[10px] text-slate-500 truncate max-w-xs">
                          {note.items.map(it => `${it.pieces} ${it.product}`).join(', ')}
                        </div>
                      </td>
                      <td className="p-3.5 text-right font-black text-slate-950 text-sm">
                        ${note.total.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="p-3.5 text-center">
                        <button
                          onClick={() => handleToggleActiveStatus(note)}
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase cursor-pointer transition-all ${
                            isActive 
                              ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200' 
                              : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                          }`}
                          title="Clic para cambiar estatus activo/cancelado"
                        >
                          {isActive ? 'Activa' : 'Cancelada'}
                        </button>
                      </td>
                      <td className="p-3.5 text-center">
                        {assignedRoute ? (
                          <button
                            onClick={() => handleOpenAssignDriver(note)}
                            className="inline-flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-900 transition-colors cursor-pointer max-w-[170px]"
                            title="Clic para cambiar chofer o editar envío"
                          >
                            <span className="text-[10px] font-extrabold flex items-center gap-1 truncate max-w-full">
                              <Truck className="w-3 h-3 text-sky-600 shrink-0" />
                              <span className="truncate">{assignedRoute.driverName || 'Sin chofer'}</span>
                            </span>
                            {routeChip && (
                              <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded-full border ${routeChip.className}`}>
                                {routeChip.label}
                              </span>
                            )}
                          </button>
                        ) : (
                          <button
                            onClick={() => handleOpenAssignDriver(note)}
                            disabled={!isActive}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-[11px] font-bold shadow-xs transition-colors cursor-pointer"
                            title="Confirmar pedido y asignar chofer para reparto"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>Asignar Chofer</span>
                          </button>
                        )}
                      </td>
                      <td className="p-3.5 text-right">
                        <div className="flex items-center justify-end space-x-1.5">
                          {/* IMPRIMIR DIRECTO */}
                          <button
                            onClick={() => printSaleNoteReceipt(note)}
                            className="p-1.5 text-purple-700 hover:text-purple-900 hover:bg-purple-100 rounded-lg transition-colors cursor-pointer"
                            title="Imprimir Nota de Venta (Directo a Impresora)"
                          >
                            <Printer className="w-4 h-4" />
                          </button>

                          {/* DESCARGAR PDF */}
                          <button
                            onClick={() => exportSaleNoteToPDF(note)}
                            className="p-1.5 text-red-600 hover:text-red-800 hover:bg-red-100 rounded-lg transition-colors cursor-pointer"
                            title="Descargar Nota de Venta en PDF"
                          >
                            <FileText className="w-4 h-4" />
                          </button>

                          {/* VER / VISTA PREVIA */}
                          <button
                            onClick={() => {
                              setSelectedNote(note);
                              setShowViewModal(true);
                            }}
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                            title="Ver Ficha y Vista Previa Completa"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {/* EDITAR / MODIFICAR */}
                          <button
                            onClick={() => handleOpenEditModal(note)}
                            className="p-1.5 text-blue-600 hover:text-blue-800 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
                            title="Editar y Modificar Nota de Venta"
                          >
                            <Edit className="w-4 h-4" />
                          </button>

                          {/* BORRAR */}
                          <button
                            onClick={() => handleOpenDeleteModal(note)}
                            className="p-1.5 text-red-600 hover:text-red-800 hover:bg-red-100 rounded-lg transition-colors cursor-pointer"
                            title="Borrar Nota de Venta"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* MODAL: VER / IMPRIMIR NOTA DE VENTA OFICIAL (MIAULOO CORPORATIVO) */}
      {/* ========================================================================= */}
      {showViewModal && selectedNote && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto border border-slate-300">
            
            {/* Modal Header */}
            <div className="bg-slate-900 text-white p-4 flex justify-between items-center print:hidden shrink-0">
              <span className="font-bold text-sm flex items-center">
                <Receipt className="w-4 h-4 mr-2 text-purple-400" />
                Vista Previa Oficial: Nota de Venta No. {selectedNote.noteNo}
              </span>
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => handleOpenAssignDriver(selectedNote)}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center transition-all shadow-xs cursor-pointer"
                  title="Asignar chofer y enviar esta nota al módulo de Reparto"
                >
                  <Truck className="w-3.5 h-3.5 mr-1.5" />
                  {findRouteForSource(deliveryRoutes, 'sale_note', selectedNote.id, selectedNote.noteNo)
                    ? 'Cambiar Chofer'
                    : 'Asignar Chofer'}
                </button>
                <button
                  onClick={() => handleOpenEditModal(selectedNote)}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center transition-all shadow-xs cursor-pointer"
                >
                  <Edit className="w-3.5 h-3.5 mr-1.5" /> Editar
                </button>
                <button
                  onClick={() => exportSaleNoteToPDF(selectedNote)}
                  className="bg-red-600 hover:bg-red-700 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center transition-all shadow-xs cursor-pointer"
                  title="Descargar archivo PDF oficial de esta nota"
                >
                  <Download className="w-3.5 h-3.5 mr-1.5" /> Descargar PDF
                </button>
                <button
                  onClick={() => printSaleNoteReceipt(selectedNote)}
                  className="bg-purple-600 hover:bg-purple-700 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center transition-all shadow-xs cursor-pointer"
                  title="Mandar a imprimir directamente"
                >
                  <Printer className="w-3.5 h-3.5 mr-1.5" /> Imprimir
                </button>
                <button
                  onClick={() => setShowViewModal(false)}
                  className="text-slate-400 hover:text-white p-1 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Printable Content Official Template */}
            <div id="printable-sale-note" className="p-6 sm:p-8 text-slate-900 bg-[#FFFDF9] font-sans text-xs space-y-4 relative overflow-y-auto flex-1">
              
              {/* Top Banner */}
              <div className="flex justify-between items-start border-b-2 border-[#1E3A8A] pb-3">
                <div className="flex items-center gap-3">
                  <img 
                    src={MIAULOO_LOGO} 
                    alt="Miauloo" 
                    className="h-12 w-auto object-contain shrink-0" 
                    referrerPolicy="no-referrer"
                  />
                  <div>
                    <h1 className="text-2xl font-black tracking-wider text-[#1E3A8A] font-serif uppercase">
                      MIAULOO
                    </h1>
                    <p className="text-[8px] italic font-semibold text-cyan-900 max-w-xs leading-snug">
                      &quot;PURIFICAME CON HISOPO, Y SERÉ LIMPIO; LÁVAME, Y SERÉ MÁS BLANCO QUE LA NIEVE&quot;
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  <div className="bg-[#1E3A8A] text-white px-3 py-1 rounded font-bold text-sm">
                    NOTA DE VENTA
                  </div>
                  <div className="text-red-600 font-extrabold text-base mt-1">
                    No. {selectedNote.noteNo}
                  </div>
                  <div className="text-[10px] font-semibold text-slate-600 mt-0.5">
                    FECHA: <span className="underline">{selectedNote.date}</span>
                  </div>
                </div>
              </div>

              {/* Client Info Block */}
              <div className="bg-amber-50/50 p-3 rounded border border-amber-200/60 text-[11px] space-y-1">
                <div>
                  <span className="font-bold text-[#1E3A8A]">NOMBRE:</span>{' '}
                  <span className="uppercase font-semibold">{selectedNote.clientName}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="font-bold text-[#1E3A8A]">TELÉFONO:</span>{' '}
                    {selectedNote.phone || '4271169640'}
                  </div>
                  <div>
                    <span className="font-bold text-[#1E3A8A]">CIUDAD:</span>{' '}
                    {selectedNote.city || 'San Juan del Río, Qro.'}
                  </div>
                </div>
              </div>

              {/* Products Table */}
              <div className="border border-[#1E3A8A] rounded overflow-hidden relative">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#1E3A8A] text-white font-bold text-[10px]">
                      <th className="p-2 text-center w-14 border-r border-blue-800">PIEZA</th>
                      <th className="p-2 border-r border-blue-800">PRODUCTO</th>
                      <th className="p-2 text-center w-32 border-r border-blue-800">TIPO DE ENVASE</th>
                      <th className="p-2 text-right w-20 border-r border-blue-800">P.U</th>
                      <th className="p-2 text-right w-24">IMPORTE</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white/80">
                    {selectedNote.items.map((it, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="p-2 text-center border-r font-semibold">{it.pieces || 0}</td>
                        <td className="p-2 border-r font-bold uppercase text-slate-800">{it.product || ''}</td>
                        <td className="p-2 text-center border-r font-semibold text-slate-700">
                          {it.containerType || '—'}
                        </td>
                        <td className="p-2 text-right border-r">${Number(it.unitPrice || 0).toFixed(2)}</td>
                        <td className="p-2 text-right font-black text-slate-900">${Number(it.total || 0).toFixed(2)}</td>
                      </tr>
                    ))}
                    {Array.from({ length: Math.max(0, 5 - selectedNote.items.length) }).map((_, i) => (
                      <tr key={`empty-${i}`}>
                        <td className="p-2 border-r">&nbsp;</td>
                        <td className="p-2 border-r">&nbsp;</td>
                        <td className="p-2 border-r">&nbsp;</td>
                        <td className="p-2 border-r">&nbsp;</td>
                        <td className="p-2">&nbsp;</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Summary Totals */}
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div className="text-[10px] text-slate-500 space-y-0.5">
                  {selectedNote.priceTier && (
                    <span className="inline-block bg-blue-50 text-[#1E3A8A] border border-blue-200 px-2 py-0.5 rounded font-bold">
                      Tarifa: {getPriceTierLabel(selectedNote.priceTier)}
                    </span>
                  )}
                </div>
                <div className="w-64 border border-[#1E3A8A] rounded divide-y divide-slate-200 text-xs">
                  <div className="p-1.5 flex justify-between font-semibold">
                    <span>SUBTOTAL:</span>
                    <span>${Number(selectedNote.subtotal || 0).toFixed(2)}</span>
                  </div>
                  {Number(selectedNote.discountPercent || 0) > 0 && (
                    <div className="p-1.5 flex justify-between font-bold text-amber-800 bg-amber-50/70">
                      <span>DESC. DISTINGUIDO ({selectedNote.discountPercent}%):</span>
                      <span>-${Number(selectedNote.discountAmount || 0).toFixed(2)}</span>
                    </div>
                  )}
                  <div className={`p-1.5 flex justify-between ${Number(selectedNote.tax || 0) > 0 ? 'font-semibold text-[#1E3A8A]' : 'text-slate-500'}`}>
                    <span>{Number(selectedNote.tax || 0) > 0 ? 'IVA (16%):' : 'IVA (0%):'}</span>
                    <span>${Number(selectedNote.tax || 0).toFixed(2)}</span>
                  </div>
                  <div className="p-1.5 flex justify-between font-black text-sm bg-[#1E3A8A] text-white">
                    <span>TOTAL:</span>
                    <span>${Number(selectedNote.total || 0).toFixed(2)}</span>
                  </div>
                </div>
              </div>

              {selectedNote.notes && (
                <div className="bg-slate-50 p-2 rounded text-[10px] text-slate-600 border border-slate-200">
                  <span className="font-bold">Observaciones:</span> {selectedNote.notes}
                </div>
              )}

              {/* Footer Address and Phone */}
              <div className="border-t border-slate-300 pt-3 grid grid-cols-1 md:grid-cols-3 gap-2 text-[9px] text-slate-700">
                <div className="flex items-center space-x-1">
                  <Phone className="w-3.5 h-3.5 text-green-600 shrink-0" />
                  <span className="font-semibold">4271169640</span>
                </div>
                <div className="flex items-center space-x-1 col-span-2">
                  <MapPin className="w-3.5 h-3.5 text-red-600 shrink-0" />
                  <span className="truncate">{MIAULOO_ADDRESS}</span>
                </div>
              </div>

              <div className="bg-gradient-to-r from-[#1E3A8A] via-cyan-700 to-[#1E3A8A] text-white text-center py-1.5 rounded-b font-serif italic text-[11px] shadow-inner">
                &quot;Gracias por su preferencia&quot;
              </div>

            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: EDITAR / MODIFICAR NOTA DE VENTA */}
      {/* ========================================================================= */}
      {showEditModal && editingNote && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto border border-slate-300">
            
            <div className="bg-blue-900 text-white p-4 flex justify-between items-center shrink-0">
              <div className="flex items-center space-x-2">
                <Edit className="w-5 h-5 text-blue-300" />
                <h3 className="font-bold text-base">
                  Modificar Nota de Venta No. {editingNote.noteNo}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="text-slate-300 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="flex-1 flex flex-col overflow-hidden">
              <div className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
                
                {/* General Data */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                  <h4 className="font-bold text-slate-800 uppercase text-[11px]">
                    1. Datos de la Nota de Venta
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Número de Nota (Folio) *
                      </label>
                      <input
                        type="text"
                        value={editingNote.noteNo}
                        onChange={(e) => handleUpdateEditingField('noteNo', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 font-mono font-bold text-slate-900 focus:ring-2 focus:ring-blue-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Fecha de Emisión *
                      </label>
                      <input
                        type="date"
                        value={editingNote.date}
                        onChange={(e) => handleUpdateEditingField('date', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Estatus de la Nota
                      </label>
                      <select
                        value={editingNote.active !== false ? 'active' : 'inactive'}
                        onChange={(e) => handleUpdateEditingField('active', e.target.value === 'active')}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 font-semibold text-slate-900 focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="active">Activa (Vigente)</option>
                        <option value="inactive">Cancelada / Inactiva</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                    <div className="sm:col-span-2">
                      <label className="block font-bold text-slate-700 mb-1">
                        Nombre del Cliente / Empresa *
                      </label>
                      <input
                        type="text"
                        value={editingNote.clientName}
                        onChange={(e) => handleUpdateEditingField('clientName', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 uppercase font-semibold text-slate-900 focus:ring-2 focus:ring-blue-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Teléfono de Contacto
                      </label>
                      <input
                        type="text"
                        value={editingNote.phone || ''}
                        onChange={(e) => handleUpdateEditingField('phone', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Ciudad / Localidad
                      </label>
                      <input
                        type="text"
                        value={editingNote.city || ''}
                        onChange={(e) => handleUpdateEditingField('city', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Observaciones / Notas Adicionales
                      </label>
                      <input
                        type="text"
                        placeholder="Ej. Entregado en bodega o instrucciones de pago"
                        value={editingNote.notes || ''}
                        onChange={(e) => handleUpdateEditingField('notes', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Items Block */}
                <div className="space-y-3">
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <h4 className="font-bold text-slate-800 uppercase text-[11px]">
                      2. Partidas y Productos a Facturar
                    </h4>
                    <button
                      type="button"
                      onClick={handleAddEditingItem}
                      className="bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-3 py-1 rounded-lg font-bold flex items-center cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1" /> Agregar Partida
                    </button>
                  </div>

                  {/* Selector de Nivel de Precio (4 tarifas) */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                        Nivel de Precio del Catálogo:
                      </span>
                      <span className="text-[10px] font-bold text-[#032B4E]">{getPriceTierLabel(editPriceTier)}</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {PRICE_TIER_OPTIONS.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => handleChangeEditPriceTier(t.id)}
                          className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                            editPriceTier === t.id
                              ? 'bg-[#032B4E] text-white border-[#032B4E] shadow-xs'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {t.shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-xl overflow-x-auto">
                    <datalist id="sale-note-container-types-edit">
                      {CONTAINER_TYPE_OPTIONS.map(opt => (
                        <option key={opt} value={opt} />
                      ))}
                    </datalist>
                    <table className="w-full text-left border-collapse text-xs min-w-[640px]">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                          <th className="p-2.5 text-center w-20">Piezas</th>
                          <th className="p-2.5">Producto (Catálogo o Descripción)</th>
                          <th className="p-2.5 w-36">Tipo de Envase</th>
                          <th className="p-2.5 text-right w-24">P.U ($ MXN)</th>
                          <th className="p-2.5 text-right w-24">Importe</th>
                          <th className="p-2.5 text-center w-10"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {editingNote.items.map((item, idx) => {
                          const matchedMat = findMatchingMaterial(catalogMaterials, { materialId: item.materialId, name: item.product });
                          const refPrices = matchedMat ? getMaterialPrices(matchedMat) : null;
                          const matchedIsService = matchedMat ? isServiceItem(matchedMat) : false;
                          return (
                            <tr key={idx} className="hover:bg-slate-50 align-top">
                              <td className="p-2">
                                <input
                                  type="number"
                                  min="0.01"
                                  step="any"
                                  value={item.pieces}
                                  onChange={(e) => handleUpdateEditingItem(idx, 'pieces', e.target.value)}
                                  className="w-full border border-slate-300 rounded p-1.5 text-center font-bold"
                                  required
                                />
                              </td>
                              <td className="p-2 space-y-1">
                                {catalogMaterials.length > 0 && (
                                  <select
                                    value={matchedMat?.id || ''}
                                    onChange={(e) => handlePickCatalogProductEdit(idx, e.target.value)}
                                    className="w-full border border-slate-200 bg-slate-50 rounded p-1 text-[11px] font-semibold text-slate-700"
                                  >
                                    <option value="">— Seleccionar producto del catálogo —</option>
                                    {catalogMaterials.map((m) => {
                                      const p = getMaterialPrices(m);
                                      const stockLabel = isServiceItem(m) ? 'Servicio' : `Stock: ${m.stock} ${m.unit}`;
                                      return (
                                        <option key={m.id} value={m.id}>
                                          {m.name} ({stockLabel}) | Lista ${p.lista.toFixed(2)} • Men ${p.menudeo.toFixed(2)} • Med ${p.medio_mayoreo.toFixed(2)} • May ${p.mayoreo.toFixed(2)}
                                        </option>
                                      );
                                    })}
                                  </select>
                                )}
                                <input
                                  type="text"
                                  value={item.product}
                                  onChange={(e) => handleUpdateEditingItem(idx, 'product', e.target.value)}
                                  placeholder="Nombre comercial o químico del producto"
                                  className="w-full border border-slate-300 rounded p-1.5 uppercase font-medium"
                                  required
                                />
                                {refPrices && matchedMat && (
                                  <div className="flex flex-wrap gap-1 text-[10px] font-mono">
                                    {!matchedIsService && (
                                      <span className={`px-1.5 py-0.5 rounded border font-sans font-bold ${
                                        Number(matchedMat.stock || 0) <= 0
                                          ? 'bg-red-50 text-red-700 border-red-200'
                                          : 'bg-slate-100 text-slate-700 border-slate-200'
                                      }`}>
                                        Almacén: {matchedMat.stock} {matchedMat.unit}
                                      </span>
                                    )}
                                    <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">Lista: ${refPrices.lista.toFixed(2)}</span>
                                    <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200">Men: ${refPrices.menudeo.toFixed(2)}</span>
                                    <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">Med: ${refPrices.medio_mayoreo.toFixed(2)}</span>
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">May: ${refPrices.mayoreo.toFixed(2)}</span>
                                  </div>
                                )}
                              </td>
                              <td className="p-2">
                                <input
                                  type="text"
                                  list="sale-note-container-types-edit"
                                  value={item.containerType || ''}
                                  onChange={(e) => handleUpdateEditingItem(idx, 'containerType', e.target.value)}
                                  placeholder="Ej. Bidón 20L"
                                  className="w-full border border-slate-300 rounded p-1.5 text-slate-800 font-medium"
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={item.unitPrice}
                                  onChange={(e) => handleUpdateEditingItem(idx, 'unitPrice', e.target.value)}
                                  className="w-full border border-slate-300 rounded p-1.5 text-right font-medium font-mono"
                                  required
                                />
                              </td>
                              <td className="p-2 text-right font-black text-slate-900 font-mono">
                                ${Number(item.total || 0).toFixed(2)}
                              </td>
                              <td className="p-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveEditingItem(idx)}
                                  className="text-red-500 hover:text-red-700 p-1 cursor-pointer"
                                  title="Eliminar renglón"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Descuento Cliente Distinguido (5% - 20%) */}
                  <DistinguishedDiscountControl
                    discountPercent={editDiscountPercent}
                    discountAmount={Number(editingNote.discountAmount || 0)}
                    onChange={handleChangeEditDiscount}
                  />

                  {/* Totals Summary */}
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pt-1">
                    <div className="space-y-2 flex-1">
                      <label className="flex items-center gap-2.5 bg-blue-50/70 hover:bg-blue-50 border border-blue-200 rounded-xl px-3.5 py-2.5 cursor-pointer select-none transition-colors">
                        <input
                          type="checkbox"
                          checked={editIncludeIva}
                          onChange={(e) => handleToggleEditIva(e.target.checked)}
                          className="w-4 h-4 accent-blue-700 rounded cursor-pointer"
                        />
                        <div>
                          <span className="font-bold text-slate-900 block">Agregar IVA (16%)</span>
                          <span className="text-[10px] text-slate-500">
                            {editIncludeIva ? 'Activado: se desglosa 16% de IVA para facturación' : 'Desactivado: nota sin IVA (0%)'}
                          </span>
                        </div>
                      </label>

                      <label className="flex items-center gap-2.5 bg-emerald-50/70 hover:bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 cursor-pointer select-none transition-colors">
                        <input
                          type="checkbox"
                          checked={editDeductInventory}
                          onChange={(e) => setEditDeductInventory(e.target.checked)}
                          className="w-4 h-4 accent-emerald-700 rounded cursor-pointer"
                        />
                        <div>
                          <span className="font-bold text-slate-900 block">Descontar del inventario de almacén</span>
                          <span className="text-[10px] text-slate-600">
                            {editDeductInventory
                              ? 'Activado: descuenta o ajusta automáticamente la diferencia en almacén y Kárdex'
                              : 'Desactivado: si antes descontó, devolverá el stock al almacén al guardar'}
                          </span>
                        </div>
                      </label>
                    </div>

                    <div className="w-full sm:w-72 bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
                      <div className="flex justify-between font-medium text-slate-600">
                        <span>Subtotal:</span>
                        <span className="font-mono">${Number(editingNote.subtotal || 0).toFixed(2)}</span>
                      </div>
                      {Number(editingNote.discountPercent || 0) > 0 && (
                        <div className="flex justify-between font-bold text-amber-800">
                          <span>Desc. Distinguido ({editingNote.discountPercent}%):</span>
                          <span className="font-mono">-${Number(editingNote.discountAmount || 0).toFixed(2)}</span>
                        </div>
                      )}
                      <div className={`flex justify-between ${editIncludeIva ? 'font-bold text-blue-800' : 'text-slate-400'}`}>
                        <span>{editIncludeIva ? 'IVA (16%):' : 'IVA (0%):'}</span>
                        <span className="font-mono">${Number(editingNote.tax || 0).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between font-black text-slate-950 text-sm border-t border-slate-200 pt-1.5">
                        <span>TOTAL:</span>
                        <span className="text-blue-900 font-mono">${Number(editingNote.total || 0).toFixed(2)} MXN</span>
                      </div>
                    </div>
                  </div>

                </div>

              </div>

              {/* Action Buttons */}
              <div className="flex justify-end space-x-3 p-4 bg-slate-50 border-t border-slate-200 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl text-slate-700 hover:bg-slate-100 font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-sm flex items-center cursor-pointer"
                >
                  <Save className="w-4 h-4 mr-1.5" /> Guardar Cambios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: CREAR NUEVA NOTA DE VENTA */}
      {/* ========================================================================= */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto border border-slate-300">
            
            <div className="bg-purple-900 text-white p-4 flex justify-between items-center shrink-0">
              <div className="flex items-center space-x-2">
                <Plus className="w-5 h-5 text-purple-300" />
                <h3 className="font-bold text-base">
                  Registrar Nueva Nota de Venta
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-slate-300 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCreate} className="flex-1 flex flex-col overflow-hidden">
              <div className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
                
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Número de Nota (Folio) *
                      </label>
                      <input
                        type="text"
                        value={createNoteNo}
                        onChange={(e) => setCreateNoteNo(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 font-mono font-bold text-slate-900 focus:ring-2 focus:ring-purple-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Fecha *
                      </label>
                      <input
                        type="date"
                        value={createDate}
                        onChange={(e) => setCreateDate(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-purple-500"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                    <div className="sm:col-span-2">
                      <label className="block font-bold text-slate-700 mb-1">
                        Nombre del Cliente / Razón Social *
                      </label>
                      <input
                        type="text"
                        placeholder="Ej. PRODUCTOS Y SERVICIOS SAN JUAN"
                        value={createClientName}
                        onChange={(e) => setCreateClientName(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 uppercase font-semibold text-slate-900 focus:ring-2 focus:ring-purple-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Teléfono
                      </label>
                      <input
                        type="text"
                        value={createPhone}
                        onChange={(e) => setCreatePhone(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-purple-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Ciudad
                      </label>
                      <input
                        type="text"
                        value={createCity}
                        onChange={(e) => setCreateCity(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-purple-500"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Observaciones / Notas
                      </label>
                      <input
                        type="text"
                        placeholder="Instrucciones o notas adicionales"
                        value={createNotes}
                        onChange={(e) => setCreateNotes(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-purple-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Items */}
                <div className="space-y-3">
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <h4 className="font-bold text-slate-800 uppercase text-[11px]">
                      Partidas / Productos
                    </h4>
                    <button
                      type="button"
                      onClick={handleAddCreateItem}
                      className="bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 px-3 py-1 rounded-lg font-bold flex items-center cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1" /> Agregar Partida
                    </button>
                  </div>

                  {/* Selector de Nivel de Precio (4 tarifas) */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                        Nivel de Precio del Catálogo:
                      </span>
                      <span className="text-[10px] font-bold text-[#032B4E]">{getPriceTierLabel(createPriceTier)}</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {PRICE_TIER_OPTIONS.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => handleChangeCreatePriceTier(t.id)}
                          className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                            createPriceTier === t.id
                              ? 'bg-[#032B4E] text-white border-[#032B4E] shadow-xs'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {t.shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-xl overflow-x-auto">
                    <datalist id="sale-note-container-types-create">
                      {CONTAINER_TYPE_OPTIONS.map(opt => (
                        <option key={opt} value={opt} />
                      ))}
                    </datalist>
                    <table className="w-full text-left border-collapse text-xs min-w-[640px]">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                          <th className="p-2.5 text-center w-20">Piezas</th>
                          <th className="p-2.5">Producto (Catálogo o Descripción)</th>
                          <th className="p-2.5 w-36">Tipo de Envase</th>
                          <th className="p-2.5 text-right w-24">P.U ($ MXN)</th>
                          <th className="p-2.5 text-right w-24">Importe</th>
                          <th className="p-2.5 text-center w-10"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {createItems.map((item, idx) => {
                          const matchedMat = findMatchingMaterial(catalogMaterials, { materialId: item.materialId, name: item.product });
                          const refPrices = matchedMat ? getMaterialPrices(matchedMat) : null;
                          const matchedIsService = matchedMat ? isServiceItem(matchedMat) : false;
                          const exceedsStock = Boolean(
                            createDeductInventory &&
                            matchedMat &&
                            !matchedIsService &&
                            Number(item.pieces || 0) > Number(matchedMat.stock || 0)
                          );
                          return (
                            <tr key={idx} className="align-top">
                              <td className="p-2">
                                <input
                                  type="number"
                                  min="0.01"
                                  step="any"
                                  value={item.pieces}
                                  onChange={(e) => handleUpdateCreateItem(idx, 'pieces', e.target.value)}
                                  className="w-full border border-slate-300 rounded p-1.5 text-center font-bold"
                                  required
                                />
                              </td>
                              <td className="p-2 space-y-1">
                                {catalogMaterials.length > 0 && (
                                  <select
                                    value={matchedMat?.id || ''}
                                    onChange={(e) => handlePickCatalogProductCreate(idx, e.target.value)}
                                    className="w-full border border-slate-200 bg-slate-50 rounded p-1 text-[11px] font-semibold text-slate-700"
                                  >
                                    <option value="">— Seleccionar producto del catálogo —</option>
                                    {catalogMaterials.map((m) => {
                                      const p = getMaterialPrices(m);
                                      const stockLabel = isServiceItem(m) ? 'Servicio' : `Stock: ${m.stock} ${m.unit}`;
                                      return (
                                        <option key={m.id} value={m.id}>
                                          {m.name} ({stockLabel}) | Lista ${p.lista.toFixed(2)} • Men ${p.menudeo.toFixed(2)} • Med ${p.medio_mayoreo.toFixed(2)} • May ${p.mayoreo.toFixed(2)}
                                        </option>
                                      );
                                    })}
                                  </select>
                                )}
                                <input
                                  type="text"
                                  value={item.product}
                                  onChange={(e) => handleUpdateCreateItem(idx, 'product', e.target.value)}
                                  placeholder="Ej. SOSA CÁUSTICA 1L"
                                  className="w-full border border-slate-300 rounded p-1.5 uppercase font-medium"
                                  required
                                />
                                {refPrices && matchedMat && (
                                  <div className="flex flex-wrap gap-1 text-[10px] font-mono">
                                    {!matchedIsService && (
                                      <span className={`px-1.5 py-0.5 rounded border font-sans font-bold ${
                                        exceedsStock
                                          ? 'bg-amber-100 text-amber-900 border-amber-300'
                                          : Number(matchedMat.stock || 0) <= 0
                                            ? 'bg-red-50 text-red-700 border-red-200'
                                            : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                      }`}>
                                        {exceedsStock
                                          ? `Stock bajo: ${matchedMat.stock} ${matchedMat.unit} disp.`
                                          : `Almacén: ${matchedMat.stock} ${matchedMat.unit}`}
                                      </span>
                                    )}
                                    <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">Lista: ${refPrices.lista.toFixed(2)}</span>
                                    <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200">Men: ${refPrices.menudeo.toFixed(2)}</span>
                                    <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">Med: ${refPrices.medio_mayoreo.toFixed(2)}</span>
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">May: ${refPrices.mayoreo.toFixed(2)}</span>
                                  </div>
                                )}
                              </td>
                              <td className="p-2">
                                <input
                                  type="text"
                                  list="sale-note-container-types-create"
                                  value={item.containerType || ''}
                                  onChange={(e) => handleUpdateCreateItem(idx, 'containerType', e.target.value)}
                                  placeholder="Ej. Galón 4L"
                                  className="w-full border border-slate-300 rounded p-1.5 text-slate-800 font-medium"
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={item.unitPrice}
                                  onChange={(e) => handleUpdateCreateItem(idx, 'unitPrice', e.target.value)}
                                  className="w-full border border-slate-300 rounded p-1.5 text-right font-medium font-mono"
                                  required
                                />
                              </td>
                              <td className="p-2 text-right font-black text-slate-900 font-mono">
                                ${Number(item.total || 0).toFixed(2)}
                              </td>
                              <td className="p-2 text-center">
                                {createItems.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveCreateItem(idx)}
                                    className="text-red-500 hover:text-red-700 p-1 cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {(() => {
                    const calc = computeTotalsWithDiscount(
                      createItems.reduce((acc, it) => acc + (Number(it.total) || 0), 0),
                      createDiscountPercent,
                      createIncludeIva
                    );
                    return (
                      <div className="space-y-3 pt-1">
                        <DistinguishedDiscountControl
                          discountPercent={createDiscountPercent}
                          discountAmount={calc.discountAmount}
                          onChange={setCreateDiscountPercent}
                        />

                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                          <div className="space-y-2 flex-1">
                            <label className="flex items-center gap-2.5 bg-purple-50/70 hover:bg-purple-50 border border-purple-200 rounded-xl px-3.5 py-2.5 cursor-pointer select-none transition-colors">
                              <input
                                type="checkbox"
                                checked={createIncludeIva}
                                onChange={(e) => setCreateIncludeIva(e.target.checked)}
                                className="w-4 h-4 accent-purple-700 rounded cursor-pointer"
                              />
                              <div>
                                <span className="font-bold text-slate-900 block">Agregar IVA (16%)</span>
                                <span className="text-[10px] text-slate-500">
                                  {createIncludeIva ? 'Activado: se desglosa 16% de IVA para facturación' : 'Desactivado: nota sin IVA (0%)'}
                                </span>
                              </div>
                            </label>

                            <label className="flex items-center gap-2.5 bg-emerald-50/70 hover:bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 cursor-pointer select-none transition-colors">
                              <input
                                type="checkbox"
                                checked={createDeductInventory}
                                onChange={(e) => setCreateDeductInventory(e.target.checked)}
                                className="w-4 h-4 accent-emerald-700 rounded cursor-pointer"
                              />
                              <div>
                                <span className="font-bold text-slate-900 block">Descontar del inventario de almacén</span>
                                <span className="text-[10px] text-slate-600">
                                  {createDeductInventory
                                    ? 'Activado: descuenta existencias de almacén y registra salida en Kárdex'
                                    : 'Desactivado: solo guarda la nota sin mover inventario (evita doble descuento)'}
                                </span>
                              </div>
                            </label>
                          </div>

                          <div className="w-full sm:w-72 bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
                            <div className="flex justify-between font-medium text-slate-600">
                              <span>Subtotal:</span>
                              <span className="font-mono">${calc.subtotal.toFixed(2)}</span>
                            </div>
                            {calc.discountPercent > 0 && (
                              <div className="flex justify-between font-bold text-amber-800">
                                <span>Desc. Distinguido ({calc.discountPercent}%):</span>
                                <span className="font-mono">-${calc.discountAmount.toFixed(2)}</span>
                              </div>
                            )}
                            <div className={`flex justify-between ${createIncludeIva ? 'font-bold text-purple-800' : 'text-slate-400'}`}>
                              <span>{createIncludeIva ? 'IVA (16%):' : 'IVA (0%):'}</span>
                              <span className="font-mono">${calc.tax.toFixed(2)}</span>
                            </div>
                            <div className="flex justify-between font-black text-slate-950 text-sm border-t border-slate-200 pt-1.5">
                              <span>TOTAL:</span>
                              <span className="text-purple-900 font-mono">${calc.total.toFixed(2)} MXN</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>

              </div>

              <div className="flex justify-end space-x-3 p-4 bg-slate-50 border-t border-slate-200 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl text-slate-700 hover:bg-slate-100 font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-bold shadow-sm flex items-center cursor-pointer"
                >
                  <Save className="w-4 h-4 mr-1.5" /> Guardar Nota de Venta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: CONFIRMACIÓN DE BORRADO SEGURO */}
      {/* ========================================================================= */}
      {showDeleteModal && deletingNote && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-red-200 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div className="text-center">
              <h3 className="text-lg font-extrabold text-slate-900">
                ¿Eliminar Nota de Venta?
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Está a punto de eliminar permanentemente la nota de venta <span className="font-bold text-slate-800">No. {deletingNote.noteNo}</span> correspondiente a <span className="font-bold text-slate-800">{deletingNote.clientName}</span> por un importe de <span className="font-bold text-slate-900">${Number(deletingNote.total || 0).toFixed(2)} MXN</span>.
              </p>
            </div>

            <div className="bg-amber-50 p-3 rounded-xl border border-amber-200 text-[11px] text-amber-800">
              <span className="font-bold">Advertencia:</span> Esta acción se registrará en la bitácora de auditoría del sistema y sincronizará la eliminación en Supabase Cloud.
            </div>

            <div className="flex space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="flex-1 px-4 py-2.5 border border-slate-300 rounded-xl text-slate-700 hover:bg-slate-100 font-bold text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="flex-1 px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold text-xs shadow-sm flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="w-4 h-4 mr-1.5" /> Confirmar Eliminación
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ASIGNAR CHOFER Y ENVIAR A REPARTO */}
      <AssignDriverModal
        isOpen={showAssignModal}
        onClose={() => setShowAssignModal(false)}
        currentUser={currentUser}
        target={assignTarget}
        existingRoute={assignExistingRoute}
        onAssigned={handleDriverAssigned}
      />

    </div>
  );
}
