export type RoleType = 'admin' | 'production' | 'warehouse' | 'sales' | 'delivery' | 'hr' | 'tracking';

export interface User {
  id: string;
  name: string;
  username: string;
  email?: string;
  phone?: string;
  role: RoleType;
  roles?: RoleType[]; // Roles múltiples asignados (siempre incluye el rol principal)
  pin: string;
  active: boolean;
  permissions: string[];
  avatarUrl?: string;
  jobTitle?: string;
  department?: string;
  bio?: string;
  notes?: string;
  createdAt?: string;
  // Recursos Humanos (Fase 2)
  birthDate?: string; // YYYY-MM-DD
  hireDate?: string; // YYYY-MM-DD (fecha de alta/ingreso)
  baseSalary?: number; // sueldo base por periodo
  paymentPeriod?: 'Semanal' | 'Quincenal' | 'Mensual';
  overtimeHourlyRate?: number; // tarifa por hora extra
  workSchedule?: string; // ej. "08:00 - 17:00"
  emergencyContact?: string;
  curp?: string;
  rfc?: string;
  nss?: string;
  terminationDate?: string; // YYYY-MM-DD (fecha de baja)
  terminationReason?: string; // motivo de baja
}

export interface Supplier {
  id: string;
  name: string; // Nombre del negocio
  rfc?: string;
  contactName?: string; // Nombre del representante
  email?: string; // Correos
  phone?: string; // Teléfonos
  whatsapp?: string; // WhatsApp
  address?: string; // Dirección
  category?: 'Materia Prima' | 'Químicos' | 'Empaques' | 'Desechables' | 'Utensilios' | 'Servicios' | 'General';
  paymentTerms?: 'Contado' | 'Crédito 15 días' | 'Crédito 30 días' | 'Crédito 45 días' | 'Crédito 60 días';
  creditDays?: number;
  creditLimit?: number;
  currentDebt?: number;
  active: boolean;
  rating?: number; // 1 to 5
  notes?: string;
  createdAt?: string;
}

export type PriceTier = 'lista' | 'menudeo' | 'medio_mayoreo' | 'mayoreo';

export type RawMaterialCategory =
  | 'Materia Prima'
  | 'Producto Terminado'
  | 'Jarcería'
  | 'Servicios Varios';

export interface RawMaterial {
  id: string;
  name: string;
  sku: string;
  category?: RawMaterialCategory;
  stock: number; // in kg or L or units
  unit: string;
  minStock: number;
  costPerUnit: number; // Precio de Lista (Adquisición / Costo)
  salePrice?: number; // Precio Menudeo
  halfWholesalePrice?: number; // Precio Medio Mayoreo
  wholesalePrice?: number; // Precio Mayoreo
  loteProveedor?: string;
  expiryDate?: string;
  active?: boolean;
  notes?: string;
}

export interface FormulaIngredient {
  materialId: string;
  materialName?: string;
  percentage: number; // e.g., 12 for 12%
  amountPerBatch?: number; // exact amount for formula.batchSizeLiters
  amountPerThousandLiters: number; // kept for backward compatibility
  unit?: string;
}

export interface PackagingAssociation {
  materialId: string; // e.g., Envase PEAD 1L, Tapa, Etiqueta
  quantity: number; // ratio per unit (usually 1)
  cost: number;
}

export interface FormulaQualityParams {
  pH?: string;
  solids?: string;
  density?: string;
  color?: string;
  appearance?: string;
  viscosity?: string;
}

export interface Formula {
  id: string;
  name: string;
  description: string;
  category?: string;
  batchSizeLiters: number; // base batch size, e.g., 100, 200, 1000
  batchUnit?: string; // e.g., 'L', 'kg', 'g', 'pzs'
  ingredients: FormulaIngredient[];
  waterAmount?: number; // Water quantity per base batch (not tracked in inventory)
  waterUnit?: string; // e.g., 'L', 'ml'
  waterType?: string; // e.g., 'Agua purificada', 'Agua blanda'
  packaging: PackagingAssociation[];
  steps?: string[]; // step-by-step preparation instructions for plant staff
  qualityParams?: FormulaQualityParams; // Expected parameters for finished product
  laborCost: number;
  otherCost: number;
  active?: boolean;
}

export interface QualityCheck {
  id?: string;
  pH?: number; // e.g., 6.8
  density?: number; // e.g., 1.05
  solids?: string;
  color?: string;
  appearance?: string;
  viscosity?: string;
  sensoryCheck?: boolean; // taste, odor, appearance
  sensoryPassed?: boolean;
  sealingCheck?: boolean; // packaging sealed properly
  sealingPassed?: boolean;
  passed: boolean;
  checkedBy?: string;
  checkedAt?: string;
  date?: string;
  notes?: string;
}

