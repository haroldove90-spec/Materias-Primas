import React, { useState, useEffect, useMemo } from 'react';
import {
  Beaker,
  ClipboardList,
  Check,
  AlertCircle,
  Plus,
  Layers,
  Package,
  Calendar,
  Activity,
  FileCheck,
  Trash2,
  Download,
  Printer,
  Edit,
  CheckCircle2,
  XCircle,
  X,
  Search,
  RefreshCw,
  Copy,
  Play,
  ListChecks,
  User as UserIcon,
  ArrowRight,
  Clock,
  FlaskConical,
  Save,
  AlertTriangle,
  Droplets
} from 'lucide-react';
import { MockDatabase } from '../data';
import {
  RawMaterial,
  Formula,
  FormulaIngredient,
  FormulaQualityParams,
  ProductionOrder,
  StockMovement,
  User
} from '../types';
import {
  exportToExcel,
  exportToPDF,
  printTableReport,
  printElement,
  MIAULOO_LOGO,
  MIAULOO_ADDRESS
} from '../utils/exportUtils';
import { recordSaveTelemetry } from '../services/supabaseTelemetry';
import {
  fetchFormulasFromSupabase,
  saveFormulaToSupabase,
  deleteFormulaInSupabase,
  fetchProductionOrdersFromSupabase,
  saveProductionOrderToSupabase,
  deleteProductionOrderInSupabase,
  fetchRawMaterialsFromSupabase,
  saveRawMaterialToSupabase,
  saveStockMovementToSupabase,
  fetchUsersFromSupabase
} from '../services/supabaseService';

interface ProductionRoleProps {
  onBack: () => void;
  currentUser: User;
  activeTab?: 'formulas' | 'orders' | 'mrp';
  setActiveTab?: (tab: 'formulas' | 'orders' | 'mrp') => void;
  embeddedInAdmin?: boolean;
}

const UNITS = ['L', 'kg', 'g', 'ml', 'pzs', 'tambo', 'bulto', 'caja', 'bolsa'];

const PRIORITY_META: Record<
  NonNullable<ProductionOrder['priority']>,
  { label: string; className: string }
> = {
  baja: { label: 'Baja', className: 'bg-slate-100 text-slate-700 border-slate-200' },
  normal: { label: 'Normal', className: 'bg-blue-50 text-blue-700 border-blue-200' },
  alta: { label: 'Alta', className: 'bg-amber-100 text-amber-800 border-amber-200' },
  urgente: { label: 'Urgente', className: 'bg-rose-100 text-rose-800 border-rose-200' }
};

const STATUS_META: Record<
  ProductionOrder['status'],
  { label: string; badge: string; cardBorder: string }
> = {
  pending: {
    label: 'Pendiente',
    badge: 'bg-amber-100 text-amber-800 border-amber-200',
    cardBorder: 'border-l-4 border-l-amber-400 border-slate-200'
  },
  in_progress: {
    label: 'En Proceso',
    badge: 'bg-cyan-100 text-cyan-800 border-cyan-200',
    cardBorder: 'border-l-4 border-l-cyan-500 border-slate-200'
  },
  qa: {
    label: 'Control Calidad',
    badge: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    cardBorder: 'border-l-4 border-l-indigo-500 border-slate-200'
  },
  completed: {
    label: 'Terminada',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    cardBorder: 'border-l-4 border-l-emerald-500 border-slate-200'
  },
  cancelled: {
    label: 'Cancelada',
    badge: 'bg-slate-200 text-slate-600 border-slate-300',
    cardBorder: 'border-l-4 border-l-slate-400 border-slate-200 opacity-75'
  }
};

function generateSuggestedLote(): string {
  const now = new Date();
  const y = now.getFullYear().toString().slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rnd = String(Math.floor(100 + Math.random() * 900));
  return `LOT-${y}${m}${d}-${rnd}`;
}

