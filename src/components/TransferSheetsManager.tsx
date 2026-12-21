import React, { useState, useEffect, useMemo } from 'react';
import { 
  Truck, Plus, Search, Eye, Edit, Trash2, Printer, Download, Save, 
  X, CheckCircle, AlertTriangle, Phone, MapPin, Calendar, RefreshCw, 
  Check, Filter, FileText, Building, User as UserIcon, Tag
} from 'lucide-react';
import { MockDatabase } from '../data';
import { Client, DeliveryRoute, PriceTier, RawMaterial, TransferSheet, TransferSheetItem, User } from '../types';
import { 
  exportToExcel, 
  exportToPDF, 
  exportTransferSheetToPDF, 
  printTransferSheetReceipt,
  printTableReport,
  printElement,
  MIAULOO_ADDRESS,
  MIAULOO_RFC,
  MIAULOO_PHONE,
  MIAULOO_EMAIL,
  SAT_FISCAL_REGIMES,
  SAT_PAYMENT_FORMS
} from '../utils/exportUtils';
import { recordSaveTelemetry } from '../services/supabaseTelemetry';
import { 
  fetchTransferSheetsFromSupabase, 
  saveTransferSheetToSupabase, 
  deleteTransferSheetInSupabase,
  fetchClientsFromSupabase,
  fetchDeliveryRoutesFromSupabase,
  fetchRawMaterialsFromSupabase
} from '../services/supabaseService';
import {
  AssignDriverModal,
  AssignDriverTarget,
  findRouteForSource,
  getRouteStatusChip
} from './AssignDriverModal';
import {
  PRICE_TIER_OPTIONS,
  getMaterialPrices,
  getMaterialPriceByTier,
  getPriceTierLabel,
  clientPriceListToTier,
  computeTotalsWithDiscount
} from '../utils/pricingUtils';
import { CONTAINER_TYPE_OPTIONS, isServiceItem } from '../utils/inventoryUtils';
import {
  annotateTransferSheetItems,
  findMatchingMaterial,
  isDocumentInventoryTracked,
  syncDocumentInventoryChanges,
  transferSheetItemsToInventoryLines
} from '../utils/documentInventorySync';
import { DistinguishedDiscountControl } from './DistinguishedDiscountControl';

const MIAULOO_LOGO = 'https://mwtzisudncwrlsizmgap.supabase.co/storage/v1/object/public/logo/miauloo.png';

interface TransferSheetsManagerProps {
  currentUser: User;
  onRefreshParent?: () => void;
}