export interface ProductionOrder {
  id: string;
  lote?: string; // generated or manually edited
  formulaId: string;
  formulaName?: string;
  quantityLiters: number;
  unit?: string; // e.g., 'L', 'kg', 'g', 'pzs'
  status: 'pending' | 'in_progress' | 'qa' | 'completed' | 'cancelled';
  priority?: 'baja' | 'normal' | 'alta' | 'urgente';
  scheduledDate?: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  preCheckPassed: boolean;
  notes?: string;
  operator: string;
  assignedTo?: string;
  checkedIngredients?: string[];
  completedSteps?: number[];
  wasteQuantity?: number;
  qaCheck?: QualityCheck;
  active?: boolean;
}

export interface StockMovement {
  id: string;
  materialId: string;
  type: 'entrada_compra' | 'salida_produccion' | 'salida_venta' | 'merma' | 'ajuste';
  quantity: number;
  date: string;
  lote?: string;
  loteProveedor?: string;
  user: string;
  notes: string;
}

export interface Client {
  id: string;
  name: string; // Nombre del cliente
  rfc?: string;
  email?: string; // Correo
  phone?: string; // Teléfonos
  whatsapp?: string; // WhatsApp
  address?: string; // Dirección
  priceList: 'Público' | 'Menudeo' | 'Medio Mayoreo' | 'Mayoreo' | 'Distribuidor';
  creditDays: number;
  creditLimit: number;
  currentDebt: number;
  active?: boolean;
  notes?: string;
  createdAt?: string;
}

export interface OrderItem {
  id: string;
  productName: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  total: number;
}

export interface Sale {
  id: string;
  clientId: string;
  clientName: string;
  items: OrderItem[];
  subtotal: number;
  priceTier?: PriceTier;
  discountPercent?: number;
  discountAmount?: number;
  tax: number;
  total: number;
  paymentType: 'Contado' | 'Crédito';
  status: 'Cotización' | 'Pedido Activo' | 'Entregado' | 'Cancelado';
  billingType: 'Remisión' | 'CFDI';
  cfdiStatus?: string;
  createdAt: string;
  creditDaysLeft?: number;
  amountPaid: number;
  notes?: string;
  active?: boolean;
}

export interface DeliveryRoute {
  id: string;
  saleId: string;
  clientName: string;
  address: string;
  phone?: string;
  status: 'pendiente' | 'en_ruta' | 'entregado' | 'cancelado';
  deliveredAt?: string;
  evidenceSignature?: string; // base64 or digital sign marker
  evidencePhoto?: string; // placeholder image path
  paymentCollected?: number;
  paymentMethod?: string;
  itemsSummary: string;
  driverName?: string;
  vehicleLabel?: string;
  scheduledDate?: string;
  notes?: string;
  active?: boolean;
  createdAt?: string;
  // Fase 3: Rastreo GPS vía celular del chofer
  lastLat?: number;
  lastLng?: number;
  lastSpeedKmh?: number;
  lastAccuracyM?: number;
  lastGpsAt?: string;
  gpsActive?: boolean;
  deliveryLat?: number;
  deliveryLng?: number;
}

export interface AuditLog {
  id: string;
  user: string;
  action: string; // e.g., "Modificó precio de LESS"
  module: string; // e.g., "Finanzas"
  timestamp: string;
  details: string;
}

export interface SystemConfig {
  maxDiscountPublic: number;
  maxDiscountWholesale: number;
  maxDiscountDistributor: number;
  creditDaysAllowed: number;
  // Porcentajes configurables de lista de precios sobre Precio de Lista (default 30%, 20%, 10%)
  markupMenudeo?: number;
  markupMedioMayoreo?: number;
  markupMayoreo?: number;
  // Configuración de descuentos para Clientes Distinguidos
  discountPresets?: number[];
  minManualDiscount?: number;
  maxManualDiscount?: number;
}

export interface TransferSheetItem {
  materialId?: string;
  inventoryDeducted?: boolean;
  quantity: number;
  unit: string;
  description: string;
  containerType?: string;
  unitPrice: number;
  total: number;
}

export interface TransferSheet {
  id: string;
  folio: string;
  date: string;
  expeditedIn: string;
  elaboratedBy: string;
  clientName: string;
  destination: string;
  address?: string;
  cp?: string;
  colonia?: string;
  fiscalRegimen?: string;
  phone?: string;
  clientNo?: string;
  rfc?: string;
  curp?: string;
  paymentForm?: string;
  operator?: string;
  plateNo?: string;
  items: TransferSheetItem[];
  subtotal: number;
  priceTier?: PriceTier;
  discountPercent?: number;
  discountAmount?: number;
  tax: number;
  total: number;
  notes?: string;
  createdAt: string;
  active?: boolean;
  inventoryDeducted?: boolean;
}

