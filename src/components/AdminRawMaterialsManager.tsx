import React, { useState, useEffect } from 'react';
import { 
  Package, Plus, Search, Filter, AlertTriangle, ArrowUpDown, 
  Download, FileText, Printer, RefreshCw, Check, X, Edit, Trash2, 
  Layers, DollarSign, Calendar, Tag, PlusCircle, MinusCircle, CheckCircle2,
  Eye, XCircle, Calculator, Sliders, RotateCcw
} from 'lucide-react';
import { RawMaterial, RawMaterialCategory, User } from '../types';
import { MockDatabase } from '../data';
import { exportToExcel, exportToPDF, printTableReport } from '../utils/exportUtils';
import {
  INVENTORY_CATEGORIES,
  INVENTORY_CATEGORY_META,
  buildSuggestedSkuForCategory,
  isServiceItem,
  resolveMaterialCategory
} from '../utils/inventoryUtils';
import {
  ActivePricingConfig,
  PRICING_CONFIG_EVENT,
  calculateTierPricesFromList,
  getActivePricingConfig,
  getMaterialPrices,
  savePricingConfig
} from '../utils/pricingUtils';
import { 
  fetchRawMaterialsFromSupabase, 
  saveRawMaterialToSupabase, 
  deleteRawMaterialInSupabase,
  saveStockMovementToSupabase,
  fetchSystemConfigFromSupabase,
  saveSystemConfigToSupabase
} from '../services/supabaseService';

interface AdminRawMaterialsManagerProps {
  currentUser: User;
}