export function TransferSheetsManager({ currentUser, onRefreshParent }: TransferSheetsManagerProps) {
  // State
  const [sheets, setSheets] = useState<TransferSheet[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [catalogMaterials, setCatalogMaterials] = useState<RawMaterial[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);

  // Search and Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [dateFilter, setDateFilter] = useState('');

  // Modals
  const [showViewModal, setShowViewModal] = useState(false);
  const [selectedSheet, setSelectedSheet] = useState<TransferSheet | null>(null);

  const [showEditModal, setShowEditModal] = useState(false);
  const [editingSheet, setEditingSheet] = useState<TransferSheet | null>(null);
  const [editIncludeIva, setEditIncludeIva] = useState(false);
  const [editPriceTier, setEditPriceTier] = useState<PriceTier>('menudeo');
  const [editDiscountPercent, setEditDiscountPercent] = useState<number>(0);
  const [editDeductInventory, setEditDeductInventory] = useState<boolean>(true);
  const [selectedEditClientId, setSelectedEditClientId] = useState('');

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createIncludeIva, setCreateIncludeIva] = useState(false);
  const [createPriceTier, setCreatePriceTier] = useState<PriceTier>('menudeo');
  const [createDiscountPercent, setCreateDiscountPercent] = useState<number>(0);
  const [createDeductInventory, setCreateDeductInventory] = useState<boolean>(true);
  const [selectedCreateClientId, setSelectedCreateClientId] = useState('');

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletingSheet, setDeletingSheet] = useState<TransferSheet | null>(null);

  // Delivery Driver Assignment States
  const [deliveryRoutes, setDeliveryRoutes] = useState<DeliveryRoute[]>([]);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [assignTarget, setAssignTarget] = useState<AssignDriverTarget | null>(null);
  const [assignExistingRoute, setAssignExistingRoute] = useState<DeliveryRoute | null>(null);
  const [assignSourceSheet, setAssignSourceSheet] = useState<TransferSheet | null>(null);

  const roundCurrency = (val: number) => Math.round((val + Number.EPSILON) * 100) / 100;

  // Create Form State
  const [createFolio, setCreateFolio] = useState('');
  const [createDate, setCreateDate] = useState(new Date().toISOString().split('T')[0]);
  const [createExpeditedIn, setCreateExpeditedIn] = useState('San Juan del Rio, Qro.');
  const [createElaboratedBy, setCreateElaboratedBy] = useState('Areli Antonia Mireles Cruz');
  const [createClientName, setCreateClientName] = useState('');
  const [createDestination, setCreateDestination] = useState('');
  const [createAddress, setCreateAddress] = useState('');
  const [createCp, setCreateCp] = useState('');
  const [createColonia, setCreateColonia] = useState('');
  const [createFiscalRegimen, setCreateFiscalRegimen] = useState('');
  const [createPhone, setCreatePhone] = useState('');
  const [createClientNo, setCreateClientNo] = useState('');
  const [createRfc, setCreateRfc] = useState('');
  const [createPaymentForm, setCreatePaymentForm] = useState('');
  const [createOperator, setCreateOperator] = useState('');
  const [createPlateNo, setCreatePlateNo] = useState('');
  const [createNotes, setCreateNotes] = useState('NOTA: Al momento de la entrega de su pedido, por favor revise que este sea correcto en cuanto a cantidad y producto de acuerdo a lo solicitado. En caso de que todo esté conforme, por favor agregue la siguiente leyenda: "Recibí mi pedido completo", su nombre, firma y fecha.');
  const [createItems, setCreateItems] = useState<TransferSheetItem[]>([
    { quantity: 10, unit: 'LTS', description: '', containerType: '', unitPrice: 0, total: 0 }
  ]);

  const sortedClients = useMemo(() => {
    return [...clients]
      .filter(c => c.active !== false)
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es'));
  }, [clients]);

  const sortedCatalogMaterials = useMemo(() => {
    return [...catalogMaterials]
      .filter(m => m.active !== false)
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es'));
  }, [catalogMaterials]);

  const mapMaterialUnitToTransferUnit = (unit?: string): string => {
    const normalized = (unit || '').trim().toLowerCase();
    if (normalized.includes('kg') || normalized.includes('kilo')) return 'KG';
    if (normalized.includes('pza') || normalized.includes('pieza') || normalized.includes('unid')) return 'PZS';
    if (normalized.includes('porron') || normalized.includes('porrón')) return 'PORRON';
    if (normalized.includes('cub')) return 'CUB';
    if (normalized.includes('tambor') || normalized.includes('tambo')) return 'TAMBOR';
    return 'LTS';
  };

  const findMaterialByDescription = (desc?: string, materialId?: string): RawMaterial | undefined => {
    return findMatchingMaterial(sortedCatalogMaterials, { materialId, name: desc });
  };

  // Build autofill payload for a registered client (combining Clients catalog + latest TransferSheet history)
  const buildClientAutofill = (client: Client) => {
    const normalizedName = (client.name || '').trim().toLowerCase();
    const lastSheet = sheets.find(
      s => (s.clientName || '').trim().toLowerCase() === normalizedName
    );
    const clientIndex = clients.findIndex(c => c.id === client.id);
    const fallbackClientNo =
      client.id && client.id.length <= 12
        ? client.id.toUpperCase()
        : `CLI-${String(Math.max(1, clientIndex + 1)).padStart(4, '0')}`;

    const rawAddress = (client.address || lastSheet?.address || '').trim();
    const cpMatch = rawAddress.match(/\b(\d{5})\b/);

    return {
      clientName: client.name || '',
      rfc: (client.rfc || lastSheet?.rfc || '').trim().toUpperCase(),
      phone: (client.phone || client.whatsapp || lastSheet?.phone || '').trim(),
      address: rawAddress,
      cp: (lastSheet?.cp || (cpMatch ? cpMatch[1] : '')).trim(),
      colonia: (lastSheet?.colonia || '').trim(),
      destination: (lastSheet?.destination || '').trim(),
      fiscalRegimen: (lastSheet?.fiscalRegimen || '').trim(),
      paymentForm: (lastSheet?.paymentForm || '').trim(),
      clientNo: (lastSheet?.clientNo || fallbackClientNo).trim()
    };
  };

  const applyTierToItems = (items: TransferSheetItem[], tier: PriceTier): TransferSheetItem[] => {
    return items.map(it => {
      const mat = findMaterialByDescription(it.description);
      if (!mat) return it;
      const unitPrice = getMaterialPriceByTier(mat, tier);
      return {
        ...it,
        unitPrice,
        total: roundCurrency(Number(it.quantity || 0) * unitPrice)
      };
    });
  };

  const handleSelectCreateClient = (clientId: string) => {
    setSelectedCreateClientId(clientId);
    if (!clientId) return;
    const client = clients.find(c => c.id === clientId);
    if (!client) return;
    const data = buildClientAutofill(client);
    setCreateClientName(data.clientName);
    setCreateRfc(data.rfc);
    setCreatePhone(data.phone);
    setCreateAddress(data.address);
    setCreateCp(data.cp);
    setCreateColonia(data.colonia);
    setCreateDestination(data.destination);
    setCreateFiscalRegimen(data.fiscalRegimen);
    setCreatePaymentForm(data.paymentForm);
    setCreateClientNo(data.clientNo);
    const tier = clientPriceListToTier(client.priceList);
    setCreatePriceTier(tier);
    setCreateItems(prev => applyTierToItems(prev, tier));
  };

  const handleSelectEditClient = (clientId: string) => {
    setSelectedEditClientId(clientId);
    if (!clientId || !editingSheet) return;
    const client = clients.find(c => c.id === clientId);
    if (!client) return;
    const data = buildClientAutofill(client);
    const tier = clientPriceListToTier(client.priceList);
    setEditPriceTier(tier);
    const repricedItems = applyTierToItems(editingSheet.items, tier);
    const rawSubtotal = repricedItems.reduce((acc, it) => acc + (Number(it.total) || 0), 0);
    const calc = computeTotalsWithDiscount(rawSubtotal, editDiscountPercent, editIncludeIva);
    setEditingSheet({
      ...editingSheet,
      clientName: data.clientName,
      rfc: data.rfc || editingSheet.rfc || '',
      phone: data.phone || editingSheet.phone || '',
      address: data.address || editingSheet.address || '',
      cp: data.cp || editingSheet.cp || '',
      colonia: data.colonia || editingSheet.colonia || '',
      destination: data.destination || editingSheet.destination || '',
      fiscalRegimen: data.fiscalRegimen || editingSheet.fiscalRegimen || '',
      paymentForm: data.paymentForm || editingSheet.paymentForm || '',
      clientNo: data.clientNo || editingSheet.clientNo || '',
      items: repricedItems,
      priceTier: tier,
      subtotal: calc.subtotal,
      discountPercent: calc.discountPercent,
      discountAmount: calc.discountAmount,
      tax: calc.tax,
      total: calc.total
    });
  };

  // Helper to guarantee all numerical fields are clean JavaScript numbers
  const normalizeSheets = (sheetsList: TransferSheet[]): TransferSheet[] => {
    return (sheetsList || []).map(s => ({
      ...s,
      subtotal: Number(s.subtotal || 0),
      tax: Number(s.tax || 0),
      total: Number(s.total || 0),
      priceTier: s.priceTier,
      discountPercent: Number(s.discountPercent || 0),
      discountAmount: Number(s.discountAmount || 0),
      items: (s.items || []).map(it => ({
        ...it,
        quantity: Number(it.quantity || 0),
        containerType: String(it.containerType || ''),
        unitPrice: Number(it.unitPrice || 0),
        total: Number(it.total || (Number(it.quantity || 0) * Number(it.unitPrice || 0)))
      }))
    }));
  };

  // Load from local MockDatabase and synchronize with Supabase Cloud
  const loadData = async (showLoadingSpinner = false) => {
    if (showLoadingSpinner) setIsLoading(true);
    const local = normalizeSheets(MockDatabase.getTransferSheets());
    setSheets(local);
    const localClients = MockDatabase.getClients();
    setClients(localClients);
    const localMaterials = MockDatabase.getRawMaterials();
    setCatalogMaterials(localMaterials);
    setDeliveryRoutes(MockDatabase.getDeliveryRoutes());

    try {
      setIsSyncing(true);
      const [res, clientsRes, routesRes, materialsRes] = await Promise.all([
        fetchTransferSheetsFromSupabase(),
        fetchClientsFromSupabase().catch(() => ({ success: false, data: [] as Client[] })),
        fetchDeliveryRoutesFromSupabase().catch(() => ({ success: false, data: [] as DeliveryRoute[] })),
        fetchRawMaterialsFromSupabase().catch(() => ({ success: false, data: [] as RawMaterial[] }))
      ]);
      if (res.success && res.data && res.data.length > 0) {
        const mergedMap = new Map<string, TransferSheet>();
        local.forEach(s => mergedMap.set(s.id, s));
        normalizeSheets(res.data).forEach(ts => mergedMap.set(ts.id, ts));
        const merged = Array.from(mergedMap.values()).sort((a, b) => 
          new Date(b.date || b.createdAt).getTime() - new Date(a.date || a.createdAt).getTime()
        );
        MockDatabase.saveTransferSheets(merged);
        setSheets(merged);
        setSyncStatus('Sincronizado con Supabase');
      }
      if (clientsRes.success && clientsRes.data && clientsRes.data.length > 0) {
        const cMap = new Map<string, Client>();
        localClients.forEach(c => cMap.set(c.id, c));
        clientsRes.data.forEach(c => cMap.set(c.id, c));
        const mergedClients = Array.from(cMap.values());
        MockDatabase.saveClients(mergedClients);
        setClients(mergedClients);
      }
      if (materialsRes.success && materialsRes.data && materialsRes.data.length > 0) {
        const mMap = new Map<string, RawMaterial>();
        localMaterials.forEach(m => mMap.set(m.id, m));
        materialsRes.data.forEach(m => mMap.set(m.id, m));
        const mergedMats = Array.from(mMap.values());
        MockDatabase.saveRawMaterials(mergedMats);
        setCatalogMaterials(mergedMats);
      }
      if (routesRes.success && routesRes.data) {
        MockDatabase.saveDeliveryRoutes(routesRes.data);
        setDeliveryRoutes(routesRes.data);
      }
    } catch (e: any) {
      console.warn('Error sincronizando hojas de traslado:', e);
    } finally {
      setIsSyncing(false);
      if (showLoadingSpinner) setIsLoading(false);
      setTimeout(() => setSyncStatus(null), 4000);
    }
  };

  const handleOpenAssignDriver = (sheet: TransferSheet) => {
    const existing = findRouteForSource(deliveryRoutes, 'transfer_sheet', sheet.id, sheet.folio) || null;
    const fullAddress = [
      sheet.address,
      sheet.colonia ? `Col. ${sheet.colonia}` : '',
      sheet.cp ? `C.P. ${sheet.cp}` : '',
      sheet.destination
    ]
      .filter(Boolean)
      .join(', ');

    const itemsSummary = (sheet.items || [])
      .map(it => `${it.quantity} ${it.unit} ${it.description}${it.containerType ? ` (${it.containerType})` : ''}`)
      .join(', ');

    setAssignSourceSheet(sheet);
    setAssignTarget({
      sourceType: 'transfer_sheet',
      sourceId: sheet.id,
      sourceFolio: sheet.folio,
      sourceLabel: `Hoja de Traslado ${sheet.folio}`,
      clientName: sheet.clientName,
      address: fullAddress,
      phone: sheet.phone || '',
      itemsSummary,
      totalAmount: Number(sheet.total || 0),
      defaultDriverName: sheet.operator || '',
      defaultScheduledDate: sheet.date || new Date().toISOString().split('T')[0],
      defaultNotes: `Hoja de Traslado ${sheet.folio}${sheet.plateNo ? ` • Placas: ${sheet.plateNo}` : ''}`
    });
    setAssignExistingRoute(existing);
    setShowAssignModal(true);
  };

  const handleDriverAssigned = async (route: DeliveryRoute, cloudSynced: boolean, errorMsg?: string) => {
    setDeliveryRoutes(prev => {
      const exists = prev.some(r => r.id === route.id);
      return exists ? prev.map(r => (r.id === route.id ? route : r)) : [route, ...prev];
    });

    // Keep the Transfer Sheet operator name synchronized with the assigned driver
    if (assignSourceSheet && route.driverName && assignSourceSheet.operator !== route.driverName) {
      const updatedSheet: TransferSheet = { ...assignSourceSheet, operator: route.driverName };
      const updatedList = sheets.map(s => (s.id === updatedSheet.id ? updatedSheet : s));
      setSheets(updatedList);
      MockDatabase.saveTransferSheets(updatedList);
      if (selectedSheet?.id === updatedSheet.id) {
        setSelectedSheet(updatedSheet);
      }
      saveTransferSheetToSupabase(updatedSheet).catch(() => {});
    }

    setSyncStatus(
      cloudSynced
        ? `Traslado asignado a ${route.driverName} y enviado a Reparto (${route.id})`
        : `Asignado localmente a ${route.driverName} (aviso nube: ${errorMsg || 'revisar conexión'})`
    );
    setTimeout(() => setSyncStatus(null), 5000);
  };

  useEffect(() => {
    loadData(true);
  }, []);

  // Filtered Sheets
  const filteredSheets = useMemo(() => {
    return sheets.filter(sheet => {
      const term = searchTerm.toLowerCase();
      const matchSearch = 
        sheet.folio.toLowerCase().includes(term) ||
        sheet.clientName.toLowerCase().includes(term) ||
        sheet.destination.toLowerCase().includes(term) ||
        (sheet.operator && sheet.operator.toLowerCase().includes(term)) ||
        (sheet.plateNo && sheet.plateNo.toLowerCase().includes(term)) ||
        (sheet.rfc && sheet.rfc.toLowerCase().includes(term)) ||
        sheet.items.some(i =>
          i.description.toLowerCase().includes(term) ||
          (i.containerType && i.containerType.toLowerCase().includes(term))
        );

      const matchStatus = 
        statusFilter === 'all' ? true :
        statusFilter === 'active' ? (sheet.active !== false) :
        (sheet.active === false);

      const matchDate = dateFilter ? sheet.date.startsWith(dateFilter) : true;

      return matchSearch && matchStatus && matchDate;
    });
  }, [sheets, searchTerm, statusFilter, dateFilter]);

  // Totals
  const totalAmountFiltered = useMemo(() => {
    return filteredSheets.reduce((acc, s) => acc + (s.total || 0), 0);
  }, [filteredSheets]);

  // Recalculate Edit Sheet totals with Distinguished Client Discount & IVA
  const recalcEditSheet = (
    baseSheet: TransferSheet,
    items: TransferSheetItem[],
    includeIva: boolean,
    discountPct: number,
    tier: PriceTier
  ): TransferSheet => {
    const rawSubtotal = items.reduce((acc, it) => acc + (Number(it.total) || 0), 0);
    const calc = computeTotalsWithDiscount(rawSubtotal, discountPct, includeIva);
    return {
      ...baseSheet,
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
  const handleOpenEditModal = (sheet: TransferSheet) => {
    const cloned: TransferSheet = JSON.parse(JSON.stringify(sheet));
    const hasIva = Number(cloned.tax || 0) > 0;
    const matchedClient = clients.find(
      c => (c.name || '').trim().toLowerCase() === (cloned.clientName || '').trim().toLowerCase()
    );
    const initialTier: PriceTier =
      cloned.priceTier || (matchedClient ? clientPriceListToTier(matchedClient.priceList) : 'menudeo');
    const initialDiscount = Number(cloned.discountPercent || 0);
    setSelectedEditClientId(matchedClient?.id || '');
    setEditIncludeIva(hasIva);
    setEditPriceTier(initialTier);
    setEditDiscountPercent(initialDiscount);
    setEditDeductInventory(isDocumentInventoryTracked(cloned));
    setEditingSheet(recalcEditSheet(cloned, cloned.items, hasIva, initialDiscount, initialTier));
    setShowEditModal(true);
  };

  // Toggle IVA in Edit Modal
  const handleToggleEditIva = (includeIva: boolean) => {
    setEditIncludeIva(includeIva);
    if (!editingSheet) return;
    setEditingSheet(
      recalcEditSheet(editingSheet, editingSheet.items, includeIva, editDiscountPercent, editPriceTier)
    );
  };

  // Change Distinguished Discount in Edit Modal
  const handleChangeEditDiscount = (newPercent: number) => {
    setEditDiscountPercent(newPercent);
    if (!editingSheet) return;
    setEditingSheet(
      recalcEditSheet(editingSheet, editingSheet.items, editIncludeIva, newPercent, editPriceTier)
    );
  };

  // Change Active Price Tier in Edit Modal
  const handleChangeEditPriceTier = (newTier: PriceTier) => {
    setEditPriceTier(newTier);
    if (!editingSheet) return;
    const repricedItems = applyTierToItems(editingSheet.items, newTier);
    setEditingSheet(
      recalcEditSheet(editingSheet, repricedItems, editIncludeIva, editDiscountPercent, newTier)
    );
  };

  // Pick Catalog Product for an Edit row
  const handleSelectEditCatalogProduct = (index: number, materialId: string) => {
    if (!editingSheet || !materialId) return;
    const mat = sortedCatalogMaterials.find(m => m.id === materialId);
    if (!mat) return;
    const updatedItems = [...editingSheet.items];
    const current = { ...updatedItems[index] };
    const unitPrice = getMaterialPriceByTier(mat, editPriceTier);
    current.materialId = mat.id;
    current.description = mat.name;
    current.unit = mapMaterialUnitToTransferUnit(mat.unit);
    current.unitPrice = unitPrice;
    current.total = roundCurrency(Number(current.quantity || 0) * unitPrice);
    updatedItems[index] = current;
    setEditingSheet(
      recalcEditSheet(editingSheet, updatedItems, editIncludeIva, editDiscountPercent, editPriceTier)
    );
  };

  // Update Field in Editing Sheet
  const handleUpdateEditingField = (field: keyof TransferSheet, value: any) => {
    if (!editingSheet) return;
    setEditingSheet({ ...editingSheet, [field]: value });
  };

  // Editing Items Handlers
  const handleAddEditingItem = () => {
    if (!editingSheet) return;
    setEditingSheet({
      ...editingSheet,
      items: [...editingSheet.items, { quantity: 1, unit: 'LTS', description: '', containerType: '', unitPrice: 0, total: 0 }]
    });
  };

  const handleUpdateEditingItem = (index: number, field: keyof TransferSheetItem, value: any) => {
    if (!editingSheet) return;
    const updatedItems = [...editingSheet.items];
    const current = { ...updatedItems[index] };
    
    if (field === 'quantity') {
      current.quantity = Number(value) || 0;
    } else if (field === 'unitPrice') {
      current.unitPrice = Number(value) || 0;
    } else if (field === 'unit') {
      current.unit = value;
    } else if (field === 'description') {
      current.description = value;
      const matched = findMaterialByDescription(value);
      current.materialId = matched?.id;
    } else if (field === 'containerType') {
      current.containerType = value;
    }
    current.total = roundCurrency(Number(current.quantity || 0) * Number(current.unitPrice || 0));
    
    updatedItems[index] = current;
    setEditingSheet(
      recalcEditSheet(editingSheet, updatedItems, editIncludeIva, editDiscountPercent, editPriceTier)
    );
  };

  const handleRemoveEditingItem = (index: number) => {
    if (!editingSheet || editingSheet.items.length <= 1) {
      alert('La hoja de traslado debe contener al menos un producto a trasladar.');
      return;
    }
    const updatedItems = editingSheet.items.filter((_, idx) => idx !== index);
    setEditingSheet(
      recalcEditSheet(editingSheet, updatedItems, editIncludeIva, editDiscountPercent, editPriceTier)
    );
  };

  // Save Edit
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSheet) return;

    if (!editingSheet.clientName.trim() || !editingSheet.folio.trim()) {
      alert('El cliente y el folio de traslado son obligatorios.');
      return;
    }

    if (editingSheet.items.some(i => !i.description.trim() || i.quantity <= 0)) {
      alert('Asegúrese de que todas las partidas tengan descripción y cantidad válida.');
      return;
    }

    const originalSheet = sheets.find(s => s.id === editingSheet.id);
    const wasTrackedActive = Boolean(
      originalSheet && originalSheet.active !== false && isDocumentInventoryTracked(originalSheet)
    );
    const willBeTrackedActive = editingSheet.active !== false && editDeductInventory;

    const rawSanitizedEditItems = editingSheet.items.map(it => ({
      ...it,
      description: it.description.trim(),
      containerType: (it.containerType || '').trim(),
      quantity: Number(it.quantity || 0),
      unitPrice: Number(it.unitPrice || 0),
      total: roundCurrency(Number(it.quantity || 0) * Number(it.unitPrice || 0))
    }));
    const sanitizedEditItems = annotateTransferSheetItems(
      rawSanitizedEditItems,
      catalogMaterials,
      editDeductInventory
    );

    const finalSheetBase = recalcEditSheet(
      editingSheet,
      sanitizedEditItems,
      editIncludeIva,
      editDiscountPercent,
      editPriceTier
    );
    const finalSheet: TransferSheet = {
      ...finalSheetBase,
      inventoryDeducted: editDeductInventory && sanitizedEditItems.some(it => it.inventoryDeducted === true)
    };

    const updated = sheets.map(s => s.id === finalSheet.id ? finalSheet : s);
    MockDatabase.saveTransferSheets(updated);
    setSheets(updated);

    let invSummary = '';
    if (wasTrackedActive || willBeTrackedActive) {
      const invRes = await syncDocumentInventoryChanges({
        docType: 'hoja_traslado',
        docFolio: finalSheet.folio,
        clientName: finalSheet.clientName,
        userName: currentUser.name,
        reason: 'edicion',
        oldItems: wasTrackedActive && originalSheet ? transferSheetItemsToInventoryLines(originalSheet.items) : [],
        newItems: willBeTrackedActive ? transferSheetItemsToInventoryLines(sanitizedEditItems) : []
      });
      setCatalogMaterials(invRes.updatedMaterials.filter(m => m.active !== false));
      invSummary = invRes.summaryText;
    }

    MockDatabase.addAuditLog(
      currentUser.name,
      `Modificó Hoja de Traslado ${finalSheet.folio}`,
      'Traslado de Productos',
      `Folio: ${finalSheet.folio}, Cliente: ${finalSheet.clientName}, Destino: ${finalSheet.destination}, Tarifa: ${getPriceTierLabel(finalSheet.priceTier)}${finalSheet.discountPercent ? `, Desc. Distinguido: ${finalSheet.discountPercent}% (-$${Number(finalSheet.discountAmount || 0).toFixed(2)})` : ''}, Total: $${Number(finalSheet.total || 0).toFixed(2)}${invSummary ? ` • ${invSummary}` : ''}`
    );

    // Sync to Supabase
    try {
      await saveTransferSheetToSupabase(finalSheet);
      recordSaveTelemetry({
        table: 'transfer_sheets',
        folio: finalSheet.folio,
        action: 'Hoja de Traslado Modificada',
        countBefore: sheets.length,
        countAfter: sheets.length,
        status: 'success',
        payloadSummary: `Cliente: ${finalSheet.clientName} • Chofer: ${finalSheet.operator} • Total: $${Number(finalSheet.total || 0).toFixed(2)}`,
        source: 'cloud_sync'
      });
    } catch (err) {
      console.error('Error guardando hoja de traslado en Supabase:', err);
    }

    if (invSummary) {
      setSyncStatus(`Hoja ${finalSheet.folio} actualizada • ${invSummary}`);
      setTimeout(() => setSyncStatus(null), 5000);
    }

    if (selectedSheet?.id === finalSheet.id) {
      setSelectedSheet(finalSheet);
    }
    setShowEditModal(false);
    setEditingSheet(null);
    if (onRefreshParent) onRefreshParent();
  };

  // Open Delete Modal
  const handleOpenDeleteModal = (sheet: TransferSheet) => {
    setDeletingSheet(sheet);
    setShowDeleteModal(true);
  };

  // Confirm Delete
  const handleConfirmDelete = async () => {
    if (!deletingSheet) return;

    const remaining = sheets.filter(s => s.id !== deletingSheet.id);
    MockDatabase.saveTransferSheets(remaining);
    setSheets(remaining);

    let invSummary = '';
    if (deletingSheet.active !== false && isDocumentInventoryTracked(deletingSheet)) {
      const invRes = await syncDocumentInventoryChanges({
        docType: 'hoja_traslado',
        docFolio: deletingSheet.folio,
        clientName: deletingSheet.clientName,
        userName: currentUser.name,
        reason: 'eliminacion',
        oldItems: transferSheetItemsToInventoryLines(deletingSheet.items),
        newItems: []
      });
      setCatalogMaterials(invRes.updatedMaterials.filter(m => m.active !== false));
      invSummary = invRes.summaryText;
    }

    MockDatabase.addAuditLog(
      currentUser.name,
      `Eliminó Hoja de Traslado ${deletingSheet.folio}`,
      'Traslado de Productos',
      `Folio eliminado: ${deletingSheet.folio}. Cliente: ${deletingSheet.clientName}. Chofer: ${deletingSheet.operator}${invSummary ? ` • ${invSummary}` : ''}`
    );

    // Sync to Supabase
    try {
      await deleteTransferSheetInSupabase(deletingSheet.id);
      recordSaveTelemetry({
        table: 'transfer_sheets',
        folio: deletingSheet.folio,
        action: 'Hoja de Traslado Eliminada',
        countBefore: sheets.length,
        countAfter: remaining.length,
        status: 'success',
        payloadSummary: `Eliminó hoja ${deletingSheet.folio} (${deletingSheet.clientName})`,
        source: 'cloud_sync'
      });
    } catch (err) {
      console.error('Error borrando hoja de traslado en Supabase:', err);
    }

    if (invSummary) {
      setSyncStatus(`Hoja ${deletingSheet.folio} eliminada • ${invSummary}`);
      setTimeout(() => setSyncStatus(null), 5000);
    }

    setShowDeleteModal(false);
    setDeletingSheet(null);
    if (onRefreshParent) onRefreshParent();
  };

  // Toggle Active Status
  const handleToggleActiveStatus = async (sheet: TransferSheet) => {
    const newStatus = sheet.active === false ? true : false;
    const updated: TransferSheet = {
      ...sheet,
      active: newStatus
    };

    const updatedSheets = sheets.map(s => s.id === sheet.id ? updated : s);
    MockDatabase.saveTransferSheets(updatedSheets);
    setSheets(updatedSheets);

    let invSummary = '';
    if (isDocumentInventoryTracked(sheet)) {
      const invRes = await syncDocumentInventoryChanges({
        docType: 'hoja_traslado',
        docFolio: sheet.folio,
        clientName: sheet.clientName,
        userName: currentUser.name,
        reason: newStatus ? 'reactivacion' : 'cancelacion',
        oldItems: newStatus ? [] : transferSheetItemsToInventoryLines(sheet.items),
        newItems: newStatus ? transferSheetItemsToInventoryLines(sheet.items) : []
      });
      setCatalogMaterials(invRes.updatedMaterials.filter(m => m.active !== false));
      invSummary = invRes.summaryText;
    }

    MockDatabase.addAuditLog(
      currentUser.name,
      newStatus ? `Reactivó Hoja de Traslado ${sheet.folio}` : `Canceló Hoja de Traslado ${sheet.folio}`,
      'Traslado de Productos',
      `Estado cambiado a: ${newStatus ? 'Activa' : 'Cancelada'}${invSummary ? ` • ${invSummary}` : ''}`
    );

    await saveTransferSheetToSupabase(updated);

    if (invSummary) {
      setSyncStatus(`Hoja ${sheet.folio} ${newStatus ? 'reactivada' : 'cancelada'} • ${invSummary}`);
      setTimeout(() => setSyncStatus(null), 5000);
    }
    if (onRefreshParent) onRefreshParent();
  };

  // Open Create Modal
  const handleOpenCreateModal = () => {
    setSelectedCreateClientId('');
    setCreateFolio(`SIM-${Math.floor(100000 + Math.random() * 900000)}`);
    setCreateDate(new Date().toISOString().split('T')[0]);
    setCreateClientName('');
    setCreateDestination('');
    setCreateAddress('');
    setCreateCp('');
    setCreateColonia('');
    setCreateFiscalRegimen('');
    setCreatePhone('');
    setCreateClientNo('');
    setCreateRfc('');
    setCreatePaymentForm('');
    setCreateOperator('');
    setCreatePlateNo('');
    setCreateNotes('NOTA: Al momento de la entrega de su pedido, por favor revise que este sea correcto en cuanto a cantidad y producto de acuerdo a lo solicitado. En caso de que todo esté conforme, por favor agregue la siguiente leyenda: "Recibí mi pedido completo", su nombre, firma y fecha.');
    setCreateItems([
      { quantity: 10, unit: 'LTS', description: '', containerType: '', unitPrice: 0, total: 0 }
    ]);
    setCreateIncludeIva(false);
    setCreatePriceTier('menudeo');
    setCreateDiscountPercent(0);
    setCreateDeductInventory(true);
    setShowCreateModal(true);
  };

  const handleChangeCreatePriceTier = (newTier: PriceTier) => {
    setCreatePriceTier(newTier);
    setCreateItems(prev => applyTierToItems(prev, newTier));
  };

  const handleSelectCreateCatalogProduct = (index: number, materialId: string) => {
    if (!materialId) return;
    const mat = sortedCatalogMaterials.find(m => m.id === materialId);
    if (!mat) return;
    const updated = [...createItems];
    const current = { ...updated[index] };
    const unitPrice = getMaterialPriceByTier(mat, createPriceTier);
    current.materialId = mat.id;
    current.description = mat.name;
    current.unit = mapMaterialUnitToTransferUnit(mat.unit);
    current.unitPrice = unitPrice;
    current.total = roundCurrency(Number(current.quantity || 0) * unitPrice);
    updated[index] = current;
    setCreateItems(updated);
  };

  // Create Items Handlers
  const handleAddCreateItem = () => {
    setCreateItems([...createItems, { quantity: 1, unit: 'LTS', description: '', containerType: '', unitPrice: 0, total: 0 }]);
  };

  const handleUpdateCreateItem = (index: number, field: keyof TransferSheetItem, value: any) => {
    const updated = [...createItems];
    const current = { ...updated[index] };
    if (field === 'quantity') {
      current.quantity = Number(value) || 0;
    } else if (field === 'unitPrice') {
      current.unitPrice = Number(value) || 0;
    } else if (field === 'unit') {
      current.unit = value;
    } else if (field === 'description') {
      current.description = value;
      const matched = findMaterialByDescription(value);
      current.materialId = matched?.id;
    } else if (field === 'containerType') {
      current.containerType = value;
    }
    current.total = roundCurrency(Number(current.quantity || 0) * Number(current.unitPrice || 0));
    updated[index] = current;
    setCreateItems(updated);
  };

  const handleRemoveCreateItem = (index: number) => {
    if (createItems.length <= 1) return;
    setCreateItems(createItems.filter((_, idx) => idx !== index));
  };

  // Save Created Sheet
  const handleSaveCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createClientName.trim() || !createFolio.trim()) {
      alert('Por favor ingrese el cliente y folio.');
      return;
    }

    if (createItems.some(i => !i.description.trim() || i.quantity <= 0)) {
      alert('Asegúrese de ingresar descripción y cantidad para cada producto.');
      return;
    }

    const rawSanitizedCreateItems = createItems.map(it => ({
      ...it,
      description: it.description.trim(),
      containerType: (it.containerType || '').trim(),
      quantity: Number(it.quantity || 0),
      unitPrice: Number(it.unitPrice || 0),
      total: roundCurrency(Number(it.quantity || 0) * Number(it.unitPrice || 0))
    }));
    const sanitizedCreateItems = annotateTransferSheetItems(
      rawSanitizedCreateItems,
      catalogMaterials,
      createDeductInventory
    );

    const rawSubtotal = sanitizedCreateItems.reduce((acc, it) => acc + (Number(it.total) || 0), 0);
    const calc = computeTotalsWithDiscount(rawSubtotal, createDiscountPercent, createIncludeIva);
    const newSheet: TransferSheet = {
      id: `ts-${Date.now()}`,
      folio: createFolio,
      date: createDate,
      expeditedIn: createExpeditedIn,
      elaboratedBy: createElaboratedBy,
      clientName: createClientName,
      destination: createDestination,
      address: createAddress,
      cp: createCp,
      colonia: createColonia,
      fiscalRegimen: createFiscalRegimen,
      phone: createPhone,
      clientNo: createClientNo,
      rfc: createRfc.trim().toUpperCase(),
      curp: '',
      paymentForm: createPaymentForm,
      operator: createOperator,
      plateNo: createPlateNo,
      items: sanitizedCreateItems,
      priceTier: createPriceTier,
      subtotal: calc.subtotal,
      discountPercent: calc.discountPercent,
      discountAmount: calc.discountAmount,
      tax: calc.tax,
      total: calc.total,
      notes: createNotes,
      createdAt: new Date().toISOString(),
      active: true,
      inventoryDeducted: createDeductInventory && sanitizedCreateItems.some(it => it.inventoryDeducted === true)
    };

    const updated = [newSheet, ...sheets];
    MockDatabase.saveTransferSheets(updated);
    setSheets(updated);

    let invSummary = '';
    if (createDeductInventory) {
      const invRes = await syncDocumentInventoryChanges({
        docType: 'hoja_traslado',
        docFolio: createFolio,
        clientName: createClientName,
        userName: currentUser.name,
        reason: 'creacion',
        oldItems: [],
        newItems: transferSheetItemsToInventoryLines(sanitizedCreateItems)
      });
      setCatalogMaterials(invRes.updatedMaterials.filter(m => m.active !== false));
      invSummary = invRes.summaryText;
    }

    MockDatabase.addAuditLog(
      currentUser.name,
      `Creó Hoja de Traslado ${createFolio}`,
      'Traslado de Productos',
      `Cliente: ${createClientName}, Destino: ${createDestination}, Tarifa: ${getPriceTierLabel(createPriceTier)}${calc.discountPercent ? `, Desc. Distinguido: ${calc.discountPercent}% (-$${calc.discountAmount.toFixed(2)})` : ''}, IVA: $${calc.tax.toFixed(2)}, Total: $${calc.total.toFixed(2)}${invSummary ? ` • ${invSummary}` : ''}`
    );

    try {
      await saveTransferSheetToSupabase(newSheet);
      recordSaveTelemetry({
        table: 'transfer_sheets',
        folio: createFolio,
        action: 'Nueva Hoja de Traslado',
        countBefore: sheets.length,
        countAfter: updated.length,
        status: 'success',
        payloadSummary: `Cliente: ${createClientName} • Chofer: ${createOperator} • Total: $${Number(calc.total || 0).toFixed(2)}`,
        source: 'cloud_sync'
      });
    } catch (err) {
      console.error('Error guardando hoja de traslado en Supabase:', err);
    }

    if (invSummary) {
      setSyncStatus(`Hoja ${createFolio} guardada • ${invSummary}`);
      setTimeout(() => setSyncStatus(null), 5000);
    }

    setShowCreateModal(false);
    setSelectedSheet(newSheet);
    setShowViewModal(true);
    if (onRefreshParent) onRefreshParent();
  };

  // Export Table
  const handleExportExcel = () => {
    const dataToExport = filteredSheets.map(s => ({
      'Folio': s.folio,
      'Fecha': s.date,
      'Cliente': s.clientName,
      'Destino': s.destination,
      'Operador / Chofer': s.operator || '',
      'Placas': s.plateNo || '',
      'RFC': s.rfc || '',
      'Productos Trasladados': s.items.map(i => `${i.quantity} ${i.unit} ${i.description}${i.containerType ? ` [${i.containerType}]` : ''}`).join('; '),
      'Importe Total ($ MXN)': s.total,
      'Estatus': s.active !== false ? 'Activa' : 'Cancelada'
    }));
    exportToExcel(dataToExport, 'Hojas_de_Traslado_Miauloo');
  };

  const handleExportPDF = () => {
    const headers = ['Folio', 'Fecha', 'Cliente', 'Destino', 'Operador', 'Placas', 'Total ($ MXN)', 'Estatus'];
    const rows = filteredSheets.map(s => [
      s.folio,
      s.date,
      s.clientName,
      s.destination,
      s.operator || 'N/A',
      s.plateNo || 'N/A',
      `$${Number(s.total || 0).toFixed(2)}`,
      s.active !== false ? 'ACTIVA' : 'CANCELADA'
    ]);
    exportToPDF('Listado Oficial de Hojas de Traslado de Productos - Miauloo', headers, rows);
  };

  const handlePrintList = () => {
    const headers = ['Folio', 'Fecha', 'Cliente', 'Destino', 'Operador', 'Placas', 'Total ($ MXN)', 'Estatus'];
    const rows = filteredSheets.map(s => [
      s.folio,
      s.date,
      s.clientName,
      s.destination,
      s.operator || 'N/A',
      s.plateNo || 'N/A',
      `$${Number(s.total || 0).toFixed(2)}`,
      s.active !== false ? 'ACTIVA' : 'CANCELADA'
    ]);
    printTableReport('Listado Oficial de Hojas de Traslado de Productos - Miauloo', headers, rows, 'Listado_Hojas_Traslado_Miauloo');
  };

  return (
    <div className="space-y-6">
      {/* Header and Control Bar */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-black text-slate-900 tracking-tight">
                  Control de Hojas de Traslado de Productos
                </h2>
                <span className="bg-blue-100 text-blue-800 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">
                  Logística y Distribución
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Emisión, visualización, modificación y control de hojas de traslado con asignación de chofer y placas.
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
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isSyncing ? 'animate-spin text-blue-600' : ''}`} />
            {isSyncing ? 'Sincronizando...' : 'Recargar'}
          </button>

          <button
            onClick={handleExportExcel}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 rounded-xl text-xs font-bold flex items-center transition-all shadow-xs cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 mr-1.5" /> Excel
          </button>

          <button
            onClick={handleExportPDF}
            className="bg-red-600 hover:bg-red-700 text-white px-3 py-2 rounded-xl text-xs font-bold flex items-center transition-all shadow-xs cursor-pointer"
            title="Descargar listado en PDF"
          >
            <FileText className="w-3.5 h-3.5 mr-1.5" /> PDF
          </button>

          <button
            onClick={handlePrintList}
            className="bg-slate-800 hover:bg-slate-900 text-white px-3 py-2 rounded-xl text-xs font-bold flex items-center transition-all shadow-xs cursor-pointer"
            title="Imprimir listado directamente en impresora"
          >
            <Printer className="w-3.5 h-3.5 mr-1.5" /> Imprimir
          </button>

          <button
            onClick={handleOpenCreateModal}
            className="bg-[#0B2545] hover:bg-[#133966] text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center transition-all shadow-sm cursor-pointer ml-auto lg:ml-0"
          >
            <Plus className="w-4 h-4 mr-1.5" /> Nueva Hoja de Traslado
          </button>
        </div>
      </div>

      {/* Metrics Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Hojas de Traslado Totales</p>
          <p className="text-2xl font-black text-slate-900 mt-1">{sheets.length}</p>
          <p className="text-[10px] text-slate-400 mt-0.5">Expedidas en sistema</p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Hojas Activas / En Ruta</p>
          <p className="text-2xl font-black text-emerald-600 mt-1">
            {sheets.filter(s => s.active !== false).length}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5">Vigentes con operadores</p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Hojas Canceladas / Bajas</p>
          <p className="text-2xl font-black text-slate-400 mt-1">
            {sheets.filter(s => s.active === false).length}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5">Archivadas o anuladas</p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Valor Trasladado Filtrado</p>
          <p className="text-2xl font-black text-[#0B2545] mt-1">
            ${totalAmountFiltered.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5">Total mercancía en hojas visibles</p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col md:flex-row gap-3 items-center justify-between">
        <div className="relative w-full md:w-96">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Buscar por folio, cliente, destino, chofer, placas..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
          />
        </div>

        <div className="flex items-center gap-2.5 w-full md:w-auto">
          <div className="flex items-center gap-1.5 text-xs text-slate-600">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <span>Estatus:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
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
              className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                <th className="p-3.5 w-28">Folio</th>
                <th className="p-3.5 w-28">Fecha</th>
                <th className="p-3.5">Cliente y Destino</th>
                <th className="p-3.5">Operador / Placas</th>
                <th className="p-3.5">Productos / Mercancía</th>
                <th className="p-3.5 text-right w-28">Total ($ MXN)</th>
                <th className="p-3.5 text-center w-24">Estatus</th>
                <th className="p-3.5 text-right w-44">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSheets.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400 italic">
                    No se encontraron hojas de traslado con los filtros indicados.
                  </td>
                </tr>
              ) : (
                filteredSheets.map(sheet => {
                  const isActive = sheet.active !== false;
                  const assignedRoute = findRouteForSource(deliveryRoutes, 'transfer_sheet', sheet.id, sheet.folio);
                  const routeChip = assignedRoute ? getRouteStatusChip(assignedRoute.status) : null;
                  return (
                    <tr 
                      key={sheet.id} 
                      className={`hover:bg-blue-50/40 transition-colors ${!isActive ? 'opacity-60 bg-slate-50/50' : ''}`}
                    >
                      <td className="p-3.5 font-bold font-mono text-[#0B2545]">
                        <span className="bg-blue-50 text-[#0B2545] px-2 py-0.5 rounded border border-blue-200">
                          {sheet.folio}
                        </span>
                      </td>
                      <td className="p-3.5 text-slate-600 font-medium">
                        {sheet.date}
                      </td>
                      <td className="p-3.5">
                        <div className="font-bold text-slate-900 uppercase">{sheet.clientName}</div>
                        <div className="text-[10px] text-slate-500 flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-slate-400" />
                          <span>Destino: {sheet.destination}</span>
                        </div>
                      </td>
                      <td className="p-3.5 text-slate-600">
                        {assignedRoute ? (
                          <button
                            onClick={() => handleOpenAssignDriver(sheet)}
                            className="inline-flex flex-col items-start gap-0.5 px-2.5 py-1 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-900 transition-colors cursor-pointer max-w-[180px]"
                            title="Enviado a Reparto • Clic para cambiar chofer o actualizar envío"
                          >
                            <span className="text-[10px] font-extrabold flex items-center gap-1 truncate max-w-full">
                              <Truck className="w-3 h-3 text-sky-600 shrink-0" />
                              <span className="truncate">{assignedRoute.driverName || sheet.operator || 'Sin chofer'}</span>
                            </span>
                            {routeChip && (
                              <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded-full border ${routeChip.className}`}>
                                En Reparto: {routeChip.label}
                              </span>
                            )}
                          </button>
                        ) : (
                          <div className="space-y-1">
                            {sheet.operator && (
                              <div className="font-medium text-slate-800 text-[11px]">{sheet.operator}</div>
                            )}
                            <button
                              onClick={() => handleOpenAssignDriver(sheet)}
                              disabled={!isActive}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-[10px] font-bold shadow-xs transition-colors cursor-pointer"
                              title="Asignar chofer y enviar al módulo de Reparto"
                            >
                              <Truck className="w-3 h-3" />
                              <span>Asignar Chofer</span>
                            </button>
                          </div>
                        )}
                        {sheet.plateNo && (
                          <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                            Placas: {sheet.plateNo}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5 text-slate-700">
                        <span className="font-semibold text-slate-800">
                          {sheet.items.length} {sheet.items.length === 1 ? 'partida' : 'partidas'}
                        </span>
                        <div className="text-[10px] text-slate-500 truncate max-w-xs">
                          {sheet.items.map(it => `${it.quantity} ${it.unit} ${it.description}`).join(', ')}
                        </div>
                      </td>
                      <td className="p-3.5 text-right font-black text-slate-950 text-sm">
                        <div>
                          ${sheet.total.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                        {(sheet.priceTier || Number(sheet.discountPercent || 0) > 0) && (
                          <div className="flex flex-wrap justify-end gap-1 mt-1">
                            {sheet.priceTier && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200">
                                {getPriceTierLabel(sheet.priceTier).replace('Precio ', '')}
                              </span>
                            )}
                            {Number(sheet.discountPercent || 0) > 0 && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300">
                                -{sheet.discountPercent}% Dist.
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5 text-center">
                        <button
                          onClick={() => handleToggleActiveStatus(sheet)}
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
                      <td className="p-3.5 text-right">
                        <div className="flex items-center justify-end space-x-1.5">
                          {/* IMPRIMIR DIRECTO */}
                          <button
                            onClick={() => printTransferSheetReceipt(sheet)}
                            className="p-1.5 text-blue-700 hover:text-blue-900 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
                            title="Imprimir Hoja de Traslado Directo"
                          >
                            <Printer className="w-4 h-4" />
                          </button>

                          {/* DESCARGAR PDF */}
                          <button
                            onClick={() => exportTransferSheetToPDF(sheet)}
                            className="p-1.5 text-red-600 hover:text-red-800 hover:bg-red-100 rounded-lg transition-colors cursor-pointer"
                            title="Descargar Hoja de Traslado en PDF"
                          >
                            <FileText className="w-4 h-4" />
                          </button>

                          {/* VER / IMPRIMIR OFICIAL */}
                          <button
                            onClick={() => {
                              setSelectedSheet(sheet);
                              setShowViewModal(true);
                            }}
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                            title="Ver e Imprimir Formato Oficial Miauloo"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {/* EDITAR / MODIFICAR */}
                          <button
                            onClick={() => handleOpenEditModal(sheet)}
                            className="p-1.5 text-amber-600 hover:text-amber-800 hover:bg-amber-100 rounded-lg transition-colors cursor-pointer"
                            title="Editar y Modificar Hoja de Traslado"
                          >
                            <Edit className="w-4 h-4" />
                          </button>

                          {/* BORRAR */}
                          <button
                            onClick={() => handleOpenDeleteModal(sheet)}
                            className="p-1.5 text-red-600 hover:text-red-800 hover:bg-red-100 rounded-lg transition-colors cursor-pointer"
                            title="Borrar Hoja de Traslado"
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
      {/* MODAL: VER / IMPRIMIR HOJA DE TRASLADO OFICIAL (PLANTILLA MIAULOO) */}
      {/* ========================================================================= */}
      {showViewModal && selectedSheet && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto border border-slate-300">
            
            {/* Modal Header */}
            <div className="bg-slate-900 text-white p-4 flex justify-between items-center print:hidden shrink-0">
              <span className="font-bold text-sm flex items-center">
                <Truck className="w-4 h-4 mr-2 text-blue-400" />
                Vista Previa Oficial: Hoja de Traslado {selectedSheet.folio}
              </span>
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => handleOpenAssignDriver(selectedSheet)}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center transition-all shadow-xs cursor-pointer"
                  title="Asignar chofer y enviar esta hoja de traslado al módulo de Reparto"
                >
                  <Truck className="w-3.5 h-3.5 mr-1.5" />
                  {findRouteForSource(deliveryRoutes, 'transfer_sheet', selectedSheet.id, selectedSheet.folio)
                    ? 'Cambiar Chofer'
                    : 'Asignar Chofer'}
                </button>
                <button
                  onClick={() => handleOpenEditModal(selectedSheet)}
                  className="bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center transition-all shadow-xs cursor-pointer"
                >
                  <Edit className="w-3.5 h-3.5 mr-1.5" /> Editar
                </button>
                <button
                  onClick={() => exportTransferSheetToPDF(selectedSheet)}
                  className="bg-red-600 hover:bg-red-700 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center transition-all shadow-xs cursor-pointer"
                  title="Descargar Hoja de Traslado en PDF Oficial"
                >
                  <Download className="w-3.5 h-3.5 mr-1.5" /> Descargar PDF
                </button>
                <button
                  onClick={() => printTransferSheetReceipt(selectedSheet)}
                  className="bg-[#0B2545] hover:bg-[#133966] text-white px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center transition-all shadow-xs cursor-pointer"
                  title="Mandar a imprimir directamente a la impresora"
                >
                  <Printer className="w-4 h-4 mr-1.5" /> Imprimir
                </button>
                <button
                  onClick={() => setShowViewModal(false)}
                  className="text-slate-400 hover:text-white p-1 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Official Transfer Sheet Layout */}
            <div id="printable-transfer-sheet" className="p-6 sm:p-8 text-slate-900 bg-white font-sans text-xs space-y-4 overflow-y-auto flex-1">
              <div className="bg-[#0B2545] text-white font-extrabold text-center py-2 text-base uppercase tracking-widest rounded-t border border-[#0B2545]">
                HOJA DE TRASLADO DE PRODUCTOS
              </div>

              <div className="grid grid-cols-12 border border-[#0B2545] text-[11px]">
                <div className="col-span-4 p-3 border-r border-[#0B2545] flex flex-col items-center justify-center text-center bg-slate-50/50">
                  <img 
                    src={MIAULOO_LOGO} 
                    alt="Miauloo" 
                    className="h-12 w-auto object-contain mb-1.5" 
                    referrerPolicy="no-referrer"
                  />
                  <span className="font-bold text-[9px] uppercase leading-tight text-[#0B2545]">
                    SOLUCIONES INTEGRALES DE ABASTO, LIMPIEZA Y RECOLECCION
                  </span>
                </div>

                <div className="col-span-8 grid grid-cols-2 divide-x divide-y divide-[#0B2545] text-[10px]">
                  <div className="p-1.5">
                    <span className="font-bold">RFC:</span> {MIAULOO_RFC}
                  </div>
                  <div className="p-1.5">
                    <span className="font-bold">E-MAIL:</span> {MIAULOO_EMAIL}
                  </div>
                  <div className="p-1.5 col-span-2">
                    <span className="font-bold">MOVIL:</span> {MIAULOO_PHONE}
                  </div>
                  <div className="p-1.5 col-span-2">
                    <span className="font-bold">Expedido en:</span> {MIAULOO_ADDRESS}
                  </div>
                  <div className="p-1.5">
                    <span className="font-bold">Fecha:</span> {selectedSheet.date}
                  </div>
                  <div className="p-1.5 font-bold text-blue-900 bg-blue-50/50">
                    Folio: {selectedSheet.folio}
                  </div>
                  <div className="p-1.5">
                    <span className="font-bold">Lugar de expedición:</span> {selectedSheet.expeditedIn || 'San Juan del Rio, Qro.'}
                  </div>
                  <div className="p-1.5">
                    <span className="font-bold">Elaborado por:</span> {selectedSheet.elaboratedBy || 'Areli Antonia Mireles Cruz'}
                  </div>
                </div>
              </div>

              <div className="border border-[#0B2545] p-2 text-[10px] space-y-1">
                <div className="grid grid-cols-2 gap-2">
                  <div><span className="font-bold">Cliente:</span> <span className="uppercase font-semibold">{selectedSheet.clientName}</span></div>
                  <div><span className="font-bold">Destino:</span> <span className="uppercase">{selectedSheet.destination}</span></div>
                </div>
                <div className="grid grid-cols-3 gap-2 border-t border-slate-200 pt-1">
                  <div><span className="font-bold">Dirección:</span> {selectedSheet.address}</div>
                  <div><span className="font-bold">C.P.:</span> {selectedSheet.cp}</div>
                  <div><span className="font-bold">Colonia:</span> {selectedSheet.colonia}</div>
                </div>
                <div className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-1">
                  <div><span className="font-bold">Régimen fiscal:</span> {selectedSheet.fiscalRegimen}</div>
                  <div><span className="font-bold">Tel:</span> {selectedSheet.phone}</div>
                </div>
                <div className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-1">
                  <div><span className="font-bold">No. De Cliente:</span> {selectedSheet.clientNo}</div>
                  <div><span className="font-bold">R.F.C.:</span> {selectedSheet.rfc}</div>
                </div>
                <div className="border-t border-slate-200 pt-1">
                  <span className="font-bold">FORMA DE PAGO:</span> {selectedSheet.paymentForm}
                </div>
                <div className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-1 bg-slate-50 p-1">
                  <div><span className="font-bold">Operador:</span> {selectedSheet.operator}</div>
                  <div><span className="font-bold">No. De Placas:</span> {selectedSheet.plateNo}</div>
                </div>
              </div>

              <div className="border border-[#0B2545] overflow-hidden">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-[#0B2545] text-white font-bold uppercase text-[10px]">
                      <th className="p-2 border-r border-[#0B2545] text-center w-14">Cantidad</th>
                      <th className="p-2 border-r border-[#0B2545] text-center w-14">Unidad</th>
                      <th className="p-2 border-r border-[#0B2545]">Descripción</th>
                      <th className="p-2 border-r border-[#0B2545] text-center w-28">Tipo de Envase</th>
                      <th className="p-2 border-r border-[#0B2545] text-right w-20">P/U</th>
                      <th className="p-2 text-right w-24">Importe</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-300">
                    {selectedSheet.items.map((it, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="p-2 text-center border-r font-medium">{it.quantity}</td>
                        <td className="p-2 text-center border-r font-medium uppercase">{it.unit}</td>
                        <td className="p-2 border-r font-semibold uppercase">{it.description}</td>
                        <td className="p-2 text-center border-r font-medium text-slate-700">{it.containerType || '—'}</td>
                        <td className="p-2 text-right border-r">${Number(it.unitPrice || 0).toFixed(2)}</td>
                        <td className="p-2 text-right font-bold">${Number(it.total || 0).toFixed(2)}</td>
                      </tr>
                    ))}
                    {Array.from({ length: Math.max(0, 4 - selectedSheet.items.length) }).map((_, i) => (
                      <tr key={`empty-${i}`}>
                        <td className="p-2 border-r">&nbsp;</td>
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

              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                <div>
                  {selectedSheet.priceTier && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-50 text-[#0B2545] border border-blue-200 text-[10px] font-bold">
                      <Tag className="w-3 h-3" /> Tarifa aplicada: {getPriceTierLabel(selectedSheet.priceTier)}
                    </span>
                  )}
                </div>
                <div className="w-72 border border-[#0B2545] divide-y divide-[#0B2545] text-[11px] ml-auto">
                  <div className="p-1.5 flex justify-between font-bold">
                    <span>SUBTOTAL:</span>
                    <span>${Number(selectedSheet.subtotal || 0).toFixed(2)}</span>
                  </div>
                  {Number(selectedSheet.discountPercent || 0) > 0 && (
                    <div className="p-1.5 flex justify-between font-bold text-amber-800 bg-amber-50">
                      <span>DESC. DISTINGUIDO ({selectedSheet.discountPercent}%):</span>
                      <span>-${Number(selectedSheet.discountAmount || 0).toFixed(2)}</span>
                    </div>
                  )}
                  <div className="p-1.5 flex justify-between">
                    <span>{Number(selectedSheet.tax || 0) > 0 ? 'I.V.A (16%):' : 'I.V.A (0%):'}</span>
                    <span className={Number(selectedSheet.tax || 0) > 0 ? 'font-semibold text-[#0B2545]' : ''}>
                      ${Number(selectedSheet.tax || 0).toFixed(2)}
                    </span>
                  </div>
                  <div className="p-1.5 flex justify-between font-black text-sm bg-slate-100 text-[#0B2545]">
                    <span>TOTAL:</span>
                    <span>${Number(selectedSheet.total || 0).toFixed(2)}</span>
                  </div>
                </div>
              </div>

              <div className="border border-[#0B2545] p-3 space-y-3 bg-slate-50/50">
                <p className="text-[9px] text-justify leading-tight font-medium text-slate-800">
                  <span className="font-bold text-red-700">NOTA:</span> Al momento de la entrega de su pedido, por favor revise que este sea correcto en cuanto a cantidad y producto de acuerdo a lo solicitado. En caso de que todo esté conforme, por favor agregue la siguiente leyenda: <span className="font-bold">“Recibí mi pedido completo”</span>, su nombre, firma y fecha.
                </p>
                {selectedSheet.notes && (
                  <div className="text-[9px] border-t pt-1">
                    <span className="font-bold">Observaciones:</span> {selectedSheet.notes}
                  </div>
                )}
                
                <div className="pt-8 flex justify-center">
                  <div className="w-64 border-t-2 border-slate-900 text-center text-[10px] pt-1">
                    <p className="font-bold uppercase">{selectedSheet.clientName}</p>
                    <p className="text-[9px] text-slate-500">Acepto de Conformidad (Firma)</p>
                  </div>
                </div>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: EDITAR / MODIFICAR HOJA DE TRASLADO */}
      {/* ========================================================================= */}
      {showEditModal && editingSheet && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto border border-slate-300">
            
            <div className="bg-[#0B2545] text-white p-4 flex justify-between items-center shrink-0">
              <div className="flex items-center space-x-2">
                <Edit className="w-5 h-5 text-blue-300" />
                <h3 className="font-bold text-base">
                  Modificar Hoja de Traslado {editingSheet.folio}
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
                
                {/* Section 1: Generales */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                  <h4 className="font-bold text-slate-800 uppercase text-[11px]">
                    1. Datos de Expedición y Control
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Folio *</label>
                      <input
                        type="text"
                        value={editingSheet.folio}
                        onChange={(e) => handleUpdateEditingField('folio', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 font-mono font-bold text-slate-900 focus:ring-2 focus:ring-blue-500"
                        required
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Fecha *</label>
                      <input
                        type="date"
                        value={editingSheet.date}
                        onChange={(e) => handleUpdateEditingField('date', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                        required
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Lugar de Expedición</label>
                      <input
                        type="text"
                        value={editingSheet.expeditedIn || ''}
                        onChange={(e) => handleUpdateEditingField('expeditedIn', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Estatus</label>
                      <select
                        value={editingSheet.active !== false ? 'active' : 'inactive'}
                        onChange={(e) => handleUpdateEditingField('active', e.target.value === 'active')}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 font-semibold text-slate-900 focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="active">Activa (Vigente)</option>
                        <option value="inactive">Cancelada / Inactiva</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Elaborado por</label>
                      <input
                        type="text"
                        value={editingSheet.elaboratedBy || ''}
                        onChange={(e) => handleUpdateEditingField('elaboratedBy', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Forma de Pago</label>
                      <select
                        value={SAT_PAYMENT_FORMS.includes(editingSheet.paymentForm || '') ? (editingSheet.paymentForm || '') : (editingSheet.paymentForm ? '__custom__' : '')}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val !== '__custom__') handleUpdateEditingField('paymentForm', val);
                        }}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">-- Seleccionar Forma de Pago --</option>
                        {SAT_PAYMENT_FORMS.map(form => (
                          <option key={form} value={form}>{form}</option>
                        ))}
                        {editingSheet.paymentForm && !SAT_PAYMENT_FORMS.includes(editingSheet.paymentForm) && (
                          <option value="__custom__">{editingSheet.paymentForm}</option>
                        )}
                      </select>
                      <input
                        type="text"
                        placeholder="O escribe una forma de pago personalizada..."
                        value={editingSheet.paymentForm || ''}
                        onChange={(e) => handleUpdateEditingField('paymentForm', e.target.value)}
                        className="w-full mt-1.5 bg-white border border-slate-200 rounded-lg p-1.5 text-[11px] text-slate-700 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Section 2: Cliente y Destino */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <h4 className="font-bold text-slate-800 uppercase text-[11px]">
                      2. Datos del Cliente y Destino
                    </h4>
                    <span className="text-[10px] text-blue-700 font-semibold">
                      RFC Emisor MIAULOO fijo: {MIAULOO_RFC}
                    </span>
                  </div>

                  <div className="bg-blue-50/70 border border-blue-200 rounded-lg p-2.5">
                    <label className="block font-bold text-blue-900 mb-1">
                      Seleccionar Cliente Registrado (Autocompletar datos)
                    </label>
                    <select
                      value={selectedEditClientId}
                      onChange={(e) => handleSelectEditClient(e.target.value)}
                      className="w-full bg-white border border-blue-300 rounded-lg p-2 text-slate-900 font-semibold focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">-- Elegir cliente del catálogo (o editar manualmente abajo) --</option>
                      {sortedClients.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.name}{c.rfc ? ` — RFC: ${c.rfc}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Cliente / Destinatario *</label>
                      <input
                        type="text"
                        value={editingSheet.clientName}
                        onChange={(e) => handleUpdateEditingField('clientName', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 uppercase font-semibold text-slate-900 focus:ring-2 focus:ring-blue-500"
                        required
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Destino *</label>
                      <input
                        type="text"
                        value={editingSheet.destination}
                        onChange={(e) => handleUpdateEditingField('destination', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 uppercase font-semibold text-slate-900 focus:ring-2 focus:ring-blue-500"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Dirección de Entrega</label>
                      <input
                        type="text"
                        value={editingSheet.address || ''}
                        onChange={(e) => handleUpdateEditingField('address', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Colonia</label>
                      <input
                        type="text"
                        value={editingSheet.colonia || ''}
                        onChange={(e) => handleUpdateEditingField('colonia', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">C.P.</label>
                      <input
                        type="text"
                        value={editingSheet.cp || ''}
                        onChange={(e) => handleUpdateEditingField('cp', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">RFC del Cliente</label>
                      <input
                        type="text"
                        placeholder="Ej. XAXX010101000"
                        value={editingSheet.rfc || ''}
                        onChange={(e) => handleUpdateEditingField('rfc', e.target.value.toUpperCase())}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 uppercase text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Teléfono del Cliente</label>
                      <input
                        type="text"
                        value={editingSheet.phone || ''}
                        onChange={(e) => handleUpdateEditingField('phone', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">No. de Cliente</label>
                      <input
                        type="text"
                        value={editingSheet.clientNo || ''}
                        onChange={(e) => handleUpdateEditingField('clientNo', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div className="pt-2">
                    <label className="block font-bold text-slate-700 mb-1">Régimen Fiscal del Cliente</label>
                    <select
                      value={SAT_FISCAL_REGIMES.includes(editingSheet.fiscalRegimen || '') ? (editingSheet.fiscalRegimen || '') : (editingSheet.fiscalRegimen ? '__custom__' : '')}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val !== '__custom__') handleUpdateEditingField('fiscalRegimen', val);
                      }}
                      className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">-- Sin especificar / Seleccionar Régimen Fiscal --</option>
                      {SAT_FISCAL_REGIMES.map(reg => (
                        <option key={reg} value={reg}>{reg}</option>
                      ))}
                      {editingSheet.fiscalRegimen && !SAT_FISCAL_REGIMES.includes(editingSheet.fiscalRegimen) && (
                        <option value="__custom__">{editingSheet.fiscalRegimen}</option>
                      )}
                    </select>
                    <input
                      type="text"
                      placeholder="O escribe otro régimen fiscal manualmente..."
                      value={editingSheet.fiscalRegimen || ''}
                      onChange={(e) => handleUpdateEditingField('fiscalRegimen', e.target.value)}
                      className="w-full mt-1.5 bg-white border border-slate-200 rounded-lg p-1.5 text-[11px] text-slate-700 focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                {/* Section 3: Chofer y Placas */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                  <h4 className="font-bold text-slate-800 uppercase text-[11px]">
                    3. Asignación Logística (Chofer y Unidad)
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Operador / Chofer Asignado</label>
                      <input
                        type="text"
                        placeholder="Ej. Pedro (Chofer Logistics)"
                        value={editingSheet.operator || ''}
                        onChange={(e) => handleUpdateEditingField('operator', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">No. de Placas del Vehículo</label>
                      <input
                        type="text"
                        placeholder="Ej. UK-882-J"
                        value={editingSheet.plateNo || ''}
                        onChange={(e) => handleUpdateEditingField('plateNo', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 uppercase font-mono text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Instrucciones u Observaciones</label>
                    <textarea
                      rows={2}
                      value={editingSheet.notes || ''}
                      onChange={(e) => handleUpdateEditingField('notes', e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                {/* Section 4: Partidas */}
                <div className="space-y-3">
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <h4 className="font-bold text-slate-800 uppercase text-[11px]">
                      4. Productos y Mercancía a Trasladar
                    </h4>
                    <button
                      type="button"
                      onClick={handleAddEditingItem}
                      className="bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-3 py-1 rounded-lg font-bold flex items-center cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1" /> Agregar Producto
                    </button>
                  </div>

                  {/* 4-Tier Price Selector */}
                  <div className="bg-sky-50/80 border border-sky-200 rounded-xl p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#0B2545] flex items-center gap-1.5">
                        <Tag className="w-3.5 h-3.5 text-sky-700" />
                        Lista de Precio Activa (4 niveles del catálogo):
                      </span>
                      <span className="text-[10px] text-slate-500">
                        Al cambiar la tarifa se actualizan automáticamente los productos del catálogo
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {PRICE_TIER_OPTIONS.map(tier => (
                        <button
                          key={tier.id}
                          type="button"
                          onClick={() => handleChangeEditPriceTier(tier.id)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                            editPriceTier === tier.id
                              ? 'bg-[#0B2545] text-white border-[#0B2545] shadow-xs'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-sky-100'
                          }`}
                        >
                          {tier.shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-xl overflow-x-auto">
                    <datalist id="transfer-container-types-edit">
                      {CONTAINER_TYPE_OPTIONS.map(opt => (
                        <option key={opt} value={opt} />
                      ))}
                    </datalist>
                    <table className="w-full text-left border-collapse text-xs min-w-[700px]">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                          <th className="p-2.5 text-center w-20">Cantidad</th>
                          <th className="p-2.5 text-center w-24">Unidad</th>
                          <th className="p-2.5">Descripción de Producto (Catálogo 4 precios)</th>
                          <th className="p-2.5 w-36">Tipo de Envase</th>
                          <th className="p-2.5 text-right w-24">P.U ($ MXN)</th>
                          <th className="p-2.5 text-right w-24">Importe</th>
                          <th className="p-2.5 text-center w-10"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {editingSheet.items.map((item, idx) => {
                          const matchedMat = findMaterialByDescription(item.description, item.materialId);
                          const matPrices = matchedMat ? getMaterialPrices(matchedMat) : null;
                          const matchedIsService = matchedMat ? isServiceItem(matchedMat) : false;
                          return (
                            <tr key={idx}>
                              <td className="p-2 align-top">
                                <input
                                  type="number"
                                  min="0.01"
                                  step="any"
                                  value={item.quantity}
                                  onChange={(e) => handleUpdateEditingItem(idx, 'quantity', e.target.value)}
                                  className="w-full border border-slate-300 rounded p-1.5 text-center font-bold"
                                  required
                                />
                              </td>
                              <td className="p-2 align-top">
                                <select
                                  value={item.unit}
                                  onChange={(e) => handleUpdateEditingItem(idx, 'unit', e.target.value)}
                                  className="w-full border border-slate-300 rounded p-1.5 text-center uppercase font-bold"
                                >
                                  <option value="LTS">LTS</option>
                                  <option value="KG">KG</option>
                                  <option value="PZS">PZS</option>
                                  <option value="PORRON">PORRON</option>
                                  <option value="CUB">CUB</option>
                                  <option value="TAMBOR">TAMBOR</option>
                                  <option value="SERVICIO">SERVICIO</option>
                                </select>
                              </td>
                              <td className="p-2 align-top space-y-1.5">
                                {sortedCatalogMaterials.length > 0 && (
                                  <select
                                    value={matchedMat?.id || ''}
                                    onChange={(e) => handleSelectEditCatalogProduct(idx, e.target.value)}
                                    className="w-full bg-sky-50/70 border border-sky-200 rounded p-1 text-[11px] font-semibold text-slate-800"
                                  >
                                    <option value="">-- Elegir producto del catálogo (o escribir abajo) --</option>
                                    {sortedCatalogMaterials.map(m => {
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
                                  value={item.description}
                                  onChange={(e) => handleUpdateEditingItem(idx, 'description', e.target.value)}
                                  placeholder="Ej. SOSA CAUSTICA"
                                  className="w-full border border-slate-300 rounded p-1.5 uppercase font-medium"
                                  required
                                />
                                {matPrices && matchedMat && (
                                  <div className="flex flex-wrap gap-1 text-[10px]">
                                    {!matchedIsService && (
                                      <span className={`px-1.5 py-0.5 rounded border font-bold ${
                                        Number(matchedMat.stock || 0) <= 0
                                          ? 'bg-red-50 text-red-700 border-red-200'
                                          : 'bg-slate-100 text-slate-700 border-slate-200'
                                      }`}>
                                        Almacén: {matchedMat.stock} {matchedMat.unit}
                                      </span>
                                    )}
                                    <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                      Lista: ${matPrices.lista.toFixed(2)}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200">
                                      Menudeo: ${matPrices.menudeo.toFixed(2)}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                                      Med. May: ${matPrices.medio_mayoreo.toFixed(2)}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                                      Mayoreo: ${matPrices.mayoreo.toFixed(2)}
                                    </span>
                                  </div>
                                )}
                              </td>
                              <td className="p-2 align-top">
                                <input
                                  type="text"
                                  list="transfer-container-types-edit"
                                  value={item.containerType || ''}
                                  onChange={(e) => handleUpdateEditingItem(idx, 'containerType', e.target.value)}
                                  placeholder="Ej. Bidón 20L"
                                  className="w-full border border-slate-300 rounded p-1.5 text-slate-800 font-medium"
                                />
                              </td>
                              <td className="p-2 align-top">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={item.unitPrice}
                                  onChange={(e) => handleUpdateEditingItem(idx, 'unitPrice', e.target.value)}
                                  className="w-full border border-slate-300 rounded p-1.5 text-right font-medium"
                                  required
                                />
                              </td>
                              <td className="p-2 align-top text-right font-black text-slate-900">
                                ${Number(item.total || 0).toFixed(2)}
                              </td>
                              <td className="p-2 align-top text-center">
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
                    discountAmount={Number(editingSheet.discountAmount || 0)}
                    onChange={handleChangeEditDiscount}
                  />

                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pt-2">
                    <div className="space-y-2 flex-1">
                      <label className="flex items-center gap-2.5 bg-blue-50/70 hover:bg-blue-50 border border-blue-200 rounded-xl px-3.5 py-2.5 cursor-pointer select-none transition-colors">
                        <input
                          type="checkbox"
                          checked={editIncludeIva}
                          onChange={(e) => handleToggleEditIva(e.target.checked)}
                          className="w-4 h-4 accent-[#0B2545] rounded cursor-pointer"
                        />
                        <div>
                          <span className="font-bold text-slate-900 block">Agregar IVA (16%)</span>
                          <span className="text-[10px] text-slate-500">
                            {editIncludeIva ? 'Activado: se desglosa 16% de IVA para facturación' : 'Desactivado: traslado sin IVA (0%)'}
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

                    <div className="w-full sm:w-80 bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
                      <div className="flex justify-between font-medium text-slate-600">
                        <span>Subtotal:</span>
                        <span>${Number(editingSheet.subtotal || 0).toFixed(2)}</span>
                      </div>
                      {Number(editingSheet.discountPercent || 0) > 0 && (
                        <div className="flex justify-between font-bold text-amber-700">
                          <span>Desc. Distinguido ({editingSheet.discountPercent}%):</span>
                          <span>-${Number(editingSheet.discountAmount || 0).toFixed(2)}</span>
                        </div>
                      )}
                      <div className={`flex justify-between ${editIncludeIva ? 'font-bold text-blue-800' : 'text-slate-400'}`}>
                        <span>{editIncludeIva ? 'I.V.A (16%):' : 'I.V.A (0%):'}</span>
                        <span>${Number(editingSheet.tax || 0).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between font-black text-slate-950 text-sm border-t border-slate-200 pt-1.5">
                        <span>TOTAL TRASLADO:</span>
                        <span className="text-[#0B2545]">${Number(editingSheet.total || 0).toFixed(2)} MXN</span>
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
                  className="px-6 py-2 bg-[#0B2545] hover:bg-[#133966] text-white rounded-xl font-bold shadow-sm flex items-center cursor-pointer"
                >
                  <Save className="w-4 h-4 mr-1.5" /> Guardar Cambios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: CREAR NUEVA HOJA DE TRASLADO */}
      {/* ========================================================================= */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto border border-slate-300">
            
            <div className="bg-[#0B2545] text-white p-4 flex justify-between items-center shrink-0">
              <div className="flex items-center space-x-2">
                <Plus className="w-5 h-5 text-blue-300" />
                <h3 className="font-bold text-base">
                  Registrar Nueva Hoja de Traslado de Productos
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
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Folio *</label>
                      <input
                        type="text"
                        value={createFolio}
                        onChange={(e) => setCreateFolio(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 font-mono font-bold text-slate-900 focus:ring-2 focus:ring-blue-500"
                        required
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Fecha *</label>
                      <input
                        type="date"
                        value={createDate}
                        onChange={(e) => setCreateDate(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                        required
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Lugar de Expedición</label>
                      <input
                        type="text"
                        value={createExpeditedIn}
                        onChange={(e) => setCreateExpeditedIn(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Elaborado por</label>
                      <input
                        type="text"
                        value={createElaboratedBy}
                        onChange={(e) => setCreateElaboratedBy(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  {/* Selector de Cliente Registrado */}
                  <div className="bg-blue-50/80 border border-blue-200 rounded-xl p-3 mt-2">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 mb-1.5">
                      <label className="font-bold text-blue-900">
                        Seleccionar Cliente Registrado (Autocompletar datos)
                      </label>
                      <span className="text-[10px] text-blue-700 font-semibold">
                        RFC Emisor MIAULOO fijo: {MIAULOO_RFC}
                      </span>
                    </div>
                    <select
                      value={selectedCreateClientId}
                      onChange={(e) => handleSelectCreateClient(e.target.value)}
                      className="w-full bg-white border border-blue-300 rounded-lg p-2 text-slate-900 font-semibold focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">-- Elegir cliente del catálogo (o capturar manualmente abajo) --</option>
                      {sortedClients.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.name}{c.rfc ? ` — RFC: ${c.rfc}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Cliente / Destinatario *</label>
                      <input
                        type="text"
                        placeholder="Ej. JORGE LUIS"
                        value={createClientName}
                        onChange={(e) => setCreateClientName(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 uppercase font-semibold text-slate-900 focus:ring-2 focus:ring-blue-500"
                        required
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Destino *</label>
                      <input
                        type="text"
                        placeholder="Ej. SAN JUAN DEL RIO"
                        value={createDestination}
                        onChange={(e) => setCreateDestination(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 uppercase font-semibold text-slate-900 focus:ring-2 focus:ring-blue-500"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Dirección</label>
                      <input
                        type="text"
                        placeholder="Calle y número"
                        value={createAddress}
                        onChange={(e) => setCreateAddress(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Colonia</label>
                      <input
                        type="text"
                        placeholder="Colonia o localidad"
                        value={createColonia}
                        onChange={(e) => setCreateColonia(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">C.P.</label>
                      <input
                        type="text"
                        placeholder="Ej. 76810"
                        value={createCp}
                        onChange={(e) => setCreateCp(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">RFC del Cliente</label>
                      <input
                        type="text"
                        placeholder="RFC del cliente"
                        value={createRfc}
                        onChange={(e) => setCreateRfc(e.target.value.toUpperCase())}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 uppercase font-mono text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Teléfono del Cliente</label>
                      <input
                        type="text"
                        placeholder="Teléfono de contacto"
                        value={createPhone}
                        onChange={(e) => setCreatePhone(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">No. de Cliente</label>
                      <input
                        type="text"
                        placeholder="Ej. CLI-0042"
                        value={createClientNo}
                        onChange={(e) => setCreateClientNo(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Régimen Fiscal del Cliente</label>
                      <select
                        value={SAT_FISCAL_REGIMES.includes(createFiscalRegimen) ? createFiscalRegimen : (createFiscalRegimen ? '__custom__' : '')}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val !== '__custom__') setCreateFiscalRegimen(val);
                        }}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">-- Sin especificar / Seleccionar Régimen Fiscal --</option>
                        {SAT_FISCAL_REGIMES.map(reg => (
                          <option key={reg} value={reg}>{reg}</option>
                        ))}
                        {createFiscalRegimen && !SAT_FISCAL_REGIMES.includes(createFiscalRegimen) && (
                          <option value="__custom__">{createFiscalRegimen}</option>
                        )}
                      </select>
                      <input
                        type="text"
                        placeholder="O escribe otro régimen fiscal..."
                        value={createFiscalRegimen}
                        onChange={(e) => setCreateFiscalRegimen(e.target.value)}
                        className="w-full mt-1.5 bg-white border border-slate-200 rounded-lg p-1.5 text-[11px] text-slate-700 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Forma de Pago</label>
                      <select
                        value={SAT_PAYMENT_FORMS.includes(createPaymentForm) ? createPaymentForm : (createPaymentForm ? '__custom__' : '')}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val !== '__custom__') setCreatePaymentForm(val);
                        }}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">-- Seleccionar Forma de Pago --</option>
                        {SAT_PAYMENT_FORMS.map(form => (
                          <option key={form} value={form}>{form}</option>
                        ))}
                        {createPaymentForm && !SAT_PAYMENT_FORMS.includes(createPaymentForm) && (
                          <option value="__custom__">{createPaymentForm}</option>
                        )}
                      </select>
                      <input
                        type="text"
                        placeholder="O escribe una forma de pago..."
                        value={createPaymentForm}
                        onChange={(e) => setCreatePaymentForm(e.target.value)}
                        className="w-full mt-1.5 bg-white border border-slate-200 rounded-lg p-1.5 text-[11px] text-slate-700 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Operador / Chofer</label>
                      <input
                        type="text"
                        placeholder="Nombre del operador"
                        value={createOperator}
                        onChange={(e) => setCreateOperator(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">No. de Placas</label>
                      <input
                        type="text"
                        placeholder="Ej. UK-882-J"
                        value={createPlateNo}
                        onChange={(e) => setCreatePlateNo(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg p-2 uppercase font-mono text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Items */}
                <div className="space-y-3">
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <h4 className="font-bold text-slate-800 uppercase text-[11px]">
                      Partidas / Mercancía
                    </h4>
                    <button
                      type="button"
                      onClick={handleAddCreateItem}
                      className="bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-3 py-1 rounded-lg font-bold flex items-center cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1" /> Agregar Producto
                    </button>
                  </div>

                  {/* 4-Tier Price Selector */}
                  <div className="bg-sky-50/80 border border-sky-200 rounded-xl p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#0B2545] flex items-center gap-1.5">
                        <Tag className="w-3.5 h-3.5 text-sky-700" />
                        Lista de Precio Activa (4 niveles del catálogo):
                      </span>
                      <span className="text-[10px] text-slate-500">
                        Selecciona el nivel de precio y elige productos del catálogo
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {PRICE_TIER_OPTIONS.map(tier => (
                        <button
                          key={tier.id}
                          type="button"
                          onClick={() => handleChangeCreatePriceTier(tier.id)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                            createPriceTier === tier.id
                              ? 'bg-[#0B2545] text-white border-[#0B2545] shadow-xs'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-sky-100'
                          }`}
                        >
                          {tier.shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-xl overflow-x-auto">
                    <datalist id="transfer-container-types-create">
                      {CONTAINER_TYPE_OPTIONS.map(opt => (
                        <option key={opt} value={opt} />
                      ))}
                    </datalist>
                    <table className="w-full text-left border-collapse text-xs min-w-[700px]">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                          <th className="p-2.5 text-center w-20">Cantidad</th>
                          <th className="p-2.5 text-center w-24">Unidad</th>
                          <th className="p-2.5">Descripción (Catálogo 4 precios)</th>
                          <th className="p-2.5 w-36">Tipo de Envase</th>
                          <th className="p-2.5 text-right w-24">P.U ($ MXN)</th>
                          <th className="p-2.5 text-right w-24">Importe</th>
                          <th className="p-2.5 text-center w-10"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {createItems.map((item, idx) => {
                          const matchedMat = findMaterialByDescription(item.description, item.materialId);
                          const matPrices = matchedMat ? getMaterialPrices(matchedMat) : null;
                          const matchedIsService = matchedMat ? isServiceItem(matchedMat) : false;
                          const exceedsStock = Boolean(
                            createDeductInventory &&
                            matchedMat &&
                            !matchedIsService &&
                            Number(item.quantity || 0) > Number(matchedMat.stock || 0)
                          );
                          return (
                            <tr key={idx}>
                              <td className="p-2 align-top">
                                <input
                                  type="number"
                                  min="0.01"
                                  step="any"
                                  value={item.quantity}
                                  onChange={(e) => handleUpdateCreateItem(idx, 'quantity', e.target.value)}
                                  className="w-full border border-slate-300 rounded p-1.5 text-center font-bold"
                                  required
                                />
                              </td>
                              <td className="p-2 align-top">
                                <select
                                  value={item.unit}
                                  onChange={(e) => handleUpdateCreateItem(idx, 'unit', e.target.value)}
                                  className="w-full border border-slate-300 rounded p-1.5 text-center uppercase font-bold"
                                >
                                  <option value="LTS">LTS</option>
                                  <option value="KG">KG</option>
                                  <option value="PZS">PZS</option>
                                  <option value="PORRON">PORRON</option>
                                  <option value="CUB">CUB</option>
                                  <option value="TAMBOR">TAMBOR</option>
                                  <option value="SERVICIO">SERVICIO</option>
                                </select>
                              </td>
                              <td className="p-2 align-top space-y-1.5">
                                {sortedCatalogMaterials.length > 0 && (
                                  <select
                                    value={matchedMat?.id || ''}
                                    onChange={(e) => handleSelectCreateCatalogProduct(idx, e.target.value)}
                                    className="w-full bg-sky-50/70 border border-sky-200 rounded p-1 text-[11px] font-semibold text-slate-800"
                                  >
                                    <option value="">-- Elegir producto del catálogo (o escribir abajo) --</option>
                                    {sortedCatalogMaterials.map(m => {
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
                                  value={item.description}
                                  onChange={(e) => handleUpdateCreateItem(idx, 'description', e.target.value)}
                                  placeholder="Ej. SOSA CAUSTICA"
                                  className="w-full border border-slate-300 rounded p-1.5 uppercase font-medium"
                                  required
                                />
                                {matPrices && matchedMat && (
                                  <div className="flex flex-wrap gap-1 text-[10px]">
                                    {!matchedIsService && (
                                      <span className={`px-1.5 py-0.5 rounded border font-bold ${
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
                                    <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                      Lista: ${matPrices.lista.toFixed(2)}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200">
                                      Menudeo: ${matPrices.menudeo.toFixed(2)}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                                      Med. May: ${matPrices.medio_mayoreo.toFixed(2)}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                                      Mayoreo: ${matPrices.mayoreo.toFixed(2)}
                                    </span>
                                  </div>
                                )}
                              </td>
                              <td className="p-2 align-top">
                                <input
                                  type="text"
                                  list="transfer-container-types-create"
                                  value={item.containerType || ''}
                                  onChange={(e) => handleUpdateCreateItem(idx, 'containerType', e.target.value)}
                                  placeholder="Ej. Porrón 10L"
                                  className="w-full border border-slate-300 rounded p-1.5 text-slate-800 font-medium"
                                />
                              </td>
                              <td className="p-2 align-top">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={item.unitPrice}
                                  onChange={(e) => handleUpdateCreateItem(idx, 'unitPrice', e.target.value)}
                                  className="w-full border border-slate-300 rounded p-1.5 text-right font-medium"
                                  required
                                />
                              </td>
                              <td className="p-2 align-top text-right font-black text-slate-900">
                                ${Number(item.total || 0).toFixed(2)}
                              </td>
                              <td className="p-2 align-top text-center">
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
                    const rawSubtotal = createItems.reduce((acc, it) => acc + (Number(it.total) || 0), 0);
                    const calc = computeTotalsWithDiscount(rawSubtotal, createDiscountPercent, createIncludeIva);
                    return (
                      <div className="space-y-3 pt-1">
                        <DistinguishedDiscountControl
                          discountPercent={createDiscountPercent}
                          discountAmount={calc.discountAmount}
                          onChange={setCreateDiscountPercent}
                        />
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                          <div className="space-y-2 flex-1">
                            <label className="flex items-center gap-2.5 bg-blue-50/70 hover:bg-blue-50 border border-blue-200 rounded-xl px-3.5 py-2.5 cursor-pointer select-none transition-colors">
                              <input
                                type="checkbox"
                                checked={createIncludeIva}
                                onChange={(e) => setCreateIncludeIva(e.target.checked)}
                                className="w-4 h-4 accent-[#0B2545] rounded cursor-pointer"
                              />
                              <div>
                                <span className="font-bold text-slate-900 block">Agregar IVA (16%)</span>
                                <span className="text-[10px] text-slate-500">
                                  {createIncludeIva ? 'Activado: se desglosa 16% de IVA para facturación' : 'Desactivado: traslado sin IVA (0%)'}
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
                                    : 'Desactivado: solo guarda el traslado sin mover inventario (evita doble descuento)'}
                                </span>
                              </div>
                            </label>
                          </div>

                          <div className="w-full sm:w-80 bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
                            <div className="flex justify-between font-medium text-slate-600">
                              <span>Subtotal:</span>
                              <span>${calc.subtotal.toFixed(2)}</span>
                            </div>
                            {calc.discountPercent > 0 && (
                              <div className="flex justify-between font-bold text-amber-700">
                                <span>Desc. Distinguido ({calc.discountPercent}%):</span>
                                <span>-${calc.discountAmount.toFixed(2)}</span>
                              </div>
                            )}
                            <div className={`flex justify-between ${createIncludeIva ? 'font-bold text-blue-800' : 'text-slate-400'}`}>
                              <span>{createIncludeIva ? 'I.V.A (16%):' : 'I.V.A (0%):'}</span>
                              <span>${calc.tax.toFixed(2)}</span>
                            </div>
                            <div className="flex justify-between font-black text-slate-950 text-sm border-t border-slate-200 pt-1.5">
                              <span>TOTAL TRASLADO:</span>
                              <span className="text-[#0B2545]">${calc.total.toFixed(2)} MXN</span>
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
                  className="px-6 py-2 bg-[#0B2545] hover:bg-[#133966] text-white rounded-xl font-bold shadow-sm flex items-center cursor-pointer"
                >
                  <Save className="w-4 h-4 mr-1.5" /> Guardar Hoja de Traslado
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: CONFIRMACIÓN DE BORRADO SEGURO */}
      {/* ========================================================================= */}
      {showDeleteModal && deletingSheet && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-red-200 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div className="text-center">
              <h3 className="text-lg font-extrabold text-slate-900">
                ¿Eliminar Hoja de Traslado?
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Está a punto de eliminar permanentemente la hoja de traslado <span className="font-bold text-slate-800">{deletingSheet.folio}</span> asignada a <span className="font-bold text-slate-800">{deletingSheet.clientName}</span> (Chofer: {deletingSheet.operator || 'N/A'}).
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