export interface SaleNoteItem {
  materialId?: string;
  inventoryDeducted?: boolean;
  pieces: number;
  product: string;
  containerType?: string;
  unitPrice: number;
  total: number;
}

export interface SaleNote {
  id: string;
  noteNo: string;
  date: string;
  clientName: string;
  phone?: string;
  city?: string;
  items: SaleNoteItem[];
  subtotal: number;
  priceTier?: PriceTier;
  discountPercent?: number;
  discountAmount?: number;
  tax: number;
  total: number;
  createdAt: string;
  active?: boolean;
  inventoryDeducted?: boolean;
  notes?: string;
}

export interface PurchaseOrderItem {
  materialId: string;
  materialName: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface PurchaseOrder {
  id: string;
  supplierName: string;
  items: PurchaseOrderItem[];
  subtotal: number;
  tax: number;
  total: number;
  status: 'draft' | 'ordered' | 'received' | 'cancelled';
  createdAt: string;
  receivedAt?: string;
  invoiceNumber?: string;
  notes?: string;
  active?: boolean;
}

export interface ReceivablePayment {
  id: string;
  receivableId: string;
  clientId?: string;
  date: string;
  amount: number;
  paymentMethod: 'Efectivo' | 'Transferencia SPEI' | 'Tarjeta Débito/Crédito' | 'Cheque' | 'Otro';
  reference?: string;
  receivedBy: string;
  notes?: string;
  createdAt?: string;
}

export interface AccountReceivable {
  id: string;
  folio: string;
  clientId: string;
  clientName: string;
  saleId?: string;
  concept: string;
  issueDate: string;
  dueDate: string;
  creditDays: number;
  totalAmount: number;
  amountPaid: number;
  remainingBalance: number;
  status: 'pendiente' | 'parcial' | 'liquidado' | 'vencido' | 'cancelado';
  notes?: string;
  payments?: ReceivablePayment[];
  createdAt: string;
  updatedAt?: string;
  active?: boolean;
}

// ==============================================================================
// FASE 2: MÓDULO INTEGRAL DE RECURSOS HUMANOS (RH)
// ==============================================================================

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  date: string; // YYYY-MM-DD
  checkIn?: string; // HH:MM
  checkOut?: string; // HH:MM
  workedHours: number;
  overtimeHours: number;
  status: 'puntual' | 'retardo' | 'falta' | 'permiso' | 'vacaciones' | 'incapacidad' | 'descanso';
  notes?: string;
  createdAt?: string;
}

export interface PayrollRecord {
  id: string;
  folio: string;
  employeeId: string;
  employeeName: string;
  jobTitle?: string;
  department?: string;
  periodType: 'Semanal' | 'Quincenal' | 'Mensual';
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
  paymentDate: string; // YYYY-MM-DD
  baseSalary: number;
  overtimeHours: number;
  overtimeAmount: number;
  bonuses: number;
  bonusNotes?: string;
  deductions: number;
  deductionNotes?: string;
  netTotal: number;
  status: 'borrador' | 'pagado' | 'cancelado';
  paymentMethod: 'Efectivo' | 'Transferencia SPEI' | 'Depósito Bancario' | 'Cheque';
  notes?: string;
  createdAt?: string;
}

export interface TimeOffRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  type: 'vacaciones' | 'permiso_con_goce' | 'permiso_sin_goce' | 'incapacidad' | 'falta_justificada';
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  days: number;
  status: 'pendiente' | 'aprobado' | 'rechazado';
  reason: string;
  approvedBy?: string;
  notes?: string;
  createdAt?: string;
}

export interface EmployeeTask {
  id: string;
  employeeId: string;
  employeeName: string;
  title: string;
  description?: string;
  category?: string;
  priority: 'baja' | 'normal' | 'alta' | 'urgente';
  status: 'pendiente' | 'en_proceso' | 'completada' | 'cancelada';
  dueDate?: string; // YYYY-MM-DD
  assignedBy?: string;
  completedAt?: string;
  notes?: string;
  createdAt?: string;
}

// ==============================================================================
// FASE 3: RASTREO GPS EN RUTAS (OPCIÓN A — VÍA CELULAR DEL CHOFER)
// ==============================================================================

export interface DriverLocationPing {
  id: string;
  driverId?: string;
  driverName: string;
  routeId?: string;
  clientName?: string;
  vehicleLabel?: string;
  lat: number;
  lng: number;
  speedKmh?: number;
  heading?: number;
  accuracyM?: number;
  isTrackingActive: boolean;
  recordedAt: string;
}