export default function ProductionRole({
  onBack,
  currentUser,
  activeTab: propsActiveTab,
  setActiveTab: propsSetActiveTab,
  embeddedInAdmin = false
}: ProductionRoleProps) {
  // Core Data States
  const [formulas, setFormulas] = useState<Formula[]>([]);
  const [materials, setMaterials] = useState<RawMaterial[]>([]);
  const [productionOrders, setProductionOrders] = useState<ProductionOrder[]>([]);
  const [users, setUsers] = useState<User[]>([]);

  // Navigation & Sync States
  const [internalActiveTab, setInternalActiveTab] = useState<'orders' | 'formulas' | 'mrp'>('orders');
  const activeTab = propsActiveTab && !embeddedInAdmin ? propsActiveTab : internalActiveTab;
  const setActiveTab = (tab: 'orders' | 'formulas' | 'mrp') => {
    setInternalActiveTab(tab);
    if (propsSetActiveTab && !embeddedInAdmin) {
      propsSetActiveTab(tab);
    }
  };

  const [isSyncing, setIsSyncing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filters
  const [orderSearchTerm, setOrderSearchTerm] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | ProductionOrder['status']>('all');
  const [orderActiveFilter, setOrderActiveFilter] = useState<'all' | 'active' | 'inactive'>('active');

  const [formulaSearchTerm, setFormulaSearchTerm] = useState('');
  const [formulaActiveFilter, setFormulaActiveFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [selectedFormulaId, setSelectedFormulaId] = useState<string>('');

  // MRP States
  const [mrpFormulaId, setMrpFormulaId] = useState('');
  const [mrpBatchQty, setMrpBatchQty] = useState<number>(100);

  // Order Create/Edit Modal States
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [editingOrder, setEditingOrder] = useState<ProductionOrder | null>(null);
  const [orderFormulaId, setOrderFormulaId] = useState('');
  const [orderCustomName, setOrderCustomName] = useState('');
  const [orderQty, setOrderQty] = useState<number>(100);
  const [orderUnit, setOrderUnit] = useState<string>('L');
  const [orderLote, setOrderLote] = useState('');
  const [orderOperator, setOrderOperator] = useState('');
  const [orderScheduledDate, setOrderScheduledDate] = useState(new Date().toISOString().split('T')[0]);
  const [orderPriority, setOrderPriority] = useState<NonNullable<ProductionOrder['priority']>>('normal');
  const [orderStatus, setOrderStatus] = useState<ProductionOrder['status']>('pending');
  const [orderNotes, setOrderNotes] = useState('');
  const [orderActive, setOrderActive] = useState(true);

  // Floor Tracking / Execution Modal State
  const [trackingOrderId, setTrackingOrderId] = useState<string | null>(null);
  const [showQaPanel, setShowQaPanel] = useState(false);
  const [qaPh, setQaPh] = useState<number>(7.0);
  const [qaDensity, setQaDensity] = useState<number>(1.0);
  const [qaSolids, setQaSolids] = useState<string>('');
  const [qaColor, setQaColor] = useState<string>('');
  const [qaAppearance, setQaAppearance] = useState<string>('');
  const [qaViscosity, setQaViscosity] = useState<string>('');
  const [qaSensory, setQaSensory] = useState(true);
  const [qaSealing, setQaSealing] = useState(true);
  const [qaWaste, setQaWaste] = useState<number>(0);
  const [qaNotes, setQaNotes] = useState('');
  const [deductInventoryOnClose, setDeductInventoryOnClose] = useState(true);

  // Formula Create/Edit Modal States
  const [showFormulaModal, setShowFormulaModal] = useState(false);
  const [editingFormula, setEditingFormula] = useState<Formula | null>(null);
  const [fName, setFName] = useState('');
  const [fCategory, setFCategory] = useState('General');
  const [fDesc, setFDesc] = useState('');
  const [fBatchSize, setFBatchSize] = useState<number>(100);
  const [fBatchUnit, setFBatchUnit] = useState<string>('L');
  const [fLaborCost, setFLaborCost] = useState<number>(0);
  const [fOtherCost, setFOtherCost] = useState<number>(0);
  const [fActive, setFActive] = useState(true);
  const [fIngredients, setFIngredients] = useState<
    Array<{
      materialId: string;
      materialName: string;
      amountPerBatch: number;
      unit: string;
    }>
  >([]);
  const [fWaterAmount, setFWaterAmount] = useState<number>(0);
  const [fWaterUnit, setFWaterUnit] = useState<string>('L');
  const [fWaterType, setFWaterType] = useState<string>('Agua purificada');
  const [fSteps, setFSteps] = useState<string[]>(['']);
  const [fQualityParams, setFQualityParams] = useState<FormulaQualityParams>({
    pH: '',
    solids: '',
    density: '',
    color: '',
    appearance: '',
    viscosity: ''
  });

  // Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<
    { type: 'order'; id: string; label: string } | { type: 'formula'; id: string; label: string } | null
  >(null);

  const showNotice = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback(prev => (prev?.text === text ? null : prev));
    }, 4500);
  };

  // Load Local + Authoritative Supabase Sync
  const loadDatabase = async (showToast = false) => {
    const localFormulas = MockDatabase.getFormulas();
    const localMaterials = MockDatabase.getRawMaterials();
    const localOrders = MockDatabase.getProductionOrders();
    const localUsers = MockDatabase.getUsers().filter(u => u.active !== false);

    setFormulas(localFormulas);
    setMaterials(localMaterials);
    setProductionOrders(localOrders);
    setUsers(localUsers);

    if (localFormulas.length > 0 && !selectedFormulaId) {
      setSelectedFormulaId(localFormulas[0].id);
    }
    if (localFormulas.length > 0 && !mrpFormulaId) {
      setMrpFormulaId(localFormulas[0].id);
    }

    setIsSyncing(true);
    try {
      const [formRes, matRes, ordRes, usrRes] = await Promise.all([
        fetchFormulasFromSupabase(),
        fetchRawMaterialsFromSupabase(),
        fetchProductionOrdersFromSupabase(),
        fetchUsersFromSupabase().catch(() => ({ success: false, data: [] as User[] }))
      ]);

      if (formRes.success && formRes.data) {
        const localById = new Map(localFormulas.map(lf => [lf.id, lf]));
        const mergedFormulas: Formula[] = formRes.data.map(cf => {
          const lf = localById.get(cf.id);
          return {
            ...cf,
            waterAmount: cf.waterAmount !== undefined ? cf.waterAmount : (lf?.waterAmount ?? 0),
            waterUnit: cf.waterUnit !== undefined ? cf.waterUnit : (lf?.waterUnit || 'L'),
            waterType: cf.waterType !== undefined ? cf.waterType : (lf?.waterType || ''),
            qualityParams: cf.qualityParams !== undefined ? cf.qualityParams : lf?.qualityParams
          };
        });
        MockDatabase.saveFormulas(mergedFormulas);
        setFormulas(mergedFormulas);
        if (mergedFormulas.length > 0) {
          setSelectedFormulaId(prev =>
            prev && mergedFormulas.some(f => f.id === prev) ? prev : mergedFormulas[0].id
          );
          setMrpFormulaId(prev =>
            prev && mergedFormulas.some(f => f.id === prev) ? prev : mergedFormulas[0].id
          );
        }
      }
      if (matRes.success && matRes.data) {
        MockDatabase.saveRawMaterials(matRes.data);
        setMaterials(matRes.data);
      }
      if (ordRes.success && ordRes.data) {
        MockDatabase.saveProductionOrders(ordRes.data);
        setProductionOrders(ordRes.data);
      }
      if (usrRes.success && usrRes.data && usrRes.data.length > 0) {
        MockDatabase.saveUsers(usrRes.data);
        setUsers(usrRes.data.filter(u => u.active !== false));
      }

      if (showToast) {
        if (formRes.success && ordRes.success) {
          showNotice(
            'success',
            `Producción sincronizada con Supabase (${ordRes.data?.length ?? 0} órdenes, ${formRes.data?.length ?? 0} fórmulas).`
          );
        } else {
          showNotice(
            'error',
            ordRes.error || formRes.error || 'No se pudo sincronizar completamente con Supabase.'
          );
        }
      }
    } catch {
      if (showToast) {
        showNotice('error', 'Error de conexión con Supabase. Mostrando respaldo local.');
      }
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    loadDatabase(false);
  }, []);

  // Active materials available for formulas (ALL real inventory items, no 'mat-' prefix bug!)
  const activeMaterials = useMemo(
    () =>
      [...materials]
        .filter(m => m.active !== false)
        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es')),
    [materials]
  );

  // Active operators (Production role first, then other active employees)
  const operatorOptions = useMemo(() => {
    const prodUsers = users.filter(u => u.role === 'production');
    const others = users.filter(u => u.role !== 'production');
    return [...prodUsers, ...others];
  }, [users]);

  // Ingredient helper: calculate exact amount needed for a given target batch size
  const getIngredientAmountForBatch = (
    ing: FormulaIngredient,
    formula: Formula,
    targetQty: number
  ): number => {
    const baseBatch = Number(formula.batchSizeLiters || 100);
    if (baseBatch <= 0) return 0;
    const baseAmount =
      ing.amountPerBatch !== undefined && ing.amountPerBatch !== null
        ? Number(ing.amountPerBatch)
        : ing.amountPerThousandLiters
        ? (Number(ing.amountPerThousandLiters) / 1000) * baseBatch
        : (Number(ing.percentage || 0) / 100) * baseBatch;
    const scaled = (baseAmount / baseBatch) * targetQty;
    return Math.round((scaled + Number.EPSILON) * 1000) / 1000;
  };

  const resolveIngredientMeta = (ing: FormulaIngredient) => {
    const mat = materials.find(m => m.id === ing.materialId);
    return {
      material: mat || null,
      name: mat?.name || ing.materialName || ing.materialId || 'Insumo',
      unit: ing.unit || mat?.unit || 'kg',
      costPerUnit: Number(mat?.costPerUnit || 0),
      currentStock: mat ? Number(mat.stock || 0) : null
    };
  };

  const getFormulaCost = (formula: Formula): number => {
    const baseBatch = Number(formula.batchSizeLiters || 100);
    const ingredientsCost = (formula.ingredients || []).reduce((sum, ing) => {
      const qty = getIngredientAmountForBatch(ing, formula, baseBatch);
      const { costPerUnit } = resolveIngredientMeta(ing);
      return sum + qty * costPerUnit;
    }, 0);
    const packagingCost = (formula.packaging || []).reduce(
      (sum, p) => sum + Number(p.quantity || 0) * Number(p.cost || 0),
      0
    );
    return ingredientsCost + packagingCost + Number(formula.laborCost || 0) + Number(formula.otherCost || 0);
  };

  // =========================================================================
  // ORDER CRUD HANDLERS
  // =========================================================================
  const handleOpenCreateOrder = (presetFormula?: Formula, presetQty?: number) => {
    const activeFormulas = formulas.filter(f => f.active !== false);
    const initialFormula = presetFormula || activeFormulas[0] || null;
    setEditingOrder(null);
    setOrderFormulaId(initialFormula ? initialFormula.id : '');
    setOrderCustomName(initialFormula ? '' : '');
    setOrderQty(presetQty ?? (initialFormula?.batchSizeLiters || 100));
    setOrderUnit(initialFormula?.batchUnit || 'L');
    setOrderLote(generateSuggestedLote());
    const defaultOp =
      currentUser.role === 'production'
        ? currentUser.name
        : operatorOptions.find(u => u.role === 'production')?.name || currentUser.name;
    setOrderOperator(defaultOp);
    setOrderScheduledDate(new Date().toISOString().split('T')[0]);
    setOrderPriority('normal');
    setOrderStatus('pending');
    setOrderNotes('');
    setOrderActive(true);
    setShowOrderModal(true);
  };

  const handleOpenEditOrder = (order: ProductionOrder) => {
    const linkedFormula = formulas.find(f => f.id === order.formulaId);
    setEditingOrder(order);
    setOrderFormulaId(linkedFormula ? linkedFormula.id : order.formulaId ? '' : '');
    setOrderCustomName(linkedFormula ? '' : order.formulaName || '');
    setOrderQty(Number(order.quantityLiters || 100));
    setOrderUnit(order.unit || linkedFormula?.batchUnit || 'L');
    setOrderLote(order.lote || generateSuggestedLote());
    setOrderOperator(order.operator || currentUser.name);
    setOrderScheduledDate(
      order.scheduledDate ||
        (order.createdAt ? order.createdAt.split('T')[0] : new Date().toISOString().split('T')[0])
    );
    setOrderPriority(order.priority || 'normal');
    setOrderStatus(order.status || 'pending');
    setOrderNotes(order.notes || '');
    setOrderActive(order.active !== false);
    setShowOrderModal(true);
  };

  const handleSaveOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const linkedFormula = formulas.find(f => f.id === orderFormulaId);
    const resolvedName = linkedFormula?.name || orderCustomName.trim();

    if (!resolvedName) {
      showNotice('error', 'Selecciona una fórmula o escribe el nombre del producto a fabricar.');
      return;
    }
    if (!orderQty || Number(orderQty) <= 0) {
      showNotice('error', 'Ingresa una cantidad/volumen mayor a cero.');
      return;
    }

    setIsSaving(true);
    const prevCount = productionOrders.length;

    const record: ProductionOrder = editingOrder
      ? {
          ...editingOrder,
          formulaId: linkedFormula ? linkedFormula.id : editingOrder.formulaId || '',
          formulaName: resolvedName,
          quantityLiters: Number(orderQty),
          unit: orderUnit || 'L',
          lote: orderLote.trim() || editingOrder.lote || generateSuggestedLote(),
          operator: orderOperator.trim() || currentUser.name,
          scheduledDate: orderScheduledDate || undefined,
          priority: orderPriority,
          status: orderStatus,
          notes: orderNotes.trim(),
          active: orderActive,
          startedAt:
            orderStatus === 'in_progress' && !editingOrder.startedAt
              ? new Date().toISOString()
              : editingOrder.startedAt,
          completedAt:
            orderStatus === 'completed' && !editingOrder.completedAt
              ? new Date().toISOString()
              : editingOrder.completedAt
        }
      : {
          id: `OP-${Date.now().toString().slice(-6)}`,
          lote: orderLote.trim() || generateSuggestedLote(),
          formulaId: linkedFormula ? linkedFormula.id : '',
          formulaName: resolvedName,
          quantityLiters: Number(orderQty),
          unit: orderUnit || linkedFormula?.batchUnit || 'L',
          status: orderStatus,
          priority: orderPriority,
          scheduledDate: orderScheduledDate || new Date().toISOString().split('T')[0],
          createdAt: new Date().toISOString(),
          startedAt: orderStatus === 'in_progress' ? new Date().toISOString() : undefined,
          completedAt: orderStatus === 'completed' ? new Date().toISOString() : undefined,
          preCheckPassed: false,
          operator: orderOperator.trim() || currentUser.name,
          notes: orderNotes.trim(),
          checkedIngredients: [],
          completedSteps: [],
          wasteQuantity: 0,
          active: orderActive
        };

    const updatedOrders = editingOrder
      ? productionOrders.map(o => (o.id === editingOrder.id ? record : o))
      : [record, ...productionOrders];

    MockDatabase.saveProductionOrders(updatedOrders);
    setProductionOrders(updatedOrders);

    const cloudRes = await saveProductionOrderToSupabase(record);

    MockDatabase.addAuditLog(
      currentUser.name,
      editingOrder ? 'Editó Orden de Producción' : 'Creó Orden de Producción',
      'Producción',
      `Folio: ${record.id} • Producto: ${resolvedName} • Cantidad: ${record.quantityLiters} ${record.unit} • Operador: ${record.operator}`
    );

    recordSaveTelemetry({
      table: 'production_orders',
      folio: record.id,
      action: editingOrder ? 'Orden de Producción Actualizada' : 'Orden de Producción Creada',
      countBefore: prevCount,
      countAfter: updatedOrders.length,
      status: cloudRes.success ? 'success' : 'error',
      payloadSummary: `${resolvedName} • ${record.quantityLiters} ${record.unit} • Lote ${record.lote}`,
      errorMessage: cloudRes.error,
      source: 'cloud_sync'
    });

    setIsSaving(false);
    setShowOrderModal(false);
    setEditingOrder(null);

    if (cloudRes.success) {
      showNotice(
        'success',
        editingOrder
          ? `Orden ${record.id} actualizada y sincronizada en Supabase.`
          : `Orden ${record.id} creada y sincronizada en Supabase.`
      );
    } else {
      showNotice('error', `Guardada localmente, pero hubo aviso en Supabase: ${cloudRes.error}`);
    }
  };

  const handleQuickOrderStatus = async (
    order: ProductionOrder,
    newStatus: ProductionOrder['status']
  ) => {
    const updated: ProductionOrder = {
      ...order,
      status: newStatus,
      startedAt: newStatus === 'in_progress' && !order.startedAt ? new Date().toISOString() : order.startedAt,
      completedAt: newStatus === 'completed' && !order.completedAt ? new Date().toISOString() : order.completedAt,
      lote: order.lote || generateSuggestedLote()
    };

    const nextList = productionOrders.map(o => (o.id === order.id ? updated : o));
    MockDatabase.saveProductionOrders(nextList);
    setProductionOrders(nextList);

    const res = await saveProductionOrderToSupabase(updated);
    if (res.success) {
      showNotice('success', `Orden ${order.id} actualizada a "${STATUS_META[newStatus].label}".`);
    } else {
      showNotice('error', `Cambio local guardado; error nube: ${res.error}`);
    }
  };

  const handleToggleOrderActive = async (order: ProductionOrder) => {
    const updated: ProductionOrder = { ...order, active: order.active === false };
    const nextList = productionOrders.map(o => (o.id === order.id ? updated : o));
    MockDatabase.saveProductionOrders(nextList);
    setProductionOrders(nextList);
    const res = await saveProductionOrderToSupabase(updated);
    if (!res.success) {
      showNotice('error', `Error sincronizando estatus en Supabase: ${res.error}`);
    }
  };

  // =========================================================================
  // FLOOR TRACKING (CHECKLIST & QA CLOSURE)
  // =========================================================================
  const trackingOrder = useMemo(
    () => productionOrders.find(o => o.id === trackingOrderId) || null,
    [productionOrders, trackingOrderId]
  );

  const handleOpenTracking = (order: ProductionOrder) => {
    setTrackingOrderId(order.id);
    setShowQaPanel(order.status === 'qa');
    setQaPh(order.qaCheck?.pH ?? 7.0);
    setQaDensity(order.qaCheck?.density ?? 1.0);
    setQaSolids(order.qaCheck?.solids || '');
    setQaColor(order.qaCheck?.color || '');
    setQaAppearance(order.qaCheck?.appearance || '');
    setQaViscosity(order.qaCheck?.viscosity || '');
    setQaSensory(order.qaCheck?.sensoryPassed ?? order.qaCheck?.sensoryCheck ?? true);
    setQaSealing(order.qaCheck?.sealingPassed ?? order.qaCheck?.sealingCheck ?? true);
    setQaWaste(Number(order.wasteQuantity || 0));
    setQaNotes(order.qaCheck?.notes || '');
    setDeductInventoryOnClose(true);
  };

  const persistTrackingUpdate = async (updatedOrder: ProductionOrder) => {
    const nextList = productionOrders.map(o => (o.id === updatedOrder.id ? updatedOrder : o));
    MockDatabase.saveProductionOrders(nextList);
    setProductionOrders(nextList);
    await saveProductionOrderToSupabase(updatedOrder);
  };

  const handleToggleIngredientCheck = async (order: ProductionOrder, key: string) => {
    const current = order.checkedIngredients || [];
    const nextChecked = current.includes(key)
      ? current.filter(k => k !== key)
      : [...current, key];
    const updated: ProductionOrder = {
      ...order,
      checkedIngredients: nextChecked,
      status: order.status === 'pending' ? 'in_progress' : order.status,
      startedAt: order.startedAt || new Date().toISOString()
    };
    await persistTrackingUpdate(updated);
  };

  const handleToggleStepCheck = async (order: ProductionOrder, stepIdx: number) => {
    const current = order.completedSteps || [];
    const nextSteps = current.includes(stepIdx)
      ? current.filter(i => i !== stepIdx)
      : [...current, stepIdx];
    const updated: ProductionOrder = {
      ...order,
      completedSteps: nextSteps,
      status: order.status === 'pending' ? 'in_progress' : order.status,
      startedAt: order.startedAt || new Date().toISOString()
    };
    await persistTrackingUpdate(updated);
  };

  const handleStartOrderOnFloor = async (order: ProductionOrder) => {
    const updated: ProductionOrder = {
      ...order,
      status: 'in_progress',
      preCheckPassed: true,
      startedAt: order.startedAt || new Date().toISOString(),
      lote: order.lote || generateSuggestedLote()
    };
    await persistTrackingUpdate(updated);
    showNotice('success', `Orden ${order.id} iniciada en planta (Lote ${updated.lote}).`);
  };

  const handleCloseOrderWithQA = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackingOrder) return;

    setIsSaving(true);
    const linkedFormula = formulas.find(f => f.id === trackingOrder.formulaId);
    const finalLote = trackingOrder.lote || generateSuggestedLote();

    // Deduct linked inventory materials and record Kardex movements if requested
    if (deductInventoryOnClose && linkedFormula && trackingOrder.status !== 'completed') {
      const currentMats = [...materials];
      const currentMovs = MockDatabase.getStockMovements();
      const newMovs: StockMovement[] = [];
      const changedMats: RawMaterial[] = [];

      for (const ing of linkedFormula.ingredients || []) {
        const matIndex = currentMats.findIndex(m => m.id === ing.materialId);
        if (matIndex === -1) continue;
        const consumed = getIngredientAmountForBatch(ing, linkedFormula, trackingOrder.quantityLiters);
        if (consumed <= 0) continue;

        const updatedMat: RawMaterial = {
          ...currentMats[matIndex],
          stock: Math.max(0, Math.round((Number(currentMats[matIndex].stock || 0) - consumed) * 1000) / 1000)
        };
        currentMats[matIndex] = updatedMat;
        changedMats.push(updatedMat);

        newMovs.push({
          id: `mov-prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          materialId: updatedMat.id,
          type: 'salida_produccion',
          quantity: consumed,
          date: new Date().toISOString(),
          lote: finalLote,
          user: currentUser.name,
          notes: `Consumo Producción ${trackingOrder.id} (${linkedFormula.name} • ${trackingOrder.quantityLiters} ${trackingOrder.unit || linkedFormula.batchUnit || 'L'})`
        });
      }

      if (changedMats.length > 0) {
        MockDatabase.saveRawMaterials(currentMats);
        setMaterials(currentMats);
        MockDatabase.saveStockMovements([...newMovs, ...currentMovs]);
        await Promise.all([
          ...changedMats.map(m => saveRawMaterialToSupabase(m).catch(() => {})),
          ...newMovs.map(mv => saveStockMovementToSupabase(mv).catch(() => {}))
        ]);
      }
    }

    const closedOrder: ProductionOrder = {
      ...trackingOrder,
      lote: finalLote,
      status: 'completed',
      preCheckPassed: true,
      startedAt: trackingOrder.startedAt || new Date().toISOString(),
      completedAt: new Date().toISOString(),
      wasteQuantity: Number(qaWaste || 0),
      qaCheck: {
        pH: Number(qaPh),
        density: Number(qaDensity),
        solids: qaSolids.trim() || undefined,
        color: qaColor.trim() || undefined,
        appearance: qaAppearance.trim() || undefined,
        viscosity: qaViscosity.trim() || undefined,
        sensoryCheck: qaSensory,
        sensoryPassed: qaSensory,
        sealingCheck: qaSealing,
        sealingPassed: qaSealing,
        passed: qaSensory && qaSealing,
        checkedBy: currentUser.name,
        checkedAt: new Date().toISOString(),
        notes: qaNotes.trim()
      }
    };

    const nextOrders = productionOrders.map(o => (o.id === closedOrder.id ? closedOrder : o));
    MockDatabase.saveProductionOrders(nextOrders);
    setProductionOrders(nextOrders);

    const cloudRes = await saveProductionOrderToSupabase(closedOrder);

    MockDatabase.addAuditLog(
      currentUser.name,
      'Cerró Orden de Producción con Control de Calidad',
      'Producción',
      `Folio: ${closedOrder.id} • Lote: ${finalLote} • Cantidad: ${closedOrder.quantityLiters} ${closedOrder.unit || 'L'} • Merma: ${qaWaste}`
    );

    setIsSaving(false);
    setShowQaPanel(false);
    setTrackingOrderId(null);

    if (cloudRes.success) {
      showNotice(
        'success',
        `Orden ${closedOrder.id} cerrada (Lote ${finalLote})${
          deductInventoryOnClose && linkedFormula ? ' e insumos descontados del Kárdex en Supabase.' : '.'
        }`
      );
    } else {
      showNotice('error', `Orden cerrada localmente; error al sincronizar nube: ${cloudRes.error}`);
    }
  };

  const getScaledWaterAmount = (formula: Formula | null | undefined, targetBatchQty: number): number => {
    if (!formula) return 0;
    const baseWater = Number(formula.waterAmount || 0);
    if (baseWater <= 0) return 0;
    const baseBatch = Number(formula.batchSizeLiters || 100);
    if (baseBatch <= 0) return baseWater;
    return Math.round(((baseWater / baseBatch) * targetBatchQty) * 1000) / 1000;
  };

  const hasQualityParams = (qp?: FormulaQualityParams | null): boolean => {
    if (!qp) return false;
    return Boolean(
      qp.pH?.trim() ||
      qp.solids?.trim() ||
      qp.density?.trim() ||
      qp.color?.trim() ||
      qp.appearance?.trim() ||
      qp.viscosity?.trim()
    );
  };

  // =========================================================================
  // FORMULA CRUD HANDLERS
  // =========================================================================
  const handleOpenCreateFormula = () => {
    setEditingFormula(null);
    setFName('');
    setFCategory('Limpieza / Químicos');
    setFDesc('');
    setFBatchSize(100);
    setFBatchUnit('L');
    setFLaborCost(0);
    setFOtherCost(0);
    setFActive(true);
    const firstMat = activeMaterials[0];
    setFIngredients([
      {
        materialId: firstMat ? firstMat.id : 'custom',
        materialName: firstMat ? firstMat.name : '',
        amountPerBatch: 10,
        unit: firstMat?.unit || 'L'
      }
    ]);
    setFWaterAmount(0);
    setFWaterUnit('L');
    setFWaterType('Agua purificada');
    setFSteps([
      'Verificar limpieza de tanque y báscula antes de iniciar.',
      'Dosificar y pesar los insumos según cantidades del lote.',
      'Mezclar homogéneamente y validar parámetros finales del producto terminado.'
    ]);
    setFQualityParams({
      pH: '',
      solids: '',
      density: '',
      color: '',
      appearance: '',
      viscosity: ''
    });
    setShowFormulaModal(true);
  };

  const handleOpenEditFormula = (formula: Formula) => {
    const baseBatch = Number(formula.batchSizeLiters || 100);
    setEditingFormula(formula);
    setFName(formula.name);
    setFCategory(formula.category || 'General');
    setFDesc(formula.description || '');
    setFBatchSize(baseBatch);
    setFBatchUnit(formula.batchUnit || 'L');
    setFLaborCost(Number(formula.laborCost || 0));
    setFOtherCost(Number(formula.otherCost || 0));
    setFActive(formula.active !== false);

    const mappedIngs = (formula.ingredients || []).map(ing => {
      const mat = materials.find(m => m.id === ing.materialId);
      const amt = getIngredientAmountForBatch(ing, formula, baseBatch);
      return {
        materialId: mat ? mat.id : 'custom',
        materialName: mat ? mat.name : ing.materialName || ing.materialId || '',
        amountPerBatch: amt,
        unit: ing.unit || mat?.unit || formula.batchUnit || 'kg'
      };
    });

    setFIngredients(
      mappedIngs.length > 0
        ? mappedIngs
        : [{ materialId: activeMaterials[0]?.id || 'custom', materialName: activeMaterials[0]?.name || '', amountPerBatch: 10, unit: 'L' }]
    );
    setFWaterAmount(Number(formula.waterAmount || 0));
    setFWaterUnit(formula.waterUnit || 'L');
    setFWaterType(formula.waterType || 'Agua purificada');
    setFSteps(formula.steps && formula.steps.length > 0 ? [...formula.steps] : ['']);
    setFQualityParams({
      pH: formula.qualityParams?.pH || '',
      solids: formula.qualityParams?.solids || '',
      density: formula.qualityParams?.density || '',
      color: formula.qualityParams?.color || '',
      appearance: formula.qualityParams?.appearance || '',
      viscosity: formula.qualityParams?.viscosity || ''
    });
    setShowFormulaModal(true);
  };

  const handleDuplicateFormula = async (formula: Formula) => {
    const copy: Formula = {
      ...JSON.parse(JSON.stringify(formula)),
      id: `f-${Date.now()}`,
      name: `${formula.name} (Copia)`,
      active: true
    };
    const nextList = [copy, ...formulas];
    MockDatabase.saveFormulas(nextList);
    setFormulas(nextList);
    setSelectedFormulaId(copy.id);
    const res = await saveFormulaToSupabase(copy);
    showNotice(
      res.success ? 'success' : 'error',
      res.success
        ? `Fórmula duplicada como "${copy.name}".`
        : `Duplicada localmente; aviso nube: ${res.error}`
    );
  };

  const handleSaveFormula = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fName.trim()) {
      showNotice('error', 'El nombre de la fórmula es obligatorio.');
      return;
    }
    const cleanBatchSize = Number(fBatchSize);
    if (!cleanBatchSize || cleanBatchSize <= 0) {
      showNotice('error', 'El tamaño de lote base debe ser mayor a cero.');
      return;
    }

    const validIngs = fIngredients.filter(
      ing => Number(ing.amountPerBatch) > 0 && (ing.materialId !== 'custom' || ing.materialName.trim())
    );
    if (validIngs.length === 0) {
      showNotice('error', 'Agrega al menos un insumo o materia prima con cantidad mayor a cero.');
      return;
    }

    setIsSaving(true);
    const totalIngQty = validIngs.reduce((sum, i) => sum + Number(i.amountPerBatch || 0), 0);

    const formattedIngredients: FormulaIngredient[] = validIngs.map(ing => {
      const mat = materials.find(m => m.id === ing.materialId);
      const amt = Number(ing.amountPerBatch || 0);
      const pct = totalIngQty > 0 ? Math.round(((amt / totalIngQty) * 100) * 100) / 100 : 0;
      const perThousand = Math.round(((amt / cleanBatchSize) * 1000) * 1000) / 1000;
      return {
        materialId: ing.materialId === 'custom' ? `custom-${ing.materialName.trim().toLowerCase().replace(/\s+/g, '-')}` : ing.materialId,
        materialName: mat ? mat.name : ing.materialName.trim(),
        percentage: pct,
        amountPerBatch: amt,
        amountPerThousandLiters: perThousand,
        unit: ing.unit || mat?.unit || fBatchUnit || 'kg'
      };
    });

    const cleanSteps = fSteps.map(s => s.trim()).filter(Boolean);
    const cleanWaterAmount = Math.max(0, Number(fWaterAmount || 0));
    const cleanQualityParams: FormulaQualityParams = {
      pH: (fQualityParams.pH || '').trim(),
      solids: (fQualityParams.solids || '').trim(),
      density: (fQualityParams.density || '').trim(),
      color: (fQualityParams.color || '').trim(),
      appearance: (fQualityParams.appearance || '').trim(),
      viscosity: (fQualityParams.viscosity || '').trim()
    };

    const formulaRecord: Formula = {
      id: editingFormula ? editingFormula.id : `f-${Date.now()}`,
      name: fName.trim(),
      category: fCategory.trim() || 'General',
      description: fDesc.trim(),
      batchSizeLiters: cleanBatchSize,
      batchUnit: fBatchUnit || 'L',
      ingredients: formattedIngredients,
      waterAmount: cleanWaterAmount,
      waterUnit: fWaterUnit || 'L',
      waterType: cleanWaterAmount > 0 ? (fWaterType.trim() || 'Agua') : '',
      packaging: editingFormula?.packaging || [],
      steps: cleanSteps,
      qualityParams: cleanQualityParams,
      laborCost: Number(fLaborCost || 0),
      otherCost: Number(fOtherCost || 0),
      active: fActive
    };

    const nextList = editingFormula
      ? formulas.map(f => (f.id === editingFormula.id ? formulaRecord : f))
      : [formulaRecord, ...formulas];

    MockDatabase.saveFormulas(nextList);
    setFormulas(nextList);
    setSelectedFormulaId(formulaRecord.id);

    const cloudRes = await saveFormulaToSupabase(formulaRecord);

    MockDatabase.addAuditLog(
      currentUser.name,
      editingFormula ? 'Editó Fórmula / Receta' : 'Creó Nueva Fórmula / Receta',
      'Producción',
      `Fórmula: ${formulaRecord.name} • Lote base: ${formulaRecord.batchSizeLiters} ${formulaRecord.batchUnit} • ${formattedIngredients.length} insumos${cleanWaterAmount > 0 ? ` • Agua: ${cleanWaterAmount} ${formulaRecord.waterUnit}` : ''}`
    );

    setIsSaving(false);
    setShowFormulaModal(false);
    setEditingFormula(null);

    if (cloudRes.success) {
      showNotice(
        'success',
        editingFormula
          ? `Fórmula "${formulaRecord.name}" actualizada y sincronizada en Supabase.`
          : `Fórmula "${formulaRecord.name}" guardada y sincronizada en Supabase.`
      );
    } else {
      showNotice('error', `Fórmula guardada localmente; aviso nube: ${cloudRes.error}`);
    }
  };

  const handleToggleFormulaActive = async (formula: Formula) => {
    const updated: Formula = { ...formula, active: formula.active === false };
    const nextList = formulas.map(f => (f.id === formula.id ? updated : f));
    MockDatabase.saveFormulas(nextList);
    setFormulas(nextList);
    const res = await saveFormulaToSupabase(updated);
    if (!res.success) {
      showNotice('error', `Error al actualizar fórmula en Supabase: ${res.error}`);
    }
  };

  // =========================================================================
  // DELETE CONFIRMATION HANDLER
  // =========================================================================
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsSaving(true);

    if (deleteTarget.type === 'order') {
      const nextOrders = productionOrders.filter(o => o.id !== deleteTarget.id);
      MockDatabase.saveProductionOrders(nextOrders);
      setProductionOrders(nextOrders);
      const res = await deleteProductionOrderInSupabase(deleteTarget.id);
      MockDatabase.addAuditLog(
        currentUser.name,
        'Eliminó Orden de Producción',
        'Producción',
        `Folio: ${deleteTarget.id} (${deleteTarget.label})`
      );
      showNotice(
        res.success ? 'success' : 'error',
        res.success
          ? `Orden ${deleteTarget.id} eliminada de local y Supabase.`
          : `Orden eliminada localmente; error nube: ${res.error}`
      );
    } else {
      const nextFormulas = formulas.filter(f => f.id !== deleteTarget.id);
      MockDatabase.saveFormulas(nextFormulas);
      setFormulas(nextFormulas);
      if (selectedFormulaId === deleteTarget.id) {
        setSelectedFormulaId(nextFormulas[0]?.id || '');
      }
      const res = await deleteFormulaInSupabase(deleteTarget.id);
      MockDatabase.addAuditLog(
        currentUser.name,
        'Eliminó Fórmula / Receta',
        'Producción',
        `Receta: ${deleteTarget.label}`
      );
      showNotice(
        res.success ? 'success' : 'error',
        res.success
          ? `Fórmula "${deleteTarget.label}" eliminada de local y Supabase.`
          : `Eliminada localmente; error nube: ${res.error}`
      );
    }

    setIsSaving(false);
    setDeleteTarget(null);
  };

  // =========================================================================
  // PRINTABLE ORDER / RECIPE SHEET
  // =========================================================================
  const handlePrintProductionOrder = (order: ProductionOrder) => {
    const formula = formulas.find(f => f.id === order.formulaId);
    const unit = order.unit || formula?.batchUnit || 'L';
    const titleName = formula?.name || order.formulaName || 'Producto sin fórmula';

    const scaledWater = getScaledWaterAmount(formula, order.quantityLiters);
    const waterUnit = formula?.waterUnit || 'L';
    const waterLabel = formula?.waterType?.trim() || 'Agua';
    const waterDone = (order.checkedIngredients || []).includes('water-item');
    const waterRow =
      scaledWater > 0
        ? `
          <tr style="border-bottom: 1px solid #cbd5e1; background: #f0f9ff;">
            <td style="padding: 7px; text-align: center;">${waterDone ? '☑' : '☐'}</td>
            <td style="padding: 7px; font-weight: 700; color: #0369a1;">${waterLabel} <span style="font-size: 9px; font-weight: 600; color: #0284c7;">(Sin inventario)</span></td>
            <td style="padding: 7px; text-align: right; font-weight: 700; color: #0369a1;">${scaledWater} ${waterUnit}</td>
            <td style="padding: 7px; text-align: center; color: #0284c7;">Agua</td>
          </tr>`
        : '';

    const ingRows = formula
      ? (formula.ingredients || [])
          .map((ing, i) => {
            const meta = resolveIngredientMeta(ing);
            const qty = getIngredientAmountForBatch(ing, formula, order.quantityLiters);
            const done = (order.checkedIngredients || []).includes(`${ing.materialId}-${i}`);
            return `
              <tr style="border-bottom: 1px solid #cbd5e1;">
                <td style="padding: 7px; text-align: center;">${done ? '☑' : '☐'}</td>
                <td style="padding: 7px; font-weight: 600;">${meta.name}</td>
                <td style="padding: 7px; text-align: right; font-weight: 700;">${qty} ${meta.unit}</td>
                <td style="padding: 7px; text-align: center;">${ing.percentage ? `${ing.percentage}%` : '-'}</td>
              </tr>`;
          })
          .join('') + waterRow
      : `<tr><td colspan="4" style="padding: 10px; text-align: center; color: #64748b;">Orden libre sin fórmula vinculada.</td></tr>`;

    const stepsRows =
      formula?.steps && formula.steps.length > 0
        ? formula.steps
            .map((step, i) => {
              const done = (order.completedSteps || []).includes(i);
              return `<li style="margin-bottom: 6px;"><strong>${done ? '[✓]' : '[ ]'} Paso ${i + 1}:</strong> ${step}</li>`;
            })
            .join('')
        : '<li>Seguir procedimiento estándar de planta y registrar calidad al finalizar.</li>';

    const qp = formula?.qualityParams;
    const qpBlock = hasQualityParams(qp)
      ? `
        <h3 style="font-size: 12px; text-transform: uppercase; color: #032B4E; margin-bottom: 6px;">3. Parámetros de Calidad del Producto Terminado</h3>
        <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; background: #eef2ff; border: 1px solid #c7d2fe; border-radius: 8px; padding: 10px; margin-bottom: 18px; font-size: 11px;">
          <div><span style="color:#4338ca; display:block; font-size:9px; font-weight:700;">pH</span><strong>${qp?.pH || '—'}</strong></div>
          <div><span style="color:#4338ca; display:block; font-size:9px; font-weight:700;">SÓLIDOS</span><strong>${qp?.solids || '—'}</strong></div>
          <div><span style="color:#4338ca; display:block; font-size:9px; font-weight:700;">DENSIDAD</span><strong>${qp?.density || '—'}</strong></div>
          <div><span style="color:#4338ca; display:block; font-size:9px; font-weight:700;">COLOR</span><strong>${qp?.color || '—'}</strong></div>
          <div><span style="color:#4338ca; display:block; font-size:9px; font-weight:700;">ASPECTO</span><strong>${qp?.appearance || '—'}</strong></div>
          <div><span style="color:#4338ca; display:block; font-size:9px; font-weight:700;">VISCOSIDAD</span><strong>${qp?.viscosity || '—'}</strong></div>
        </div>`
      : '';

    printElement(`
      <div style="font-family: system-ui, sans-serif; color: #0f172a; max-width: 780px; margin: 0 auto; padding: 18px;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #032B4E; padding-bottom: 12px; margin-bottom: 16px;">
          <div style="display: flex; align-items: center; gap: 12px;">
            <img src="${MIAULOO_LOGO}" alt="Miauloo" style="height: 48px; width: auto;" />
            <div>
              <div style="font-size: 10px; font-weight: 800; color: #0284c7; letter-spacing: 0.8px;">MIAULOO • ORDEN DE FABRICACIÓN Y SEGUIMIENTO</div>
              <h2 style="margin: 2px 0 0; font-size: 18px; color: #032B4E;">${titleName}</h2>
            </div>
          </div>
          <div style="text-align: right;">
            <div style="font-size: 15px; font-weight: 900; color: #032B4E;">FOLIO: ${order.id}</div>
            <div style="font-size: 11px; font-weight: 700; color: #475569;">Lote: ${order.lote || 'Pendiente'}</div>
            <div style="font-size: 10px; color: #64748b;">Fecha: ${order.scheduledDate || new Date(order.createdAt).toLocaleDateString('es-MX')}</div>
          </div>
        </div>

        <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; margin-bottom: 16px; font-size: 11px;">
          <div><span style="color:#64748b; display:block; font-size:9px;">VOLUMEN / CANTIDAD</span><strong>${order.quantityLiters} ${unit}</strong></div>
          <div><span style="color:#64748b; display:block; font-size:9px;">OPERADOR ASIGNADO</span><strong>${order.operator}</strong></div>
          <div><span style="color:#64748b; display:block; font-size:9px;">PRIORIDAD</span><strong style="text-transform:uppercase;">${order.priority || 'Normal'}</strong></div>
          <div><span style="color:#64748b; display:block; font-size:9px;">ESTATUS</span><strong>${STATUS_META[order.status].label}</strong></div>
        </div>

        ${order.notes ? `<div style="background: #fffbeb; border: 1px solid #fcd34d; padding: 8px 12px; border-radius: 6px; margin-bottom: 14px; font-size: 11px;"><strong>Indicaciones:</strong> ${order.notes}</div>` : ''}

        <h3 style="font-size: 12px; text-transform: uppercase; color: #032B4E; margin-bottom: 6px;">1. Insumos o Materia Prima / Dosificación para ${order.quantityLiters} ${unit}</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 16px; border: 1px solid #032B4E;">
          <thead>
            <tr style="background: #032B4E; color: white;">
              <th style="padding: 7px; width: 45px;">OK</th>
              <th style="padding: 7px; text-align: left;">Insumo o Materia Prima</th>
              <th style="padding: 7px; text-align: right; width: 130px;">Cantidad Exacta</th>
              <th style="padding: 7px; text-align: center; width: 80px;">%</th>
            </tr>
          </thead>
          <tbody>${ingRows}</tbody>
        </table>

        <h3 style="font-size: 12px; text-transform: uppercase; color: #032B4E; margin-bottom: 6px;">2. Procedimiento y Seguimiento en Planta</h3>
        <ol style="font-size: 11px; padding-left: 18px; margin-bottom: 18px; list-style: none;">${stepsRows}</ol>

        ${qpBlock}

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 28px; font-size: 11px;">
          <div style="border-top: 1px solid #334155; padding-top: 6px; text-align: center;">
            <strong>Firma Operador de Producción</strong><br/>${order.operator}
          </div>
          <div style="border-top: 1px solid #334155; padding-top: 6px; text-align: center;">
            <strong>Vo.Bo. Control de Calidad / Supervisión</strong><br/>${order.qaCheck?.checkedBy || '_______________________'}
          </div>
        </div>
        <div style="margin-top: 18px; text-align: center; font-size: 9px; color: #64748b;">${MIAULOO_ADDRESS}</div>
      </div>
    `);
  };

  const handlePrintFormula = (formula: Formula) => {
    const batchQty = Number(formula.batchSizeLiters || 100);
    const unit = formula.batchUnit || 'L';
    const waterAmt = Number(formula.waterAmount || 0);
    const waterRow =
      waterAmt > 0
        ? `
          <tr style="border-bottom: 1px solid #cbd5e1; background: #f0f9ff;">
            <td style="padding: 7px; font-weight: 700; color: #0369a1;">${formula.waterType?.trim() || 'Agua'} <span style="font-size: 9px; color: #0284c7;">(Sin inventario)</span></td>
            <td style="padding: 7px; text-align: right; font-weight: 700; color: #0369a1;">${waterAmt} ${formula.waterUnit || 'L'}</td>
            <td style="padding: 7px; text-align: center; color: #0284c7;">Agua</td>
          </tr>`
        : '';

    const ingRows = (formula.ingredients || [])
      .map(ing => {
        const meta = resolveIngredientMeta(ing);
        const qty = getIngredientAmountForBatch(ing, formula, batchQty);
        return `
          <tr style="border-bottom: 1px solid #cbd5e1;">
            <td style="padding: 7px; font-weight: 600;">${meta.name}</td>
            <td style="padding: 7px; text-align: right; font-weight: 700;">${qty} ${meta.unit}</td>
            <td style="padding: 7px; text-align: center;">${ing.percentage ? `${ing.percentage}%` : '-'}</td>
          </tr>`;
      })
      .join('') + waterRow;

    const stepsHtml =
      formula.steps && formula.steps.length > 0
        ? formula.steps.map((s, i) => `<li style="margin-bottom: 5px;"><strong>Paso ${i + 1}:</strong> ${s}</li>`).join('')
        : '<li>Sin pasos registrados.</li>';

    const qp = formula.qualityParams;
    const qpHtml = hasQualityParams(qp)
      ? `
        <h3 style="font-size: 12px; text-transform: uppercase; color: #032B4E; margin-bottom: 6px;">3. Parámetros de Calidad del Producto Terminado</h3>
        <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; background: #eef2ff; border: 1px solid #c7d2fe; border-radius: 8px; padding: 10px; margin-bottom: 16px; font-size: 11px;">
          <div><span style="color:#4338ca; display:block; font-size:9px; font-weight:700;">pH</span><strong>${qp?.pH || '—'}</strong></div>
          <div><span style="color:#4338ca; display:block; font-size:9px; font-weight:700;">SÓLIDOS</span><strong>${qp?.solids || '—'}</strong></div>
          <div><span style="color:#4338ca; display:block; font-size:9px; font-weight:700;">DENSIDAD</span><strong>${qp?.density || '—'}</strong></div>
          <div><span style="color:#4338ca; display:block; font-size:9px; font-weight:700;">COLOR</span><strong>${qp?.color || '—'}</strong></div>
          <div><span style="color:#4338ca; display:block; font-size:9px; font-weight:700;">ASPECTO</span><strong>${qp?.appearance || '—'}</strong></div>
          <div><span style="color:#4338ca; display:block; font-size:9px; font-weight:700;">VISCOSIDAD</span><strong>${qp?.viscosity || '—'}</strong></div>
        </div>`
      : '';

    printElement(`
      <div style="font-family: system-ui, sans-serif; color: #0f172a; max-width: 780px; margin: 0 auto; padding: 18px;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #032B4E; padding-bottom: 12px; margin-bottom: 16px;">
          <div style="display: flex; align-items: center; gap: 12px;">
            <img src="${MIAULOO_LOGO}" alt="Miauloo" style="height: 48px; width: auto;" />
            <div>
              <div style="font-size: 10px; font-weight: 800; color: #0284c7; letter-spacing: 0.8px;">MIAULOO • FICHA TÉCNICA DE FÓRMULA</div>
              <h2 style="margin: 2px 0 0; font-size: 18px; color: #032B4E;">${formula.name}</h2>
            </div>
          </div>
          <div style="text-align: right; font-size: 11px;">
            <div style="font-weight: 800; color: #032B4E;">Lote Base: ${batchQty} ${unit}</div>
            <div style="color: #64748b;">${formula.category || 'Fórmula Industrial'}</div>
          </div>
        </div>
        ${formula.description ? `<p style="font-size: 11px; color: #475569; margin-bottom: 14px;">${formula.description}</p>` : ''}
        <h3 style="font-size: 12px; text-transform: uppercase; color: #032B4E; margin-bottom: 6px;">1. Insumos o Materia Prima (para 1 lote de ${batchQty} ${unit})</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 16px; border: 1px solid #032B4E;">
          <thead>
            <tr style="background: #032B4E; color: white;">
              <th style="padding: 7px; text-align: left;">Insumo o Materia Prima</th>
              <th style="padding: 7px; text-align: right; width: 130px;">Cantidad</th>
              <th style="padding: 7px; text-align: center; width: 80px;">%</th>
            </tr>
          </thead>
          <tbody>${ingRows}</tbody>
        </table>
        <h3 style="font-size: 12px; text-transform: uppercase; color: #032B4E; margin-bottom: 6px;">2. Pasos de Preparación</h3>
        <ol style="font-size: 11px; padding-left: 18px; margin-bottom: 16px; list-style: none;">${stepsHtml}</ol>
        ${qpHtml}
        <div style="margin-top: 18px; text-align: center; font-size: 9px; color: #64748b;">${MIAULOO_ADDRESS}</div>
      </div>
    `);
  };

  // =========================================================================
  // FILTERED LISTS & METRICS
  // =========================================================================
  const filteredOrders = useMemo(() => {
    return productionOrders.filter(order => {
      const formula = formulas.find(f => f.id === order.formulaId);
      const prodName = (formula?.name || order.formulaName || '').toLowerCase();
      const q = orderSearchTerm.trim().toLowerCase();

      const matchesSearch =
        !q ||
        (order.id || '').toLowerCase().includes(q) ||
        (order.lote || '').toLowerCase().includes(q) ||
        prodName.includes(q) ||
        (order.operator || '').toLowerCase().includes(q) ||
        (order.notes || '').toLowerCase().includes(q);

      const matchesStatus = orderStatusFilter === 'all' || order.status === orderStatusFilter;
      const isActive = order.active !== false;
      const matchesActive =
        orderActiveFilter === 'all' ||
        (orderActiveFilter === 'active' && isActive) ||
        (orderActiveFilter === 'inactive' && !isActive);

      return matchesSearch && matchesStatus && matchesActive;
    });
  }, [productionOrders, formulas, orderSearchTerm, orderStatusFilter, orderActiveFilter]);

  const filteredFormulas = useMemo(() => {
    return formulas.filter(f => {
      const q = formulaSearchTerm.trim().toLowerCase();
      const matchesSearch =
        !q ||
        (f.name || '').toLowerCase().includes(q) ||
        (f.description || '').toLowerCase().includes(q) ||
        (f.category || '').toLowerCase().includes(q);
      const isActive = f.active !== false;
      const matchesActive =
        formulaActiveFilter === 'all' ||
        (formulaActiveFilter === 'active' && isActive) ||
        (formulaActiveFilter === 'inactive' && !isActive);
      return matchesSearch && matchesActive;
    });
  }, [formulas, formulaSearchTerm, formulaActiveFilter]);

  const kpis = useMemo(() => {
    const activeOrders = productionOrders.filter(o => o.active !== false);
    return {
      pending: activeOrders.filter(o => o.status === 'pending').length,
      inProgress: activeOrders.filter(o => o.status === 'in_progress' || o.status === 'qa').length,
      completed: activeOrders.filter(o => o.status === 'completed').length,
      activeFormulas: formulas.filter(f => f.active !== false).length
    };
  }, [productionOrders, formulas]);

  const selectedFormula = formulas.find(f => f.id === selectedFormulaId) || null;
  const mrpFormula = formulas.find(f => f.id === mrpFormulaId) || null;

  return (
    <div
      className={embeddedInAdmin ? 'space-y-5 font-sans text-slate-800' : 'min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans'}
      id="production_root"
    >
      {/* Top Header (standalone Production Role only) */}
      {!embeddedInAdmin && (
        <header className="hidden lg:flex bg-[#032B4E] text-white shadow-md py-3.5 px-4 md:px-6 justify-between items-center shrink-0 border-b border-[#043b6b]">
          <div className="flex items-center space-x-3.5">
            <img
              src={MIAULOO_LOGO}
              alt="Miauloo"
              className="h-10 md:h-11 w-auto object-contain shrink-0"
              referrerPolicy="no-referrer"
            />
            <div>
              <span className="text-[10px] md:text-xs font-extrabold tracking-wider text-sky-300 uppercase">
                Miauloo • Soluciones integrales de abasto
              </span>
              <h1 className="text-lg md:text-xl font-bold tracking-tight text-white leading-tight">
                Producción, Fórmulas y Seguimiento en Planta
              </h1>
              <p className="text-xs text-sky-200/80">
                Operador activo:{' '}
                <span className="text-cyan-300 font-semibold">{currentUser?.name || 'Operador'}</span>
              </p>
            </div>
          </div>
          <button
            onClick={onBack}
            className="bg-white/10 hover:bg-white/20 text-white px-3.5 py-2 rounded-xl text-xs md:text-sm font-semibold transition-all shadow-xs border border-white/20 cursor-pointer"
            id="btn_prod_logout"
          >
            Cerrar Sesión Producción
          </button>
        </header>
      )}

      <main className={embeddedInAdmin ? 'space-y-5' : 'flex-1 overflow-y-auto p-4 sm:p-6 space-y-5'}>
        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between shadow-xs ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button onClick={() => setFeedback(null)} className="p-1 hover:opacity-70 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Top Module Card: Title, Internal Tabs, KPIs & Quick Actions */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                <FlaskConical className="w-5 h-5 text-cyan-600" />
                Centro de Producción y Fórmulas
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Crea y edita órdenes libres, administra fórmulas con costos reales y da seguimiento paso a paso en planta.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => handleOpenCreateOrder()}
                className="bg-[#032B4E] hover:bg-[#043b6b] text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Nueva Orden
              </button>
              <button
                onClick={handleOpenCreateFormula}
                className="bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
              >
                <Beaker className="w-4 h-4" /> Nueva Fórmula
              </button>
              <button
                onClick={() => loadDatabase(true)}
                disabled={isSyncing}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 border border-slate-200 transition-all cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                {isSyncing ? 'Sincronizando...' : 'Sincronizar Nube'}
              </button>
            </div>
          </div>

          {/* Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            <div className="bg-amber-50/70 border border-amber-200/70 rounded-xl p-3">
              <span className="text-[10px] font-bold uppercase text-amber-700 block">Órdenes Pendientes</span>
              <span className="text-xl font-extrabold text-amber-900">{kpis.pending}</span>
            </div>
            <div className="bg-cyan-50/70 border border-cyan-200/70 rounded-xl p-3">
              <span className="text-[10px] font-bold uppercase text-cyan-700 block">En Proceso / Calidad</span>
              <span className="text-xl font-extrabold text-cyan-900">{kpis.inProgress}</span>
            </div>
            <div className="bg-emerald-50/70 border border-emerald-200/70 rounded-xl p-3">
              <span className="text-[10px] font-bold uppercase text-emerald-700 block">Órdenes Terminadas</span>
              <span className="text-xl font-extrabold text-emerald-900">{kpis.completed}</span>
            </div>
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">Fórmulas Activas</span>
              <span className="text-xl font-extrabold text-slate-900">{kpis.activeFormulas}</span>
            </div>
          </div>

          {/* Sub-Tab Switcher (Works identically in Admin & Production Role) */}
          <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
            {[
              { id: 'orders', label: 'Órdenes de Producción', icon: ClipboardList, count: productionOrders.filter(o => o.active !== false).length },
              { id: 'formulas', label: 'Catálogo de Fórmulas y Recetas', icon: Layers, count: formulas.length },
              { id: 'mrp', label: 'Explosión de Insumos (MRP)', icon: Activity }
            ].map(tab => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#032B4E] text-white border-[#032B4E] shadow-xs'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                  {tab.count !== undefined && (
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                        isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* ================================================================= */}
        {/* TAB 1: ÓRDENES DE PRODUCCIÓN                                      */}
        {/* ================================================================= */}
        {activeTab === 'orders' && (
          <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-cyan-600" />
                Órdenes de Producción y Seguimiento en Planta
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() =>
                    exportToExcel(
                      filteredOrders.map(po => {
                        const f = formulas.find(item => item.id === po.formulaId);
                        return {
                          Folio: po.id,
                          Lote: po.lote || '-',
                          Producto_Formula: f?.name || po.formulaName || po.formulaId,
                          Cantidad: po.quantityLiters,
                          Unidad: po.unit || f?.batchUnit || 'L',
                          Prioridad: po.priority || 'normal',
                          Estatus: STATUS_META[po.status].label,
                          Operador: po.operator,
                          Fecha_Programada: po.scheduledDate || new Date(po.createdAt).toLocaleDateString('es-MX'),
                          Notas: po.notes || ''
                        };
                      }),
                      'Ordenes_de_Produccion_Miauloo'
                    )
                  }
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Excel
                </button>
                <button
                  onClick={() =>
                    exportToPDF(
                      'Órdenes de Producción Miauloo',
                      ['Folio', 'Lote', 'Fórmula / Producto', 'Cantidad', 'Operador', 'Estatus', 'Fecha'],
                      filteredOrders.map(po => {
                        const f = formulas.find(item => item.id === po.formulaId);
                        return [
                          po.id,
                          po.lote || '-',
                          f?.name || po.formulaName || '-',
                          `${po.quantityLiters} ${po.unit || f?.batchUnit || 'L'}`,
                          po.operator,
                          STATUS_META[po.status].label,
                          po.scheduledDate || new Date(po.createdAt).toLocaleDateString('es-MX')
                        ];
                      })
                    )
                  }
                  className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> PDF
                </button>
                <button
                  onClick={() =>
                    printTableReport(
                      'Órdenes de Producción Miauloo',
                      ['Folio', 'Lote', 'Fórmula / Producto', 'Cantidad', 'Operador', 'Estatus', 'Fecha'],
                      filteredOrders.map(po => {
                        const f = formulas.find(item => item.id === po.formulaId);
                        return [
                          po.id,
                          po.lote || '-',
                          f?.name || po.formulaName || '-',
                          `${po.quantityLiters} ${po.unit || f?.batchUnit || 'L'}`,
                          po.operator,
                          STATUS_META[po.status].label,
                          po.scheduledDate || new Date(po.createdAt).toLocaleDateString('es-MX')
                        ];
                      })
                    )
                  }
                  className="bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Imprimir
                </button>
              </div>
            </div>

            {/* Search & Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
              <div className="relative sm:col-span-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar por folio, lote, fórmula, operador o notas..."
                  value={orderSearchTerm}
                  onChange={e => setOrderSearchTerm(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500/30"
                />
              </div>
              <select
                value={orderStatusFilter}
                onChange={e => setOrderStatusFilter(e.target.value as any)}
                className="py-2 px-2.5 text-xs bg-white border border-slate-200 rounded-lg font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-cyan-500/30"
              >
                <option value="all">Todos los estatus</option>
                <option value="pending">Pendientes</option>
                <option value="in_progress">En Proceso</option>
                <option value="qa">Control de Calidad</option>
                <option value="completed">Terminadas</option>
                <option value="cancelled">Canceladas</option>
              </select>
              <select
                value={orderActiveFilter}
                onChange={e => setOrderActiveFilter(e.target.value as any)}
                className="py-2 px-2.5 text-xs bg-white border border-slate-200 rounded-lg font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-cyan-500/30"
              >
                <option value="active">Solo Activas</option>
                <option value="all">Activas y Archivadas</option>
                <option value="inactive">Solo Archivadas</option>
              </select>
            </div>

            {/* Orders List */}
            {filteredOrders.length === 0 ? (
              <div className="border-2 border-dashed border-slate-200 rounded-2xl p-10 text-center space-y-3">
                <ClipboardList className="w-10 h-10 text-slate-300 mx-auto" />
                <div>
                  <p className="text-sm font-bold text-slate-700">No hay órdenes de producción que coincidan</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Crea tu primera orden con el botón &quot;+ Nueva Orden&quot; o ajusta los filtros de búsqueda.
                  </p>
                </div>
                <button
                  onClick={() => handleOpenCreateOrder()}
                  className="inline-flex items-center gap-1.5 bg-[#032B4E] hover:bg-[#043b6b] text-white text-xs font-bold px-4 py-2 rounded-xl cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Crear Primera Orden
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {filteredOrders.map(order => {
                  const formula = formulas.find(f => f.id === order.formulaId);
                  const displayName = formula?.name || order.formulaName || 'Producto sin fórmula';
                  const unit = order.unit || formula?.batchUnit || 'L';
                  const statusInfo = STATUS_META[order.status] || STATUS_META.pending;
                  const prioInfo = PRIORITY_META[order.priority || 'normal'] || PRIORITY_META.normal;
                  const isActive = order.active !== false;

                  const totalChecklist =
                    (formula?.ingredients?.length || 0) + (formula?.steps?.length || 0);
                  const doneChecklist =
                    (order.checkedIngredients?.length || 0) + (order.completedSteps?.length || 0);
                  const progressPct =
                    order.status === 'completed'
                      ? 100
                      : totalChecklist > 0
                      ? Math.min(100, Math.round((doneChecklist / totalChecklist) * 100))
                      : order.status === 'in_progress'
                      ? 50
                      : order.status === 'qa'
                      ? 85
                      : 0;

                  return (
                    <div
                      key={order.id}
                      className={`bg-white border rounded-2xl p-4 shadow-xs hover:shadow-md transition-all flex flex-col justify-between gap-3 ${statusInfo.cardBorder} ${
                        !isActive ? 'opacity-60' : ''
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono text-[10px] font-extrabold bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                                {order.id}
                              </span>
                              {order.lote && (
                                <span className="font-mono text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded">
                                  {order.lote}
                                </span>
                              )}
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${statusInfo.badge}`}>
                                {statusInfo.label}
                              </span>
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${prioInfo.className}`}>
                                {prioInfo.label}
                              </span>
                            </div>
                            <h4 className="text-sm font-extrabold text-slate-900 truncate">{displayName}</h4>
                          </div>

                          <div className="text-right shrink-0">
                            <span className="inline-block bg-cyan-50 text-cyan-900 border border-cyan-200 font-extrabold text-xs px-2.5 py-1 rounded-xl">
                              {order.quantityLiters} {unit}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                          <div className="flex items-center gap-1.5 truncate">
                            <UserIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">
                              Operador: <strong className="text-slate-800">{order.operator}</strong>
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>
                              Fecha:{' '}
                              <strong className="text-slate-800">
                                {order.scheduledDate || new Date(order.createdAt).toLocaleDateString('es-MX')}
                              </strong>
                            </span>
                          </div>
                        </div>

                        {order.notes && (
                          <p className="text-xs text-slate-600 italic bg-amber-50/50 border border-amber-100 rounded-lg px-2.5 py-1.5">
                            &quot;{order.notes}&quot;
                          </p>
                        )}

                        {/* Progress bar */}
                        <div className="space-y-1">
                          <div className="flex justify-between text-[10px] font-bold text-slate-500">
                            <span>Avance en planta</span>
                            <span className="text-slate-800">{progressPct}%</span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                order.status === 'completed'
                                  ? 'bg-emerald-500'
                                  : order.status === 'qa'
                                  ? 'bg-indigo-500'
                                  : 'bg-cyan-500'
                              }`}
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Card Footer Actions */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                        <div className="flex items-center gap-1.5">
                          <select
                            value={order.status}
                            onChange={e => handleQuickOrderStatus(order, e.target.value as ProductionOrder['status'])}
                            className="text-[11px] font-bold bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-slate-700 cursor-pointer focus:outline-none focus:ring-1 focus:ring-cyan-500"
                            title="Cambiar estatus rápidamente"
                          >
                            <option value="pending">Pendiente</option>
                            <option value="in_progress">En Proceso</option>
                            <option value="qa">Control Calidad</option>
                            <option value="completed">Terminada</option>
                            <option value="cancelled">Cancelada</option>
                          </select>
                          <button
                            onClick={() => handleOpenEditOrder(order)}
                            className="p-1.5 text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg cursor-pointer"
                            title="Editar orden de producción"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handlePrintProductionOrder(order)}
                            className="p-1.5 text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer"
                            title="Imprimir Hoja de Orden / Receta"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleToggleOrderActive(order)}
                            className="p-1.5 text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
                            title={isActive ? 'Archivar orden' : 'Reactivar orden'}
                          >
                            {isActive ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 text-slate-400" />
                            )}
                          </button>
                          <button
                            onClick={() =>
                              setDeleteTarget({ type: 'order', id: order.id, label: displayName })
                            }
                            className="p-1.5 text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg cursor-pointer"
                            title="Eliminar orden"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <button
                          onClick={() => handleOpenTracking(order)}
                          className="bg-[#032B4E] hover:bg-[#043b6b] text-white text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 shadow-xs cursor-pointer"
                        >
                          <ListChecks className="w-3.5 h-3.5" />
                          {order.status === 'completed' ? 'Ver Seguimiento / QA' : 'Seguimiento en Planta'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 2: CATÁLOGO DE FÓRMULAS Y RECETAS                             */}
        {/* ================================================================= */}
        {activeTab === 'formulas' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT: Formula List */}
            <div className="lg:col-span-4 bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-slate-900">Catálogo de Fórmulas</h3>
                <button
                  onClick={handleOpenCreateFormula}
                  className="bg-cyan-600 hover:bg-cyan-700 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Nueva
                </button>
              </div>

              <div className="space-y-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Buscar fórmula o categoría..."
                    value={formulaSearchTerm}
                    onChange={e => setFormulaSearchTerm(e.target.value)}
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-cyan-500"
                  />
                </div>
                <select
                  value={formulaActiveFilter}
                  onChange={e => setFormulaActiveFilter(e.target.value as any)}
                  className="w-full py-1.5 px-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
                >
                  <option value="all">Todas las fórmulas ({formulas.length})</option>
                  <option value="active">Solo Activas</option>
                  <option value="inactive">Solo Inactivas</option>
                </select>
              </div>

              <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                {filteredFormulas.length === 0 ? (
                  <div className="text-center p-6 text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                    No hay fórmulas registradas todavía. Haz clic en &quot;+ Nueva&quot; para crear la primera.
                  </div>
                ) : (
                  filteredFormulas.map(f => {
                    const isSelected = selectedFormulaId === f.id;
                    const isActive = f.active !== false;
                    return (
                      <div
                        key={f.id}
                        onClick={() => setSelectedFormulaId(f.id)}
                        className={`p-3 rounded-xl border transition-all cursor-pointer space-y-2 ${
                          isSelected
                            ? 'border-cyan-500 bg-cyan-50/50 ring-1 ring-cyan-200'
                            : 'border-slate-200 hover:bg-slate-50'
                        } ${!isActive ? 'opacity-60' : ''}`}
                      >
                        <div className="flex justify-between items-start gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-slate-900 truncate">{f.name}</p>
                            <p className="text-[10px] text-slate-500 mt-0.5">
                              Lote base: <strong>{f.batchSizeLiters} {f.batchUnit || 'L'}</strong> • {f.ingredients?.length || 0} insumos
                            </p>
                          </div>
                          <span
                            className={`text-[9px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                              isActive
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-500 border-slate-300'
                            }`}
                          >
                            {isActive ? 'Activa' : 'Inactiva'}
                          </span>
                        </div>

                        <div
                          className="flex items-center justify-end gap-1 pt-1.5 border-t border-slate-200/60"
                          onClick={e => e.stopPropagation()}
                        >
                          <button
                            onClick={() => handleOpenEditFormula(f)}
                            className="p-1 text-amber-700 hover:bg-amber-50 rounded cursor-pointer"
                            title="Editar fórmula"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDuplicateFormula(f)}
                            className="p-1 text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                            title="Duplicar fórmula"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleToggleFormulaActive(f)}
                            className="p-1 text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                            title={isActive ? 'Desactivar' : 'Activar'}
                          >
                            {isActive ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 text-slate-400" />
                            )}
                          </button>
                          <button
                            onClick={() =>
                              setDeleteTarget({ type: 'formula', id: f.id, label: f.name })
                            }
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                            title="Eliminar fórmula"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* RIGHT: Formula Detail Sheet */}
            <div className="lg:col-span-8 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
              {!selectedFormula ? (
                <div className="text-center py-14 space-y-3">
                  <Beaker className="w-12 h-12 text-slate-300 mx-auto" />
                  <p className="text-sm font-bold text-slate-700">Selecciona o crea una fórmula</p>
                  <p className="text-xs text-slate-500">
                    Aquí verás los insumos o materia prima, agua del lote, costos reales, pasos de preparación y parámetros del producto terminado.
                  </p>
                  <button
                    onClick={handleOpenCreateFormula}
                    className="inline-flex items-center gap-1.5 bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-bold px-4 py-2 rounded-xl cursor-pointer"
                  >
                    <Plus className="w-4 h-4" /> Registrar Nueva Fórmula
                  </button>
                </div>
              ) : (() => {
                const totalCost = getFormulaCost(selectedFormula);
                const batchQty = Number(selectedFormula.batchSizeLiters || 100);
                const unit = selectedFormula.batchUnit || 'L';
                const unitCost = batchQty > 0 ? totalCost / batchQty : 0;
                const waterAmt = Number(selectedFormula.waterAmount || 0);
                const qp = selectedFormula.qualityParams;

                return (
                  <div className="space-y-5">
                    <div className="flex flex-col sm:flex-row justify-between items-start gap-4 border-b border-slate-100 pb-4">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[10px] font-extrabold uppercase bg-cyan-50 text-cyan-800 border border-cyan-200 px-2.5 py-0.5 rounded-full">
                            {selectedFormula.category || 'Fórmula Industrial'}
                          </span>
                          <span className="text-[10px] font-bold bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-full">
                            Lote Base: {batchQty} {unit}
                          </span>
                          {waterAmt > 0 && (
                            <span className="text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200 px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
                              <Droplets className="w-3 h-3" /> Agua: {waterAmt} {selectedFormula.waterUnit || 'L'}
                            </span>
                          )}
                        </div>
                        <h3 className="text-lg font-extrabold text-slate-900 mt-1.5">
                          {selectedFormula.name}
                        </h3>
                        {selectedFormula.description && (
                          <p className="text-xs text-slate-500 mt-0.5">{selectedFormula.description}</p>
                        )}
                      </div>

                      <div className="flex flex-col sm:items-end gap-2">
                        <div className="sm:text-right">
                          <span className="text-[10px] uppercase font-bold text-slate-400 block">
                            Costo Estimado ({batchQty} {unit})
                          </span>
                          <span className="text-xl font-black text-slate-900">
                            ${totalCost.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MXN
                          </span>
                          <span className="text-[11px] text-cyan-700 font-bold block">
                            ${unitCost.toFixed(2)} MXN / {unit}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            onClick={() => handleOpenCreateOrder(selectedFormula, batchQty)}
                            className="bg-[#032B4E] hover:bg-[#043b6b] text-white text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5" /> Crear Orden
                          </button>
                          <button
                            onClick={() => handleOpenEditFormula(selectedFormula)}
                            className="bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer"
                          >
                            <Edit className="w-3.5 h-3.5" /> Editar
                          </button>
                          <button
                            onClick={() => handleDuplicateFormula(selectedFormula)}
                            className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" /> Duplicar
                          </button>
                          <button
                            onClick={() => handlePrintFormula(selectedFormula)}
                            className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer"
                            title="Imprimir ficha de fórmula"
                          >
                            <Printer className="w-3.5 h-3.5" /> Imprimir
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Insumos o Materia Prima Table */}
                    <div>
                      <h4 className="text-xs font-extrabold uppercase text-slate-700 mb-2 flex items-center gap-1.5">
                        <Package className="w-4 h-4 text-cyan-600" />
                        Insumos o Materia Prima (por lote de {batchQty} {unit})
                      </h4>
                      <div className="border border-slate-200 rounded-xl overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                              <th className="p-2.5">Insumo o Materia Prima</th>
                              <th className="p-2.5 text-right">Cantidad</th>
                              <th className="p-2.5 text-right">%</th>
                              <th className="p-2.5 text-right">Stock Almacén</th>
                              <th className="p-2.5 text-right">Costo Parcial</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(selectedFormula.ingredients || []).map((ing, idx) => {
                              const meta = resolveIngredientMeta(ing);
                              const amt = getIngredientAmountForBatch(ing, selectedFormula, batchQty);
                              const partialCost = amt * meta.costPerUnit;
                              const enough = meta.currentStock === null ? true : meta.currentStock >= amt;
                              return (
                                <tr key={`${ing.materialId}-${idx}`} className="hover:bg-slate-50/70">
                                  <td className="p-2.5 font-semibold text-slate-900">
                                    {meta.name}
                                    {!meta.material && (
                                      <span className="ml-1.5 text-[9px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded">
                                        Externo
                                      </span>
                                    )}
                                  </td>
                                  <td className="p-2.5 text-right font-mono font-bold text-slate-900">
                                    {amt} {meta.unit}
                                  </td>
                                  <td className="p-2.5 text-right text-slate-500">
                                    {ing.percentage ? `${ing.percentage}%` : '-'}
                                  </td>
                                  <td className="p-2.5 text-right">
                                    {meta.currentStock !== null ? (
                                      <span
                                        className={`font-bold px-2 py-0.5 rounded-full text-[10px] ${
                                          enough
                                            ? 'bg-emerald-50 text-emerald-700'
                                            : 'bg-rose-50 text-rose-700'
                                        }`}
                                      >
                                        {meta.currentStock} {meta.unit}
                                      </span>
                                    ) : (
                                      <span className="text-slate-400 text-[10px]">N/A</span>
                                    )}
                                  </td>
                                  <td className="p-2.5 text-right font-mono font-semibold text-slate-700">
                                    ${partialCost.toFixed(2)}
                                  </td>
                                </tr>
                              );
                            })}
                            {waterAmt > 0 && (
                              <tr className="bg-sky-50/70 hover:bg-sky-50">
                                <td className="p-2.5 font-bold text-sky-900">
                                  <span className="inline-flex items-center gap-1.5">
                                    <Droplets className="w-3.5 h-3.5 text-sky-600" />
                                    {selectedFormula.waterType?.trim() || 'Agua'}
                                  </span>
                                  <span className="ml-1.5 text-[9px] bg-sky-100 text-sky-700 border border-sky-200 px-1.5 py-0.5 rounded font-bold">
                                    Sin inventario
                                  </span>
                                </td>
                                <td className="p-2.5 text-right font-mono font-bold text-sky-900">
                                  {waterAmt} {selectedFormula.waterUnit || 'L'}
                                </td>
                                <td className="p-2.5 text-right text-sky-600 text-[10px] font-semibold">Agua</td>
                                <td className="p-2.5 text-right">
                                  <span className="font-bold px-2 py-0.5 rounded-full text-[10px] bg-sky-100 text-sky-800">
                                    No usa almacén
                                  </span>
                                </td>
                                <td className="p-2.5 text-right font-mono font-semibold text-sky-700">$0.00</td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                      <div className="flex flex-wrap justify-end gap-4 mt-2 text-[11px] text-slate-600">
                        <span>Mano de obra: <strong>${Number(selectedFormula.laborCost || 0).toFixed(2)}</strong></span>
                        <span>Costos indirectos: <strong>${Number(selectedFormula.otherCost || 0).toFixed(2)}</strong></span>
                      </div>
                    </div>

                    {/* Preparation Steps */}
                    <div>
                      <h4 className="text-xs font-extrabold uppercase text-slate-700 mb-2 flex items-center gap-1.5">
                        <ListChecks className="w-4 h-4 text-cyan-600" />
                        Procedimiento Paso a Paso para el Personal
                      </h4>
                      {selectedFormula.steps && selectedFormula.steps.length > 0 ? (
                        <ol className="space-y-2">
                          {selectedFormula.steps.map((st, idx) => (
                            <li
                              key={idx}
                              className="flex items-start gap-2.5 p-2.5 bg-slate-50 border border-slate-200/80 rounded-xl text-xs text-slate-700"
                            >
                              <span className="w-5 h-5 rounded-full bg-[#032B4E] text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                                {idx + 1}
                              </span>
                              <span>{st}</span>
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="text-xs text-slate-400 italic bg-slate-50 p-3 rounded-xl border border-dashed border-slate-200">
                          Sin pasos registrados aún. Haz clic en &quot;Editar&quot; para agregar las instrucciones paso a paso que verá el personal en planta.
                        </p>
                      )}
                    </div>

                    {/* Finished Product Quality Parameters */}
                    <div>
                      <h4 className="text-xs font-extrabold uppercase text-slate-700 mb-2 flex items-center gap-1.5">
                        <FlaskConical className="w-4 h-4 text-indigo-600" />
                        Parámetros de Calidad del Producto Terminado
                      </h4>
                      {hasQualityParams(qp) ? (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-indigo-50/60 border border-indigo-200/80 rounded-xl p-3.5 text-xs">
                          <div className="bg-white rounded-lg p-2.5 border border-indigo-100">
                            <span className="text-[10px] font-bold uppercase text-indigo-500 block">pH</span>
                            <span className="font-extrabold text-slate-900">{qp?.pH || '—'}</span>
                          </div>
                          <div className="bg-white rounded-lg p-2.5 border border-indigo-100">
                            <span className="text-[10px] font-bold uppercase text-indigo-500 block">Sólidos</span>
                            <span className="font-extrabold text-slate-900">{qp?.solids || '—'}</span>
                          </div>
                          <div className="bg-white rounded-lg p-2.5 border border-indigo-100">
                            <span className="text-[10px] font-bold uppercase text-indigo-500 block">Densidad</span>
                            <span className="font-extrabold text-slate-900">{qp?.density || '—'}</span>
                          </div>
                          <div className="bg-white rounded-lg p-2.5 border border-indigo-100">
                            <span className="text-[10px] font-bold uppercase text-indigo-500 block">Color</span>
                            <span className="font-extrabold text-slate-900">{qp?.color || '—'}</span>
                          </div>
                          <div className="bg-white rounded-lg p-2.5 border border-indigo-100">
                            <span className="text-[10px] font-bold uppercase text-indigo-500 block">Aspecto</span>
                            <span className="font-extrabold text-slate-900">{qp?.appearance || '—'}</span>
                          </div>
                          <div className="bg-white rounded-lg p-2.5 border border-indigo-100">
                            <span className="text-[10px] font-bold uppercase text-indigo-500 block">Viscosidad</span>
                            <span className="font-extrabold text-slate-900">{qp?.viscosity || '—'}</span>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400 italic bg-slate-50 p-3 rounded-xl border border-dashed border-slate-200">
                          Sin parámetros de producto terminado registrados. Haz clic en &quot;Editar&quot; para definir pH, sólidos, densidad, color, aspecto y viscosidad.
                        </p>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 3: EXPLOSIÓN DE INSUMOS (MRP)                                 */}
        {/* ================================================================= */}
        {activeTab === 'mrp' && (
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Activity className="w-5 h-5 text-cyan-600" />
                  Calculadora de Explosión de Insumos (MRP)
                </h3>
                <p className="text-xs text-slate-500">
                  Simula cualquier volumen de fabricación para verificar existencias reales en Almacén y detectar faltantes antes de producir.
                </p>
              </div>
              {mrpFormula && mrpBatchQty > 0 && (
                <button
                  onClick={() => handleOpenCreateOrder(mrpFormula, mrpBatchQty)}
                  className="bg-[#032B4E] hover:bg-[#043b6b] text-white text-xs font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <ArrowRight className="w-4 h-4" /> Programar Orden por {mrpBatchQty} {mrpFormula.batchUnit || 'L'}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                  Seleccionar Fórmula / Receta
                </label>
                <select
                  value={mrpFormulaId}
                  onChange={e => {
                    setMrpFormulaId(e.target.value);
                    const f = formulas.find(item => item.id === e.target.value);
                    if (f) setMrpBatchQty(f.batchSizeLiters || 100);
                  }}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900"
                >
                  <option value="">-- Selecciona una fórmula --</option>
                  {formulas.map(f => (
                    <option key={f.id} value={f.id}>
                      {f.name} (Lote base: {f.batchSizeLiters} {f.batchUnit || 'L'})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                  Cantidad a Fabricar ({mrpFormula?.batchUnit || 'L'})
                </label>
                <input
                  type="number"
                  min="0.1"
                  step="any"
                  value={mrpBatchQty}
                  onChange={e => setMrpBatchQty(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-mono font-extrabold text-slate-900"
                />
              </div>
            </div>

            {mrpFormula ? (
              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#032B4E] text-white">
                      <th className="p-3">Insumo o Materia Prima</th>
                      <th className="p-3 text-right">Requerido</th>
                      <th className="p-3 text-right">Stock Actual</th>
                      <th className="p-3 text-right">Diferencia / Faltante</th>
                      <th className="p-3 text-center">Disponibilidad</th>
                      <th className="p-3 text-right">Costo Estimado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(mrpFormula.ingredients || []).map((ing, idx) => {
                      const meta = resolveIngredientMeta(ing);
                      const req = getIngredientAmountForBatch(ing, mrpFormula, mrpBatchQty || 0);
                      const diff = meta.currentStock !== null ? meta.currentStock - req : null;
                      const ok = diff === null ? true : diff >= 0;
                      return (
                        <tr key={`${ing.materialId}-${idx}`} className="hover:bg-slate-50">
                          <td className="p-3 font-bold text-slate-900">{meta.name}</td>
                          <td className="p-3 text-right font-mono font-extrabold text-slate-900">
                            {req} {meta.unit}
                          </td>
                          <td className="p-3 text-right font-mono text-slate-700">
                            {meta.currentStock !== null ? `${meta.currentStock} ${meta.unit}` : 'Externo'}
                          </td>
                          <td className={`p-3 text-right font-mono font-bold ${ok ? 'text-emerald-700' : 'text-rose-600'}`}>
                            {diff !== null ? `${diff >= 0 ? '+' : ''}${Math.round(diff * 1000) / 1000} ${meta.unit}` : '-'}
                          </td>
                          <td className="p-3 text-center">
                            <span
                              className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                                ok
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                              }`}
                            >
                              {ok ? 'Suficiente' : 'Falta Stock'}
                            </span>
                          </td>
                          <td className="p-3 text-right font-mono font-semibold text-slate-800">
                            ${(req * meta.costPerUnit).toFixed(2)}
                          </td>
                        </tr>
                      );
                    })}
                    {getScaledWaterAmount(mrpFormula, mrpBatchQty || 0) > 0 && (
                      <tr className="bg-sky-50/70 hover:bg-sky-50">
                        <td className="p-3 font-bold text-sky-900">
                          <span className="inline-flex items-center gap-1.5">
                            <Droplets className="w-3.5 h-3.5 text-sky-600" />
                            {mrpFormula.waterType?.trim() || 'Agua'}
                          </span>
                        </td>
                        <td className="p-3 text-right font-mono font-extrabold text-sky-900">
                          {getScaledWaterAmount(mrpFormula, mrpBatchQty || 0)} {mrpFormula.waterUnit || 'L'}
                        </td>
                        <td className="p-3 text-right font-mono text-sky-700">Sin inventario</td>
                        <td className="p-3 text-right font-mono text-sky-600">—</td>
                        <td className="p-3 text-center">
                          <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full border bg-sky-100 text-sky-800 border-sky-200">
                            No usa almacén
                          </span>
                        </td>
                        <td className="p-3 text-right font-mono font-semibold text-sky-800">$0.00</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                Selecciona una fórmula arriba para calcular los insumos necesarios.
              </div>
            )}
          </div>
        )}
      </main>

      {/* =================================================================== */}
      {/* MODAL: CREAR / EDITAR ORDEN DE PRODUCCIÓN (100% EDITABLE)           */}
      {/* =================================================================== */}
      {showOrderModal && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden my-auto">
            <div className="bg-[#032B4E] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <ClipboardList className="w-5 h-5 text-cyan-300" />
                <div>
                  <h3 className="text-sm font-extrabold">
                    {editingOrder ? `Editar Orden ${editingOrder.id}` : 'Nueva Orden de Producción'}
                  </h3>
                  <p className="text-[11px] text-sky-200/80">
                    Todos los campos son editables y se sincronizan directo en Supabase
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowOrderModal(false)}
                className="p-1 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveOrder} className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
              {/* Formula Selector + quick shortcut */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-700">Fórmula / Receta</label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowOrderModal(false);
                      handleOpenCreateFormula();
                    }}
                    className="text-[11px] font-bold text-cyan-700 hover:underline cursor-pointer"
                  >
                    + Crear nueva fórmula
                  </button>
                </div>
                <select
                  value={orderFormulaId}
                  onChange={e => {
                    const id = e.target.value;
                    setOrderFormulaId(id);
                    const found = formulas.find(f => f.id === id);
                    if (found) {
                      setOrderUnit(found.batchUnit || 'L');
                      if (!editingOrder) setOrderQty(found.batchSizeLiters || 100);
                    }
                  }}
                  className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900"
                >
                  <option value="">-- Sin fórmula (orden libre / producto manual) --</option>
                  {formulas.map(f => (
                    <option key={f.id} value={f.id}>
                      {f.name} (Lote base: {f.batchSizeLiters} {f.batchUnit || 'L'})
                    </option>
                  ))}
                </select>

                {!orderFormulaId && (
                  <input
                    type="text"
                    required
                    value={orderCustomName}
                    onChange={e => setOrderCustomName(e.target.value)}
                    placeholder="Nombre del producto o mezcla a fabricar..."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 mt-1.5"
                  />
                )}
              </div>

              {/* Quantity + Unit + Lote */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Cantidad / Volumen *</label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="any"
                    value={orderQty}
                    onChange={e => setOrderQty(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-mono font-extrabold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Unidad *</label>
                  <select
                    value={orderUnit}
                    onChange={e => setOrderUnit(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-bold text-slate-900"
                  >
                    {UNITS.map(u => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">No. de Lote</label>
                  <input
                    type="text"
                    value={orderLote}
                    onChange={e => setOrderLote(e.target.value)}
                    placeholder="LOT-261210-001"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-mono font-bold text-slate-900"
                  />
                </div>
              </div>

              {/* Operator + Scheduled Date */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Operador / Responsable *</label>
                  <input
                    type="text"
                    list="production-operators-list"
                    required
                    value={orderOperator}
                    onChange={e => setOrderOperator(e.target.value)}
                    placeholder="Nombre del operador..."
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold text-slate-900"
                  />
                  <datalist id="production-operators-list">
                    {operatorOptions.map(u => (
                      <option key={u.id} value={u.name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Fecha Programada</label>
                  <input
                    type="date"
                    value={orderScheduledDate}
                    onChange={e => setOrderScheduledDate(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold text-slate-900"
                  />
                </div>
              </div>

              {/* Priority + Status */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Prioridad</label>
                  <select
                    value={orderPriority}
                    onChange={e => setOrderPriority(e.target.value as any)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-bold text-slate-900"
                  >
                    <option value="baja">Baja</option>
                    <option value="normal">Normal</option>
                    <option value="alta">Alta</option>
                    <option value="urgente">Urgente</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Estatus</label>
                  <select
                    value={orderStatus}
                    onChange={e => setOrderStatus(e.target.value as ProductionOrder['status'])}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-bold text-slate-900"
                  >
                    <option value="pending">Pendiente</option>
                    <option value="in_progress">En Proceso</option>
                    <option value="qa">Control de Calidad</option>
                    <option value="completed">Terminada</option>
                    <option value="cancelled">Cancelada</option>
                  </select>
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Notas / Instrucciones Técnicas</label>
                <textarea
                  rows={3}
                  value={orderNotes}
                  onChange={e => setOrderNotes(e.target.value)}
                  placeholder="Indicaciones especiales para la mezcla, envasado o entrega a almacén..."
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowOrderModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-xl bg-[#032B4E] hover:bg-[#043b6b] text-white font-bold flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {isSaving ? 'Guardando...' : editingOrder ? 'Guardar Cambios' : 'Crear Orden'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: SEGUIMIENTO EN PLANTA + CHECKLIST + QA                       */}
      {/* =================================================================== */}
      {trackingOrder && (() => {
        const formula = formulas.find(f => f.id === trackingOrder.formulaId);
        const unit = trackingOrder.unit || formula?.batchUnit || 'L';
        const titleName = formula?.name || trackingOrder.formulaName || 'Orden de Producción';
        const statusInfo = STATUS_META[trackingOrder.status] || STATUS_META.pending;

        return (
          <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden my-auto">
              {/* Header */}
              <div className="bg-[#032B4E] text-white px-5 py-4 flex items-center justify-between shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-[11px] font-bold bg-white/15 px-2 py-0.5 rounded">
                      {trackingOrder.id}
                    </span>
                    {trackingOrder.lote && (
                      <span className="font-mono text-[11px] font-bold bg-cyan-500/25 text-cyan-200 px-2 py-0.5 rounded">
                        {trackingOrder.lote}
                      </span>
                    )}
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${statusInfo.badge}`}>
                      {statusInfo.label}
                    </span>
                  </div>
                  <h3 className="text-base font-extrabold mt-1 truncate">
                    Seguimiento en Planta: {titleName} ({trackingOrder.quantityLiters} {unit})
                  </h3>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handlePrintProductionOrder(trackingOrder)}
                    className="bg-white/15 hover:bg-white/25 text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" /> Imprimir Hoja
                  </button>
                  <button
                    onClick={() => setTrackingOrderId(null)}
                    className="p-1.5 text-slate-300 hover:text-white cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="p-5 overflow-y-auto flex-1 space-y-5 text-xs">
                {/* Summary Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Operador</span>
                    <span className="font-bold text-slate-900">{trackingOrder.operator}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Fecha Programada</span>
                    <span className="font-bold text-slate-900">
                      {trackingOrder.scheduledDate || new Date(trackingOrder.createdAt).toLocaleDateString('es-MX')}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Inicio Real</span>
                    <span className="font-semibold text-slate-700">
                      {trackingOrder.startedAt
                        ? new Date(trackingOrder.startedAt).toLocaleString('es-MX')
                        : 'Sin iniciar'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Cierre Real</span>
                    <span className="font-semibold text-slate-700">
                      {trackingOrder.completedAt
                        ? new Date(trackingOrder.completedAt).toLocaleString('es-MX')
                        : 'En curso'}
                    </span>
                  </div>
                </div>

                {/* Insumos o Materia Prima Checklist */}
                <div>
                  <h4 className="font-extrabold uppercase text-slate-800 mb-2 flex items-center gap-1.5">
                    <Package className="w-4 h-4 text-cyan-600" />
                    1. Surtido y Pesaje de Insumos o Materia Prima (Marca cada insumo agregado)
                  </h4>
                  {formula && formula.ingredients?.length > 0 ? (
                    <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
                      {formula.ingredients.map((ing, idx) => {
                        const key = `${ing.materialId}-${idx}`;
                        const meta = resolveIngredientMeta(ing);
                        const qty = getIngredientAmountForBatch(ing, formula, trackingOrder.quantityLiters);
                        const checked = (trackingOrder.checkedIngredients || []).includes(key);
                        const enough = meta.currentStock === null ? true : meta.currentStock >= qty;

                        return (
                          <label
                            key={key}
                            className={`flex items-center justify-between gap-3 p-3 cursor-pointer transition-colors ${
                              checked ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={trackingOrder.status === 'completed'}
                                onChange={() => handleToggleIngredientCheck(trackingOrder, key)}
                                className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
                              />
                              <div className="min-w-0">
                                <span
                                  className={`font-bold block truncate ${
                                    checked ? 'line-through text-emerald-800' : 'text-slate-900'
                                  }`}
                                >
                                  {meta.name}
                                </span>
                                {meta.currentStock !== null && (
                                  <span
                                    className={`text-[10px] font-semibold ${
                                      enough ? 'text-slate-500' : 'text-rose-600'
                                    }`}
                                  >
                                    Stock almacén: {meta.currentStock} {meta.unit}{' '}
                                    {!enough && '(Stock bajo)'}
                                  </span>
                                )}
                              </div>
                            </div>
                            <span className="font-mono font-extrabold text-slate-900 bg-white border border-slate-200 px-2.5 py-1 rounded-lg shrink-0">
                              {qty} {meta.unit}
                            </span>
                          </label>
                        );
                      })}
                      {getScaledWaterAmount(formula, trackingOrder.quantityLiters) > 0 && (() => {
                        const waterQty = getScaledWaterAmount(formula, trackingOrder.quantityLiters);
                        const waterChecked = (trackingOrder.checkedIngredients || []).includes('water-item');
                        return (
                          <label
                            key="water-item"
                            className={`flex items-center justify-between gap-3 p-3 cursor-pointer transition-colors ${
                              waterChecked ? 'bg-emerald-50/70' : 'bg-sky-50/60 hover:bg-sky-50'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <input
                                type="checkbox"
                                checked={waterChecked}
                                disabled={trackingOrder.status === 'completed'}
                                onChange={() => handleToggleIngredientCheck(trackingOrder, 'water-item')}
                                className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
                              />
                              <div className="min-w-0">
                                <span
                                  className={`font-bold flex items-center gap-1.5 truncate ${
                                    waterChecked ? 'line-through text-emerald-800' : 'text-sky-900'
                                  }`}
                                >
                                  <Droplets className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                  {formula.waterType?.trim() || 'Agua'}
                                </span>
                                <span className="text-[10px] font-semibold text-sky-700">
                                  Sin inventario • No descuenta de almacén
                                </span>
                              </div>
                            </div>
                            <span className="font-mono font-extrabold text-sky-900 bg-white border border-sky-200 px-2.5 py-1 rounded-lg shrink-0">
                              {waterQty} {formula.waterUnit || 'L'}
                            </span>
                          </label>
                        );
                      })()}
                    </div>
                  ) : (
                    <p className="text-slate-400 italic p-3 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                      Esta orden no tiene una fórmula con insumos o materia prima vinculados. Puedes editar la orden para asociarle una fórmula.
                    </p>
                  )}
                </div>

                {/* Preparation Steps Checklist */}
                <div>
                  <h4 className="font-extrabold uppercase text-slate-800 mb-2 flex items-center gap-1.5">
                    <ListChecks className="w-4 h-4 text-cyan-600" />
                    2. Seguimiento de Pasos de Preparación
                  </h4>
                  {formula?.steps && formula.steps.length > 0 ? (
                    <div className="space-y-2">
                      {formula.steps.map((step, idx) => {
                        const done = (trackingOrder.completedSteps || []).includes(idx);
                        return (
                          <label
                            key={idx}
                            className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                              done
                                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                                : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={done}
                              disabled={trackingOrder.status === 'completed'}
                              onChange={() => handleToggleStepCheck(trackingOrder, idx)}
                              className="w-4 h-4 mt-0.5 rounded accent-emerald-600 cursor-pointer"
                            />
                            <span className={done ? 'line-through' : ''}>
                              <strong>Paso {idx + 1}:</strong> {step}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-slate-400 italic p-3 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                      No hay pasos definidos en esta fórmula. Agrégalos desde el Catálogo de Fórmulas para que aparezcan aquí.
                    </p>
                  )}
                </div>

                {/* Expected Finished-Product Parameters Reference */}
                {hasQualityParams(formula?.qualityParams) && (
                  <div className="bg-indigo-50/60 border border-indigo-200 rounded-xl p-3.5 space-y-2">
                    <h4 className="font-extrabold uppercase text-indigo-950 flex items-center gap-1.5">
                      <FlaskConical className="w-4 h-4 text-indigo-600" />
                      3. Parámetros Esperados del Producto Terminado
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                      <div className="bg-white rounded-lg p-2 border border-indigo-100">
                        <span className="text-[9px] font-bold uppercase text-indigo-500 block">pH</span>
                        <strong className="text-slate-900">{formula?.qualityParams?.pH || '—'}</strong>
                      </div>
                      <div className="bg-white rounded-lg p-2 border border-indigo-100">
                        <span className="text-[9px] font-bold uppercase text-indigo-500 block">Sólidos</span>
                        <strong className="text-slate-900">{formula?.qualityParams?.solids || '—'}</strong>
                      </div>
                      <div className="bg-white rounded-lg p-2 border border-indigo-100">
                        <span className="text-[9px] font-bold uppercase text-indigo-500 block">Densidad</span>
                        <strong className="text-slate-900">{formula?.qualityParams?.density || '—'}</strong>
                      </div>
                      <div className="bg-white rounded-lg p-2 border border-indigo-100">
                        <span className="text-[9px] font-bold uppercase text-indigo-500 block">Color</span>
                        <strong className="text-slate-900">{formula?.qualityParams?.color || '—'}</strong>
                      </div>
                      <div className="bg-white rounded-lg p-2 border border-indigo-100">
                        <span className="text-[9px] font-bold uppercase text-indigo-500 block">Aspecto</span>
                        <strong className="text-slate-900">{formula?.qualityParams?.appearance || '—'}</strong>
                      </div>
                      <div className="bg-white rounded-lg p-2 border border-indigo-100">
                        <span className="text-[9px] font-bold uppercase text-indigo-500 block">Viscosidad</span>
                        <strong className="text-slate-900">{formula?.qualityParams?.viscosity || '—'}</strong>
                      </div>
                    </div>
                  </div>
                )}

                {/* Completed QA Summary */}
                {trackingOrder.status === 'completed' && trackingOrder.qaCheck && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-2">
                    <h4 className="font-extrabold text-emerald-900 flex items-center gap-1.5">
                      <FileCheck className="w-4 h-4 text-emerald-600" />
                      Control de Calidad Registrado (Lote {trackingOrder.lote})
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                      <div>pH: <strong>{trackingOrder.qaCheck.pH ?? '-'}</strong></div>
                      <div>Densidad: <strong>{trackingOrder.qaCheck.density ?? '-'}</strong></div>
                      {trackingOrder.qaCheck.solids && <div>Sólidos: <strong>{trackingOrder.qaCheck.solids}</strong></div>}
                      {trackingOrder.qaCheck.viscosity && <div>Viscosidad: <strong>{trackingOrder.qaCheck.viscosity}</strong></div>}
                      {trackingOrder.qaCheck.color && <div>Color: <strong>{trackingOrder.qaCheck.color}</strong></div>}
                      {trackingOrder.qaCheck.appearance && <div>Aspecto: <strong>{trackingOrder.qaCheck.appearance}</strong></div>}
                      <div>Merma: <strong>{trackingOrder.wasteQuantity || 0} {unit}</strong></div>
                      <div>Validó: <strong>{trackingOrder.qaCheck.checkedBy || '-'}</strong></div>
                    </div>
                    {trackingOrder.qaCheck.notes && (
                      <p className="text-emerald-800 italic">Notas QA: {trackingOrder.qaCheck.notes}</p>
                    )}
                  </div>
                )}

                {/* QA Closure Form */}
                {showQaPanel && trackingOrder.status !== 'completed' && (
                  <form
                    onSubmit={handleCloseOrderWithQA}
                    className="bg-indigo-50/70 border border-indigo-200 rounded-2xl p-4 space-y-3"
                  >
                    <h4 className="font-extrabold text-indigo-950 flex items-center gap-1.5">
                      <FileCheck className="w-4 h-4 text-indigo-600" />
                      Validación de Calidad (QA) y Cierre de Orden
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          pH Medido {formula?.qualityParams?.pH && <span className="text-[10px] font-normal text-indigo-600">(Esp: {formula.qualityParams.pH})</span>}
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          value={qaPh}
                          onChange={e => setQaPh(Number(e.target.value))}
                          className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Densidad (g/cm³) {formula?.qualityParams?.density && <span className="text-[10px] font-normal text-indigo-600">(Esp: {formula.qualityParams.density})</span>}
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={qaDensity}
                          onChange={e => setQaDensity(Number(e.target.value))}
                          className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Merma ({unit})</label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={qaWaste}
                          onChange={e => setQaWaste(Number(e.target.value))}
                          className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Sólidos {formula?.qualityParams?.solids && <span className="text-[10px] font-normal text-indigo-600">(Esp: {formula.qualityParams.solids})</span>}
                        </label>
                        <input
                          type="text"
                          value={qaSolids}
                          onChange={e => setQaSolids(e.target.value)}
                          placeholder={formula?.qualityParams?.solids || 'Ej. 12%'}
                          className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Viscosidad {formula?.qualityParams?.viscosity && <span className="text-[10px] font-normal text-indigo-600">(Esp: {formula.qualityParams.viscosity})</span>}
                        </label>
                        <input
                          type="text"
                          value={qaViscosity}
                          onChange={e => setQaViscosity(e.target.value)}
                          placeholder={formula?.qualityParams?.viscosity || 'Ej. 1,800 cP'}
                          className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Color {formula?.qualityParams?.color && <span className="text-[10px] font-normal text-indigo-600">(Esp: {formula.qualityParams.color})</span>}
                        </label>
                        <input
                          type="text"
                          value={qaColor}
                          onChange={e => setQaColor(e.target.value)}
                          placeholder={formula?.qualityParams?.color || 'Ej. Azul cristalino'}
                          className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block font-bold text-slate-700 mb-1">
                          Aspecto {formula?.qualityParams?.appearance && <span className="text-[10px] font-normal text-indigo-600">(Esp: {formula.qualityParams.appearance})</span>}
                        </label>
                        <input
                          type="text"
                          value={qaAppearance}
                          onChange={e => setQaAppearance(e.target.value)}
                          placeholder={formula?.qualityParams?.appearance || 'Ej. Líquido homogéneo sin sedimentos'}
                          className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-4 pt-1">
                      <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={qaSensory}
                          onChange={e => setQaSensory(e.target.checked)}
                          className="w-4 h-4 accent-indigo-600"
                        />
                        Apariencia / Aroma / Color aprobados
                      </label>
                      <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={qaSealing}
                          onChange={e => setQaSealing(e.target.checked)}
                          className="w-4 h-4 accent-indigo-600"
                        />
                        Envasado y sellado correctos
                      </label>
                      {formula && (
                        <label className="flex items-center gap-2 font-bold text-emerald-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={deductInventoryOnClose}
                            onChange={e => setDeductInventoryOnClose(e.target.checked)}
                            className="w-4 h-4 accent-emerald-600"
                          />
                          Descontar insumos del Almacén y registrar en Kárdex
                        </label>
                      )}
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Observaciones de Calidad</label>
                      <input
                        type="text"
                        value={qaNotes}
                        onChange={e => setQaNotes(e.target.value)}
                        placeholder="Ej. Lote aprobado sin incidencias..."
                        className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg"
                      />
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setShowQaPanel(false)}
                        className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-bold cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={isSaving}
                        className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-4 h-4" />
                        {isSaving ? 'Cerrando...' : 'Aprobar y Terminar Orden'}
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Footer Actions */}
              <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <button
                  onClick={() => {
                    const ord = trackingOrder;
                    setTrackingOrderId(null);
                    handleOpenEditOrder(ord);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit className="w-3.5 h-3.5" /> Editar Datos de Orden
                </button>

                <div className="flex items-center gap-2">
                  {trackingOrder.status === 'pending' && (
                    <button
                      onClick={() => handleStartOrderOnFloor(trackingOrder)}
                      className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" /> Iniciar Mezcla en Planta
                    </button>
                  )}
                  {(trackingOrder.status === 'in_progress' || trackingOrder.status === 'qa') && !showQaPanel && (
                    <button
                      onClick={() => setShowQaPanel(true)}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileCheck className="w-3.5 h-3.5" /> Validar Calidad y Cerrar Orden
                    </button>
                  )}
                  <button
                    onClick={() => setTrackingOrderId(null)}
                    className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs cursor-pointer"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* =================================================================== */}
      {/* MODAL: CREAR / EDITAR FÓRMULA / RECETA                              */}
      {/* =================================================================== */}
      {showFormulaModal && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden my-auto">
            <div className="bg-[#032B4E] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <Beaker className="w-5 h-5 text-cyan-300" />
                <div>
                  <h3 className="text-sm font-extrabold">
                    {editingFormula ? `Editar Fórmula: ${editingFormula.name}` : 'Nueva Fórmula / Receta'}
                  </h3>
                  <p className="text-[11px] text-sky-200/80">
                    Define lote base, insumos vinculados al inventario y pasos para el personal
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowFormulaModal(false)}
                className="p-1 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveFormula} className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">Nombre de la Fórmula / Producto *</label>
                  <input
                    type="text"
                    required
                    value={fName}
                    onChange={e => setFName(e.target.value)}
                    placeholder="Ej. Detergente Líquido Multiusos, Suavizante Floral..."
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Categoría</label>
                  <input
                    type="text"
                    value={fCategory}
                    onChange={e => setFCategory(e.target.value)}
                    placeholder="Ej. Limpieza, Químicos..."
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Descripción / Notas de la Fórmula</label>
                <input
                  type="text"
                  value={fDesc}
                  onChange={e => setFDesc(e.target.value)}
                  placeholder="Presentación, uso recomendado o especificaciones generales..."
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tamaño Lote Base *</label>
                  <input
                    type="number"
                    required
                    min="0.1"
                    step="any"
                    value={fBatchSize}
                    onChange={e => setFBatchSize(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Unidad Lote *</label>
                  <select
                    value={fBatchUnit}
                    onChange={e => setFBatchUnit(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-bold"
                  >
                    {UNITS.map(u => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Mano Obra ($)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={fLaborCost}
                    onChange={e => setFLaborCost(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Indirectos ($)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={fOtherCost}
                    onChange={e => setFOtherCost(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              {/* Insumos o Materia Prima Builder */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-extrabold text-slate-800 uppercase">
                    Insumos o materia prima para 1 lote de {fBatchSize} {fBatchUnit}
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setFIngredients([
                        ...fIngredients,
                        {
                          materialId: activeMaterials[0]?.id || 'custom',
                          materialName: activeMaterials[0]?.name || '',
                          amountPerBatch: 1,
                          unit: activeMaterials[0]?.unit || fBatchUnit
                        }
                      ])
                    }
                    className="text-cyan-700 hover:text-cyan-900 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Añadir Insumo
                  </button>
                </div>

                <div className="space-y-2">
                  {fIngredients.map((ing, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded-xl border border-slate-200"
                    >
                      <div className="col-span-12 sm:col-span-6 space-y-1">
                        <select
                          value={ing.materialId}
                          onChange={e => {
                            const val = e.target.value;
                            const mat = materials.find(m => m.id === val);
                            const next = [...fIngredients];
                            next[idx] = {
                              ...next[idx],
                              materialId: val,
                              materialName: mat ? mat.name : '',
                              unit: mat?.unit || next[idx].unit || fBatchUnit
                            };
                            setFIngredients(next);
                          }}
                          className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold"
                        >
                          <option value="custom">-- Insumo libre (no está en inventario) --</option>
                          {activeMaterials.map(m => (
                            <option key={m.id} value={m.id}>
                              {m.name} (Stock: {m.stock} {m.unit})
                            </option>
                          ))}
                        </select>
                        {ing.materialId === 'custom' && (
                          <input
                            type="text"
                            required
                            value={ing.materialName}
                            onChange={e => {
                              const next = [...fIngredients];
                              next[idx].materialName = e.target.value;
                              setFIngredients(next);
                            }}
                            placeholder="Ej. Colorante especial, aroma..."
                            className="w-full px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs"
                          />
                        )}
                      </div>
                      <div className="col-span-5 sm:col-span-3">
                        <input
                          type="number"
                          min="0.001"
                          step="any"
                          required
                          value={ing.amountPerBatch}
                          onChange={e => {
                            const next = [...fIngredients];
                            next[idx].amountPerBatch = Number(e.target.value);
                            setFIngredients(next);
                          }}
                          placeholder="Cant."
                          className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold text-right"
                        />
                      </div>
                      <div className="col-span-5 sm:col-span-2">
                        <select
                          value={ing.unit}
                          onChange={e => {
                            const next = [...fIngredients];
                            next[idx].unit = e.target.value;
                            setFIngredients(next);
                          }}
                          className="w-full px-1.5 py-1.5 bg-white border border-slate-300 rounded-lg font-bold"
                        >
                          {UNITS.map(u => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-2 sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            if (fIngredients.length <= 1) return;
                            setFIngredients(fIngredients.filter((_, i) => i !== idx));
                          }}
                          disabled={fIngredients.length <= 1}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg disabled:opacity-30 cursor-pointer"
                          title="Quitar insumo"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Dedicated Water Section (Not Tracked in Inventory) */}
              <div className="bg-sky-50/70 border border-sky-200 rounded-xl p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-extrabold text-sky-900 uppercase flex items-center gap-1.5">
                    <Droplets className="w-4 h-4 text-sky-600" />
                    Agua para 1 lote de {fBatchSize} {fBatchUnit}
                  </label>
                  <span className="text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-200 px-2 py-0.5 rounded-full">
                    No se carga ni descuenta en inventario
                  </span>
                </div>
                <div className="grid grid-cols-12 gap-2 items-end">
                  <div className="col-span-6 sm:col-span-5">
                    <label className="block text-[11px] font-semibold text-sky-900 mb-1">Tipo de Agua</label>
                    <input
                      type="text"
                      list="water-type-suggestions"
                      value={fWaterType}
                      onChange={e => setFWaterType(e.target.value)}
                      placeholder="Ej. Agua purificada, blanda..."
                      className="w-full px-2.5 py-1.5 bg-white border border-sky-200 rounded-lg text-xs font-semibold text-slate-800"
                    />
                    <datalist id="water-type-suggestions">
                      <option value="Agua purificada" />
                      <option value="Agua blanda" />
                      <option value="Agua desmineralizada" />
                      <option value="Agua potable" />
                      <option value="Agua destilada" />
                    </datalist>
                  </div>
                  <div className="col-span-3 sm:col-span-4">
                    <label className="block text-[11px] font-semibold text-sky-900 mb-1">Cantidad</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={fWaterAmount}
                      onChange={e => setFWaterAmount(Number(e.target.value))}
                      placeholder="0"
                      className="w-full px-2.5 py-1.5 bg-white border border-sky-200 rounded-lg font-mono font-bold text-right text-slate-900"
                    />
                  </div>
                  <div className="col-span-3 sm:col-span-3">
                    <label className="block text-[11px] font-semibold text-sky-900 mb-1">Unidad</label>
                    <select
                      value={fWaterUnit}
                      onChange={e => setFWaterUnit(e.target.value)}
                      className="w-full px-2 py-1.5 bg-white border border-sky-200 rounded-lg font-bold text-slate-900"
                    >
                      <option value="L">L</option>
                      <option value="ml">ml</option>
                    </select>
                  </div>
                </div>
                <p className="text-[10px] text-sky-800/80">
                  Deja la cantidad en <strong>0</strong> si esta fórmula no requiere agua. Al crear una orden de producción se ajustará automáticamente según el tamaño del lote.
                </p>
              </div>

              {/* Preparation Steps Builder */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <label className="font-extrabold text-slate-800 uppercase">
                    Pasos de Preparación (Checklist para el Personal)
                  </label>
                  <button
                    type="button"
                    onClick={() => setFSteps([...fSteps, ''])}
                    className="text-cyan-700 hover:text-cyan-900 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Añadir Paso
                  </button>
                </div>

                <div className="space-y-2">
                  {fSteps.map((step, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-slate-200 text-slate-700 font-bold text-[10px] flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <input
                        type="text"
                        value={step}
                        onChange={e => {
                          const next = [...fSteps];
                          next[idx] = e.target.value;
                          setFSteps(next);
                        }}
                        placeholder={`Describe el paso ${idx + 1} de preparación...`}
                        className="flex-1 px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setFSteps(fSteps.filter((_, i) => i !== idx))}
                        className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                        title="Quitar paso"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Finished Product Quality Parameters (Final Step of Process) */}
              <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-3.5 space-y-2.5">
                <div>
                  <label className="font-extrabold text-indigo-950 uppercase flex items-center gap-1.5">
                    <FlaskConical className="w-4 h-4 text-indigo-600" />
                    Parámetros del Producto Terminado (Parte Final del Proceso)
                  </label>
                  <p className="text-[10px] text-indigo-800/80 mt-0.5">
                    Especificaciones objetivo del producto ya terminado para validación en planta y control de calidad.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-indigo-900 mb-1">pH</label>
                    <input
                      type="text"
                      value={fQualityParams.pH || ''}
                      onChange={e => setFQualityParams({ ...fQualityParams, pH: e.target.value })}
                      placeholder="Ej. 6.5 - 7.5"
                      className="w-full px-2.5 py-1.5 bg-white border border-indigo-200 rounded-lg text-xs font-semibold text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-indigo-900 mb-1">Sólidos</label>
                    <input
                      type="text"
                      value={fQualityParams.solids || ''}
                      onChange={e => setFQualityParams({ ...fQualityParams, solids: e.target.value })}
                      placeholder="Ej. 12% - 14%"
                      className="w-full px-2.5 py-1.5 bg-white border border-indigo-200 rounded-lg text-xs font-semibold text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-indigo-900 mb-1">Densidad</label>
                    <input
                      type="text"
                      value={fQualityParams.density || ''}
                      onChange={e => setFQualityParams({ ...fQualityParams, density: e.target.value })}
                      placeholder="Ej. 1.02 - 1.05 g/ml"
                      className="w-full px-2.5 py-1.5 bg-white border border-indigo-200 rounded-lg text-xs font-semibold text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-indigo-900 mb-1">Color</label>
                    <input
                      type="text"
                      value={fQualityParams.color || ''}
                      onChange={e => setFQualityParams({ ...fQualityParams, color: e.target.value })}
                      placeholder="Ej. Azul cristalino"
                      className="w-full px-2.5 py-1.5 bg-white border border-indigo-200 rounded-lg text-xs font-semibold text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-indigo-900 mb-1">Aspecto</label>
                    <input
                      type="text"
                      value={fQualityParams.appearance || ''}
                      onChange={e => setFQualityParams({ ...fQualityParams, appearance: e.target.value })}
                      placeholder="Ej. Líquido homogéneo"
                      className="w-full px-2.5 py-1.5 bg-white border border-indigo-200 rounded-lg text-xs font-semibold text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-indigo-900 mb-1">Viscosidad</label>
                    <input
                      type="text"
                      value={fQualityParams.viscosity || ''}
                      onChange={e => setFQualityParams({ ...fQualityParams, viscosity: e.target.value })}
                      placeholder="Ej. 1,500 - 2,000 cP"
                      className="w-full px-2.5 py-1.5 bg-white border border-indigo-200 rounded-lg text-xs font-semibold text-slate-800"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-200">
                <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={fActive}
                    onChange={e => setFActive(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600"
                  />
                  Fórmula Activa
                </label>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFormulaModal(false)}
                    className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="px-5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white font-bold flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    {isSaving ? 'Guardando...' : editingFormula ? 'Guardar Cambios' : 'Guardar Fórmula'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: CONFIRMACIÓN DE ELIMINACIÓN SEGURA                           */}
      {/* =================================================================== */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[60] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-rose-200 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="text-center">
              <h3 className="text-base font-extrabold text-slate-900">
                {deleteTarget.type === 'order' ? '¿Eliminar Orden de Producción?' : '¿Eliminar Fórmula / Receta?'}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Se eliminará permanentemente{' '}
                <strong className="text-slate-800">{deleteTarget.label}</strong> ({deleteTarget.id}) tanto de este equipo como de Supabase Cloud.
              </p>
            </div>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="flex-1 px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleConfirmDelete}
                className="flex-1 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                {isSaving ? 'Eliminando...' : 'Sí, Eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