export const AdminRawMaterialsManager: React.FC<AdminRawMaterialsManagerProps> = ({ currentUser }) => {
  const [materials, setMaterials] = useState<RawMaterial[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [stockStatusFilter, setStockStatusFilter] = useState<'all' | 'low' | 'ok' | 'out'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | RawMaterialCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [unitFilter, setUnitFilter] = useState<string>('all');
  const [isSyncing, setIsSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modal State for New/Edit Material
  const [showModal, setShowModal] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<RawMaterial | null>(null);
  const [viewingMaterial, setViewingMaterial] = useState<RawMaterial | null>(null);

  // Form State
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState<RawMaterialCategory>('Materia Prima');
  const [stock, setStock] = useState<number>(0);
  const [unit, setUnit] = useState<string>('kg');
  const [minStock, setMinStock] = useState<number>(10);
  const [costPerUnit, setCostPerUnit] = useState<number>(0);
  const [salePrice, setSalePrice] = useState<number>(0);
  const [halfWholesalePrice, setHalfWholesalePrice] = useState<number>(0);
  const [wholesalePrice, setWholesalePrice] = useState<number>(0);
  const [loteProveedor, setLoteProveedor] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [notes, setNotes] = useState('');
  const [active, setActive] = useState(true);


  // Quick Adjustment Modal State
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [adjustMaterial, setAdjustMaterial] = useState<RawMaterial | null>(null);
  const [adjustType, setAdjustType] = useState<'add' | 'remove' | 'set'>('add');
  const [adjustQty, setAdjustQty] = useState<number>(0);
  const [adjustReason, setAdjustReason] = useState('');

  // Dynamic Pricing & Discount Configuration State
  const [pricingCfg, setPricingCfg] = useState<ActivePricingConfig>(() => getActivePricingConfig());
  const [showBulkRecalcModal, setShowBulkRecalcModal] = useState(false);
  const [bulkRecalcMode, setBulkRecalcMode] = useState<'all' | 'missing_only' | 'config_only'>('all');
  const [isBulkRecalculating, setIsBulkRecalculating] = useState(false);

  // Editable draft percentages inside the Config & Recalculate modal
  const [draftMenudeoPct, setDraftMenudeoPct] = useState<number>(pricingCfg.markupMenudeo);
  const [draftMedioPct, setDraftMedioPct] = useState<number>(pricingCfg.markupMedioMayoreo);
  const [draftMayoreoPct, setDraftMayoreoPct] = useState<number>(pricingCfg.markupMayoreo);
  const [draftDiscountPresets, setDraftDiscountPresets] = useState<number[]>(
    pricingCfg.discountPresets.length >= 4
      ? pricingCfg.discountPresets.slice(0, 4)
      : [5, 10, 15, 20]
  );
  const [draftMaxManualDiscount, setDraftMaxManualDiscount] = useState<number>(pricingCfg.maxManualDiscount);

  const loadMaterials = async () => {
    // 1. Local cache for instant render
    const local = MockDatabase.getRawMaterials();
    setMaterials(local);

    // 2. Fetch authoritatively from Supabase so deleted items do not resurrect
    try {
      const [res, cfgRes] = await Promise.all([
        fetchRawMaterialsFromSupabase(),
        fetchSystemConfigFromSupabase()
      ]);
      if (res.success && res.data) {
        MockDatabase.saveRawMaterials(res.data);
        setMaterials(res.data);
      }
      if (cfgRes.success && cfgRes.data) {
        MockDatabase.saveSystemConfig(cfgRes.data);
        setPricingCfg(getActivePricingConfig());
      }
    } catch (e) {
      console.warn('Sync raw materials error:', e);
    }
  };

  useEffect(() => {
    loadMaterials();
    const onCfgUpdate = () => setPricingCfg(getActivePricingConfig());
    window.addEventListener(PRICING_CONFIG_EVENT, onCfgUpdate);
    return () => window.removeEventListener(PRICING_CONFIG_EVENT, onCfgUpdate);
  }, []);

  const handleOpenPricingConfigModal = () => {
    const active = getActivePricingConfig();
    setPricingCfg(active);
    setDraftMenudeoPct(active.markupMenudeo);
    setDraftMedioPct(active.markupMedioMayoreo);
    setDraftMayoreoPct(active.markupMayoreo);
    const padded = [...active.discountPresets];
    while (padded.length < 4) padded.push((padded[padded.length - 1] || 0) + 5);
    setDraftDiscountPresets(padded.slice(0, 4));
    setDraftMaxManualDiscount(active.maxManualDiscount);
    setBulkRecalcMode('all');
    setShowBulkRecalcModal(true);
  };

  const handleManualSync = async () => {
    setIsSyncing(true);
    setFeedback(null);
    try {
      const res = await fetchRawMaterialsFromSupabase();
      if (res.success && res.data) {
        MockDatabase.saveRawMaterials(res.data);
        setMaterials(res.data);
        setFeedback({ type: 'success', text: `¡${res.data.length} materias primas sincronizadas con Supabase!` });
      } else {
        setFeedback({ type: 'error', text: res.error || 'No se pudo sincronizar desde la nube' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Error de conexión con Supabase' });
    } finally {
      setIsSyncing(false);
      setTimeout(() => setFeedback(null), 3500);
    }
  };

  const handleOpenCreate = () => {
    const defaultCat: RawMaterialCategory = categoryFilter !== 'all' ? categoryFilter : 'Materia Prima';
    setEditingMaterial(null);
    setName('');
    setCategory(defaultCat);
    setSku(buildSuggestedSkuForCategory(defaultCat));
    setStock(0);
    setUnit(defaultCat === 'Servicios Varios' ? 'servicio' : 'kg');
    setMinStock(defaultCat === 'Servicios Varios' ? 0 : 10);
    setCostPerUnit(0);
    setSalePrice(0);
    setHalfWholesalePrice(0);
    setWholesalePrice(0);
    setLoteProveedor('');
    setExpiryDate('');
    setNotes('');
    setActive(true);
    setShowModal(true);
  };

  const handleListPriceChange = (rawVal: number) => {
    const cleanVal = Number.isNaN(rawVal) ? 0 : rawVal;
    setCostPerUnit(cleanVal);
    const auto = calculateTierPricesFromList(cleanVal);
    setSalePrice(auto.menudeo);
    setHalfWholesalePrice(auto.medio_mayoreo);
    setWholesalePrice(auto.mayoreo);
  };

  const handleRecalculateFormPrices = () => {
    const auto = calculateTierPricesFromList(costPerUnit);
    setSalePrice(auto.menudeo);
    setHalfWholesalePrice(auto.medio_mayoreo);
    setWholesalePrice(auto.mayoreo);
  };

  const handleBulkRecalculateCatalog = async () => {
    setIsBulkRecalculating(true);
    try {
      const cleanMaxDiscount = Math.min(100, Math.max(1, Number(draftMaxManualDiscount) || 50));
      const cleanPresets = draftDiscountPresets
        .map((n) => Math.min(cleanMaxDiscount, Math.max(1, Number(n) || 0)))
        .filter((n) => n > 0);

      // 1. Save updated pricing & discount percentages locally + Supabase
      const updatedSysConfig = savePricingConfig({
        markupMenudeo: Math.max(0, Number(draftMenudeoPct) || 0),
        markupMedioMayoreo: Math.max(0, Number(draftMedioPct) || 0),
        markupMayoreo: Math.max(0, Number(draftMayoreoPct) || 0),
        discountPresets: cleanPresets.length > 0 ? cleanPresets : [5, 10, 15, 20],
        maxManualDiscount: cleanMaxDiscount,
      });
      const activeAfterSave = getActivePricingConfig();
      setPricingCfg(activeAfterSave);
      await saveSystemConfigToSupabase(updatedSysConfig);

      const pctLabel = `+${activeAfterSave.markupMenudeo}% / +${activeAfterSave.markupMedioMayoreo}% / +${activeAfterSave.markupMayoreo}%`;

      if (bulkRecalcMode === 'config_only') {
        MockDatabase.addAuditLog(
          currentUser.name,
          `Actualizó porcentajes de precios (${pctLabel}) y descuentos`,
          'Inventario',
          `Lista: ${pctLabel} • Descuentos rápidos: ${activeAfterSave.discountPresets.join('%, ')}% (máx manual ${activeAfterSave.maxManualDiscount}%)`
        );
        setShowBulkRecalcModal(false);
        setFeedback({
          type: 'success',
          text: `Porcentajes actualizados (${pctLabel} • Descuento manual hasta ${activeAfterSave.maxManualDiscount}%). Se aplicarán automáticamente a nuevos productos y ediciones.`
        });
        setTimeout(() => setFeedback(null), 5000);
        return;
      }

      const currentList = MockDatabase.getRawMaterials();
      const targets: RawMaterial[] = [];
      const updatedList = currentList.map(m => {
        const listCost = Number(m.costPerUnit || 0);
        if (listCost <= 0) return m;

        const auto = calculateTierPricesFromList(listCost, {
          menudeo: activeAfterSave.markupMenudeo,
          medio_mayoreo: activeAfterSave.markupMedioMayoreo,
          mayoreo: activeAfterSave.markupMayoreo,
        });
        const missingAny =
          !(m.salePrice && m.salePrice > 0) ||
          !(m.halfWholesalePrice && m.halfWholesalePrice > 0) ||
          !(m.wholesalePrice && m.wholesalePrice > 0);

        if (bulkRecalcMode === 'missing_only' && !missingAny) {
          return m;
        }

        const updatedMat: RawMaterial = {
          ...m,
          salePrice: bulkRecalcMode === 'all' || !(m.salePrice && m.salePrice > 0) ? auto.menudeo : m.salePrice,
          halfWholesalePrice: bulkRecalcMode === 'all' || !(m.halfWholesalePrice && m.halfWholesalePrice > 0) ? auto.medio_mayoreo : m.halfWholesalePrice,
          wholesalePrice: bulkRecalcMode === 'all' || !(m.wholesalePrice && m.wholesalePrice > 0) ? auto.mayoreo : m.wholesalePrice
        };
        targets.push(updatedMat);
        return updatedMat;
      });

      if (targets.length === 0) {
        setShowBulkRecalcModal(false);
        setFeedback({ type: 'success', text: `Porcentajes guardados (${pctLabel}). Todos los productos con Precio de Lista ya contaban con precios asignados.` });
        setTimeout(() => setFeedback(null), 4500);
        return;
      }

      MockDatabase.saveRawMaterials(updatedList);
      setMaterials(updatedList);

      const results = await Promise.allSettled(targets.map(mat => saveRawMaterialToSupabase(mat)));
      const okCount = results.filter(r => r.status === 'fulfilled' && r.value.success).length;

      MockDatabase.addAuditLog(
        currentUser.name,
        `Actualizó porcentajes y recalculó catálogo (${pctLabel})`,
        'Inventario',
        `Modo: ${bulkRecalcMode === 'all' ? 'Todo el catálogo' : 'Solo faltantes'} • ${targets.length} productos actualizados (${okCount} en Supabase) • Desc. máx ${activeAfterSave.maxManualDiscount}%`
      );

      setShowBulkRecalcModal(false);
      setFeedback({
        type: okCount === targets.length ? 'success' : 'error',
        text:
          okCount === targets.length
            ? `Porcentajes guardados (${pctLabel}) y ${targets.length} productos recalculados y sincronizados en Supabase.`
            : `Porcentajes guardados (${pctLabel}) y ${targets.length} productos recalculados en local (${okCount} sincronizados en Supabase).`
      });
      setTimeout(() => setFeedback(null), 5000);
    } finally {
      setIsBulkRecalculating(false);
    }
  };

  const handleOpenEdit = (m: RawMaterial) => {
    setEditingMaterial(m);
    const resolved = getMaterialPrices(m);
    setName(m.name);
    setSku(m.sku);
    setCategory(resolveMaterialCategory(m));
    setStock(m.stock);
    setUnit(m.unit);
    setMinStock(m.minStock);
    setCostPerUnit(m.costPerUnit);
    setSalePrice(resolved.menudeo);
    setHalfWholesalePrice(resolved.medio_mayoreo);
    setWholesalePrice(resolved.mayoreo);
    setLoteProveedor(m.loteProveedor || '');
    setExpiryDate(m.expiryDate || '');
    setNotes(m.notes || '');
    setActive(m.active ?? true);
    setShowModal(true);
  };

  const handleToggleActive = async (m: RawMaterial) => {
    const nextStatus = !(m.active ?? true);
    const updatedMat: RawMaterial = { ...m, active: nextStatus };
    const currentList = MockDatabase.getRawMaterials();
    const updatedList = currentList.map(item => item.id === m.id ? updatedMat : item);
    MockDatabase.saveRawMaterials(updatedList);
    setMaterials(updatedList);

    MockDatabase.addAuditLog(
      currentUser.name,
      nextStatus ? 'Activó materia prima' : 'Desactivó materia prima',
      'Inventario',
      `${m.name} (${m.sku}) ahora está ${nextStatus ? 'Activo' : 'Inactivo'}`
    );

    setFeedback({
      type: 'success',
      text: `Materia prima "${m.name}" ${nextStatus ? 'activada' : 'desactivada'} correctamente.`
    });

    try {
      const res = await saveRawMaterialToSupabase(updatedMat);
      if (!res.success) {
        setFeedback({ type: 'error', text: `Actualizado en local, pero error en Supabase: ${res.error}` });
      }
    } catch (e) {
      console.warn('Supabase sync raw material error:', e);
    }

    setTimeout(() => setFeedback(null), 3500);
  };

  const handleSaveMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFeedback({ type: 'error', text: 'El nombre del insumo es obligatorio.' });
      return;
    }

    const isService = category === 'Servicios Varios';
    const newMat: RawMaterial = {
      id: editingMaterial ? editingMaterial.id : `mat-${Date.now()}`,
      name: name.trim(),
      sku: sku.trim() || buildSuggestedSkuForCategory(category),
      category,
      stock: Number(stock) || 0,
      unit: unit || (isService ? 'servicio' : 'kg'),
      minStock: isService ? 0 : (Number(minStock) || 0),
      costPerUnit: Number(costPerUnit) || 0,
      salePrice: Number(salePrice) > 0 ? Number(salePrice) : undefined,
      halfWholesalePrice: Number(halfWholesalePrice) > 0 ? Number(halfWholesalePrice) : undefined,
      wholesalePrice: Number(wholesalePrice) > 0 ? Number(wholesalePrice) : undefined,
      loteProveedor: loteProveedor.trim() || undefined,
      expiryDate: expiryDate || undefined,
      notes: notes.trim() || undefined,
      active
    };

    const currentList = MockDatabase.getRawMaterials();
    let updatedList: RawMaterial[] = [];
    if (editingMaterial) {
      updatedList = currentList.map(m => m.id === editingMaterial.id ? newMat : m);
    } else {
      updatedList = [newMat, ...currentList];
    }
    MockDatabase.saveRawMaterials(updatedList);
    setMaterials(updatedList);

    MockDatabase.addAuditLog(
      currentUser.name,
      editingMaterial ? 'Actualizó materia prima' : 'Registró nueva materia prima',
      'Inventario',
      `${newMat.name} (${newMat.sku}) - Stock: ${newMat.stock} ${newMat.unit} - Estado: ${newMat.active ? 'Activo' : 'Inactivo'}`
    );

    setShowModal(false);

    // Sync to Supabase & verify real response
    const res = await saveRawMaterialToSupabase(newMat);
    if (res.success) {
      setFeedback({ type: 'success', text: `Materia prima "${newMat.name}" guardada y sincronizada en Supabase.` });
    } else {
      setFeedback({ type: 'error', text: `Guardada en local, pero error al subir a Supabase: ${res.error}` });
    }

    setTimeout(() => setFeedback(null), 4000);
  };

  const handleDelete = async (id: string, matName: string) => {
    if (!confirm(`¿Estás seguro de eliminar el insumo "${matName}" del inventario?`)) return;

    const currentList = MockDatabase.getRawMaterials();
    const updated = currentList.filter(m => m.id !== id);
    MockDatabase.saveRawMaterials(updated);
    setMaterials(updated);

    MockDatabase.addAuditLog(
      currentUser.name,
      'Eliminó materia prima',
      'Inventario',
      `ID: ${id}, Nombre: ${matName}`
    );

    const res = await deleteRawMaterialInSupabase(id);
    if (res.success) {
      setFeedback({ type: 'success', text: `Materia prima "${matName}" eliminada de Supabase.` });
    } else {
      setFeedback({ type: 'error', text: `Eliminada en local, pero error al borrar en Supabase: ${res.error}` });
    }

    setTimeout(() => setFeedback(null), 4000);
  };

  // Quick Stock Adjustment
  const handleOpenAdjust = (m: RawMaterial) => {
    setAdjustMaterial(m);
    setAdjustType('add');
    setAdjustQty(0);
    setAdjustReason('Ajuste de inventario físico');
    setShowAdjustModal(true);
  };

  const handleApplyAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustMaterial || adjustQty < 0 || (adjustType !== 'set' && adjustQty <= 0)) {
      setFeedback({ type: 'error', text: 'Ingresa una cantidad válida.' });
      return;
    }

    let newStock = adjustMaterial.stock;
    if (adjustType === 'add') {
      newStock += adjustQty;
    } else if (adjustType === 'remove') {
      newStock = Math.max(0, newStock - adjustQty);
    } else {
      newStock = adjustQty;
    }

    const updatedMat: RawMaterial = {
      ...adjustMaterial,
      stock: newStock
    };

    const currentList = MockDatabase.getRawMaterials();
    const list = currentList.map(m => m.id === adjustMaterial.id ? updatedMat : m);
    MockDatabase.saveRawMaterials(list);
    setMaterials(list);

    // Kárdex movement (local + Supabase)
    const movement = {
      id: `mov-${Date.now()}-${adjustMaterial.id}`,
      materialId: adjustMaterial.id,
      type: (adjustType === 'add' ? 'entrada_compra' : adjustType === 'remove' ? 'merma' : 'ajuste') as any,
      quantity: adjustQty,
      date: new Date().toISOString(),
      user: currentUser.name,
      notes: `${adjustType === 'add' ? 'Entrada / Ajuste +' : adjustType === 'remove' ? 'Salida / Merma -' : 'Stock Fijado ='}: ${adjustReason || 'Ajuste administrativo'}`
    };
    const currentMovs = MockDatabase.getStockMovements();
    MockDatabase.saveStockMovements([movement, ...currentMovs]);

    MockDatabase.addAuditLog(
      currentUser.name,
      'Ajustó inventario materia prima',
      'Inventario',
      `${adjustMaterial.name}: ${adjustMaterial.stock} -> ${newStock} ${adjustMaterial.unit}`
    );

    setShowAdjustModal(false);

    const [matRes] = await Promise.all([
      saveRawMaterialToSupabase(updatedMat),
      saveStockMovementToSupabase(movement)
    ]);

    if (matRes.success) {
      setFeedback({ type: 'success', text: `Stock de "${adjustMaterial.name}" actualizado a ${newStock} ${adjustMaterial.unit} en Supabase.` });
    } else {
      setFeedback({ type: 'error', text: `Stock actualizado en local, pero error en Supabase: ${matRes.error}` });
    }

    setTimeout(() => setFeedback(null), 4000);
  };

  const handleExportExcel = () => {
    const data = filteredMaterials.map(m => {
      const p = getMaterialPrices(m);
      const cat = resolveMaterialCategory(m);
      const isSrv = isServiceItem(m);
      return {
        'ID': m.id,
        'SKU / Código': m.sku,
        'Categoría': cat,
        'Artículo / Servicio': m.name,
        'Stock Actual': isSrv ? 'N/A (Servicio)' : m.stock,
        'Unidad': m.unit,
        'Stock Mínimo': isSrv ? 'N/A' : m.minStock,
        'Precio de Lista / Adq. ($)': p.lista,
        [`Precio Menudeo +${pricingCfg.markupMenudeo}% ($)`]: p.menudeo,
        [`Precio Medio Mayoreo +${pricingCfg.markupMedioMayoreo}% ($)`]: p.medio_mayoreo,
        [`Precio Mayoreo +${pricingCfg.markupMayoreo}% ($)`]: p.mayoreo,
        'Valor Inventario ($)': isSrv ? 0 : m.stock * p.lista,
        'Lote Proveedor': m.loteProveedor || 'N/A',
        'Caducidad': m.expiryDate || 'N/A',
        'Estado Stock': isSrv ? 'SERVICIO' : m.stock <= 0 ? 'AGOTADO' : m.stock <= m.minStock ? 'BAJO STOCK' : 'ÓPTIMO'
      };
    });
    exportToExcel(data, `Inventario_Almacen_Miauloo_${new Date().toISOString().slice(0, 10)}`);
  };

  const handleExportPDF = () => {
    const headers = [
      'SKU',
      'Categoría',
      'Producto / Insumo',
      'Stock',
      'Lista (Adq.)',
      `Menudeo (+${pricingCfg.markupMenudeo}%)`,
      `Med. May (+${pricingCfg.markupMedioMayoreo}%)`,
      `Mayoreo (+${pricingCfg.markupMayoreo}%)`,
      'Estado'
    ];
    const rows = filteredMaterials.map(m => {
      const p = getMaterialPrices(m);
      const cat = resolveMaterialCategory(m);
      const isSrv = isServiceItem(m);
      return [
        m.sku,
        cat,
        m.name,
        isSrv ? 'Servicio' : `${m.stock} ${m.unit}`,
        `$${p.lista.toFixed(2)}`,
        p.menudeo > 0 ? `$${p.menudeo.toFixed(2)}` : '-',
        p.medio_mayoreo > 0 ? `$${p.medio_mayoreo.toFixed(2)}` : '-',
        p.mayoreo > 0 ? `$${p.mayoreo.toFixed(2)}` : '-',
        isSrv ? 'SERVICIO' : m.stock <= 0 ? 'AGOTADO' : m.stock <= m.minStock ? 'BAJO' : 'OK'
      ];
    });
    exportToPDF('Inventario y Lista de Precios - Miauloo ERP', headers, rows, `Inventario_Almacen_Miauloo_${new Date().toISOString().slice(0, 10)}`);
  };

  const handlePrintReport = () => {
    const headers = [
      'SKU',
      'Categoría',
      'Producto / Insumo',
      'Stock',
      'Lista (Adq.)',
      `Menudeo (+${pricingCfg.markupMenudeo}%)`,
      `Med. May (+${pricingCfg.markupMedioMayoreo}%)`,
      `Mayoreo (+${pricingCfg.markupMayoreo}%)`,
      'Estado'
    ];
    const rows = filteredMaterials.map(m => {
      const p = getMaterialPrices(m);
      const cat = resolveMaterialCategory(m);
      const isSrv = isServiceItem(m);
      return [
        m.sku,
        cat,
        m.name,
        isSrv ? 'Servicio' : `${m.stock} ${m.unit}`,
        `$${p.lista.toFixed(2)}`,
        p.menudeo > 0 ? `$${p.menudeo.toFixed(2)}` : '-',
        p.medio_mayoreo > 0 ? `$${p.medio_mayoreo.toFixed(2)}` : '-',
        p.mayoreo > 0 ? `$${p.mayoreo.toFixed(2)}` : '-',
        isSrv ? 'SERVICIO' : m.stock <= 0 ? 'AGOTADO' : m.stock <= m.minStock ? 'BAJO' : 'OK'
      ];
    });
    printTableReport('Inventario y Lista de Precios - Miauloo ERP', headers, rows, `Inventario_Almacen_Miauloo_${new Date().toISOString().slice(0, 10)}`);
  };

  // Filter materials
  const filteredMaterials = materials.filter(m => {
    const resolvedCat = resolveMaterialCategory(m);
    const isSrv = isServiceItem(m);
    const q = searchTerm.toLowerCase();
    const matchesSearch = 
      m.name.toLowerCase().includes(q) ||
      m.sku.toLowerCase().includes(q) ||
      resolvedCat.toLowerCase().includes(q) ||
      (m.loteProveedor && m.loteProveedor.toLowerCase().includes(q));

    const matchesCategory = categoryFilter === 'all' || resolvedCat === categoryFilter;
    const matchesUnit = unitFilter === 'all' || m.unit === unitFilter;
    
    const matchesStatus = 
      statusFilter === 'all' || 
      (statusFilter === 'active' && (m.active ?? true)) || 
      (statusFilter === 'inactive' && m.active === false);

    let matchesStock = true;
    if (stockStatusFilter === 'out') matchesStock = !isSrv && m.stock <= 0;
    else if (stockStatusFilter === 'low') matchesStock = !isSrv && m.stock > 0 && m.stock <= m.minStock;
    else if (stockStatusFilter === 'ok') matchesStock = isSrv || m.stock > m.minStock;

    return matchesSearch && matchesCategory && matchesUnit && matchesStatus && matchesStock;
  });

  const totalInventoryValue = materials.reduce((acc, m) => acc + (isServiceItem(m) ? 0 : m.stock * m.costPerUnit), 0);
  const lowStockCount = materials.filter(m => !isServiceItem(m) && m.stock <= m.minStock && m.stock > 0).length;
  const outOfStockCount = materials.filter(m => !isServiceItem(m) && m.stock <= 0).length;

  return (
    <div className="space-y-6">
      
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-800">Inventario de Materias Primas e Insumos</h1>
              <p className="text-xs text-slate-500">Control de materias primas, costos unitarios, stock mínimo y lotes</p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <button
            onClick={handleManualSync}
            disabled={isSyncing}
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold flex items-center gap-2 transition-colors disabled:opacity-50"
            title="Sincronizar materias primas con Supabase"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-amber-600' : ''}`} />
            <span>{isSyncing ? 'Sincronizando...' : 'Sincronizar Nube'}</span>
          </button>

          <button
            onClick={handleExportExcel}
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold flex items-center gap-2 transition-colors"
            title="Exportar a Excel"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            <span>Excel</span>
          </button>

          <button
            onClick={handleExportPDF}
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
            title="Exportar a PDF"
          >
            <FileText className="w-3.5 h-3.5 text-rose-600" />
            <span>PDF</span>
          </button>

          <button
            onClick={handlePrintReport}
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
            title="Mandar a la Impresora"
          >
            <Printer className="w-3.5 h-3.5 text-blue-600" />
            <span>Imprimir</span>
          </button>

          <button
            onClick={handleOpenPricingConfigModal}
            className="px-3.5 py-2 rounded-xl bg-[#032B4E] hover:bg-[#043b6b] text-white text-xs font-bold flex items-center gap-2 transition-all shadow-sm cursor-pointer"
            title="Configurar porcentajes de precios y descuentos, y recalcular catálogo automáticamente"
          >
            <Sliders className="w-3.5 h-3.5 text-amber-300" />
            <span>Porcentajes (+{pricingCfg.markupMenudeo}/{pricingCfg.markupMedioMayoreo}/{pricingCfg.markupMayoreo}%)</span>
          </button>

          <button
            onClick={handleOpenCreate}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex items-center gap-2 transition-all shadow-md shadow-amber-500/20"
          >
            <Plus className="w-4 h-4" />
            <span>Nueva Materia Prima</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center font-bold">
            <Package className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">Insumos Registrados</p>
            <h3 className="text-2xl font-bold text-slate-800">{materials.length}</h3>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
            <DollarSign className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">Valoración Total Stock</p>
            <h3 className="text-2xl font-bold text-emerald-600">${totalInventoryValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</h3>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">Stock Bajo (Reabastecer)</p>
            <h3 className="text-2xl font-bold text-amber-600">{lowStockCount}</h3>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center font-bold">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">Insumos Agotados (0)</p>
            <h3 className="text-2xl font-bold text-rose-600">{outOfStockCount}</h3>
          </div>
        </div>
      </div>

      {/* Feedback Alert */}
      {feedback && (
        <div className={`p-4 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-all ${
          feedback.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'
        }`}>
          {feedback.type === 'success' ? <Check className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-rose-600" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Search and Filters */}
      <div className="flex flex-col md:flex-row gap-3 bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input 
            type="text"
            placeholder="Buscar por nombre, SKU, o lote de proveedor..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-slate-50 hover:bg-slate-100/80 focus:bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-colors"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | RawMaterialCategory)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/20"
          >
            <option value="all">Todas las Categorías ({materials.length})</option>
            {INVENTORY_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat} ({materials.filter(m => resolveMaterialCategory(m) === cat).length})
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-amber-500/20"
          >
            <option value="all">Todos los Estados</option>
            <option value="active">Activos</option>
            <option value="inactive">Inactivos / Desactivados</option>
          </select>

          <select
            value={stockStatusFilter}
            onChange={(e) => setStockStatusFilter(e.target.value as any)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-amber-500/20"
          >
            <option value="all">Todos los Niveles</option>
            <option value="low">Stock Bajo / Crítico</option>
            <option value="out">Agotados (Stock 0)</option>
            <option value="ok">Stock Óptimo / Servicios</option>
          </select>

          <select
            value={unitFilter}
            onChange={(e) => setUnitFilter(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-amber-500/20"
          >
            <option value="all">Todas las Unidades</option>
            <option value="kg">Kilogramos (kg)</option>
            <option value="L">Litros (L)</option>
            <option value="pzs">Piezas (pzs)</option>
            <option value="servicio">Servicio</option>
          </select>
        </div>
      </div>

      {/* Raw Materials Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200/80 text-slate-500 font-bold uppercase tracking-wider">
                <th className="py-3.5 px-4">SKU / Insumo</th>
                <th className="py-3.5 px-3">Categoría</th>
                <th className="py-3.5 px-4 text-center">Unidad</th>
                <th className="py-3.5 px-4 text-right">Stock Actual</th>
                <th className="py-3.5 px-3 text-right">Lista (Adq.)</th>
                <th className="py-3.5 px-3 text-right">Menudeo (+{pricingCfg.markupMenudeo}%)</th>
                <th className="py-3.5 px-3 text-right">Med. May (+{pricingCfg.markupMedioMayoreo}%)</th>
                <th className="py-3.5 px-3 text-right">Mayoreo (+{pricingCfg.markupMayoreo}%)</th>
                <th className="py-3.5 px-4 text-center">Estado Stock</th>
                <th className="py-3.5 px-4 text-center">Estatus</th>
                <th className="py-3.5 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
              {filteredMaterials.map((m) => {
                const isActive = m.active ?? true;
                const resolvedCat = resolveMaterialCategory(m);
                const isService = isServiceItem(m);
                const isOut = !isService && m.stock <= 0;
                const isLow = !isService && m.stock > 0 && m.stock <= m.minStock;
                const prices = getMaterialPrices(m);

                return (
                  <tr key={m.id} className={`hover:bg-slate-50/60 transition-colors ${!isActive ? 'bg-slate-50/40 opacity-75' : ''}`}>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 font-bold ${
                          isService ? 'bg-violet-100 text-violet-700' : isOut ? 'bg-rose-100 text-rose-700' : isLow ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'
                        }`}>
                          <Package className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="font-bold text-slate-800">{m.name}</p>
                          <span className="text-[11px] font-mono text-slate-400">SKU: {m.sku}</span>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-3">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold border whitespace-nowrap ${INVENTORY_CATEGORY_META[resolvedCat].badgeClass}`}>
                        {resolvedCat}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-center">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[11px]">
                        {m.unit}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-right font-bold text-slate-800">
                      {isService ? (
                        <span className="text-xs font-semibold text-violet-700">No aplica</span>
                      ) : (
                        <>
                          <span className={isOut ? 'text-rose-600' : isLow ? 'text-amber-600' : 'text-slate-800'}>
                            {m.stock.toLocaleString()} {m.unit}
                          </span>
                          <span className="block text-[10px] font-normal text-slate-400">Mín: {m.minStock.toLocaleString()}</span>
                        </>
                      )}
                    </td>

                    <td className="py-3.5 px-3 text-right font-mono text-amber-800 font-semibold">
                      ${prices.lista.toFixed(2)}
                    </td>

                    <td className="py-3.5 px-3 text-right font-mono font-bold text-sky-800">
                      {prices.menudeo > 0 ? `$${prices.menudeo.toFixed(2)}` : <span className="text-slate-300">—</span>}
                    </td>

                    <td className="py-3.5 px-3 text-right font-mono font-bold text-indigo-800">
                      {prices.medio_mayoreo > 0 ? `$${prices.medio_mayoreo.toFixed(2)}` : <span className="text-slate-300">—</span>}
                    </td>

                    <td className="py-3.5 px-3 text-right font-mono font-bold text-emerald-700">
                      {prices.mayoreo > 0 ? `$${prices.mayoreo.toFixed(2)}` : <span className="text-slate-300">—</span>}
                    </td>

                    <td className="py-3.5 px-4 text-center">
                      {isService ? (
                        <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 font-bold text-[10px] border border-violet-200">
                          Servicio
                        </span>
                      ) : isOut ? (
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold text-[10px] border border-rose-200">
                          Agotado
                        </span>
                      ) : isLow ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-bold text-[10px] border border-amber-200">
                          Bajo Stock
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[10px] border border-emerald-200">
                          Óptimo
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-center">
                      <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] border ${
                        isActive ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-200 text-slate-600 border-slate-300'
                      }`}>
                        {isActive ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => setViewingMaterial(m)}
                          className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                          title="Ver detalle de materia prima"
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => handleOpenAdjust(m)}
                          className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                          title="Ajustar stock rápido"
                        >
                          <ArrowUpDown className="w-3 h-3" />
                          <span>Ajuste</span>
                        </button>

                        <button
                          onClick={() => handleOpenEdit(m)}
                          className="p-1 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
                          title="Editar materia prima"
                        >
                          <Edit className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => handleToggleActive(m)}
                          className={`p-1 rounded-lg transition-colors ${
                            isActive ? 'text-amber-600 hover:bg-amber-50' : 'text-emerald-600 hover:bg-emerald-50'
                          }`}
                          title={isActive ? 'Desactivar insumo' : 'Activar insumo'}
                        >
                          {isActive ? <XCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                        </button>

                        <button
                          onClick={() => handleDelete(m.id, m.name)}
                          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                          title="Eliminar del catálogo"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filteredMaterials.length === 0 && (
          <div className="p-12 text-center">
            <Package className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-700">No hay materias primas</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 mb-4">
              No se encontraron registros con los filtros o términos de búsqueda ingresados.
            </p>
            <button
              onClick={handleOpenCreate}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold inline-flex items-center gap-2 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Registrar Materia Prima</span>
            </button>
          </div>
        )}
      </div>

      {/* MODAL VER DETALLE DE MATERIA PRIMA */}
      {viewingMaterial && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/80">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold">
                  <Package className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-800">{viewingMaterial.name}</h3>
                  <span className="text-xs font-mono text-slate-500">SKU: {viewingMaterial.sku}</span>
                </div>
              </div>
              <button 
                onClick={() => setViewingMaterial(null)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs text-slate-700">
              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl">
                <div className="col-span-2">
                  <p className="text-slate-400 font-medium">Categoría</p>
                  <span className={`inline-block mt-0.5 px-2.5 py-0.5 rounded-full font-bold text-[11px] border ${INVENTORY_CATEGORY_META[resolveMaterialCategory(viewingMaterial)].badgeClass}`}>
                    {resolveMaterialCategory(viewingMaterial)}
                  </span>
                </div>
                <div>
                  <p className="text-slate-400 font-medium">Stock en Almacén</p>
                  <p className="text-base font-bold text-slate-800 font-mono">
                    {isServiceItem(viewingMaterial) ? 'Servicio (Sin control de stock)' : `${viewingMaterial.stock} ${viewingMaterial.unit}`}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400 font-medium">Stock Mínimo</p>
                  <p className="font-semibold text-slate-800 font-mono">
                    {isServiceItem(viewingMaterial) ? 'No aplica' : `${viewingMaterial.minStock} ${viewingMaterial.unit}`}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400 font-medium">Precio de Lista (Adquisición)</p>
                  <p className="font-bold text-amber-800 text-sm font-mono">${getMaterialPrices(viewingMaterial).lista.toFixed(2)} MXN</p>
                </div>
                <div>
                  <p className="text-slate-400 font-medium">Precio Menudeo (+{pricingCfg.markupMenudeo}%)</p>
                  <p className="font-bold text-sky-700 text-sm font-mono">
                    {getMaterialPrices(viewingMaterial).menudeo > 0 ? `$${getMaterialPrices(viewingMaterial).menudeo.toFixed(2)} MXN` : 'Sin asignar'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400 font-medium">Precio Medio Mayoreo (+{pricingCfg.markupMedioMayoreo}%)</p>
                  <p className="font-bold text-indigo-700 text-sm font-mono">
                    {getMaterialPrices(viewingMaterial).medio_mayoreo > 0 ? `$${getMaterialPrices(viewingMaterial).medio_mayoreo.toFixed(2)} MXN` : 'Sin asignar'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400 font-medium">Precio Mayoreo (+{pricingCfg.markupMayoreo}%)</p>
                  <p className="font-bold text-emerald-700 text-sm font-mono">
                    {getMaterialPrices(viewingMaterial).mayoreo > 0 ? `$${getMaterialPrices(viewingMaterial).mayoreo.toFixed(2)} MXN` : 'Sin asignar'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400 font-medium">Valor Total en Stock</p>
                  <p className="font-bold text-slate-800 text-sm font-mono">${(viewingMaterial.stock * viewingMaterial.costPerUnit).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MXN</p>
                </div>
                <div>
                  <p className="text-slate-400 font-medium">Lote Proveedor</p>
                  <p className="font-mono font-semibold text-slate-800">{viewingMaterial.loteProveedor || 'N/A'}</p>
                </div>
                <div>
                  <p className="text-slate-400 font-medium">Caducidad</p>
                  <p className="font-semibold text-slate-800">{viewingMaterial.expiryDate || 'No especificada'}</p>
                </div>
                <div className="col-span-2 pt-2 border-t border-slate-200 flex justify-between items-center">
                  <span className="text-slate-500 font-medium">Estado en Producción:</span>
                  <span className={`px-2 py-0.5 rounded-full font-bold text-[11px] border ${
                    (viewingMaterial.active ?? true) ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-200 text-slate-600 border-slate-300'
                  }`}>
                    {(viewingMaterial.active ?? true) ? 'Insumo Activo' : 'Insumo Inactivo / Desactivado'}
                  </span>
                </div>
              </div>

              {viewingMaterial.notes && (
                <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl text-amber-800">
                  <span className="font-bold block mb-0.5">Notas y Especificaciones:</span>
                  <p>{viewingMaterial.notes}</p>
                </div>
              )}
            </div>

            <div className="p-4 border-t border-slate-100 flex items-center justify-between bg-slate-50/50">
              <button
                onClick={() => {
                  const m = viewingMaterial;
                  setViewingMaterial(null);
                  handleOpenEdit(m);
                }}
                className="px-3 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-bold flex items-center gap-1.5 transition-colors text-xs"
              >
                <Edit className="w-4 h-4" />
                <span>Editar este Insumo</span>
              </button>
              <button
                onClick={() => setViewingMaterial(null)}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl font-semibold transition-colors text-xs"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL NUEVA / EDITAR MATERIA PRIMA */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden">
            
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/80">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-md shadow-amber-500/20">
                  <Package className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-800">
                    {editingMaterial ? 'Editar Materia Prima' : 'Registrar Materia Prima'}
                  </h2>
                  <p className="text-xs text-slate-500">Parámetros de inventario, costos y lotes de almacén</p>
                </div>
              </div>
              <button 
                onClick={() => setShowModal(false)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMaterial} className="p-6 overflow-y-auto space-y-4 flex-1 text-slate-700">
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                
                {/* Nombre de la materia prima */}
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Nombre del Insumo / Materia Prima *</label>
                  <input 
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej. Harina de Trigo Extra Fina (Bolsa 50kg)"
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 font-medium text-slate-800"
                  />
                </div>

                {/* Estatus Activo / Inactivo */}
                <div className="md:col-span-2 flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200">
                  <div>
                    <p className="text-xs font-bold text-slate-800">Estatus en el Catálogo de Producción</p>
                    <p className="text-[11px] text-slate-500">Los insumos inactivos no aparecerán en nuevas órdenes</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActive(!active)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      active ? 'bg-emerald-600 text-white' : 'bg-slate-300 text-slate-700'
                    }`}
                  >
                    {active ? '✓ Insumo Activo' : '✕ Desactivado / Inactivo'}
                  </button>
                </div>

                {/* Categoría de Almacén */}
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Tipo / Categoría de Almacén *</label>
                  <select
                    value={category}
                    onChange={(e) => {
                      const nextCat = e.target.value as RawMaterialCategory;
                      setCategory(nextCat);
                      if (!editingMaterial) {
                        setSku(buildSuggestedSkuForCategory(nextCat));
                      }
                      if (nextCat === 'Servicios Varios') {
                        setUnit('servicio');
                        setMinStock(0);
                      } else if (unit === 'servicio') {
                        setUnit('pzs');
                      }
                    }}
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                  >
                    {INVENTORY_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                  {category === 'Servicios Varios' && (
                    <p className="text-[11px] text-violet-700 mt-1 font-medium">
                      Los registros de Servicios Varios no generan alertas de “Sin stock” ni “Stock bajo”.
                    </p>
                  )}
                </div>

                {/* SKU */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">SKU / Código Interno</label>
                  <input 
                    type="text"
                    required
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="MP-101, PT-202, JAR-303 o SRV-404"
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                  />
                </div>

                {/* Unidad */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Unidad de Medida</label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                  >
                    <option value="kg">Kilogramos (kg)</option>
                    <option value="g">Gramos (g)</option>
                    <option value="L">Litros (L)</option>
                    <option value="ml">Mililitros (ml)</option>
                    <option value="pzs">Piezas (pzs)</option>
                    <option value="servicio">Servicio</option>
                    <option value="bolsa">Bolsa</option>
                    <option value="caja">Caja</option>
                    <option value="bulto">Bulto</option>
                    <option value="tambo">Tambo</option>
                  </select>
                </div>

                {/* Stock Actual */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    {category === 'Servicios Varios' ? 'Cantidad Referencial (Opcional)' : 'Stock Actual'}
                  </label>
                  <input 
                    type="number"
                    min={0}
                    step="any"
                    value={stock}
                    onChange={(e) => setStock(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                  />
                </div>

                {/* Stock Mínimo */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    {category === 'Servicios Varios' ? 'Stock Mínimo (No aplica a servicios)' : 'Stock Mínimo (Alerta)'}
                  </label>
                  <input 
                    type="number"
                    min={0}
                    step="any"
                    disabled={category === 'Servicios Varios'}
                    value={category === 'Servicios Varios' ? 0 : minStock}
                    onChange={(e) => setMinStock(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-semibold text-amber-700 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                  />
                </div>

                {/* Bloque de 4 Niveles de Precio */}
                <div className="md:col-span-2 bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#032B4E]">
                        Estructura de Precios ($ MXN por {unit || 'unidad'})
                      </p>
                      <p className="text-[10px] text-slate-500">
                        Al capturar o editar el Precio de Lista se calculan automáticamente: Menudeo +{pricingCfg.markupMenudeo}%, Medio Mayoreo +{pricingCfg.markupMedioMayoreo}% y Mayoreo +{pricingCfg.markupMayoreo}% (editables manualmente).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleRecalculateFormPrices}
                      className="text-[11px] font-bold bg-[#032B4E] hover:bg-[#043b6b] text-white px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer"
                    >
                      <Calculator className="w-3.5 h-3.5 text-amber-300" /> Recalcular +{pricingCfg.markupMenudeo}/{pricingCfg.markupMedioMayoreo}/{pricingCfg.markupMayoreo}%
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-amber-800 mb-1">Precio de Lista / Adquisición ($ MXN) *</label>
                      <input 
                        type="number"
                        min={0}
                        step="any"
                        value={costPerUnit}
                        onChange={(e) => handleListPriceChange(Number(e.target.value))}
                        placeholder="0.00"
                        className="w-full px-3.5 py-2 bg-white border border-amber-300 rounded-xl text-sm font-bold text-amber-900 font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-sky-800 mb-1">Precio Menudeo (+{pricingCfg.markupMenudeo}% auto) ($ MXN)</label>
                      <input 
                        type="number"
                        min={0}
                        step="any"
                        value={salePrice}
                        onChange={(e) => setSalePrice(Number(e.target.value))}
                        placeholder="0.00"
                        className="w-full px-3.5 py-2 bg-white border border-sky-300 rounded-xl text-sm font-bold text-sky-800 font-mono focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-indigo-800 mb-1">Precio Medio Mayoreo (+{pricingCfg.markupMedioMayoreo}% auto) ($ MXN)</label>
                      <input 
                        type="number"
                        min={0}
                        step="any"
                        value={halfWholesalePrice}
                        onChange={(e) => setHalfWholesalePrice(Number(e.target.value))}
                        placeholder="0.00"
                        className="w-full px-3.5 py-2 bg-white border border-indigo-300 rounded-xl text-sm font-bold text-indigo-800 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-emerald-800 mb-1">Precio Mayoreo (+{pricingCfg.markupMayoreo}% auto) ($ MXN)</label>
                      <input 
                        type="number"
                        min={0}
                        step="any"
                        value={wholesalePrice}
                        onChange={(e) => setWholesalePrice(Number(e.target.value))}
                        placeholder="0.00"
                        className="w-full px-3.5 py-2 bg-white border border-emerald-300 rounded-xl text-sm font-bold text-emerald-800 font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Lote Proveedor */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Lote del Proveedor</label>
                  <input 
                    type="text"
                    value={loteProveedor}
                    onChange={(e) => setLoteProveedor(e.target.value)}
                    placeholder="Ej. LOT-2026-09"
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                  />
                </div>

                {/* Fecha Caducidad */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Fecha de Caducidad / Vencimiento</label>
                  <input 
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                  />
                </div>

                {/* Notas / Observaciones */}
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Notas / Especificaciones Técnicas</label>
                  <textarea 
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Condiciones de almacenamiento, humedad, temperatura, etc."
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                  />
                </div>

              </div>

              {/* Footer */}
              <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-sm font-medium hover:bg-slate-50 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold shadow-md shadow-amber-500/20 flex items-center gap-2 transition-colors"
                >
                  <Check className="w-4 h-4" />
                  <span>{editingMaterial ? 'Guardar Cambios' : 'Registrar Materia Prima'}</span>
                </button>
              </div>

            </form>

          </div>
        </div>
      )}

      {/* MODAL AJUSTE RÁPIDO DE INVENTARIO */}
      {showAdjustModal && adjustMaterial && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold">
                  <ArrowUpDown className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-800">Ajuste de Stock Físico</h3>
                  <p className="text-xs text-slate-500 truncate max-w-[240px]">{adjustMaterial.name}</p>
                </div>
              </div>
              <button 
                onClick={() => setShowAdjustModal(false)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleApplyAdjustment} className="p-6 space-y-4 text-slate-700">
              
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-center text-xs">
                <span className="text-slate-500">Stock Actual en Sistema:</span>
                <span className="font-bold text-slate-800 font-mono text-sm">{adjustMaterial.stock} {adjustMaterial.unit}</span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Tipo de Ajuste</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setAdjustType('add')}
                    className={`py-2 text-xs font-bold rounded-xl border transition-all ${
                      adjustType === 'add' ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    + Entrada
                  </button>

                  <button
                    type="button"
                    onClick={() => setAdjustType('remove')}
                    className={`py-2 text-xs font-bold rounded-xl border transition-all ${
                      adjustType === 'remove' ? 'bg-rose-50 text-rose-700 border-rose-300' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    - Salida / Merma
                  </button>

                  <button
                    type="button"
                    onClick={() => setAdjustType('set')}
                    className={`py-2 text-xs font-bold rounded-xl border transition-all ${
                      adjustType === 'set' ? 'bg-blue-50 text-blue-700 border-blue-300' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    = Fijar Stock
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {adjustType === 'set' ? `Nuevo Stock Total (${adjustMaterial.unit})` : `Cantidad a ${adjustType === 'add' ? 'Agregar' : 'Restar'} (${adjustMaterial.unit})`}
                </label>
                <input 
                  type="number"
                  min={0}
                  step="any"
                  required
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-base font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Motivo del Ajuste</label>
                <input 
                  type="text"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="Ej. Conteo físico mensual, Merma por derrame..."
                  className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAdjustModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-md shadow-amber-500/20 flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>Aplicar Ajuste</span>
                </button>
              </div>

            </form>

          </div>
        </div>
      )}

      {/* Pricing & Discount Percentage Configuration + Bulk Recalculation Modal */}
      {showBulkRecalcModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-[#032B4E] text-white shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-white/10 text-amber-300 flex items-center justify-center">
                  <Sliders className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">Configurar Porcentajes de Precios y Descuentos</h3>
                  <p className="text-[11px] text-sky-200">Ajusta manualmente los porcentajes y actualiza precios automáticamente</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isBulkRecalculating && setShowBulkRecalcModal(false)}
                className="p-1.5 text-white/70 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700 overflow-y-auto flex-1">
              {/* Sección 1: Porcentajes sobre Precio de Lista */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#032B4E]">
                    1. Aumentos Automáticos sobre Precio de Lista (%)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftMenudeoPct(30);
                      setDraftMedioPct(20);
                      setDraftMayoreoPct(10);
                      setDraftDiscountPresets([5, 10, 15, 20]);
                      setDraftMaxManualDiscount(50);
                    }}
                    className="text-[10px] font-bold text-slate-500 hover:text-[#032B4E] inline-flex items-center gap-1 cursor-pointer"
                    title="Restaurar valores por default"
                  >
                    <RotateCcw className="w-3 h-3" /> Restaurar default
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold text-sky-800 uppercase mb-1">Menudeo (%)</label>
                    <div className="relative">
                      <input
                        type="number"
                        min={0}
                        max={500}
                        step="0.5"
                        value={draftMenudeoPct}
                        onChange={(e) => setDraftMenudeoPct(Number(e.target.value))}
                        className="w-full px-2.5 py-2 pr-6 bg-white border border-sky-300 rounded-lg font-mono font-bold text-sky-900 text-sm focus:outline-none focus:ring-2 focus:ring-sky-400/30"
                      />
                      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-bold text-sky-600">%</span>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-indigo-800 uppercase mb-1">Med. Mayoreo (%)</label>
                    <div className="relative">
                      <input
                        type="number"
                        min={0}
                        max={500}
                        step="0.5"
                        value={draftMedioPct}
                        onChange={(e) => setDraftMedioPct(Number(e.target.value))}
                        className="w-full px-2.5 py-2 pr-6 bg-white border border-indigo-300 rounded-lg font-mono font-bold text-indigo-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400/30"
                      />
                      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-bold text-indigo-600">%</span>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-emerald-800 uppercase mb-1">Mayoreo (%)</label>
                    <div className="relative">
                      <input
                        type="number"
                        min={0}
                        max={500}
                        step="0.5"
                        value={draftMayoreoPct}
                        onChange={(e) => setDraftMayoreoPct(Number(e.target.value))}
                        className="w-full px-2.5 py-2 pr-6 bg-white border border-emerald-300 rounded-lg font-mono font-bold text-emerald-900 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400/30"
                      />
                      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-bold text-emerald-600">%</span>
                    </div>
                  </div>
                </div>

                {/* Vista previa en vivo */}
                {(() => {
                  const preview = calculateTierPricesFromList(100, {
                    menudeo: draftMenudeoPct,
                    medio_mayoreo: draftMedioPct,
                    mayoreo: draftMayoreoPct,
                  });
                  return (
                    <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2">
                      <span className="text-slate-500 font-semibold">Ejemplo Lista $100.00:</span>
                      <div className="flex flex-wrap gap-2.5 font-mono font-bold">
                        <span className="text-sky-700">Men: ${preview.menudeo.toFixed(2)}</span>
                        <span className="text-indigo-700">Med: ${preview.medio_mayoreo.toFixed(2)}</span>
                        <span className="text-emerald-700">May: ${preview.mayoreo.toFixed(2)}</span>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Sección 2: Descuentos Clientes Distinguidos */}
              <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 space-y-3">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-900 block">
                  2. Descuentos a Clientes Distinguidos (Ventas, Notas y Traslados)
                </span>
                <div className="grid grid-cols-4 gap-2">
                  {draftDiscountPresets.map((val, idx) => (
                    <div key={idx}>
                      <label className="block text-[10px] font-bold text-amber-800 mb-1">Botón {idx + 1}</label>
                      <div className="relative">
                        <input
                          type="number"
                          min={1}
                          max={100}
                          step="0.5"
                          value={val}
                          onChange={(e) => {
                            const next = [...draftDiscountPresets];
                            next[idx] = Number(e.target.value);
                            setDraftDiscountPresets(next);
                          }}
                          className="w-full px-2 py-1.5 pr-5 bg-white border border-amber-300 rounded-lg font-mono font-bold text-amber-950 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400/30"
                        />
                        <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-amber-700">%</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-3 bg-white border border-amber-200 rounded-lg px-3 py-2">
                  <div>
                    <span className="font-bold text-slate-800 block">Tope Máximo de Descuento Manual (%)</span>
                    <span className="text-[10px] text-slate-500">En Ventas podrán escribir cualquier % manual libre hasta este tope.</span>
                  </div>
                  <div className="relative w-20 shrink-0">
                    <input
                      type="number"
                      min={1}
                      max={100}
                      step="1"
                      value={draftMaxManualDiscount}
                      onChange={(e) => setDraftMaxManualDiscount(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 pr-6 bg-amber-50 border border-amber-300 rounded-lg font-mono font-extrabold text-amber-900 text-xs text-center focus:outline-none"
                    />
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-amber-700">%</span>
                  </div>
                </div>
              </div>

              {/* Sección 3: Acción sobre el catálogo existente */}
              <div className="space-y-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 block">
                  3. ¿Cómo aplicar al catálogo existente?
                </span>
                <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer">
                  <input
                    type="radio"
                    name="bulkRecalcMode"
                    checked={bulkRecalcMode === 'all'}
                    onChange={() => setBulkRecalcMode('all')}
                    className="mt-0.5 accent-[#032B4E]"
                  />
                  <div>
                    <span className="font-bold text-slate-900 block">Recalcular todo el catálogo automáticamente ({materials.filter(m => m.costPerUnit > 0).length} productos)</span>
                    <span className="text-[11px] text-slate-500">Actualiza Menudeo (+{draftMenudeoPct}%), Med. Mayoreo (+{draftMedioPct}%) y Mayoreo (+{draftMayoreoPct}%) y sincroniza en Supabase.</span>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer">
                  <input
                    type="radio"
                    name="bulkRecalcMode"
                    checked={bulkRecalcMode === 'missing_only'}
                    onChange={() => setBulkRecalcMode('missing_only')}
                    className="mt-0.5 accent-[#032B4E]"
                  />
                  <div>
                    <span className="font-bold text-slate-900 block">Solo productos con precios vacíos</span>
                    <span className="text-[11px] text-slate-500">Conserva precios editados manualmente y solo completa los que estén en $0 o vacíos.</span>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer">
                  <input
                    type="radio"
                    name="bulkRecalcMode"
                    checked={bulkRecalcMode === 'config_only'}
                    onChange={() => setBulkRecalcMode('config_only')}
                    className="mt-0.5 accent-[#032B4E]"
                  />
                  <div>
                    <span className="font-bold text-slate-900 block">Solo guardar porcentajes (sin tocar precios ya guardados)</span>
                    <span className="text-[11px] text-slate-500">Guarda los nuevos porcentajes y descuentos para usarlos de hoy en adelante.</span>
                  </div>
                </label>
              </div>
            </div>

            <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                disabled={isBulkRecalculating}
                onClick={() => setShowBulkRecalcModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 text-xs font-semibold hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isBulkRecalculating}
                onClick={handleBulkRecalculateCatalog}
                className="px-4 py-2 rounded-xl bg-[#032B4E] hover:bg-[#043b6b] text-white text-xs font-bold shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isBulkRecalculating ? 'animate-spin' : ''}`} />
                <span>{isBulkRecalculating ? 'Guardando y Actualizando...' : 'Guardar Porcentajes y Aplicar'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
