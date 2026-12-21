import { supabase, SUPABASE_PROJECT_INFO, SUPABASE_URL } from '../lib/supabase';
import { 
  INITIAL_USERS, 
  INITIAL_RAW_MATERIALS, 
  INITIAL_FORMULAS, 
  INITIAL_PRODUCTION_ORDERS, 
  INITIAL_CLIENTS, 
  INITIAL_SALES, 
  INITIAL_DELIVERY_ROUTES, 
  INITIAL_STOCK_MOVEMENTS, 
  INITIAL_AUDIT_LOGS, 
  INITIAL_SYSTEM_CONFIG, 
  INITIAL_PURCHASE_ORDERS, 
  INITIAL_TRANSFER_SHEETS, 
  INITIAL_SALE_NOTES,
  INITIAL_SUPPLIERS,
  INITIAL_ACCOUNTS_RECEIVABLE,
  INITIAL_RECEIVABLE_PAYMENTS,
  MockDatabase
} from '../data';
import { 
  Supplier, 
  User, 
  Client, 
  RawMaterial, 
  Formula, 
  ProductionOrder, 
  Sale, 
  PurchaseOrder, 
  TransferSheet, 
  SaleNote, 
  DeliveryRoute,
  StockMovement,
  AccountReceivable,
  ReceivablePayment,
  AttendanceRecord,
  PayrollRecord,
  TimeOffRequest,
  EmployeeTask,
  DriverLocationPing,
  SystemConfig,
  RoleType
} from '../types';
import {
  encodePermissionsWithRoles,
  extractRolesFromUserRecord,
  stripRoleTokens
} from '../utils/roleUtils';
import {
  cleanMaterialNotes,
  encodeCategoryInNotes,
  resolveMaterialCategory
} from '../utils/inventoryUtils';

export const SUPABASE_SQL_SCRIPT = `-- ==============================================================================
-- ERP MATERIAS PRIMAS & INSUMOS DE PANIFICACIÓN / REPOSTERÍA
-- PROYECTO SUPABASE: ${SUPABASE_PROJECT_INFO.projectName}
-- ID DE PROYECTO: ${SUPABASE_PROJECT_INFO.projectId}
-- URL: ${SUPABASE_URL}
-- ==============================================================================

-- 1. TABLA: USUARIOS, CREDENCIALES Y PERFILES (users)
CREATE TABLE IF NOT EXISTS public.users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    username TEXT UNIQUE NOT NULL,
    email TEXT,
    phone TEXT,
    role TEXT NOT NULL CHECK (role IN ('admin', 'production', 'warehouse', 'sales', 'delivery', 'hr', 'tracking')),
    pin TEXT NOT NULL,
    active BOOLEAN NOT NULL DEFAULT true,
    permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
    avatar_url TEXT,
    job_title TEXT,
    department TEXT,
    bio TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Asegurar columnas si la tabla ya existía previamente
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS job_title TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS department TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS bio TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS birth_date DATE;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS hire_date DATE;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS base_salary NUMERIC DEFAULT 0;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS payment_period TEXT DEFAULT 'Quincenal';
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS overtime_hourly_rate NUMERIC DEFAULT 0;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS work_schedule TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS emergency_contact TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS curp TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS rfc TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS nss TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS termination_date DATE;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS termination_reason TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE public.users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'production', 'warehouse', 'sales', 'delivery', 'hr', 'tracking'));

-- 2. TABLA: PROVEEDORES (suppliers)
CREATE TABLE IF NOT EXISTS public.suppliers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    rfc TEXT,
    contact_name TEXT,
    email TEXT,
    phone TEXT,
    whatsapp TEXT,
    address TEXT,
    category TEXT DEFAULT 'Materia Prima',
    payment_terms TEXT DEFAULT 'Contado',
    credit_days INTEGER NOT NULL DEFAULT 0,
    credit_limit NUMERIC NOT NULL DEFAULT 0,
    current_debt NUMERIC NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT true,
    rating INTEGER NOT NULL DEFAULT 5,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS whatsapp TEXT;
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS contact_name TEXT;

-- 3. TABLA: INVENTARIO DE MATERIAS PRIMAS E INSUMOS (raw_materials)
CREATE TABLE IF NOT EXISTS public.raw_materials (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    sku TEXT NOT NULL,
    stock NUMERIC NOT NULL DEFAULT 0,
    unit TEXT NOT NULL DEFAULT 'kg',
    min_stock NUMERIC NOT NULL DEFAULT 0,
    cost_per_unit NUMERIC NOT NULL DEFAULT 0,
    sale_price NUMERIC,
    lote_proveedor TEXT,
    expiry_date DATE,
    active BOOLEAN NOT NULL DEFAULT true,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS sku TEXT;
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS stock NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS unit TEXT NOT NULL DEFAULT 'kg';
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS min_stock NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS cost_per_unit NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS sale_price NUMERIC;
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS half_wholesale_price NUMERIC;
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS wholesale_price NUMERIC;
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS lote_proveedor TEXT;
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS expiry_date DATE;
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'Materia Prima';
ALTER TABLE public.raw_materials DROP CONSTRAINT IF EXISTS raw_materials_unit_check;
CREATE INDEX IF NOT EXISTS idx_raw_materials_sku ON public.raw_materials(sku);
CREATE INDEX IF NOT EXISTS idx_raw_materials_active ON public.raw_materials(active);
CREATE INDEX IF NOT EXISTS idx_raw_materials_category ON public.raw_materials(category);


-- 4. TABLA: FÓRMULAS Y RECETAS (formulas)
CREATE TABLE IF NOT EXISTS public.formulas (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    category TEXT,
    batch_size_liters NUMERIC NOT NULL DEFAULT 100,
    batch_unit TEXT NOT NULL DEFAULT 'L',
    ingredients JSONB NOT NULL DEFAULT '[]'::jsonb,
    water_amount NUMERIC NOT NULL DEFAULT 0,
    water_unit TEXT NOT NULL DEFAULT 'L',
    water_type TEXT,
    packaging JSONB NOT NULL DEFAULT '[]'::jsonb,
    steps JSONB NOT NULL DEFAULT '[]'::jsonb,
    quality_params JSONB NOT NULL DEFAULT '{}'::jsonb,
    labor_cost NUMERIC NOT NULL DEFAULT 0,
    other_cost NUMERIC NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.formulas ADD COLUMN IF NOT EXISTS category TEXT;
ALTER TABLE public.formulas ADD COLUMN IF NOT EXISTS batch_unit TEXT NOT NULL DEFAULT 'L';
ALTER TABLE public.formulas ADD COLUMN IF NOT EXISTS steps JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.formulas ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.formulas ADD COLUMN IF NOT EXISTS water_amount NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.formulas ADD COLUMN IF NOT EXISTS water_unit TEXT NOT NULL DEFAULT 'L';
ALTER TABLE public.formulas ADD COLUMN IF NOT EXISTS water_type TEXT;
ALTER TABLE public.formulas ADD COLUMN IF NOT EXISTS quality_params JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 5. TABLA: ÓRDENES DE PRODUCCIÓN (production_orders)
CREATE TABLE IF NOT EXISTS public.production_orders (
    id TEXT PRIMARY KEY,
    lote TEXT,
    formula_id TEXT,
    formula_name TEXT,
    quantity_liters NUMERIC NOT NULL DEFAULT 0,
    unit TEXT NOT NULL DEFAULT 'L',
    status TEXT NOT NULL DEFAULT 'pending',
    priority TEXT NOT NULL DEFAULT 'normal',
    scheduled_date TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    pre_check_passed BOOLEAN NOT NULL DEFAULT false,
    notes TEXT,
    operator TEXT NOT NULL DEFAULT 'Operador',
    checked_ingredients JSONB NOT NULL DEFAULT '[]'::jsonb,
    completed_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
    waste_quantity NUMERIC NOT NULL DEFAULT 0,
    qa_check JSONB,
    active BOOLEAN NOT NULL DEFAULT true
);

ALTER TABLE public.production_orders DROP CONSTRAINT IF EXISTS production_orders_formula_id_fkey;
ALTER TABLE public.production_orders DROP CONSTRAINT IF EXISTS production_orders_status_check;
ALTER TABLE public.production_orders ADD COLUMN IF NOT EXISTS formula_name TEXT;
ALTER TABLE public.production_orders ADD COLUMN IF NOT EXISTS unit TEXT NOT NULL DEFAULT 'L';
ALTER TABLE public.production_orders ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'normal';
ALTER TABLE public.production_orders ADD COLUMN IF NOT EXISTS scheduled_date TEXT;
ALTER TABLE public.production_orders ADD COLUMN IF NOT EXISTS operator TEXT DEFAULT 'Operador';
ALTER TABLE public.production_orders ADD COLUMN IF NOT EXISTS checked_ingredients JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.production_orders ADD COLUMN IF NOT EXISTS completed_steps JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.production_orders ADD COLUMN IF NOT EXISTS waste_quantity NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.production_orders ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;

-- 6. TABLA: CLIENTES Y CRÉDITOS (clients)
CREATE TABLE IF NOT EXISTS public.clients (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    rfc TEXT,
    email TEXT,
    phone TEXT,
    whatsapp TEXT,
    address TEXT,
    price_list TEXT NOT NULL DEFAULT 'Público',
    credit_days INTEGER NOT NULL DEFAULT 0,
    credit_limit NUMERIC NOT NULL DEFAULT 0,
    current_debt NUMERIC NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS rfc TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS whatsapp TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS price_list TEXT NOT NULL DEFAULT 'Público';
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS credit_days INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS credit_limit NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS current_debt NUMERIC NOT NULL DEFAULT 0;

-- 7. TABLA: VENTAS Y COTIZACIONES (sales)
CREATE TABLE IF NOT EXISTS public.sales (
    id TEXT PRIMARY KEY,
    client_id TEXT REFERENCES public.clients(id) ON DELETE SET NULL,
    client_name TEXT NOT NULL,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    subtotal NUMERIC NOT NULL DEFAULT 0,
    tax NUMERIC NOT NULL DEFAULT 0,
    total NUMERIC NOT NULL DEFAULT 0,
    payment_type TEXT NOT NULL DEFAULT 'Contado',
    status TEXT NOT NULL DEFAULT 'Cotización',
    billing_type TEXT NOT NULL DEFAULT 'Remisión',
    cfdi_status TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    credit_days_left INTEGER,
    amount_paid NUMERIC NOT NULL DEFAULT 0
);

ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS client_id TEXT;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS client_name TEXT;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS items JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS payment_type TEXT NOT NULL DEFAULT 'Contado';
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'Cotización';
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS billing_type TEXT NOT NULL DEFAULT 'Remisión';
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS cfdi_status TEXT;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS credit_days_left INTEGER;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS amount_paid NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS price_tier TEXT;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS discount_percent NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS discount_amount NUMERIC NOT NULL DEFAULT 0;

-- 8. TABLA: RUTAS DE ENTREGA Y LOGÍSTICA (delivery_routes)
CREATE TABLE IF NOT EXISTS public.delivery_routes (
    id TEXT PRIMARY KEY,
    sale_id TEXT,
    client_name TEXT NOT NULL,
    address TEXT NOT NULL,
    phone TEXT,
    driver_name TEXT,
    scheduled_date TEXT,
    status TEXT NOT NULL DEFAULT 'pendiente',
    delivered_at TIMESTAMPTZ,
    evidence_signature TEXT,
    evidence_photo TEXT,
    payment_collected NUMERIC DEFAULT 0,
    payment_method TEXT,
    items_summary TEXT,
    notes TEXT,
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.delivery_routes DROP CONSTRAINT IF EXISTS delivery_routes_sale_id_fkey;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS driver_name TEXT;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS vehicle_label TEXT;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS scheduled_date TEXT;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS last_lat DOUBLE PRECISION;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS last_lng DOUBLE PRECISION;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS last_speed_kmh NUMERIC;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS last_accuracy_m NUMERIC;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS last_gps_at TIMESTAMPTZ;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS gps_active BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS delivery_lat DOUBLE PRECISION;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS delivery_lng DOUBLE PRECISION;

-- 9. TABLA: MOVIMIENTOS DE KARDEX / ALMACÉN (stock_movements)
CREATE TABLE IF NOT EXISTS public.stock_movements (
    id TEXT PRIMARY KEY,
    material_id TEXT,
    type TEXT NOT NULL,
    quantity NUMERIC NOT NULL,
    date TIMESTAMPTZ NOT NULL DEFAULT now(),
    lote TEXT,
    lote_proveedor TEXT,
    user_name TEXT NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.stock_movements DROP CONSTRAINT IF EXISTS stock_movements_material_id_fkey;
ALTER TABLE public.stock_movements DROP CONSTRAINT IF EXISTS stock_movements_type_check;
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS lote_proveedor TEXT;
ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS notes TEXT;

-- 10. TABLA: ÓRDENES DE COMPRA / PROCUREMENT (purchase_orders)
CREATE TABLE IF NOT EXISTS public.purchase_orders (
    id TEXT PRIMARY KEY,
    supplier_name TEXT NOT NULL,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    subtotal NUMERIC NOT NULL DEFAULT 0,
    tax NUMERIC NOT NULL DEFAULT 0,
    total NUMERIC NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'draft',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    received_at TIMESTAMPTZ,
    invoice_number TEXT,
    notes TEXT,
    active BOOLEAN NOT NULL DEFAULT true
);

ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.purchase_orders DROP CONSTRAINT IF EXISTS purchase_orders_status_check;

-- 11. TABLA: HOJAS DE TRASLADO DE PRODUCTOS (transfer_sheets)
CREATE TABLE IF NOT EXISTS public.transfer_sheets (
    id TEXT PRIMARY KEY,
    folio TEXT NOT NULL,
    date DATE NOT NULL,
    expedited_in TEXT,
    elaborated_by TEXT,
    client_name TEXT NOT NULL,
    destination TEXT NOT NULL,
    address TEXT,
    cp TEXT,
    colonia TEXT,
    fiscal_regimen TEXT,
    phone TEXT,
    client_no TEXT,
    rfc TEXT,
    curp TEXT,
    payment_form TEXT,
    operator TEXT,
    plate_no TEXT,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    subtotal NUMERIC NOT NULL DEFAULT 0,
    tax NUMERIC NOT NULL DEFAULT 0,
    total NUMERIC NOT NULL DEFAULT 0,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.transfer_sheets ADD COLUMN IF NOT EXISTS price_tier TEXT;
ALTER TABLE public.transfer_sheets ADD COLUMN IF NOT EXISTS discount_percent NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.transfer_sheets ADD COLUMN IF NOT EXISTS discount_amount NUMERIC NOT NULL DEFAULT 0;

-- 12. TABLA: NOTAS DE VENTA MIAULOO (sale_notes)
CREATE TABLE IF NOT EXISTS public.sale_notes (
    id TEXT PRIMARY KEY,
    note_no TEXT NOT NULL,
    date DATE NOT NULL,
    client_name TEXT NOT NULL,
    phone TEXT,
    city TEXT,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    subtotal NUMERIC NOT NULL DEFAULT 0,
    tax NUMERIC NOT NULL DEFAULT 0,
    total NUMERIC NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.sale_notes ADD COLUMN IF NOT EXISTS price_tier TEXT;
ALTER TABLE public.sale_notes ADD COLUMN IF NOT EXISTS discount_percent NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.sale_notes ADD COLUMN IF NOT EXISTS discount_amount NUMERIC NOT NULL DEFAULT 0;

-- 13. TABLA: BITÁCORA DE AUDITORÍA (audit_logs)
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id TEXT PRIMARY KEY,
    user_name TEXT NOT NULL,
    action TEXT NOT NULL,
    module TEXT NOT NULL,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT now(),
    details TEXT
);

-- 14. TABLA: CONFIGURACIÓN GENERAL DEL SISTEMA (system_config)
DROP TABLE IF EXISTS public.system_config CASCADE;
CREATE TABLE public.system_config (
    id TEXT PRIMARY KEY DEFAULT 'default',
    max_discount_public NUMERIC NOT NULL DEFAULT 5,
    max_discount_wholesale NUMERIC NOT NULL DEFAULT 12,
    max_discount_distributor NUMERIC NOT NULL DEFAULT 20,
    credit_days_allowed INTEGER NOT NULL DEFAULT 60,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 15. TABLA: CUENTAS POR COBRAR Y CARTERA DE CRÉDITO (accounts_receivable)
CREATE TABLE IF NOT EXISTS public.accounts_receivable (
    id TEXT PRIMARY KEY,
    folio TEXT NOT NULL,
    client_id TEXT REFERENCES public.clients(id) ON DELETE SET NULL,
    client_name TEXT NOT NULL,
    sale_id TEXT,
    concept TEXT NOT NULL,
    issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
    due_date DATE NOT NULL,
    credit_days INTEGER NOT NULL DEFAULT 30,
    total_amount NUMERIC NOT NULL DEFAULT 0,
    amount_paid NUMERIC NOT NULL DEFAULT 0,
    remaining_balance NUMERIC NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente', 'parcial', 'liquidado', 'vencido', 'cancelado')),
    notes TEXT,
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Asegurar columnas si la tabla ya existía
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS folio TEXT;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS client_id TEXT;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS client_name TEXT;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS sale_id TEXT;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS concept TEXT;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS issue_date DATE NOT NULL DEFAULT CURRENT_DATE;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS due_date DATE;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS credit_days INTEGER NOT NULL DEFAULT 30;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS total_amount NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS amount_paid NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS remaining_balance NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pendiente';
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_cxc_client_id ON public.accounts_receivable(client_id);
CREATE INDEX IF NOT EXISTS idx_cxc_status ON public.accounts_receivable(status);
CREATE INDEX IF NOT EXISTS idx_cxc_due_date ON public.accounts_receivable(due_date);

-- 16. TABLA: REGISTRO DE PAGOS Y ABONOS (receivable_payments)
CREATE TABLE IF NOT EXISTS public.receivable_payments (
    id TEXT PRIMARY KEY,
    receivable_id TEXT REFERENCES public.accounts_receivable(id) ON DELETE CASCADE,
    client_id TEXT REFERENCES public.clients(id) ON DELETE SET NULL,
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    amount NUMERIC NOT NULL DEFAULT 0,
    payment_method TEXT NOT NULL DEFAULT 'Efectivo',
    reference TEXT,
    received_by TEXT NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Asegurar columnas en receivable_payments si ya existía
ALTER TABLE public.receivable_payments ADD COLUMN IF NOT EXISTS reference TEXT;
ALTER TABLE public.receivable_payments ADD COLUMN IF NOT EXISTS received_by TEXT NOT NULL DEFAULT 'Sistema';
ALTER TABLE public.receivable_payments ADD COLUMN IF NOT EXISTS notes TEXT;

CREATE INDEX IF NOT EXISTS idx_pay_receivable_id ON public.receivable_payments(receivable_id);
CREATE INDEX IF NOT EXISTS idx_pay_client_id ON public.receivable_payments(client_id);

-- 17. TABLA: ASISTENCIA, ENTRADAS/SALIDAS Y HORAS EXTRAS (hr_attendance)
CREATE TABLE IF NOT EXISTS public.hr_attendance (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL,
    employee_name TEXT NOT NULL,
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    check_in TEXT,
    check_out TEXT,
    worked_hours NUMERIC NOT NULL DEFAULT 0,
    overtime_hours NUMERIC NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'puntual',
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_hr_att_employee ON public.hr_attendance(employee_id);
CREATE INDEX IF NOT EXISTS idx_hr_att_date ON public.hr_attendance(date);

-- 18. TABLA: NÓMINAS, HORAS EXTRAS Y BONOS (hr_payrolls)
CREATE TABLE IF NOT EXISTS public.hr_payrolls (
    id TEXT PRIMARY KEY,
    folio TEXT NOT NULL,
    employee_id TEXT NOT NULL,
    employee_name TEXT NOT NULL,
    job_title TEXT,
    department TEXT,
    period_type TEXT NOT NULL DEFAULT 'Quincenal',
    period_start DATE NOT NULL DEFAULT CURRENT_DATE,
    period_end DATE NOT NULL DEFAULT CURRENT_DATE,
    payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
    base_salary NUMERIC NOT NULL DEFAULT 0,
    overtime_hours NUMERIC NOT NULL DEFAULT 0,
    overtime_amount NUMERIC NOT NULL DEFAULT 0,
    bonuses NUMERIC NOT NULL DEFAULT 0,
    bonus_notes TEXT,
    deductions NUMERIC NOT NULL DEFAULT 0,
    deduction_notes TEXT,
    net_total NUMERIC NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'borrador',
    payment_method TEXT NOT NULL DEFAULT 'Transferencia SPEI',
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_hr_pay_employee ON public.hr_payrolls(employee_id);
CREATE INDEX IF NOT EXISTS idx_hr_pay_date ON public.hr_payrolls(payment_date);

-- 19. TABLA: PERMISOS, VACACIONES E INCAPACIDADES (hr_time_off)
CREATE TABLE IF NOT EXISTS public.hr_time_off (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL,
    employee_name TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'permiso_con_goce',
    start_date DATE NOT NULL DEFAULT CURRENT_DATE,
    end_date DATE NOT NULL DEFAULT CURRENT_DATE,
    days NUMERIC NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'pendiente',
    reason TEXT,
    approved_by TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_hr_tof_employee ON public.hr_time_off(employee_id);

-- 20. TABLA: ACTIVIDADES Y TAREAS POR EMPLEADO (hr_employee_tasks)
CREATE TABLE IF NOT EXISTS public.hr_employee_tasks (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL,
    employee_name TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    category TEXT DEFAULT 'General',
    priority TEXT NOT NULL DEFAULT 'normal',
    status TEXT NOT NULL DEFAULT 'pendiente',
    due_date DATE,
    assigned_by TEXT,
    completed_at TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_hr_tasks_employee ON public.hr_employee_tasks(employee_id);

-- 21. TABLA: RASTREO GPS DE CHOFERES EN RUTA (driver_locations - FASE 3)
CREATE TABLE IF NOT EXISTS public.driver_locations (
    id TEXT PRIMARY KEY,
    driver_id TEXT,
    driver_name TEXT NOT NULL,
    route_id TEXT,
    client_name TEXT,
    vehicle_label TEXT,
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    speed_kmh NUMERIC,
    heading NUMERIC,
    accuracy_m NUMERIC,
    is_tracking_active BOOLEAN NOT NULL DEFAULT true,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_driver_locations_recorded ON public.driver_locations(recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_driver_locations_driver ON public.driver_locations(driver_name, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_driver_locations_route ON public.driver_locations(route_id, recorded_at DESC);

-- ==============================================================================
-- HABILITACIÓN DE ROW LEVEL SECURITY (RLS) Y POLÍTICAS DE ACCESO
-- ==============================================================================

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.raw_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.formulas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transfer_sheets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts_receivable ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receivable_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_payrolls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_time_off ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_employee_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_locations ENABLE ROW LEVEL SECURITY;

-- Políticas de lectura/escritura anónimas públicas para la App
DROP POLICY IF EXISTS "Permitir todo a anon users" ON public.users;
CREATE POLICY "Permitir todo a anon users" ON public.users FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir todo a anon hr_attendance" ON public.hr_attendance;
CREATE POLICY "Permitir todo a anon hr_attendance" ON public.hr_attendance FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir todo a anon hr_payrolls" ON public.hr_payrolls;
CREATE POLICY "Permitir todo a anon hr_payrolls" ON public.hr_payrolls FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir todo a anon hr_time_off" ON public.hr_time_off;
CREATE POLICY "Permitir todo a anon hr_time_off" ON public.hr_time_off FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir todo a anon hr_employee_tasks" ON public.hr_employee_tasks;
CREATE POLICY "Permitir todo a anon hr_employee_tasks" ON public.hr_employee_tasks FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir todo a anon driver_locations" ON public.driver_locations;
CREATE POLICY "Permitir todo a anon driver_locations" ON public.driver_locations FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir todo a anon suppliers" ON public.suppliers;
CREATE POLICY "Permitir todo a anon suppliers" ON public.suppliers FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir todo a anon raw_materials" ON public.raw_materials;
CREATE POLICY "Permitir todo a anon raw_materials" ON public.raw_materials FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir todo a anon formulas" ON public.formulas;
CREATE POLICY "Permitir todo a anon formulas" ON public.formulas FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir todo a anon production_orders" ON public.production_orders;
CREATE POLICY "Permitir todo a anon production_orders" ON public.production_orders FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir todo a anon clients" ON public.clients;
CREATE POLICY "Permitir todo a anon clients" ON public.clients FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir todo a anon sales" ON public.sales;
CREATE POLICY "Permitir todo a anon sales" ON public.sales FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir todo a anon delivery_routes" ON public.delivery_routes;
CREATE POLICY "Permitir todo a anon delivery_routes" ON public.delivery_routes FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir todo a anon stock_movements" ON public.stock_movements;
CREATE POLICY "Permitir todo a anon stock_movements" ON public.stock_movements FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir todo a anon purchase_orders" ON public.purchase_orders;
CREATE POLICY "Permitir todo a anon purchase_orders" ON public.purchase_orders FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir todo a anon transfer_sheets" ON public.transfer_sheets;
CREATE POLICY "Permitir todo a anon transfer_sheets" ON public.transfer_sheets FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir todo a anon sale_notes" ON public.sale_notes;
CREATE POLICY "Permitir todo a anon sale_notes" ON public.sale_notes FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir todo a anon audit_logs" ON public.audit_logs;
CREATE POLICY "Permitir todo a anon audit_logs" ON public.audit_logs FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir todo a anon system_config" ON public.system_config;
CREATE POLICY "Permitir todo a anon system_config" ON public.system_config FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir todo a anon accounts_receivable" ON public.accounts_receivable;
CREATE POLICY "Permitir todo a anon accounts_receivable" ON public.accounts_receivable FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Permitir todo a anon receivable_payments" ON public.receivable_payments;
CREATE POLICY "Permitir todo a anon receivable_payments" ON public.receivable_payments FOR ALL USING (true) WITH CHECK (true);

-- Permisos globales para anon y authenticated
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO anon, authenticated;

-- ==============================================================================
-- INSERCIÓN DE DATOS DE PRUEBA / SEED DATA
-- ==============================================================================

-- 1. USUARIOS
INSERT INTO public.users (id, name, username, email, role, pin, active, permissions)
VALUES
('u-harold', 'Harold Anguiano Morales', 'haroldo90', 'haroldo90@hotmail.com', 'admin', 'Chevropar#1970', true, '["*"]'::jsonb),
('u-1', 'Jonathan (Gerente)', 'jonathan', 'gerencia@miauloo.com', 'admin', '1111', true, '["dashboard", "finanzas", "configuracion"]'::jsonb),
('u-2', 'Diana (Producción)', 'diana_prod', 'produccion@miauloo.com', 'production', '2222', true, '["formulas", "ordenes"]'::jsonb),
('u-3', 'Carlos (Almacenista)', 'carlos_alm', 'almacen@miauloo.com', 'warehouse', '3333', true, '["inventario", "trazabilidad"]'::jsonb),
('u-4', 'Mariana (Agente Ventas)', 'mariana_vta', 'ventas@miauloo.com', 'sales', '4444', true, '["crm", "caja"]'::jsonb),
('u-5', 'Pedro (Repartidor)', 'pedro_rep', 'reparto@miauloo.com', 'delivery', '5555', true, '["entregas"]'::jsonb),
('u-6', 'Sofía (Recursos Humanos)', 'sofia_rh', 'rh@miauloo.com', 'hr', '6666', true, '["rh", "expedientes", "asistencia", "nominas", "permisos", "actividades"]'::jsonb),
('u-7', 'Monitor GPS (Rastreo)', 'rastreo', 'rastreo@miauloo.com', 'tracking', '7777', true, '["rastreo", "mapa", "recorridos", "rutas"]'::jsonb)
ON CONFLICT (id) DO UPDATE SET 
    name = EXCLUDED.name,
    username = EXCLUDED.username,
    email = EXCLUDED.email,
    role = EXCLUDED.role,
    pin = EXCLUDED.pin,
    active = EXCLUDED.active,
    permissions = EXCLUDED.permissions;

-- 1.5 PROVEEDORES
INSERT INTO public.suppliers (id, name, rfc, contact_name, email, phone, whatsapp, address, category, payment_terms, credit_days, credit_limit, current_debt, active, rating, notes)
VALUES
('supp-1', 'Distribuidora Harinera del Centro', 'DHC980115XX1', 'Ing. Roberto Gómez', 'ventas@harineradelcentro.com', '477-889-1122', '4778891122', 'Parque Industrial Las Colinas, Silao, Gto.', 'Materia Prima', 'Crédito 30 días', 30, 80000, 15000, true, 5, 'Proveedor de harinas extra finas y mejoradores.'),
('supp-2', 'Grenetinas Premium de Occidente', 'GPO040312BB2', 'Lic. Patricia Vega', 'contacto@grenetinasoccidente.com', '333-667-2244', '3336672244', 'Av. Solidaridad 1200, Zapopan, Jal.', 'Materia Prima', 'Crédito 15 días', 15, 50000, 25000, true, 5, 'Grenetina bloom alto y colágeno hidrolizado.'),
('supp-3', 'Envases & Domos Plásticos del Bajío', 'EDP120820CC3', 'Carlos Santillán', 'pedidos@envasesbajio.com', '427-112-3344', '4271123344', 'Zona Industrial Valle de Oro, San Juan del Río, Qro.', 'Empaques', 'Contado', 0, 0, 0, true, 4, 'Domos, charolas doradas y capacillos.')
ON CONFLICT (id) DO UPDATE SET 
    name = EXCLUDED.name,
    rfc = EXCLUDED.rfc,
    contact_name = EXCLUDED.contact_name,
    email = EXCLUDED.email,
    phone = EXCLUDED.phone,
    whatsapp = EXCLUDED.whatsapp,
    address = EXCLUDED.address,
    category = EXCLUDED.category,
    payment_terms = EXCLUDED.payment_terms,
    credit_days = EXCLUDED.credit_days,
    credit_limit = EXCLUDED.credit_limit,
    current_debt = EXCLUDED.current_debt,
    active = EXCLUDED.active,
    rating = EXCLUDED.rating;

-- 2. MATERIAS PRIMAS E INSUMOS
INSERT INTO public.raw_materials (id, name, sku, stock, unit, min_stock, cost_per_unit, sale_price, lote_proveedor, expiry_date)
VALUES
('mat-1', 'Harina de Trigo Extra Fina', 'MP-HARI-01', 1500, 'kg', 200, 18.0, 28.0, 'PROV-HARI-901', '2027-06-30'),
('mat-2', 'Azúcar Estándar Premium', 'MP-AZUC-02', 1200, 'kg', 150, 22.0, 32.0, 'PROV-AZUC-554', '2027-12-15'),
('mat-3', 'Grenetina Hidrolizada 290 Bloom', 'MP-GREN-03', 350, 'kg', 50, 140.0, 195.0, 'PROV-GREN-302', '2028-04-10'),
('mat-4', 'Cocoa en Polvo Alcalina', 'MP-COCO-04', 400, 'kg', 60, 110.0, 155.0, 'PROV-COCO-112', '2027-09-22'),
('mat-5', 'Esencia de Vainilla Concentrada', 'MP-VAIN-05', 150, 'L', 20, 95.0, 145.0, 'PROV-SABO-880', '2028-02-18'),
('mat-6', 'Colorante Rojo Fresa Grado Alimenticio', 'MP-COLR-06', 80, 'L', 15, 120.0, 180.0, 'PROV-COLO-403', '2028-08-11'),
('mat-7', 'Mantequilla sin Sal', 'MP-MANT-07', 600, 'kg', 80, 85.0, 125.0, 'PROV-LACT-711', '2026-11-20'),
('mat-8', 'Crema Chantilly para Batir', 'MP-CREM-08', 450, 'L', 60, 65.0, 98.0, 'PROV-LACT-712', '2026-12-05'),
('mat-9', 'Domo de Plástico para Pastel Grande', 'DES-DOMO-09', 300, 'pzs', 50, 15.0, 24.0, 'PROV-DESE-220', '2030-01-01'),
('mat-10', 'Capacillo para Cupcake #72', 'DES-CAPA-10', 8000, 'pzs', 1000, 0.15, 0.35, 'PROV-DESE-221', '2030-01-01'),
('mat-11', 'Charola de Cartón Dorada Redonda 30cm', 'DES-CHAR-11', 500, 'pzs', 100, 8.0, 15.0, 'PROV-DESE-222', '2030-01-01'),
('mat-12', 'Vaso de Plástico Cristal 12oz', 'DES-VASO-12', 4000, 'pzs', 500, 1.20, 2.50, 'PROV-DESE-223', '2030-01-01'),
('mat-13', 'Molde de Silicón para Gelatina Corona', 'UTE-MOLD-13', 120, 'pzs', 20, 75.0, 120.0, 'PROV-UTEN-101', '2031-01-01'),
('mat-14', 'Manga Pastelera Desechable con 6 Duyas', 'UTE-MANG-14', 250, 'pzs', 30, 45.0, 75.0, 'PROV-UTEN-102', '2031-01-01'),
('mat-15', 'Vela de Bengala Infantil de Cumpleaños', 'UTE-VELA-15', 600, 'pzs', 100, 12.0, 20.0, 'PROV-DECO-330', '2029-01-01'),
('pt-1', 'Mezcla Preparada para Pastel de Chocolate (Bolsa 1kg)', 'PT-MEZC-CH', 120, 'pzs', 20, 25.50, 65.0, 'LOTE-REC-101', '2027-05-01'),
('pt-2', 'Polvo Preparado para Gelatina de Fresa (Bolsa 1kg)', 'PT-GELA-FR', 85, 'pzs', 15, 34.20, 85.0, 'LOTE-REC-102', '2027-04-15')
ON CONFLICT (id) DO UPDATE SET 
    name = EXCLUDED.name,
    sku = EXCLUDED.sku,
    stock = EXCLUDED.stock,
    unit = EXCLUDED.unit,
    min_stock = EXCLUDED.min_stock,
    cost_per_unit = EXCLUDED.cost_per_unit,
    sale_price = EXCLUDED.sale_price,
    lote_proveedor = EXCLUDED.lote_proveedor,
    expiry_date = EXCLUDED.expiry_date;

-- 3. FÓRMULAS
INSERT INTO public.formulas (id, name, description, batch_size_liters, ingredients, packaging, labor_cost, other_cost)
VALUES
('f-1', 'Mezcla de Harina Preparada para Pastel de Chocolate (Lote 100kg / 100 Bolsas)', 'Fórmula de mezcla seca homogénea lista para repostería casera. Solo requiere agregar huevo y leche.', 100, '[{"materialId": "mat-1", "percentage": 65, "amountPerThousandLiters": 65}, {"materialId": "mat-2", "percentage": 20, "amountPerThousandLiters": 20}, {"materialId": "mat-4", "percentage": 15, "amountPerThousandLiters": 15}]'::jsonb, '[{"materialId": "mat-11", "quantity": 1, "cost": 8.0}]'::jsonb, 150, 50),
('f-2', 'Mezcla de Polvo Preparado para Gelatina de Fresa (Lote 100kg / 100 Bolsas)', 'Formulación de grenetina extra bloom con saborizante de vainilla y colorante rojo fresa brillante.', 100, '[{"materialId": "mat-2", "percentage": 80, "amountPerThousandLiters": 80}, {"materialId": "mat-3", "percentage": 19, "amountPerThousandLiters": 19}, {"materialId": "mat-5", "percentage": 0.5, "amountPerThousandLiters": 0.5}, {"materialId": "mat-6", "percentage": 0.5, "amountPerThousandLiters": 0.5}]'::jsonb, '[{"materialId": "mat-11", "quantity": 1, "cost": 8.0}]'::jsonb, 180, 60)
ON CONFLICT (id) DO UPDATE SET 
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    batch_size_liters = EXCLUDED.batch_size_liters,
    ingredients = EXCLUDED.ingredients,
    packaging = EXCLUDED.packaging,
    labor_cost = EXCLUDED.labor_cost,
    other_cost = EXCLUDED.other_cost;

-- 4. ÓRDENES DE PRODUCCIÓN
INSERT INTO public.production_orders (id, formula_id, quantity_liters, status, created_at, started_at, completed_at, pre_check_passed, lote, operator)
VALUES
('op-1', 'f-1', 100, 'completed', '2026-07-02T09:00:00Z', '2026-07-02T10:00:00Z', '2026-07-02T14:30:00Z', true, 'LOTE-REC-101', 'Diana'),
('op-2', 'f-2', 100, 'completed', '2026-07-05T08:30:00Z', '2026-07-05T09:15:00Z', '2026-07-05T13:45:00Z', true, 'LOTE-REC-102', 'Diana'),
('op-3', 'f-1', 100, 'pending', '2026-07-08T11:00:00Z', NULL, NULL, false, NULL, 'Diana')
ON CONFLICT (id) DO UPDATE SET 
    formula_id = EXCLUDED.formula_id,
    quantity_liters = EXCLUDED.quantity_liters,
    status = EXCLUDED.status,
    pre_check_passed = EXCLUDED.pre_check_passed,
    lote = EXCLUDED.lote,
    operator = EXCLUDED.operator;

-- 5. CLIENTES
INSERT INTO public.clients (id, name, rfc, email, phone, price_list, credit_days, credit_limit, current_debt)
VALUES
('cli-1', 'Pastelería "El Maná del Cielo"', 'PMC180412AA1', 'contacto@pasteleriaelmana.com', '477-123-4567', 'Distribuidor', 30, 50000, 15000),
('cli-2', 'Repostera Dulces Creaciones S.A.', 'RDC200511XX2', 'ventas@dulcescreaciones.com', '333-987-6543', 'Mayoreo', 15, 30000, 6500),
('cli-3', 'Gelatinas y Postres Doña Tere', 'GPD150228BB9', 'donatere@gmail.com', '322-555-1234', 'Público', 0, 0, 0),
('cli-4', 'Panificadora El Buen Trigo', 'PBT120915CC3', 'panaderia@buentrigo.com', '818-444-9988', 'Mayoreo', 45, 25000, 24000)
ON CONFLICT (id) DO UPDATE SET 
    name = EXCLUDED.name,
    rfc = EXCLUDED.rfc,
    email = EXCLUDED.email,
    phone = EXCLUDED.phone,
    price_list = EXCLUDED.price_list,
    credit_days = EXCLUDED.credit_days,
    credit_limit = EXCLUDED.credit_limit,
    current_debt = EXCLUDED.current_debt;

-- 6. VENTAS
INSERT INTO public.sales (id, client_id, client_name, items, subtotal, tax, total, payment_type, status, billing_type, cfdi_status, created_at, credit_days_left, amount_paid)
VALUES
('vta-1', 'cli-1', 'Pastelería "El Maná del Cielo"', '[{"id": "item-1", "productName": "Mezcla Preparada para Pastel de Chocolate (Bolsa 1kg)", "quantity": 50, "unit": "pzs", "unitPrice": 42.0, "total": 2100}, {"id": "item-2", "productName": "Domo de Plástico para Pastel Grande", "quantity": 100, "unit": "pzs", "unitPrice": 24.0, "total": 2400}, {"id": "item-3", "productName": "Charola de Cartón Dorada Redonda 30cm", "quantity": 100, "unit": "pzs", "unitPrice": 15.0, "total": 1500}]'::jsonb, 6000, 960, 6960, 'Crédito', 'Pedido Activo', 'CFDI', 'Timbrado exitosamente (UUID: 4A8B-91F2)', '2026-07-07T14:30:00Z', 29, 0),
('vta-2', 'cli-2', 'Repostera Dulces Creaciones S.A.', '[{"id": "item-4", "productName": "Polvo Preparado para Gelatina de Fresa (Bolsa 1kg)", "quantity": 30, "unit": "pzs", "unitPrice": 55.0, "total": 1650}, {"id": "item-5", "productName": "Molde de Silicón para Gelatina Corona", "quantity": 5, "unit": "pzs", "unitPrice": 120.0, "total": 600}]'::jsonb, 2250, 360, 2610, 'Contado', 'Entregado', 'Remisión', NULL, '2026-07-06T10:15:00Z', 0, 2610),
('vta-3', 'cli-3', 'Gelatinas y Postres Doña Tere', '[{"id": "item-6", "productName": "Manga Pastelera Desechable con 6 Duyas", "quantity": 2, "unit": "pzs", "unitPrice": 75.0, "total": 150}, {"id": "item-7", "productName": "Vela de Bengala Infantil de Cumpleaños", "quantity": 20, "unit": "pzs", "unitPrice": 20.0, "total": 400}]'::jsonb, 550, 88, 638, 'Contado', 'Cotización', 'Remisión', NULL, '2026-07-08T15:00:00Z', 0, 0)
ON CONFLICT (id) DO UPDATE SET 
    client_id = EXCLUDED.client_id,
    client_name = EXCLUDED.client_name,
    items = EXCLUDED.items,
    subtotal = EXCLUDED.subtotal,
    tax = EXCLUDED.tax,
    total = EXCLUDED.total,
    payment_type = EXCLUDED.payment_type,
    status = EXCLUDED.status,
    billing_type = EXCLUDED.billing_type,
    cfdi_status = EXCLUDED.cfdi_status,
    amount_paid = EXCLUDED.amount_paid;

-- 7. RUTAS DE ENTREGA
INSERT INTO public.delivery_routes (id, sale_id, client_name, address, status, items_summary, payment_collected, payment_method, evidence_signature, evidence_photo, delivered_at)
VALUES
('rut-1', 'vta-1', 'Pastelería "El Maná del Cielo"', 'Blvd. Adolfo López Mateos 1820, Col. Centro, León, Gto.', 'en_ruta', '50 Bolsas Pastel Chocolate, 100 Domos Pastel, 100 Charolas Doradas', 0, NULL, NULL, NULL, NULL),
('rut-2', 'vta-2', 'Repostera Dulces Creaciones S.A.', 'Calzada Independencia Sur 445, Sector Reforma, Guadalajara, Jal.', 'entregado', '30 Bolsas Gelatina de Fresa, 5 Moldes de Silicón', 2610, 'Efectivo', 'FIRMA_DULCES_CREACIONES_MA', 'recepcion_reposteria.jpg', '2026-07-07T12:00:00Z')
ON CONFLICT (id) DO UPDATE SET 
    sale_id = EXCLUDED.sale_id,
    client_name = EXCLUDED.client_name,
    address = EXCLUDED.address,
    status = EXCLUDED.status,
    items_summary = EXCLUDED.items_summary,
    payment_collected = EXCLUDED.payment_collected,
    payment_method = EXCLUDED.payment_method;

-- 8. MOVIMIENTOS DE KARDEX
INSERT INTO public.stock_movements (id, material_id, type, quantity, date, lote, lote_proveedor, user_name, notes)
VALUES
('mov-1', 'mat-1', 'entrada_compra', 1500, '2026-07-01T10:00:00Z', NULL, 'PROV-HARI-901', 'Carlos', 'Abastecimiento Harina Fina - Factura 309'),
('mov-2', 'mat-1', 'salida_produccion', 65, '2026-07-02T10:15:00Z', 'LOTE-REC-101', NULL, 'Diana', 'Consumo para OP-1 Mezcla de Chocolate'),
('mov-3', 'pt-1', 'entrada_compra', 100, '2026-07-02T14:30:00Z', 'LOTE-REC-101', NULL, 'Diana', 'Empaque final de OP-1 (+100 Bolsas)'),
('mov-4', 'pt-1', 'salida_venta', 50, '2026-07-07T14:45:00Z', NULL, NULL, 'Mariana', 'Salida para Pastelería El Maná'),
('mov-5', 'mat-5', 'merma', 1, '2026-07-07T16:00:00Z', NULL, NULL, 'Carlos', 'Esencia derramada en zona de fraccionamiento')
ON CONFLICT (id) DO UPDATE SET 
    material_id = EXCLUDED.material_id,
    type = EXCLUDED.type,
    quantity = EXCLUDED.quantity,
    date = EXCLUDED.date,
    notes = EXCLUDED.notes;

-- 9. ÓRDENES DE COMPRA (Procurement)
INSERT INTO public.purchase_orders (id, supplier_name, items, subtotal, tax, total, status, created_at, received_at, invoice_number)
VALUES
('oc-1', 'Distribuidora Harinera del Centro', '[{"materialId": "mat-1", "materialName": "Harina de Trigo Extra Fina", "quantity": 1000, "unitPrice": 15.0, "total": 15000}]'::jsonb, 15000, 0, 15000, 'received', '2026-07-01T09:00:00Z', '2026-07-01T14:00:00Z', 'FAC-8892'),
('oc-2', 'Grenetinas Premium de Occidente', '[{"materialId": "mat-3", "materialName": "Grenetina Hidrolizada 290 Bloom", "quantity": 200, "unitPrice": 125.0, "total": 25000}]'::jsonb, 25000, 0, 25000, 'ordered', '2026-07-08T10:00:00Z', NULL, NULL)
ON CONFLICT (id) DO UPDATE SET 
    supplier_name = EXCLUDED.supplier_name,
    items = EXCLUDED.items,
    subtotal = EXCLUDED.subtotal,
    tax = EXCLUDED.tax,
    total = EXCLUDED.total,
    status = EXCLUDED.status;

-- 10. HOJAS DE TRASLADO DE PRODUCTOS
INSERT INTO public.transfer_sheets (id, folio, date, expedited_in, elaborated_by, client_name, destination, address, cp, colonia, fiscal_regimen, phone, client_no, rfc, curp, payment_form, operator, plate_no, items, subtotal, tax, total, notes)
VALUES
('ts-1', 'SIM-270726', '2026-07-27', 'San Juan del Rio, Qro.', 'Areli Antonia Mireles Cruz', 'JORGE LUIS', 'SAN JUAN DEL RIO', 'Av. Juárez #104, Col. Centro', '76800', 'Centro', '601 - General de Ley Personas Morales', '(52) 427 116 9640', 'CLI-0042', 'BAMN8611098PA', 'BAMN8611098HQT', 'PPD - Pago en parcialidades o diferido', 'Pedro (Chofer Logistics)', 'UK-882-J', '[{"quantity": 20, "unit": "LTS", "description": "SOSA CAUSTICA", "unitPrice": 18.00, "total": 360.00}, {"quantity": 20, "unit": "LTS", "description": "HIPOCLORITO", "unitPrice": 11.00, "total": 220.00}]'::jsonb, 580.00, 0, 580.00, 'Entregar en horario matutino. Verificar sellos de seguridad.')
ON CONFLICT (id) DO UPDATE SET 
    folio = EXCLUDED.folio,
    date = EXCLUDED.date,
    client_name = EXCLUDED.client_name,
    destination = EXCLUDED.destination,
    items = EXCLUDED.items,
    total = EXCLUDED.total;

-- 11. NOTAS DE VENTA MIAULOO
INSERT INTO public.sale_notes (id, note_no, date, client_name, phone, city, items, subtotal, tax, total)
VALUES
('sn-1', '5075', '2026-07-28', 'MIAULOO S.A. DE C.V.', '4271169640', 'San Juan del Río, Qro.', '[{"pieces": 5, "product": "SOSA CAUSTICA LIQUIDA 1L", "unitPrice": 35.00, "total": 175.00}, {"pieces": 10, "product": "HIPOCLORITO DE SODIO CONCENTRADO 1L", "unitPrice": 22.00, "total": 220.00}]'::jsonb, 395.00, 0, 395.00)
ON CONFLICT (id) DO UPDATE SET 
    note_no = EXCLUDED.note_no,
    date = EXCLUDED.date,
    client_name = EXCLUDED.client_name,
    items = EXCLUDED.items,
    total = EXCLUDED.total;

-- 12. BITÁCORA DE AUDITORÍA
INSERT INTO public.audit_logs (id, user_name, action, module, timestamp, details)
VALUES
('aud-1', 'Jonathan', 'Inició sesión en el sistema', 'Autenticación', '2026-07-08T17:30:00Z', 'Navegación general al sistema'),
('aud-2', 'Diana', 'Actualizó receta de Gelatina', 'Fórmulas', '2026-07-08T12:15:00Z', 'Ajustó proporción de colorante para mejorar tonalidad'),
('aud-3', 'Carlos', 'Registró merma de insumos', 'Inventario', '2026-07-07T16:00:00Z', 'Derrame de 1 litro de Esencia de Vainilla'),
('aud-4', 'Jonathan', 'Autorizó crédito para cliente', 'Finanzas', '2026-07-05T14:00:00Z', 'Estableció límite para Panificadora El Buen Trigo')
ON CONFLICT (id) DO NOTHING;

-- 13. CONFIGURACIÓN DEL SISTEMA
INSERT INTO public.system_config (id, max_discount_public, max_discount_wholesale, max_discount_distributor, credit_days_allowed)
VALUES
('default', 5, 12, 20, 60)
ON CONFLICT (id) DO UPDATE SET 
    max_discount_public = EXCLUDED.max_discount_public,
    max_discount_wholesale = EXCLUDED.max_discount_wholesale,
    max_discount_distributor = EXCLUDED.max_discount_distributor,
    credit_days_allowed = EXCLUDED.credit_days_allowed;

-- 14. CUENTAS POR COBRAR Y CARTERA DE CRÉDITO
INSERT INTO public.accounts_receivable (id, folio, client_id, client_name, sale_id, concept, issue_date, due_date, credit_days, total_amount, amount_paid, remaining_balance, status, notes, active)
VALUES
('cxc-1', 'CXC-00101', 'cli-1', 'Pastelería "El Maná del Cielo"', 'vta-1', 'Venta a crédito de Insumos y Envases Pastelería (Factura CFDI 4A8B-91F2)', '2026-07-07', '2026-08-06', 30, 20000, 5000, 15000, 'parcial', 'Abono parcial recibido de $5,000 vía SPEI. Saldo restante de $15,000 en curso.', true),
('cxc-2', 'CXC-00102', 'cli-2', 'Repostera Dulces Creaciones S.A.', 'vta-2', 'Suministro de Gelatinas y Moldes (Remisión R-204)', '2026-07-12', '2026-07-27', 15, 6500, 0, 6500, 'pendiente', 'Crédito a 15 días autorizado por ventas.', true),
('cxc-3', 'CXC-00103', 'cli-4', 'Panificadora El Buen Trigo', 'vta-4', 'Pedido Harinas Extra Fina y Mejoradores Especiales', '2026-06-15', '2026-07-30', 45, 24000, 0, 24000, 'pendiente', 'Cliente en seguimiento de límite de crédito ($24,000 de $25,000).', true)
ON CONFLICT (id) DO UPDATE SET 
    folio = EXCLUDED.folio,
    client_name = EXCLUDED.client_name,
    concept = EXCLUDED.concept,
    due_date = EXCLUDED.due_date,
    credit_days = EXCLUDED.credit_days,
    total_amount = EXCLUDED.total_amount,
    amount_paid = EXCLUDED.amount_paid,
    remaining_balance = EXCLUDED.remaining_balance,
    status = EXCLUDED.status,
    notes = EXCLUDED.notes,
    active = EXCLUDED.active;

-- 15. HISTORIAL DE PAGOS Y ABONOS
INSERT INTO public.receivable_payments (id, receivable_id, client_id, date, amount, payment_method, reference, received_by, notes)
VALUES
('pay-1', 'cxc-1', 'cli-1', '2026-07-15', 5000, 'Transferencia SPEI', 'SPEI-BBVA-90812', 'Jonathan (Gerente)', 'Abono inicial a cuenta de factura 4A8B')
ON CONFLICT (id) DO UPDATE SET 
    amount = EXCLUDED.amount,
    payment_method = EXCLUDED.payment_method,
    reference = EXCLUDED.reference,
    notes = EXCLUDED.notes;

-- ==============================================================================
-- FIN DEL SCRIPT SQL PARA SUPABASE
-- ==============================================================================
`;

// Script SQL para vaciar datos de prueba / muestra directamente en Supabase
export const SUPABASE_PURGE_SAMPLE_DATA_SQL = `-- ==============================================================================
-- SCRIPT DE VACIADO TOTAL DE DATOS DE MUESTRA EN SUPABASE
-- Ejecuta este script en el Editor SQL de Supabase para dejar tu base limpia
-- ==============================================================================

-- 1. Vaciar pagos y cartera de crédito
DELETE FROM public.receivable_payments;
DELETE FROM public.accounts_receivable;

-- 2. Vaciar logística, entregas y ventas
DELETE FROM public.delivery_routes;
DELETE FROM public.sales;

-- 3. Vaciar movimientos de kardex y órdenes de compra
DELETE FROM public.stock_movements;
DELETE FROM public.purchase_orders;

-- 4. Vaciar traslados y notas de venta
DELETE FROM public.transfer_sheets;
DELETE FROM public.sale_notes;

-- 5. Vaciar producción, recetas y materias primas
DELETE FROM public.production_orders;
DELETE FROM public.formulas;
DELETE FROM public.raw_materials;

-- 6. Vaciar clientes, proveedores y bitácora
DELETE FROM public.clients;
DELETE FROM public.suppliers;
DELETE FROM public.audit_logs;

-- 7. Eliminar usuarios demo conservando únicamente al Administrador
DELETE FROM public.users WHERE role != 'admin';

-- Reajustar configuración general a valores iniciales por defecto
INSERT INTO public.system_config (id, max_discount_public, max_discount_wholesale, max_discount_distributor, credit_days_allowed)
VALUES ('default', 5, 12, 20, 60)
ON CONFLICT (id) DO UPDATE SET 
    max_discount_public = EXCLUDED.max_discount_public,
    max_discount_wholesale = EXCLUDED.max_discount_wholesale,
    max_discount_distributor = EXCLUDED.max_discount_distributor,
    credit_days_allowed = EXCLUDED.credit_days_allowed;

-- ==============================================================================
-- FIN DEL VACIADO - BASE DE DATOS LIMPIA Y LISTA PARA PRODUCCIÓN
-- ==============================================================================
`;

// Script de Esquema Limpio (Solo Estructura + Admin, sin datos de muestra)
export const SUPABASE_CLEAN_SQL_SCRIPT = `-- ==============================================================================
-- ERP MATERIAS PRIMAS & INSUMOS - ESQUEMA LIMPIO PARA PRODUCCIÓN
-- (Crea todas las 16 tablas, RLS, permisos y Administrador SIN datos de muestra)
-- ==============================================================================

-- 1. TABLA: USUARIOS (users)
CREATE TABLE IF NOT EXISTS public.users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    username TEXT UNIQUE NOT NULL,
    email TEXT,
    phone TEXT,
    role TEXT NOT NULL CHECK (role IN ('admin', 'production', 'warehouse', 'sales', 'delivery', 'hr', 'tracking')),
    pin TEXT NOT NULL,
    active BOOLEAN NOT NULL DEFAULT true,
    permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
    avatar_url TEXT,
    job_title TEXT,
    department TEXT,
    bio TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS job_title TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS department TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS bio TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE public.users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'production', 'warehouse', 'sales', 'delivery', 'hr', 'tracking'));

-- 2. TABLA: PROVEEDORES (suppliers)
CREATE TABLE IF NOT EXISTS public.suppliers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    rfc TEXT,
    contact_name TEXT,
    email TEXT,
    phone TEXT,
    whatsapp TEXT,
    address TEXT,
    category TEXT DEFAULT 'Materia Prima',
    payment_terms TEXT DEFAULT 'Contado',
    credit_days INTEGER NOT NULL DEFAULT 0,
    credit_limit NUMERIC NOT NULL DEFAULT 0,
    current_debt NUMERIC NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT true,
    rating INTEGER NOT NULL DEFAULT 5,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS rfc TEXT;
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS contact_name TEXT;
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS whatsapp TEXT;
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS address TEXT;

-- 3. TABLA: INVENTARIO DE MATERIAS PRIMAS E INSUMOS (raw_materials)
CREATE TABLE IF NOT EXISTS public.raw_materials (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    sku TEXT NOT NULL,
    stock NUMERIC NOT NULL DEFAULT 0,
    unit TEXT NOT NULL DEFAULT 'kg',
    min_stock NUMERIC NOT NULL DEFAULT 0,
    cost_per_unit NUMERIC NOT NULL DEFAULT 0,
    sale_price NUMERIC,
    lote_proveedor TEXT,
    expiry_date DATE,
    active BOOLEAN NOT NULL DEFAULT true,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS sku TEXT;
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS stock NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS unit TEXT NOT NULL DEFAULT 'kg';
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS min_stock NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS cost_per_unit NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS sale_price NUMERIC;
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS half_wholesale_price NUMERIC;
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS wholesale_price NUMERIC;
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS lote_proveedor TEXT;
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS expiry_date DATE;
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.raw_materials ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.raw_materials DROP CONSTRAINT IF EXISTS raw_materials_unit_check;
CREATE INDEX IF NOT EXISTS idx_raw_materials_sku ON public.raw_materials(sku);
CREATE INDEX IF NOT EXISTS idx_raw_materials_active ON public.raw_materials(active);

-- 4. TABLA: FÓRMULAS Y RECETAS (formulas)
CREATE TABLE IF NOT EXISTS public.formulas (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    batch_size_liters NUMERIC NOT NULL DEFAULT 100,
    ingredients JSONB NOT NULL DEFAULT '[]'::jsonb,
    packaging JSONB NOT NULL DEFAULT '[]'::jsonb,
    labor_cost NUMERIC NOT NULL DEFAULT 0,
    other_cost NUMERIC NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. TABLA: ÓRDENES DE PRODUCCIÓN (production_orders)
CREATE TABLE IF NOT EXISTS public.production_orders (
    id TEXT PRIMARY KEY,
    lote TEXT,
    formula_id TEXT REFERENCES public.formulas(id) ON DELETE SET NULL,
    quantity_liters NUMERIC NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    pre_check_passed BOOLEAN NOT NULL DEFAULT false,
    notes TEXT,
    operator TEXT NOT NULL,
    qa_check JSONB
);

-- 6. TABLA: CLIENTES Y CRÉDITOS (clients)
CREATE TABLE IF NOT EXISTS public.clients (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    rfc TEXT,
    email TEXT,
    phone TEXT,
    whatsapp TEXT,
    address TEXT,
    price_list TEXT NOT NULL DEFAULT 'Público',
    credit_days INTEGER NOT NULL DEFAULT 0,
    credit_limit NUMERIC NOT NULL DEFAULT 0,
    current_debt NUMERIC NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS rfc TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS whatsapp TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS price_list TEXT NOT NULL DEFAULT 'Público';
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS credit_days INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS credit_limit NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS current_debt NUMERIC NOT NULL DEFAULT 0;

-- 7. TABLA: VENTAS Y COTIZACIONES (sales)
CREATE TABLE IF NOT EXISTS public.sales (
    id TEXT PRIMARY KEY,
    client_id TEXT REFERENCES public.clients(id) ON DELETE SET NULL,
    client_name TEXT NOT NULL,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    subtotal NUMERIC NOT NULL DEFAULT 0,
    tax NUMERIC NOT NULL DEFAULT 0,
    total NUMERIC NOT NULL DEFAULT 0,
    payment_type TEXT NOT NULL DEFAULT 'Contado',
    status TEXT NOT NULL DEFAULT 'Cotización',
    billing_type TEXT NOT NULL DEFAULT 'Remisión',
    cfdi_status TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    credit_days_left INTEGER,
    amount_paid NUMERIC NOT NULL DEFAULT 0
);

ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS client_id TEXT;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS client_name TEXT;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS items JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS payment_type TEXT NOT NULL DEFAULT 'Contado';
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'Cotización';
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS billing_type TEXT NOT NULL DEFAULT 'Remisión';
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS cfdi_status TEXT;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS credit_days_left INTEGER;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS amount_paid NUMERIC NOT NULL DEFAULT 0;

-- 8. TABLA: RUTAS DE ENTREGA Y LOGÍSTICA (delivery_routes)
CREATE TABLE IF NOT EXISTS public.delivery_routes (
    id TEXT PRIMARY KEY,
    sale_id TEXT REFERENCES public.sales(id) ON DELETE CASCADE,
    client_name TEXT NOT NULL,
    address TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pendiente',
    delivered_at TIMESTAMPTZ,
    evidence_signature TEXT,
    evidence_photo TEXT,
    payment_collected NUMERIC DEFAULT 0,
    payment_method TEXT,
    items_summary TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS driver_name TEXT;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS vehicle_label TEXT;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS scheduled_date TEXT;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS last_lat DOUBLE PRECISION;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS last_lng DOUBLE PRECISION;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS last_speed_kmh NUMERIC;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS last_accuracy_m NUMERIC;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS last_gps_at TIMESTAMPTZ;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS gps_active BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS delivery_lat DOUBLE PRECISION;
ALTER TABLE public.delivery_routes ADD COLUMN IF NOT EXISTS delivery_lng DOUBLE PRECISION;

-- 9. TABLA: MOVIMIENTOS DE KARDEX / ALMACÉN (stock_movements)
CREATE TABLE IF NOT EXISTS public.stock_movements (
    id TEXT PRIMARY KEY,
    material_id TEXT REFERENCES public.raw_materials(id) ON DELETE SET NULL,
    type TEXT NOT NULL,
    quantity NUMERIC NOT NULL,
    date TIMESTAMPTZ NOT NULL DEFAULT now(),
    lote TEXT,
    lote_proveedor TEXT,
    user_name TEXT NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. TABLA: ÓRDENES DE COMPRA / PROCUREMENT (purchase_orders)
CREATE TABLE IF NOT EXISTS public.purchase_orders (
    id TEXT PRIMARY KEY,
    supplier_name TEXT NOT NULL,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    subtotal NUMERIC NOT NULL DEFAULT 0,
    tax NUMERIC NOT NULL DEFAULT 0,
    total NUMERIC NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'draft',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    received_at TIMESTAMPTZ,
    invoice_number TEXT
);

-- 11. TABLA: HOJAS DE TRASLADO DE PRODUCTOS (transfer_sheets)
CREATE TABLE IF NOT EXISTS public.transfer_sheets (
    id TEXT PRIMARY KEY,
    folio TEXT NOT NULL,
    date DATE NOT NULL,
    expedited_in TEXT,
    elaborated_by TEXT,
    client_name TEXT NOT NULL,
    destination TEXT NOT NULL,
    address TEXT,
    cp TEXT,
    colonia TEXT,
    fiscal_regimen TEXT,
    phone TEXT,
    client_no TEXT,
    rfc TEXT,
    curp TEXT,
    payment_form TEXT,
    operator TEXT,
    plate_no TEXT,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    subtotal NUMERIC NOT NULL DEFAULT 0,
    tax NUMERIC NOT NULL DEFAULT 0,
    total NUMERIC NOT NULL DEFAULT 0,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 12. TABLA: NOTAS DE VENTA MIAULOO (sale_notes)
CREATE TABLE IF NOT EXISTS public.sale_notes (
    id TEXT PRIMARY KEY,
    note_no TEXT NOT NULL,
    date DATE NOT NULL,
    client_name TEXT NOT NULL,
    phone TEXT,
    city TEXT,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    subtotal NUMERIC NOT NULL DEFAULT 0,
    tax NUMERIC NOT NULL DEFAULT 0,
    total NUMERIC NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 13. TABLA: BITÁCORA DE AUDITORÍA (audit_logs)
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id TEXT PRIMARY KEY,
    user_name TEXT NOT NULL,
    action TEXT NOT NULL,
    module TEXT NOT NULL,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT now(),
    details TEXT
);

-- 14. TABLA: CONFIGURACIÓN GENERAL DEL SISTEMA (system_config)
DROP TABLE IF EXISTS public.system_config CASCADE;
CREATE TABLE public.system_config (
    id TEXT PRIMARY KEY DEFAULT 'default',
    max_discount_public NUMERIC NOT NULL DEFAULT 5,
    max_discount_wholesale NUMERIC NOT NULL DEFAULT 12,
    max_discount_distributor NUMERIC NOT NULL DEFAULT 20,
    credit_days_allowed INTEGER NOT NULL DEFAULT 60,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 15. TABLA: CUENTAS POR COBRAR Y CARTERA DE CRÉDITO (accounts_receivable)
CREATE TABLE IF NOT EXISTS public.accounts_receivable (
    id TEXT PRIMARY KEY,
    folio TEXT NOT NULL,
    client_id TEXT REFERENCES public.clients(id) ON DELETE SET NULL,
    client_name TEXT NOT NULL,
    sale_id TEXT,
    concept TEXT NOT NULL,
    issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
    due_date DATE NOT NULL,
    credit_days INTEGER NOT NULL DEFAULT 30,
    total_amount NUMERIC NOT NULL DEFAULT 0,
    amount_paid NUMERIC NOT NULL DEFAULT 0,
    remaining_balance NUMERIC NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente', 'parcial', 'liquidado', 'vencido', 'cancelado')),
    notes TEXT,
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS folio TEXT;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS client_id TEXT;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS client_name TEXT;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS sale_id TEXT;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS concept TEXT;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS issue_date DATE NOT NULL DEFAULT CURRENT_DATE;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS due_date DATE;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS credit_days INTEGER NOT NULL DEFAULT 30;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS total_amount NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS amount_paid NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS remaining_balance NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pendiente';
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.accounts_receivable ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_cxc_client_id ON public.accounts_receivable(client_id);
CREATE INDEX IF NOT EXISTS idx_cxc_status ON public.accounts_receivable(status);
CREATE INDEX IF NOT EXISTS idx_cxc_due_date ON public.accounts_receivable(due_date);

-- 16. TABLA: REGISTRO DE PAGOS Y ABONOS (receivable_payments)
CREATE TABLE IF NOT EXISTS public.receivable_payments (
    id TEXT PRIMARY KEY,
    receivable_id TEXT REFERENCES public.accounts_receivable(id) ON DELETE CASCADE,
    client_id TEXT REFERENCES public.clients(id) ON DELETE SET NULL,
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    amount NUMERIC NOT NULL DEFAULT 0,
    payment_method TEXT NOT NULL DEFAULT 'Efectivo',
    reference TEXT,
    received_by TEXT NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.receivable_payments ADD COLUMN IF NOT EXISTS reference TEXT;
ALTER TABLE public.receivable_payments ADD COLUMN IF NOT EXISTS received_by TEXT NOT NULL DEFAULT 'Sistema';
ALTER TABLE public.receivable_payments ADD COLUMN IF NOT EXISTS notes TEXT;

CREATE INDEX IF NOT EXISTS idx_pay_receivable_id ON public.receivable_payments(receivable_id);
CREATE INDEX IF NOT EXISTS idx_pay_client_id ON public.receivable_payments(client_id);

-- 17-20. TABLAS DE RECURSOS HUMANOS (FASE 2)
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS birth_date DATE;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS hire_date DATE;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS base_salary NUMERIC DEFAULT 0;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS payment_period TEXT DEFAULT 'Quincenal';
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS overtime_hourly_rate NUMERIC DEFAULT 0;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS work_schedule TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS emergency_contact TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS curp TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS rfc TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS nss TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS termination_date DATE;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS termination_reason TEXT;

CREATE TABLE IF NOT EXISTS public.hr_attendance (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL,
    employee_name TEXT NOT NULL,
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    check_in TEXT,
    check_out TEXT,
    worked_hours NUMERIC NOT NULL DEFAULT 0,
    overtime_hours NUMERIC NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'puntual',
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.hr_payrolls (
    id TEXT PRIMARY KEY,
    folio TEXT NOT NULL,
    employee_id TEXT NOT NULL,
    employee_name TEXT NOT NULL,
    job_title TEXT,
    department TEXT,
    period_type TEXT NOT NULL DEFAULT 'Quincenal',
    period_start DATE NOT NULL DEFAULT CURRENT_DATE,
    period_end DATE NOT NULL DEFAULT CURRENT_DATE,
    payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
    base_salary NUMERIC NOT NULL DEFAULT 0,
    overtime_hours NUMERIC NOT NULL DEFAULT 0,
    overtime_amount NUMERIC NOT NULL DEFAULT 0,
    bonuses NUMERIC NOT NULL DEFAULT 0,
    bonus_notes TEXT,
    deductions NUMERIC NOT NULL DEFAULT 0,
    deduction_notes TEXT,
    net_total NUMERIC NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'borrador',
    payment_method TEXT NOT NULL DEFAULT 'Transferencia SPEI',
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.hr_time_off (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL,
    employee_name TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'permiso_con_goce',
    start_date DATE NOT NULL DEFAULT CURRENT_DATE,
    end_date DATE NOT NULL DEFAULT CURRENT_DATE,
    days NUMERIC NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'pendiente',
    reason TEXT,
    approved_by TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.hr_employee_tasks (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL,
    employee_name TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    category TEXT DEFAULT 'General',
    priority TEXT NOT NULL DEFAULT 'normal',
    status TEXT NOT NULL DEFAULT 'pendiente',
    due_date DATE,
    assigned_by TEXT,
    completed_at TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.driver_locations (
    id TEXT PRIMARY KEY,
    driver_id TEXT,
    driver_name TEXT NOT NULL,
    route_id TEXT,
    client_name TEXT,
    vehicle_label TEXT,
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    speed_kmh NUMERIC,
    heading NUMERIC,
    accuracy_m NUMERIC,
    is_tracking_active BOOLEAN NOT NULL DEFAULT true,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_driver_locations_recorded ON public.driver_locations(recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_driver_locations_driver ON public.driver_locations(driver_name, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_driver_locations_route ON public.driver_locations(route_id, recorded_at DESC);

-- ROW LEVEL SECURITY (RLS)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.raw_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.formulas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transfer_sheets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts_receivable ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receivable_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_payrolls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_time_off ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_employee_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_locations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir todo a anon users" ON public.users;
CREATE POLICY "Permitir todo a anon users" ON public.users FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Permitir todo a anon suppliers" ON public.suppliers;
CREATE POLICY "Permitir todo a anon suppliers" ON public.suppliers FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Permitir todo a anon raw_materials" ON public.raw_materials;
CREATE POLICY "Permitir todo a anon raw_materials" ON public.raw_materials FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Permitir todo a anon formulas" ON public.formulas;
CREATE POLICY "Permitir todo a anon formulas" ON public.formulas FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Permitir todo a anon production_orders" ON public.production_orders;
CREATE POLICY "Permitir todo a anon production_orders" ON public.production_orders FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Permitir todo a anon clients" ON public.clients;
CREATE POLICY "Permitir todo a anon clients" ON public.clients FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Permitir todo a anon sales" ON public.sales;
CREATE POLICY "Permitir todo a anon sales" ON public.sales FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Permitir todo a anon delivery_routes" ON public.delivery_routes;
CREATE POLICY "Permitir todo a anon delivery_routes" ON public.delivery_routes FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Permitir todo a anon stock_movements" ON public.stock_movements;
CREATE POLICY "Permitir todo a anon stock_movements" ON public.stock_movements FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Permitir todo a anon purchase_orders" ON public.purchase_orders;
CREATE POLICY "Permitir todo a anon purchase_orders" ON public.purchase_orders FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Permitir todo a anon transfer_sheets" ON public.transfer_sheets;
CREATE POLICY "Permitir todo a anon transfer_sheets" ON public.transfer_sheets FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Permitir todo a anon sale_notes" ON public.sale_notes;
CREATE POLICY "Permitir todo a anon sale_notes" ON public.sale_notes FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Permitir todo a anon audit_logs" ON public.audit_logs;
CREATE POLICY "Permitir todo a anon audit_logs" ON public.audit_logs FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Permitir todo a anon system_config" ON public.system_config;
CREATE POLICY "Permitir todo a anon system_config" ON public.system_config FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Permitir todo a anon accounts_receivable" ON public.accounts_receivable;
CREATE POLICY "Permitir todo a anon accounts_receivable" ON public.accounts_receivable FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Permitir todo a anon receivable_payments" ON public.receivable_payments;
CREATE POLICY "Permitir todo a anon receivable_payments" ON public.receivable_payments FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Permitir todo a anon hr_attendance" ON public.hr_attendance;
CREATE POLICY "Permitir todo a anon hr_attendance" ON public.hr_attendance FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Permitir todo a anon hr_payrolls" ON public.hr_payrolls;
CREATE POLICY "Permitir todo a anon hr_payrolls" ON public.hr_payrolls FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Permitir todo a anon hr_time_off" ON public.hr_time_off;
CREATE POLICY "Permitir todo a anon hr_time_off" ON public.hr_time_off FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Permitir todo a anon hr_employee_tasks" ON public.hr_employee_tasks;
CREATE POLICY "Permitir todo a anon hr_employee_tasks" ON public.hr_employee_tasks FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Permitir todo a anon driver_locations" ON public.driver_locations;
CREATE POLICY "Permitir todo a anon driver_locations" ON public.driver_locations FOR ALL USING (true) WITH CHECK (true);

GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO anon, authenticated;

-- ÚNICOS REGISTROS FUNDAMENTALES:
-- 1. Usuarios Administradores Maestros
INSERT INTO public.users (id, name, username, email, phone, role, pin, active, permissions, job_title, department)
VALUES
('u-harold', 'Harold Anguiano Morales', 'haroldo90', 'haroldo90@hotmail.com', '', 'admin', 'Chevropar#1970', true, '["*"]'::jsonb, 'Administrador General', 'Dirección General'),
('usr-1', 'Jonathan (Admin)', 'admin', 'gerencia@miauloo.com', '5512345678', 'admin', '1234', true, '["*"]'::jsonb, 'Director General', 'Dirección')
ON CONFLICT (id) DO UPDATE SET 
    name = EXCLUDED.name,
    username = EXCLUDED.username,
    email = EXCLUDED.email,
    role = EXCLUDED.role,
    pin = EXCLUDED.pin,
    active = EXCLUDED.active,
    permissions = EXCLUDED.permissions;

-- 2. Configuración General del Sistema
INSERT INTO public.system_config (id, max_discount_public, max_discount_wholesale, max_discount_distributor, credit_days_allowed)
VALUES
('default', 5, 12, 20, 60)
ON CONFLICT (id) DO UPDATE SET 
    max_discount_public = EXCLUDED.max_discount_public,
    max_discount_wholesale = EXCLUDED.max_discount_wholesale,
    max_discount_distributor = EXCLUDED.max_discount_distributor,
    credit_days_allowed = EXCLUDED.credit_days_allowed;

-- ==============================================================================
-- FIN DEL ESQUEMA LIMPIO PARA PRODUCCIÓN (Listo para registrar productos reales)
-- ==============================================================================
`;

// Función para purgar/vaciar todos los datos de muestra en Supabase Cloud
export async function clearSampleDataFromSupabase(keepAdmin = true): Promise<{ success: boolean; message: string; details?: any }> {
  try {
    const results: Record<string, any> = {};

    // 1. Pagos y Cartera
    const { error: errPay } = await supabase.from('receivable_payments').delete().neq('id', '___safe_key___');
    results.receivable_payments = errPay ? errPay.message : 'OK (Vaciado)';

    const { error: errCxc } = await supabase.from('accounts_receivable').delete().neq('id', '___safe_key___');
    results.accounts_receivable = errCxc ? errCxc.message : 'OK (Vaciado)';

    // 2. Rutas y Ventas
    const { error: errRoutes } = await supabase.from('delivery_routes').delete().neq('id', '___safe_key___');
    results.delivery_routes = errRoutes ? errRoutes.message : 'OK (Vaciado)';

    const { error: errSales } = await supabase.from('sales').delete().neq('id', '___safe_key___');
    results.sales = errSales ? errSales.message : 'OK (Vaciado)';

    // 3. Kardex y Compras
    const { error: errMov } = await supabase.from('stock_movements').delete().neq('id', '___safe_key___');
    results.stock_movements = errMov ? errMov.message : 'OK (Vaciado)';

    const { error: errPo } = await supabase.from('purchase_orders').delete().neq('id', '___safe_key___');
    results.purchase_orders = errPo ? errPo.message : 'OK (Vaciado)';

    // 4. Traslados y Notas
    const { error: errTs } = await supabase.from('transfer_sheets').delete().neq('id', '___safe_key___');
    results.transfer_sheets = errTs ? errTs.message : 'OK (Vaciado)';

    const { error: errSn } = await supabase.from('sale_notes').delete().neq('id', '___safe_key___');
    results.sale_notes = errSn ? errSn.message : 'OK (Vaciado)';

    // 5. Producción, Recetas y Materias Primas
    const { error: errProd } = await supabase.from('production_orders').delete().neq('id', '___safe_key___');
    results.production_orders = errProd ? errProd.message : 'OK (Vaciado)';

    const { error: errForm } = await supabase.from('formulas').delete().neq('id', '___safe_key___');
    results.formulas = errForm ? errForm.message : 'OK (Vaciado)';

    const { error: errMat } = await supabase.from('raw_materials').delete().neq('id', '___safe_key___');
    results.raw_materials = errMat ? errMat.message : 'OK (Vaciado)';

    // 6. Directorio Clientes, Proveedores y Auditoría
    const { error: errCli } = await supabase.from('clients').delete().neq('id', '___safe_key___');
    results.clients = errCli ? errCli.message : 'OK (Vaciado)';

    const { error: errSupp } = await supabase.from('suppliers').delete().neq('id', '___safe_key___');
    results.suppliers = errSupp ? errSupp.message : 'OK (Vaciado)';

    const { error: errAud } = await supabase.from('audit_logs').delete().neq('id', '___safe_key___');
    results.audit_logs = errAud ? errAud.message : 'OK (Vaciado)';

    // 7. Usuarios (conservar administrador para no perder acceso)
    if (keepAdmin) {
      const { error: errUsers } = await supabase.from('users').delete().neq('role', 'admin');
      results.users = errUsers ? errUsers.message : 'OK (Admin preservado)';
    } else {
      const { error: errUsers } = await supabase.from('users').delete().neq('id', '___safe_key___');
      results.users = errUsers ? errUsers.message : 'OK (Vaciado)';
    }

    return {
      success: true,
      message: 'Todos los datos de muestra fueron eliminados permanentemente de Supabase.',
      details: results
    };
  } catch (error: any) {
    return {
      success: false,
      message: error?.message || 'Error al conectar con Supabase para vaciar datos.',
      details: error
    };
  }
}

// Helper for seeding all data into Supabase via REST API
export async function seedSupabaseFromClient(): Promise<{ success: boolean; message: string; details?: any }> {
  try {
    const results: Record<string, any> = {};

    // 1. Users (with multi-tier fallback for schema compatibility)
    let { error: errUsers } = await supabase.from('users').upsert(
      INITIAL_USERS.map(u => ({
        id: u.id,
        name: u.name,
        username: u.username,
        email: u.email,
        role: u.role,
        pin: u.pin,
        active: u.active,
        permissions: u.permissions
      }))
    );

    if (errUsers) {
      const { error: coreErr } = await supabase.from('users').upsert(
        INITIAL_USERS.map(u => ({
          id: u.id,
          name: u.name,
          username: u.username,
          role: u.role,
          pin: u.pin
        }))
      );
      errUsers = coreErr;
    }
    results.users = errUsers ? errUsers.message : 'OK';

    // 2. Raw Materials
    const { error: errMat } = await supabase.from('raw_materials').upsert(
      INITIAL_RAW_MATERIALS.map(m => ({
        id: m.id,
        name: m.name,
        sku: m.sku,
        stock: m.stock,
        unit: m.unit,
        min_stock: m.minStock,
        cost_per_unit: m.costPerUnit,
        lote_proveedor: m.loteProveedor,
        expiry_date: m.expiryDate
      }))
    );
    results.raw_materials = errMat ? errMat.message : 'OK';

    // 3. Formulas
    const { error: errForm } = await supabase.from('formulas').upsert(
      INITIAL_FORMULAS.map(f => ({
        id: f.id,
        name: f.name,
        description: f.description,
        batch_size_liters: f.batchSizeLiters,
        ingredients: f.ingredients,
        packaging: f.packaging,
        labor_cost: f.laborCost,
        other_cost: f.otherCost
      }))
    );
    results.formulas = errForm ? errForm.message : 'OK';

    // 4. Clients
    const { error: errCli } = await supabase.from('clients').upsert(
      INITIAL_CLIENTS.map(c => ({
        id: c.id,
        name: c.name,
        rfc: c.rfc,
        email: c.email,
        phone: c.phone,
        price_list: c.priceList,
        credit_days: c.creditDays,
        credit_limit: c.creditLimit,
        current_debt: c.currentDebt
      }))
    );
    results.clients = errCli ? errCli.message : 'OK';

    // 5. Sales
    const { error: errSales } = await supabase.from('sales').upsert(
      INITIAL_SALES.map(s => ({
        id: s.id,
        client_id: s.clientId,
        client_name: s.clientName,
        items: s.items,
        subtotal: s.subtotal,
        tax: s.tax,
        total: s.total,
        payment_type: s.paymentType,
        status: s.status,
        billing_type: s.billingType,
        cfdi_status: s.cfdiStatus,
        created_at: s.createdAt,
        credit_days_left: s.creditDaysLeft,
        amount_paid: s.amountPaid
      }))
    );
    results.sales = errSales ? errSales.message : 'OK';

    // 6. Production Orders
    const { error: errPo } = await supabase.from('production_orders').upsert(
      INITIAL_PRODUCTION_ORDERS.map(po => ({
        id: po.id,
        formula_id: po.formulaId,
        quantity_liters: po.quantityLiters,
        status: po.status,
        created_at: po.createdAt,
        started_at: po.startedAt,
        completed_at: po.completedAt,
        pre_check_passed: po.preCheckPassed,
        lote: po.lote,
        operator: po.operator,
        qa_check: po.qaCheck
      }))
    );
    results.production_orders = errPo ? errPo.message : 'OK';

    // 7. Delivery Routes
    const { error: errRoutes } = await supabase.from('delivery_routes').upsert(
      INITIAL_DELIVERY_ROUTES.map(r => ({
        id: r.id,
        sale_id: r.saleId,
        client_name: r.clientName,
        address: r.address,
        status: r.status,
        delivered_at: r.deliveredAt,
        evidence_signature: r.evidenceSignature,
        evidence_photo: r.evidencePhoto,
        payment_collected: r.paymentCollected,
        payment_method: r.paymentMethod,
        items_summary: r.itemsSummary
      }))
    );
    results.delivery_routes = errRoutes ? errRoutes.message : 'OK';

    // 8. Stock Movements
    const { error: errMov } = await supabase.from('stock_movements').upsert(
      INITIAL_STOCK_MOVEMENTS.map(m => ({
        id: m.id,
        material_id: m.materialId,
        type: m.type,
        quantity: m.quantity,
        date: m.date,
        lote: m.lote,
        lote_proveedor: m.loteProveedor,
        user_name: m.user,
        notes: m.notes
      }))
    );
    results.stock_movements = errMov ? errMov.message : 'OK';

    // 9. Purchase Orders
    const { error: errPur } = await supabase.from('purchase_orders').upsert(
      INITIAL_PURCHASE_ORDERS.map(p => ({
        id: p.id,
        supplier_name: p.supplierName,
        items: p.items,
        subtotal: p.subtotal,
        tax: p.tax,
        total: p.total,
        status: p.status,
        created_at: p.createdAt,
        received_at: p.receivedAt,
        invoice_number: p.invoiceNumber
      }))
    );
    results.purchase_orders = errPur ? errPur.message : 'OK';

    // 10. Transfer Sheets
    const { error: errTs } = await supabase.from('transfer_sheets').upsert(
      INITIAL_TRANSFER_SHEETS.map(ts => ({
        id: ts.id,
        folio: ts.folio,
        date: ts.date,
        expedited_in: ts.expeditedIn,
        elaborated_by: ts.elaboratedBy,
        client_name: ts.clientName,
        destination: ts.destination,
        address: ts.address,
        cp: ts.cp,
        colonia: ts.colonia,
        fiscal_regimen: ts.fiscalRegimen,
        phone: ts.phone,
        client_no: ts.clientNo,
        rfc: ts.rfc,
        curp: ts.curp,
        payment_form: ts.paymentForm,
        operator: ts.operator,
        plate_no: ts.plateNo,
        items: ts.items,
        subtotal: ts.subtotal,
        tax: ts.tax,
        total: ts.total,
        notes: ts.notes,
        created_at: ts.createdAt
      }))
    );
    results.transfer_sheets = errTs ? errTs.message : 'OK';

    // 11. Sale Notes
    const { error: errSn } = await supabase.from('sale_notes').upsert(
      INITIAL_SALE_NOTES.map(sn => ({
        id: sn.id,
        note_no: sn.noteNo,
        date: sn.date,
        client_name: sn.clientName,
        phone: sn.phone,
        city: sn.city,
        items: sn.items,
        subtotal: sn.subtotal,
        tax: sn.tax,
        total: sn.total,
        created_at: sn.createdAt
      }))
    );
    results.sale_notes = errSn ? errSn.message : 'OK';

    // 12. Audit Logs
    const { error: errAud } = await supabase.from('audit_logs').upsert(
      INITIAL_AUDIT_LOGS.map(a => ({
        id: a.id,
        user_name: a.user,
        action: a.action,
        module: a.module,
        timestamp: a.timestamp,
        details: a.details
      }))
    );
    results.audit_logs = errAud ? errAud.message : 'OK';

    // 13. Suppliers
    const { error: errSupp } = await supabase.from('suppliers').upsert(
      INITIAL_SUPPLIERS.map(s => ({
        id: s.id,
        name: s.name,
        rfc: s.rfc,
        contact_name: s.contactName,
        email: s.email,
        phone: s.phone,
        address: s.address,
        category: s.category,
        payment_terms: s.paymentTerms,
        credit_days: s.creditDays,
        credit_limit: s.creditLimit,
        current_debt: s.currentDebt,
        active: s.active,
        rating: s.rating,
        notes: s.notes,
        created_at: s.createdAt
      }))
    );
    results.suppliers = errSupp ? errSupp.message : 'OK';

    // 14. Accounts Receivable
    const { error: errCxc } = await supabase.from('accounts_receivable').upsert(
      INITIAL_ACCOUNTS_RECEIVABLE.map(c => ({
        id: c.id,
        folio: c.folio,
        client_id: c.clientId,
        client_name: c.clientName,
        sale_id: c.saleId || null,
        concept: c.concept,
        issue_date: c.issueDate,
        due_date: c.dueDate,
        credit_days: c.creditDays,
        total_amount: c.totalAmount,
        amount_paid: c.amountPaid,
        remaining_balance: c.remainingBalance,
        status: c.status,
        notes: c.notes || null,
        active: c.active !== undefined ? c.active : true,
        created_at: c.createdAt || new Date().toISOString()
      }))
    );
    results.accounts_receivable = errCxc ? errCxc.message : 'OK';

    // 15. Receivable Payments
    const { error: errPay } = await supabase.from('receivable_payments').upsert(
      INITIAL_RECEIVABLE_PAYMENTS.map(p => ({
        id: p.id,
        receivable_id: p.receivableId,
        client_id: p.clientId || null,
        date: p.date,
        amount: p.amount,
        payment_method: p.paymentMethod,
        reference: p.reference || null,
        received_by: p.receivedBy,
        notes: p.notes || null,
        created_at: p.createdAt || new Date().toISOString()
      }))
    );
    results.receivable_payments = errPay ? errPay.message : 'OK';

    // 16. System Config
    const sysConf = MockDatabase.getSystemConfig();
    const { error: errConf } = await supabase.from('system_config').upsert({
      id: 'default',
      max_discount_public: sysConf.maxDiscountPublic,
      max_discount_wholesale: sysConf.maxDiscountWholesale,
      max_discount_distributor: sysConf.maxDiscountDistributor,
      credit_days_allowed: sysConf.creditDaysAllowed,
      updated_at: new Date().toISOString()
    });
    results.system_config = errConf ? errConf.message : 'OK';


    // Check if any major error occurred (likely table doesn't exist yet before SQL is run)
    const errors = Object.entries(results).filter(([_, v]) => v !== 'OK');
    if (errors.length > 0) {
      return {
        success: false,
        message: 'Algunas tablas aún no están creadas en Supabase. Ejecuta el script SQL en el Editor SQL de Supabase.',
        details: results
      };
    }

    return {
      success: true,
      message: '¡Todos los datos de prueba fueron sembrados e insertados con éxito en las tablas de Supabase!',
      details: results
    };
  } catch (error: any) {
    return {
      success: false,
      message: error?.message || 'Error al conectar con Supabase',
      details: error
    };
  }
}

// Check real-time connection status with Supabase
export async function checkSupabaseConnection(): Promise<{ connected: boolean; message: string; tablesCount?: number }> {
  try {
    const { count, error } = await supabase.from('raw_materials').select('*', { count: 'exact', head: true });
    if (error) {
      if (error.code === '42P01' || error.message.includes('does not exist')) {
        return {
          connected: false,
          message: 'Conectado a la API de Supabase, pero falta ejecutar el script SQL para crear las tablas.'
        };
      }
      return {
        connected: false,
        message: `Error de respuesta Supabase: ${error.message}`
      };
    }
    return {
      connected: true,
      message: 'Conectado y sincronizado con Supabase Cloud',
      tablesCount: count ?? 0
    };
  } catch (e: any) {
    return {
      connected: false,
      message: `Sin conexión a Supabase: ${e?.message || 'Error desconocido'}`
    };
  }
}

// Fetch all active users from Supabase Cloud safely without assuming created_at column exists
export async function fetchUsersFromSupabase() {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('*');
    
    if (error) {
      console.warn('Supabase fetchUsers error:', error.message);
      throw error;
    }
    
    // Normalize and sanitize users (including Fase 2 HR fields & multi-roles)
    const normalizedUsers = (data || []).map((u: any) => {
      const assignedRoles = extractRolesFromUserRecord(u);
      return {
        id: String(u.id || `u-${Math.random().toString(36).substr(2, 6)}`),
        name: u.name || 'Usuario',
        username: (u.username || u.name || 'usuario').toLowerCase().trim(),
        email: u.email || (u.username && u.username.includes('@') ? u.username : `${u.username || 'usuario'}@miauloo.com`),
        phone: u.phone || '',
        role: (assignedRoles[0] || u.role || 'sales') as RoleType,
        roles: assignedRoles,
        pin: String(u.pin || '1234'),
        active: u.active !== undefined ? Boolean(u.active) : true,
        permissions: stripRoleTokens(u.permissions),
        avatarUrl: u.avatar_url || '',
        jobTitle: u.job_title || '',
        department: u.department || '',
        bio: u.bio || '',
        notes: u.notes || '',
        birthDate: u.birth_date || '',
        hireDate: u.hire_date || '',
        baseSalary: Number(u.base_salary || 0),
        paymentPeriod: (['Semanal', 'Quincenal', 'Mensual'].includes(u.payment_period) ? u.payment_period : 'Quincenal') as User['paymentPeriod'],
        overtimeHourlyRate: Number(u.overtime_hourly_rate || 0),
        workSchedule: u.work_schedule || '',
        emergencyContact: u.emergency_contact || '',
        curp: u.curp || '',
        rfc: u.rfc || '',
        nss: u.nss || '',
        terminationDate: u.termination_date || '',
        terminationReason: u.termination_reason || '',
        createdAt: u.created_at || new Date().toISOString()
      };
    });

    return { success: true, data: normalizedUsers };
  } catch (error: any) {
    return { success: false, error: error?.message || 'Error al obtener usuarios de Supabase' };
  }
}

// Directly update user role in Supabase and sync with local storage
export async function updateUserRoleInSupabase(userId: string, newRole: 'admin' | 'production' | 'warehouse' | 'sales' | 'delivery' | 'hr' | 'tracking') {
  try {
    const { data, error } = await supabase
      .from('users')
      .update({ role: newRole })
      .eq('id', userId)
      .select()
      .single();

    if (error) throw error;
    return { success: true, data };
  } catch (error: any) {
    return { success: false, error: error?.message || 'Error al actualizar el rol en Supabase' };
  }
}

// Safely upsert a user into Supabase with multi-step schema fallback (HR -> profile -> standard -> core)
export async function saveUserToSupabase(user: Partial<User> & {
  id: string;
  name: string;
  username: string;
  role: string;
  pin: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const primaryRole = (user.role || 'sales') as RoleType;
    const encodedPermissions = encodePermissionsWithRoles(user.permissions, primaryRole, user.roles);

    // 1. Try full HR + profile schema (multi-roles persisted cleanly inside permissions JSONB)
    const { error: hrErr } = await supabase.from('users').upsert({
      id: user.id,
      name: user.name,
      username: user.username,
      email: user.email || `${user.username}@miauloo.com`,
      phone: user.phone || '',
      role: primaryRole,
      pin: user.pin,
      active: user.active ?? true,
      permissions: encodedPermissions,
      avatar_url: user.avatarUrl || '',
      job_title: user.jobTitle || '',
      department: user.department || '',
      bio: user.bio || '',
      notes: user.notes || '',
      birth_date: user.birthDate || null,
      hire_date: user.hireDate || null,
      base_salary: Number(user.baseSalary || 0),
      payment_period: user.paymentPeriod || 'Quincenal',
      overtime_hourly_rate: Number(user.overtimeHourlyRate || 0),
      work_schedule: user.workSchedule || '',
      emergency_contact: user.emergencyContact || '',
      curp: user.curp || '',
      rfc: user.rfc || '',
      nss: user.nss || '',
      termination_date: user.terminationDate || null,
      termination_reason: user.terminationReason || ''
    });

    if (!hrErr) {
      return { success: true };
    }

    console.warn('Full HR user upsert warning, attempting profile schema fallback:', hrErr.message);

    // 2. Fallback to existing profile schema (pre-Phase 2 SQL)
    const { error: fullErr } = await supabase.from('users').upsert({
      id: user.id,
      name: user.name,
      username: user.username,
      email: user.email || `${user.username}@miauloo.com`,
      phone: user.phone || '',
      role: primaryRole,
      pin: user.pin,
      active: user.active ?? true,
      permissions: encodedPermissions,
      avatar_url: user.avatarUrl || '',
      job_title: user.jobTitle || '',
      department: user.department || '',
      bio: user.bio || ''
    });

    if (!fullErr) {
      return { success: true };
    }

    // 3. Fallback to standard columns
    const { error: standardErr } = await supabase.from('users').upsert({
      id: user.id,
      name: user.name,
      username: user.username,
      email: user.email || `${user.username}@miauloo.com`,
      role: primaryRole,
      pin: user.pin,
      active: user.active ?? true,
      permissions: encodedPermissions
    });

    if (!standardErr) {
      return { success: true };
    }

    // 4. Fallback to core columns (id, name, username, role, pin)
    const { error: coreErr } = await supabase.from('users').upsert({
      id: user.id,
      name: user.name,
      username: user.username,
      role: user.role,
      pin: user.pin
    });

    if (coreErr) {
      console.error('Supabase core column user upsert failed:', coreErr.message);
      return { success: false, error: coreErr.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar usuario en Supabase' };
  }
}

// Delete user from Supabase
export async function deleteUserFromSupabase(userId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('users').delete().eq('id', userId);
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al eliminar usuario' };
  }
}

// ==============================================================================
// PROVEEDORES (SUPPLIERS) CRUD & SYNC
// ==============================================================================

export async function fetchSuppliersFromSupabase(): Promise<{ success: boolean; data?: Supplier[]; error?: string }> {
  try {
    const { data, error } = await supabase
      .from('suppliers')
      .select('*')
      .order('name', { ascending: true });

    if (error) throw error;

    const formatted: Supplier[] = (data || []).map((s: any) => ({
      id: s.id,
      name: s.name,
      rfc: s.rfc || '',
      contactName: s.contact_name || '',
      email: s.email || '',
      phone: s.phone || '',
      whatsapp: s.whatsapp || s.phone || '',
      address: s.address || '',
      category: s.category || 'Materia Prima',
      paymentTerms: s.payment_terms || 'Contado',
      creditDays: Number(s.credit_days || 0),
      creditLimit: Number(s.credit_limit || 0),
      currentDebt: Number(s.current_debt || 0),
      active: s.active !== undefined ? Boolean(s.active) : true,
      rating: Number(s.rating || 5),
      notes: s.notes || '',
      createdAt: s.created_at || new Date().toISOString()
    }));

    return { success: true, data: formatted };
  } catch (e: any) {
    console.warn('Supabase fetchSuppliers error:', e?.message);
    return { success: false, error: e?.message || 'Error al obtener proveedores' };
  }
}

export async function saveSupplierToSupabase(supplier: Supplier): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('suppliers').upsert({
      id: supplier.id,
      name: supplier.name,
      rfc: supplier.rfc || null,
      contact_name: supplier.contactName || null,
      email: supplier.email || null,
      phone: supplier.phone || null,
      whatsapp: supplier.whatsapp || supplier.phone || null,
      address: supplier.address || null,
      category: supplier.category || 'Materia Prima',
      payment_terms: supplier.paymentTerms || 'Contado',
      credit_days: supplier.creditDays || 0,
      credit_limit: supplier.creditLimit || 0,
      current_debt: supplier.currentDebt || 0,
      active: supplier.active ?? true,
      rating: supplier.rating || 5,
      notes: supplier.notes || null,
      created_at: supplier.createdAt || new Date().toISOString()
    });

    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    console.error('saveSupplierToSupabase error:', e?.message);
    return { success: false, error: e?.message || 'Error al guardar proveedor en Supabase' };
  }
}

export async function deleteSupplierInSupabase(supplierId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('suppliers').delete().eq('id', supplierId);
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al eliminar proveedor' };
  }
}

// ==============================================================================
// CLIENTES (CLIENTS) CRUD & SYNC
// ==============================================================================

export async function fetchClientsFromSupabase(): Promise<{ success: boolean; data?: Client[]; error?: string }> {
  try {
    const { data, error } = await supabase
      .from('clients')
      .select('*')
      .order('name', { ascending: true });

    if (error) throw error;

    const formatted: Client[] = (data || []).map((c: any) => ({
      id: c.id,
      name: c.name,
      rfc: c.rfc || '',
      email: c.email || '',
      phone: c.phone || '',
      whatsapp: c.whatsapp || c.phone || '',
      address: c.address || '',
      priceList: c.price_list || 'Público',
      creditDays: Number(c.credit_days || 0),
      creditLimit: Number(c.credit_limit || 0),
      currentDebt: Number(c.current_debt || 0),
      createdAt: c.created_at || new Date().toISOString()
    }));

    return { success: true, data: formatted };
  } catch (e: any) {
    console.warn('Supabase fetchClients error:', e?.message);
    return { success: false, error: e?.message || 'Error al obtener clientes' };
  }
}

export async function saveClientToSupabase(client: Client): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('clients').upsert({
      id: client.id,
      name: client.name,
      rfc: client.rfc || null,
      email: client.email || null,
      phone: client.phone || null,
      whatsapp: client.whatsapp || client.phone || null,
      address: client.address || null,
      price_list: client.priceList || 'Público',
      credit_days: client.creditDays || 0,
      credit_limit: client.creditLimit || 0,
      current_debt: client.currentDebt || 0,
      created_at: client.createdAt || new Date().toISOString()
    });

    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    console.error('saveClientToSupabase error:', e?.message);
    return { success: false, error: e?.message || 'Error al guardar cliente en Supabase' };
  }
}

export async function deleteClientInSupabase(clientId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('clients').delete().eq('id', clientId);
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al eliminar cliente' };
  }
}

// ==============================================================================
// MATERIAS PRIMAS (RAW MATERIALS) CRUD & SYNC
// ==============================================================================

export async function fetchRawMaterialsFromSupabase(): Promise<{ success: boolean; data?: RawMaterial[]; error?: string }> {
  try {
    const { data, error } = await supabase
      .from('raw_materials')
      .select('*')
      .order('name', { ascending: true });

    if (error) throw error;

    const formatted: RawMaterial[] = (data || []).map((m: any) => ({
      id: m.id,
      name: m.name,
      sku: m.sku || '',
      category: resolveMaterialCategory({
        id: m.id,
        sku: m.sku,
        unit: m.unit,
        category: m.category,
        notes: m.notes
      }),
      stock: Number(m.stock || 0),
      unit: m.unit || 'kg',
      minStock: Number(m.min_stock || 0),
      costPerUnit: Number(m.cost_per_unit || 0),
      salePrice: m.sale_price !== null && m.sale_price !== undefined ? Number(m.sale_price) : undefined,
      halfWholesalePrice: m.half_wholesale_price !== null && m.half_wholesale_price !== undefined ? Number(m.half_wholesale_price) : undefined,
      wholesalePrice: m.wholesale_price !== null && m.wholesale_price !== undefined ? Number(m.wholesale_price) : undefined,
      loteProveedor: m.lote_proveedor || '',
      expiryDate: m.expiry_date || '',
      active: m.active !== undefined ? Boolean(m.active) : true,
      notes: cleanMaterialNotes(m.notes)
    }));

    return { success: true, data: formatted };
  } catch (e: any) {
    console.warn('Supabase fetchRawMaterials error:', e?.message);
    return { success: false, error: e?.message || 'Error al obtener materias primas' };
  }
}

export async function saveRawMaterialToSupabase(material: RawMaterial): Promise<{ success: boolean; error?: string }> {
  const resolvedCategory = resolveMaterialCategory(material);
  const cleanNotes = cleanMaterialNotes(material.notes);
  const encodedNotesFallback = encodeCategoryInNotes(cleanNotes, resolvedCategory);

  const corePayload = {
    id: material.id,
    name: material.name,
    sku: material.sku,
    stock: material.stock,
    unit: material.unit,
    min_stock: material.minStock,
    cost_per_unit: material.costPerUnit,
    lote_proveedor: material.loteProveedor || null,
    expiry_date: material.expiryDate || null,
    created_at: new Date().toISOString()
  };

  try {
    // 1. Full 4-tier pricing + dedicated category column
    const { error: fullWithCatErr } = await supabase.from('raw_materials').upsert({
      ...corePayload,
      category: resolvedCategory,
      sale_price: material.salePrice !== undefined ? material.salePrice : null,
      half_wholesale_price: material.halfWholesalePrice !== undefined ? material.halfWholesalePrice : null,
      wholesale_price: material.wholesalePrice !== undefined ? material.wholesalePrice : null,
      active: material.active !== undefined ? material.active : true,
      notes: cleanNotes || null
    });

    if (!fullWithCatErr) return { success: true };

    // 2. Fallback if category column is not added yet (preserves category safely in notes)
    const { error: fullErr } = await supabase.from('raw_materials').upsert({
      ...corePayload,
      sale_price: material.salePrice !== undefined ? material.salePrice : null,
      half_wholesale_price: material.halfWholesalePrice !== undefined ? material.halfWholesalePrice : null,
      wholesale_price: material.wholesalePrice !== undefined ? material.wholesalePrice : null,
      active: material.active !== undefined ? material.active : true,
      notes: encodedNotesFallback || null
    });

    if (!fullErr) return { success: true };

    // 3. Fallback without half_wholesale_price / wholesale_price (before SQL migration)
    const { error: stdErr } = await supabase.from('raw_materials').upsert({
      ...corePayload,
      sale_price: material.salePrice !== undefined ? material.salePrice : null,
      active: material.active !== undefined ? material.active : true,
      notes: encodedNotesFallback || null
    });

    if (!stdErr) return { success: true };

    // 4. Minimal core fallback
    const { error: retryErr } = await supabase.from('raw_materials').upsert(corePayload);
    if (retryErr) throw retryErr;
    return { success: true };
  } catch (e: any) {
    console.error('saveRawMaterialToSupabase error:', e?.message);
    return { success: false, error: e?.message || 'Error al guardar materia prima en Supabase' };
  }
}

export async function deleteRawMaterialInSupabase(materialId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('raw_materials').delete().eq('id', materialId);
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al eliminar materia prima' };
  }
}

// ==============================================================================
// FÓRMULAS / RECETAS CRUD & SYNC
// ==============================================================================

export async function fetchFormulasFromSupabase(): Promise<{ success: boolean; data?: Formula[]; error?: string }> {
  try {
    const { data, error } = await supabase
      .from('formulas')
      .select('*')
      .order('name', { ascending: true });

    if (error) throw error;

    const formatted: Formula[] = (data || []).map((f: any) => ({
      id: f.id,
      name: f.name,
      description: f.description || '',
      category: f.category || undefined,
      batchSizeLiters: Number(f.batch_size_liters || 100),
      batchUnit: f.batch_unit || 'L',
      ingredients: Array.isArray(f.ingredients) ? f.ingredients : [],
      waterAmount: f.water_amount !== undefined && f.water_amount !== null ? Number(f.water_amount) : undefined,
      waterUnit: f.water_unit !== undefined && f.water_unit !== null ? f.water_unit : undefined,
      waterType: f.water_type !== undefined && f.water_type !== null ? f.water_type : undefined,
      packaging: Array.isArray(f.packaging) ? f.packaging : [],
      steps: Array.isArray(f.steps) ? f.steps : [],
      qualityParams:
        f.quality_params && typeof f.quality_params === 'object'
          ? {
              pH: f.quality_params.pH || '',
              solids: f.quality_params.solids || '',
              density: f.quality_params.density || '',
              color: f.quality_params.color || '',
              appearance: f.quality_params.appearance || '',
              viscosity: f.quality_params.viscosity || ''
            }
          : undefined,
      laborCost: Number(f.labor_cost || 0),
      otherCost: Number(f.other_cost || 0),
      active: f.active ?? true
    }));

    return { success: true, data: formatted };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al obtener recetas' };
  }
}

export async function saveFormulaToSupabase(formula: Formula): Promise<{ success: boolean; error?: string }> {
  const corePayload = {
    id: formula.id,
    name: formula.name,
    description: formula.description || '',
    batch_size_liters: Number(formula.batchSizeLiters || 100),
    ingredients: formula.ingredients || [],
    packaging: formula.packaging || [],
    labor_cost: Number(formula.laborCost || 0),
    other_cost: Number(formula.otherCost || 0),
    created_at: new Date().toISOString()
  };

  const extendedPayload = {
    ...corePayload,
    category: formula.category || null,
    batch_unit: formula.batchUnit || 'L',
    steps: formula.steps || [],
    active: formula.active !== undefined ? formula.active : true
  };

  const fullPayload = {
    ...extendedPayload,
    water_amount: Number(formula.waterAmount || 0),
    water_unit: formula.waterUnit || 'L',
    water_type: formula.waterType || null,
    quality_params: formula.qualityParams || {}
  };

  try {
    const { error: fullErr } = await supabase.from('formulas').upsert(fullPayload);
    if (!fullErr) return { success: true };

    const { error } = await supabase.from('formulas').upsert(extendedPayload);
    if (!error) return { success: true };

    const { error: activeOnlyErr } = await supabase.from('formulas').upsert({
      ...corePayload,
      active: formula.active !== undefined ? formula.active : true
    });
    if (!activeOnlyErr) return { success: true };

    const { error: retryErr } = await supabase.from('formulas').upsert(corePayload);
    if (retryErr) throw retryErr;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al guardar fórmula' };
  }
}

export async function deleteFormulaInSupabase(formulaId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('formulas').delete().eq('id', formulaId);
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al eliminar fórmula' };
  }
}

// ==============================================================================
// ÓRDENES DE PRODUCCIÓN CRUD & SYNC
// ==============================================================================

export async function fetchProductionOrdersFromSupabase(): Promise<{ success: boolean; data?: ProductionOrder[]; error?: string }> {
  try {
    const { data, error } = await supabase
      .from('production_orders')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;

    const formatted: ProductionOrder[] = (data || []).map((po: any) => ({
      id: po.id,
      lote: po.lote || undefined,
      formulaId: po.formula_id || '',
      formulaName: po.formula_name || undefined,
      quantityLiters: Number(po.quantity_liters || 0),
      unit: po.unit || 'L',
      status: po.status || 'pending',
      priority: po.priority || 'normal',
      scheduledDate: po.scheduled_date || undefined,
      createdAt: po.created_at || new Date().toISOString(),
      startedAt: po.started_at || undefined,
      completedAt: po.completed_at || undefined,
      preCheckPassed: Boolean(po.pre_check_passed),
      notes: po.notes || '',
      operator: po.operator || po.operator_name || 'Operario',
      checkedIngredients: Array.isArray(po.checked_ingredients) ? po.checked_ingredients : [],
      completedSteps: Array.isArray(po.completed_steps) ? po.completed_steps : [],
      wasteQuantity: Number(po.waste_quantity || 0),
      qaCheck: po.qa_check || undefined,
      active: po.active !== undefined ? Boolean(po.active) : true
    }));

    return { success: true, data: formatted };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al obtener órdenes de producción' };
  }
}

export async function saveProductionOrderToSupabase(order: ProductionOrder): Promise<{ success: boolean; error?: string }> {
  const corePayload: Record<string, any> = {
    id: order.id,
    lote: order.lote || null,
    formula_id: order.formulaId || null,
    quantity_liters: Number(order.quantityLiters || 0),
    status: order.status,
    created_at: order.createdAt || new Date().toISOString(),
    started_at: order.startedAt || null,
    completed_at: order.completedAt || null,
    pre_check_passed: Boolean(order.preCheckPassed),
    operator: order.operator || 'Operador',
    qa_check: order.qaCheck || null,
    notes: order.notes || null
  };

  const extendedPayload: Record<string, any> = {
    ...corePayload,
    formula_name: order.formulaName || null,
    unit: order.unit || 'L',
    priority: order.priority || 'normal',
    scheduled_date: order.scheduledDate || null,
    checked_ingredients: order.checkedIngredients || [],
    completed_steps: order.completedSteps || [],
    waste_quantity: Number(order.wasteQuantity || 0),
    active: order.active !== undefined ? order.active : true
  };

  try {
    const { error } = await supabase.from('production_orders').upsert(extendedPayload);
    if (!error) return { success: true };

    // Fallback 1: core + active (for schemas not yet migrated with Fase 1 columns)
    const fallback1: Record<string, any> = { ...corePayload, active: order.active !== undefined ? order.active : true };
    if (order.status === 'qa') fallback1.status = 'in_progress';
    const { error: err1 } = await supabase.from('production_orders').upsert(fallback1);
    if (!err1) return { success: true };

    // Fallback 2: minimal legacy schema (operator_name or without active)
    const fallback2: Record<string, any> = { ...corePayload };
    if (order.status === 'qa') fallback2.status = 'in_progress';
    if (String(error.message || '').includes('operator') && !String(error.message || '').includes('operator_name')) {
      delete fallback2.operator;
      fallback2.operator_name = order.operator || 'Operador';
    }
    const { error: err2 } = await supabase.from('production_orders').upsert(fallback2);
    if (err2) throw err2;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al guardar orden de producción' };
  }
}

export async function deleteProductionOrderInSupabase(orderId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('production_orders').delete().eq('id', orderId);
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al eliminar orden de producción' };
  }
}

// ==============================================================================
// VENTAS Y PEDIDOS CRUD & SYNC
// ==============================================================================

export async function fetchSalesFromSupabase(): Promise<{ success: boolean; data?: Sale[]; error?: string }> {
  try {
    const { data, error } = await supabase
      .from('sales')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;

    const formatted: Sale[] = (data || []).map((s: any) => ({
      id: s.id,
      clientId: s.client_id,
      clientName: s.client_name,
      items: (Array.isArray(s.items) ? s.items : []).map((it: any) => ({
        id: String(it.id || ''),
        productName: String(it.productName || it.product_name || ''),
        quantity: Number(it.quantity || 0),
        unit: String(it.unit || 'pzs'),
        unitPrice: Number(it.unitPrice ?? it.unit_price ?? 0),
        total: Number(it.total !== undefined && it.total !== null ? it.total : (Number(it.quantity || 0) * Number(it.unitPrice ?? it.unit_price ?? 0)))
      })),
      subtotal: Number(s.subtotal || 0),
      priceTier: s.price_tier || undefined,
      discountPercent: Number(s.discount_percent || 0),
      discountAmount: Number(s.discount_amount || 0),
      tax: Number(s.tax || 0),
      total: Number(s.total || 0),
      paymentType: s.payment_type || 'Contado',
      status: s.status || 'Cotización',
      billingType: s.billing_type || 'Remisión',
      cfdiStatus: s.cfdi_status || undefined,
      createdAt: s.created_at || new Date().toISOString(),
      creditDaysLeft: s.credit_days_left,
      amountPaid: Number(s.amount_paid || 0),
      notes: s.notes || undefined
    }));

    return { success: true, data: formatted };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al obtener ventas' };
  }
}

export async function saveSaleToSupabase(sale: Sale): Promise<{ success: boolean; error?: string }> {
  const corePayload = {
    id: sale.id,
    client_id: sale.clientId,
    client_name: sale.clientName,
    items: sale.items,
    subtotal: sale.subtotal,
    tax: sale.tax,
    total: sale.total,
    payment_type: sale.paymentType,
    status: sale.status,
    billing_type: sale.billingType,
    cfdi_status: sale.cfdiStatus || null,
    created_at: sale.createdAt || new Date().toISOString(),
    credit_days_left: sale.creditDaysLeft || 0,
    amount_paid: sale.amountPaid || 0
  };
  try {
    const { error } = await supabase.from('sales').upsert({
      ...corePayload,
      price_tier: sale.priceTier || null,
      discount_percent: Number(sale.discountPercent || 0),
      discount_amount: Number(sale.discountAmount || 0)
    });

    if (!error) return { success: true };

    const { error: retryErr } = await supabase.from('sales').upsert(corePayload);
    if (retryErr) throw retryErr;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al guardar venta' };
  }
}

export async function deleteSaleInSupabase(saleId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('sales').delete().eq('id', saleId);
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al eliminar venta' };
  }
}

// ==============================================================================
// ÓRDENES DE COMPRA (PURCHASE ORDERS) CRUD & SYNC
// ==============================================================================

export async function fetchPurchaseOrdersFromSupabase(): Promise<{ success: boolean; data?: PurchaseOrder[]; error?: string }> {
  try {
    const { data, error } = await supabase
      .from('purchase_orders')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;

    const formatted: PurchaseOrder[] = (data || []).map((po: any) => ({
      id: po.id,
      supplierName: po.supplier_name,
      items: Array.isArray(po.items) ? po.items : [],
      subtotal: Number(po.subtotal || 0),
      tax: Number(po.tax || 0),
      total: Number(po.total || 0),
      status: po.status || 'draft',
      createdAt: po.created_at || new Date().toISOString(),
      receivedAt: po.received_at || undefined,
      invoiceNumber: po.invoice_number || undefined,
      notes: po.notes || '',
      active: po.active !== undefined ? Boolean(po.active) : true
    }));

    return { success: true, data: formatted };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al obtener órdenes de compra' };
  }
}

export async function savePurchaseOrderToSupabase(po: PurchaseOrder): Promise<{ success: boolean; error?: string }> {
  const basePayload = {
    id: po.id,
    supplier_name: po.supplierName,
    items: po.items,
    subtotal: po.subtotal,
    tax: po.tax,
    total: po.total,
    status: po.status,
    created_at: po.createdAt || new Date().toISOString(),
    received_at: po.receivedAt || null,
    invoice_number: po.invoiceNumber || null
  };
  try {
    const { error } = await supabase.from('purchase_orders').upsert({
      ...basePayload,
      notes: po.notes || null,
      active: po.active !== undefined ? po.active : true
    });
    if (!error) return { success: true };

    const { error: retryErr } = await supabase.from('purchase_orders').upsert(basePayload);
    if (retryErr) throw retryErr;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al guardar orden de compra' };
  }
}

export async function deletePurchaseOrderInSupabase(poId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('purchase_orders').delete().eq('id', poId);
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al eliminar orden de compra' };
  }
}

// ==============================================================================
// HOJAS DE TRASLADO (TRANSFER SHEETS) CRUD & SYNC
// ==============================================================================

export async function fetchTransferSheetsFromSupabase(): Promise<{ success: boolean; data?: TransferSheet[]; error?: string }> {
  try {
    const { data, error } = await supabase
      .from('transfer_sheets')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;

    const formatted: TransferSheet[] = (data || []).map((ts: any) => ({
      id: ts.id,
      folio: ts.folio,
      date: ts.date,
      expeditedIn: ts.expedited_in || '',
      elaboratedBy: ts.elaborated_by || '',
      clientName: ts.client_name,
      destination: ts.destination || '',
      address: ts.address || '',
      cp: ts.cp || '',
      colonia: ts.colonia || '',
      fiscalRegimen: ts.fiscal_regimen || '',
      phone: ts.phone || '',
      clientNo: ts.client_no || '',
      rfc: ts.rfc || '',
      curp: ts.curp || '',
      paymentForm: ts.payment_form || '',
      operator: ts.operator || '',
      plateNo: ts.plate_no || '',
      items: (Array.isArray(ts.items) ? ts.items : []).map((it: any) => ({
        materialId: it.materialId || it.material_id || undefined,
        inventoryDeducted: it.inventoryDeducted !== undefined ? Boolean(it.inventoryDeducted) : undefined,
        quantity: Number(it.quantity || 0),
        unit: String(it.unit || 'LTS'),
        description: String(it.description || ''),
        containerType: String(it.containerType ?? it.container_type ?? ''),
        unitPrice: Number(it.unitPrice ?? it.unit_price ?? 0),
        total: Number(it.total !== undefined && it.total !== null ? it.total : (Number(it.quantity || 0) * Number(it.unitPrice ?? it.unit_price ?? 0)))
      })),
      subtotal: Number(ts.subtotal || 0),
      priceTier: ts.price_tier || undefined,
      discountPercent: Number(ts.discount_percent || 0),
      discountAmount: Number(ts.discount_amount || 0),
      tax: Number(ts.tax || 0),
      total: Number(ts.total || 0),
      notes: ts.notes || '',
      createdAt: ts.created_at || new Date().toISOString(),
      active: ts.active !== undefined ? Boolean(ts.active) : true,
      inventoryDeducted: Array.isArray(ts.items) && ts.items.some((it: any) => it?.inventoryDeducted === true)
    }));

    return { success: true, data: formatted };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al obtener hojas de traslado' };
  }
}

export async function saveTransferSheetToSupabase(ts: TransferSheet): Promise<{ success: boolean; error?: string }> {
  const corePayload = {
    id: ts.id,
    folio: ts.folio,
    date: ts.date,
    expedited_in: ts.expeditedIn,
    elaborated_by: ts.elaboratedBy,
    client_name: ts.clientName,
    destination: ts.destination,
    address: ts.address || null,
    cp: ts.cp || null,
    colonia: ts.colonia || null,
    fiscal_regimen: ts.fiscalRegimen || null,
    phone: ts.phone || null,
    client_no: ts.clientNo || null,
    rfc: ts.rfc || null,
    curp: ts.curp || null,
    payment_form: ts.paymentForm || null,
    operator: ts.operator || null,
    plate_no: ts.plateNo || null,
    items: ts.items,
    subtotal: ts.subtotal,
    tax: ts.tax,
    total: ts.total,
    notes: ts.notes || null,
    created_at: ts.createdAt || new Date().toISOString()
  };
  try {
    const { error } = await supabase.from('transfer_sheets').upsert({
      ...corePayload,
      active: ts.active !== false,
      price_tier: ts.priceTier || null,
      discount_percent: Number(ts.discountPercent || 0),
      discount_amount: Number(ts.discountAmount || 0)
    });

    if (!error) return { success: true };

    const { error: retryErr } = await supabase.from('transfer_sheets').upsert(corePayload);
    if (retryErr) throw retryErr;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al guardar hoja de traslado' };
  }
}

export async function deleteTransferSheetInSupabase(tsId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('transfer_sheets').delete().eq('id', tsId);
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al eliminar hoja de traslado' };
  }
}

// ==============================================================================
// NOTAS DE VENTA (SALE NOTES) CRUD & SYNC
// ==============================================================================

export async function fetchSaleNotesFromSupabase(): Promise<{ success: boolean; data?: SaleNote[]; error?: string }> {
  try {
    const { data, error } = await supabase
      .from('sale_notes')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;

    const formatted: SaleNote[] = (data || []).map((sn: any) => ({
      id: sn.id,
      noteNo: sn.note_no,
      date: sn.date,
      clientName: sn.client_name,
      phone: sn.phone || '',
      city: sn.city || '',
      items: (Array.isArray(sn.items) ? sn.items : []).map((it: any) => ({
        materialId: it.materialId || it.material_id || undefined,
        inventoryDeducted: it.inventoryDeducted !== undefined ? Boolean(it.inventoryDeducted) : undefined,
        pieces: Number(it.pieces || 0),
        product: String(it.product || ''),
        containerType: String(it.containerType ?? it.container_type ?? ''),
        unitPrice: Number(it.unitPrice ?? it.unit_price ?? 0),
        total: Number(it.total !== undefined && it.total !== null ? it.total : (Number(it.pieces || 0) * Number(it.unitPrice ?? it.unit_price ?? 0)))
      })),
      subtotal: Number(sn.subtotal || 0),
      priceTier: sn.price_tier || undefined,
      discountPercent: Number(sn.discount_percent || 0),
      discountAmount: Number(sn.discount_amount || 0),
      tax: Number(sn.tax || 0),
      total: Number(sn.total || 0),
      notes: sn.notes || '',
      createdAt: sn.created_at || new Date().toISOString(),
      active: sn.active !== undefined ? Boolean(sn.active) : true,
      inventoryDeducted: Array.isArray(sn.items) && sn.items.some((it: any) => it?.inventoryDeducted === true)
    }));

    return { success: true, data: formatted };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al obtener notas de venta' };
  }
}

export async function saveSaleNoteToSupabase(sn: SaleNote): Promise<{ success: boolean; error?: string }> {
  const corePayload = {
    id: sn.id,
    note_no: sn.noteNo,
    date: sn.date,
    client_name: sn.clientName,
    phone: sn.phone || null,
    city: sn.city || null,
    items: sn.items,
    subtotal: sn.subtotal,
    tax: sn.tax,
    total: sn.total,
    created_at: sn.createdAt || new Date().toISOString()
  };
  try {
    const { error } = await supabase.from('sale_notes').upsert({
      ...corePayload,
      active: sn.active !== false,
      price_tier: sn.priceTier || null,
      discount_percent: Number(sn.discountPercent || 0),
      discount_amount: Number(sn.discountAmount || 0)
    });

    if (!error) return { success: true };

    const { error: retryErr } = await supabase.from('sale_notes').upsert(corePayload);
    if (retryErr) throw retryErr;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al guardar nota de venta' };
  }
}

export async function deleteSaleNoteInSupabase(snId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('sale_notes').delete().eq('id', snId);
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al eliminar nota de venta' };
  }
}

// ==============================================================================
// RUTAS DE ENTREGA (DELIVERY ROUTES) CRUD & SYNC
// ==============================================================================

export async function fetchDeliveryRoutesFromSupabase(): Promise<{ success: boolean; data?: DeliveryRoute[]; error?: string }> {
  try {
    const { data, error } = await supabase
      .from('delivery_routes')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;

    const formatted: DeliveryRoute[] = (data || []).map((r: any) => ({
      id: r.id,
      saleId: r.sale_id || '',
      clientName: r.client_name || 'Cliente',
      address: r.address || '',
      phone: r.phone || '',
      driverName: r.driver_name || '',
      vehicleLabel: r.vehicle_label || '',
      scheduledDate: r.scheduled_date || '',
      status: (['pendiente', 'en_ruta', 'entregado', 'cancelado'].includes(r.status) ? r.status : 'pendiente') as DeliveryRoute['status'],
      deliveredAt: r.delivered_at || undefined,
      evidenceSignature: r.evidence_signature || undefined,
      evidencePhoto: r.evidence_photo || undefined,
      paymentCollected: r.payment_collected !== null && r.payment_collected !== undefined ? Number(r.payment_collected) : 0,
      paymentMethod: r.payment_method || undefined,
      itemsSummary: r.items_summary || '',
      notes: r.notes || '',
      active: r.active !== undefined ? Boolean(r.active) : true,
      createdAt: r.created_at || new Date().toISOString(),
      lastLat: r.last_lat !== null && r.last_lat !== undefined ? Number(r.last_lat) : undefined,
      lastLng: r.last_lng !== null && r.last_lng !== undefined ? Number(r.last_lng) : undefined,
      lastSpeedKmh: r.last_speed_kmh !== null && r.last_speed_kmh !== undefined ? Number(r.last_speed_kmh) : undefined,
      lastAccuracyM: r.last_accuracy_m !== null && r.last_accuracy_m !== undefined ? Number(r.last_accuracy_m) : undefined,
      lastGpsAt: r.last_gps_at || undefined,
      gpsActive: Boolean(r.gps_active),
      deliveryLat: r.delivery_lat !== null && r.delivery_lat !== undefined ? Number(r.delivery_lat) : undefined,
      deliveryLng: r.delivery_lng !== null && r.delivery_lng !== undefined ? Number(r.delivery_lng) : undefined
    }));

    return { success: true, data: formatted };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al obtener rutas de entrega' };
  }
}

export async function saveDeliveryRouteToSupabase(route: DeliveryRoute): Promise<{ success: boolean; error?: string }> {
  const basePayload: Record<string, any> = {
    id: route.id,
    sale_id: route.saleId && route.saleId.trim() ? route.saleId.trim() : null,
    client_name: route.clientName,
    address: route.address,
    status: route.status,
    delivered_at: route.deliveredAt || null,
    evidence_signature: route.evidenceSignature || null,
    evidence_photo: route.evidencePhoto || null,
    payment_collected: route.paymentCollected || 0,
    payment_method: route.paymentMethod || null,
    items_summary: route.itemsSummary || '',
    created_at: route.createdAt || new Date().toISOString()
  };

  const extendedPayload: Record<string, any> = {
    ...basePayload,
    phone: route.phone || null,
    driver_name: route.driverName || null,
    scheduled_date: route.scheduledDate || null,
    notes: route.notes || null,
    active: route.active !== undefined ? route.active : true
  };

  const gpsPayload: Record<string, any> = {
    ...extendedPayload,
    vehicle_label: route.vehicleLabel || null,
    last_lat: route.lastLat !== undefined ? route.lastLat : null,
    last_lng: route.lastLng !== undefined ? route.lastLng : null,
    last_speed_kmh: route.lastSpeedKmh !== undefined ? route.lastSpeedKmh : null,
    last_accuracy_m: route.lastAccuracyM !== undefined ? route.lastAccuracyM : null,
    last_gps_at: route.lastGpsAt || null,
    gps_active: Boolean(route.gpsActive),
    delivery_lat: route.deliveryLat !== undefined ? route.deliveryLat : null,
    delivery_lng: route.deliveryLng !== undefined ? route.deliveryLng : null
  };

  try {
    const { error: gpsErr } = await supabase.from('delivery_routes').upsert(gpsPayload);
    if (!gpsErr) return { success: true };

    // Retry 1: without Fase 3 GPS columns if SQL migration hasn't been executed yet
    const { error } = await supabase.from('delivery_routes').upsert(extendedPayload);
    if (!error) return { success: true };

    // Retry 2: without optional extended columns
    const { error: retry1 } = await supabase.from('delivery_routes').upsert(basePayload);
    if (!retry1) return { success: true };

    // Retry 3: if foreign key constraint on sale_id blocks standalone route, retry with sale_id = null
    if (String(retry1.message || '').toLowerCase().includes('foreign key') || String(retry1.code || '') === '23503') {
      const { error: retry2 } = await supabase.from('delivery_routes').upsert({ ...basePayload, sale_id: null });
      if (!retry2) return { success: true };
      throw retry2;
    }

    throw retry1;
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al guardar ruta de entrega' };
  }
}

export async function deleteDeliveryRouteInSupabase(routeId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('delivery_routes').delete().eq('id', routeId);
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al eliminar ruta de entrega' };
  }
}

// ==============================================================================
// MOVIMIENTOS DE KÁRDEX / INVENTARIO (STOCK MOVEMENTS) CRUD & SYNC
// ==============================================================================

export async function fetchStockMovementsFromSupabase(): Promise<{ success: boolean; data?: StockMovement[]; error?: string }> {
  try {
    const { data, error } = await supabase
      .from('stock_movements')
      .select('*')
      .order('date', { ascending: false });

    if (error) throw error;

    const formatted: StockMovement[] = (data || []).map((m: any) => ({
      id: m.id,
      materialId: m.material_id || '',
      type: m.type || 'ajuste',
      quantity: Number(m.quantity || 0),
      date: m.date || m.created_at || new Date().toISOString(),
      lote: m.lote || undefined,
      loteProveedor: m.lote_proveedor || undefined,
      user: m.user_name || 'Sistema',
      notes: m.notes || ''
    }));

    return { success: true, data: formatted };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al obtener movimientos de Kárdex' };
  }
}

export async function saveStockMovementToSupabase(movement: StockMovement): Promise<{ success: boolean; error?: string }> {
  try {
    const payload = {
      id: movement.id,
      material_id: movement.materialId || null,
      type: movement.type,
      quantity: movement.quantity,
      date: movement.date || new Date().toISOString(),
      lote: movement.lote || null,
      lote_proveedor: movement.loteProveedor || null,
      user_name: movement.user || 'Sistema',
      notes: movement.notes || null,
      created_at: movement.date || new Date().toISOString()
    };

    const { error } = await supabase.from('stock_movements').upsert(payload);
    if (!error) return { success: true };

    // Fallback if material_id FK doesn't exist yet in cloud
    if (String(error.message || '').toLowerCase().includes('foreign key') || String(error.code || '') === '23503') {
      const { error: retryErr } = await supabase.from('stock_movements').upsert({ ...payload, material_id: null });
      if (!retryErr) return { success: true };
      throw retryErr;
    }

    throw error;
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al guardar movimiento de Kárdex' };
  }
}

// ==============================================================================
// CUENTAS POR COBRAR (ACCOUNTS RECEIVABLE) CRUD & SYNC
// ==============================================================================

export async function fetchAccountsReceivableFromSupabase(): Promise<{ success: boolean; data?: AccountReceivable[]; error?: string }> {
  try {
    const { data, error } = await supabase
      .from('accounts_receivable')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;

    // Also fetch all payments to associate them
    const { data: paymentsData } = await supabase
      .from('receivable_payments')
      .select('*')
      .order('date', { ascending: true });

    const paymentsByReceivable = new Map<string, ReceivablePayment[]>();
    (paymentsData || []).forEach((p: any) => {
      const pay: ReceivablePayment = {
        id: p.id,
        receivableId: p.receivable_id,
        clientId: p.client_id || undefined,
        date: p.date,
        amount: Number(p.amount || 0),
        paymentMethod: p.payment_method || 'Efectivo',
        reference: p.reference || '',
        receivedBy: p.received_by || '',
        notes: p.notes || '',
        createdAt: p.created_at || new Date().toISOString()
      };
      const list = paymentsByReceivable.get(p.receivable_id) || [];
      list.push(pay);
      paymentsByReceivable.set(p.receivable_id, list);
    });

    const formatted: AccountReceivable[] = (data || []).map((ar: any) => ({
      id: ar.id,
      folio: ar.folio,
      clientId: ar.client_id,
      clientName: ar.client_name,
      saleId: ar.sale_id || undefined,
      concept: ar.concept,
      issueDate: ar.issue_date,
      dueDate: ar.due_date,
      creditDays: Number(ar.credit_days || 30),
      totalAmount: Number(ar.total_amount || 0),
      amountPaid: Number(ar.amount_paid || 0),
      remainingBalance: Number(ar.remaining_balance || 0),
      status: ar.status || 'pendiente',
      notes: ar.notes || '',
      payments: paymentsByReceivable.get(ar.id) || [],
      active: ar.active !== undefined ? Boolean(ar.active) : true,
      createdAt: ar.created_at || new Date().toISOString(),
      updatedAt: ar.updated_at || undefined
    }));

    return { success: true, data: formatted };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al obtener cuentas por cobrar' };
  }
}

export async function saveAccountReceivableToSupabase(ar: AccountReceivable): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('accounts_receivable').upsert({
      id: ar.id,
      folio: ar.folio,
      client_id: ar.clientId,
      client_name: ar.clientName,
      sale_id: ar.saleId || null,
      concept: ar.concept,
      issue_date: ar.issueDate,
      due_date: ar.dueDate,
      credit_days: ar.creditDays,
      total_amount: ar.totalAmount,
      amount_paid: ar.amountPaid,
      remaining_balance: ar.remainingBalance,
      status: ar.status,
      notes: ar.notes || null,
      active: ar.active !== undefined ? ar.active : true,
      created_at: ar.createdAt || new Date().toISOString(),
      updated_at: new Date().toISOString()
    });

    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al guardar cuenta por cobrar' };
  }
}

export async function deleteAccountReceivableInSupabase(arId: string): Promise<{ success: boolean; error?: string }> {
  try {
    // Delete payments first if not set to cascade
    await supabase.from('receivable_payments').delete().eq('receivable_id', arId);
    const { error } = await supabase.from('accounts_receivable').delete().eq('id', arId);
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al eliminar cuenta por cobrar' };
  }
}

// ==============================================================================
// PAGOS Y ABONOS (RECEIVABLE PAYMENTS) CRUD & SYNC
// ==============================================================================

export async function fetchReceivablePaymentsFromSupabase(receivableId?: string): Promise<{ success: boolean; data?: ReceivablePayment[]; error?: string }> {
  try {
    let query = supabase.from('receivable_payments').select('*').order('date', { ascending: false });
    if (receivableId) {
      query = query.eq('receivable_id', receivableId);
    }
    const { data, error } = await query;
    if (error) throw error;

    const formatted: ReceivablePayment[] = (data || []).map((p: any) => ({
      id: p.id,
      receivableId: p.receivable_id,
      clientId: p.client_id || undefined,
      date: p.date,
      amount: Number(p.amount || 0),
      paymentMethod: p.payment_method || 'Efectivo',
      reference: p.reference || '',
      receivedBy: p.received_by || '',
      notes: p.notes || '',
      createdAt: p.created_at || new Date().toISOString()
    }));

    return { success: true, data: formatted };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al obtener pagos de clientes' };
  }
}

export async function saveReceivablePaymentToSupabase(pay: ReceivablePayment): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('receivable_payments').upsert({
      id: pay.id,
      receivable_id: pay.receivableId,
      client_id: pay.clientId || null,
      date: pay.date,
      amount: pay.amount,
      payment_method: pay.paymentMethod,
      reference: pay.reference || null,
      received_by: pay.receivedBy,
      notes: pay.notes || null,
      created_at: pay.createdAt || new Date().toISOString()
    });

    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al guardar abono de cliente' };
  }
}

export async function deleteReceivablePaymentInSupabase(payId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('receivable_payments').delete().eq('id', payId);
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al eliminar pago' };
  }
}

// ==============================================================================
// HIDRATACIÓN GLOBAL DESDE SUPABASE (FUENTE ÚNICA DE VERDAD)
// ==============================================================================

export async function hydrateAllFromSupabase(): Promise<{
  success: boolean;
  syncedTables: string[];
  errors: string[];
}> {
  const syncedTables: string[] = [];
  const errors: string[] = [];

  const tasks: Array<{ name: string; run: () => Promise<void> }> = [
    {
      name: 'system_config',
      run: async () => {
        const res = await fetchSystemConfigFromSupabase();
        if (res.success && res.data) {
          MockDatabase.saveSystemConfig(res.data);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('miauloo-pricing-config-updated'));
          }
          syncedTables.push('system_config');
        }
      }
    },
    {
      name: 'raw_materials',
      run: async () => {
        const res = await fetchRawMaterialsFromSupabase();
        if (res.success && res.data) {
          MockDatabase.saveRawMaterials(res.data);
          syncedTables.push('raw_materials');
        } else if (res.error) errors.push(`raw_materials: ${res.error}`);
      }
    },
    {
      name: 'clients',
      run: async () => {
        const res = await fetchClientsFromSupabase();
        if (res.success && res.data) {
          MockDatabase.saveClients(res.data);
          syncedTables.push('clients');
        } else if (res.error) errors.push(`clients: ${res.error}`);
      }
    },
    {
      name: 'suppliers',
      run: async () => {
        const res = await fetchSuppliersFromSupabase();
        if (res.success && res.data) {
          MockDatabase.saveSuppliers(res.data);
          syncedTables.push('suppliers');
        } else if (res.error) errors.push(`suppliers: ${res.error}`);
      }
    },
    {
      name: 'sales',
      run: async () => {
        const res = await fetchSalesFromSupabase();
        if (res.success && res.data) {
          MockDatabase.saveSales(res.data);
          syncedTables.push('sales');
        } else if (res.error) errors.push(`sales: ${res.error}`);
      }
    },
    {
      name: 'delivery_routes',
      run: async () => {
        const res = await fetchDeliveryRoutesFromSupabase();
        if (res.success && res.data) {
          MockDatabase.saveDeliveryRoutes(res.data);
          syncedTables.push('delivery_routes');
        } else if (res.error) errors.push(`delivery_routes: ${res.error}`);
      }
    },
    {
      name: 'stock_movements',
      run: async () => {
        const res = await fetchStockMovementsFromSupabase();
        if (res.success && res.data) {
          MockDatabase.saveStockMovements(res.data);
          syncedTables.push('stock_movements');
        } else if (res.error) errors.push(`stock_movements: ${res.error}`);
      }
    },
    {
      name: 'purchase_orders',
      run: async () => {
        const res = await fetchPurchaseOrdersFromSupabase();
        if (res.success && res.data) {
          MockDatabase.savePurchaseOrders(res.data);
          syncedTables.push('purchase_orders');
        } else if (res.error) errors.push(`purchase_orders: ${res.error}`);
      }
    },
    {
      name: 'formulas',
      run: async () => {
        const res = await fetchFormulasFromSupabase();
        if (res.success && res.data) {
          MockDatabase.saveFormulas(res.data);
          syncedTables.push('formulas');
        } else if (res.error) errors.push(`formulas: ${res.error}`);
      }
    },
    {
      name: 'production_orders',
      run: async () => {
        const res = await fetchProductionOrdersFromSupabase();
        if (res.success && res.data) {
          MockDatabase.saveProductionOrders(res.data);
          syncedTables.push('production_orders');
        } else if (res.error) errors.push(`production_orders: ${res.error}`);
      }
    },
    {
      name: 'transfer_sheets',
      run: async () => {
        const res = await fetchTransferSheetsFromSupabase();
        if (res.success && res.data) {
          MockDatabase.saveTransferSheets(res.data);
          syncedTables.push('transfer_sheets');
        } else if (res.error) errors.push(`transfer_sheets: ${res.error}`);
      }
    },
    {
      name: 'sale_notes',
      run: async () => {
        const res = await fetchSaleNotesFromSupabase();
        if (res.success && res.data) {
          MockDatabase.saveSaleNotes(res.data);
          syncedTables.push('sale_notes');
        } else if (res.error) errors.push(`sale_notes: ${res.error}`);
      }
    },
    {
      name: 'accounts_receivable',
      run: async () => {
        const res = await fetchAccountsReceivableFromSupabase();
        if (res.success && res.data) {
          MockDatabase.saveAccountsReceivable(res.data);
          syncedTables.push('accounts_receivable');
        } else if (res.error) errors.push(`accounts_receivable: ${res.error}`);
      }
    },
    {
      name: 'hr_attendance',
      run: async () => {
        const res = await fetchHrAttendanceFromSupabase();
        if (res.success && res.data) {
          MockDatabase.saveAttendanceRecords(res.data);
          syncedTables.push('hr_attendance');
        }
      }
    },
    {
      name: 'hr_payrolls',
      run: async () => {
        const res = await fetchHrPayrollsFromSupabase();
        if (res.success && res.data) {
          MockDatabase.savePayrollRecords(res.data);
          syncedTables.push('hr_payrolls');
        }
      }
    },
    {
      name: 'hr_time_off',
      run: async () => {
        const res = await fetchHrTimeOffFromSupabase();
        if (res.success && res.data) {
          MockDatabase.saveTimeOffRequests(res.data);
          syncedTables.push('hr_time_off');
        }
      }
    },
    {
      name: 'hr_employee_tasks',
      run: async () => {
        const res = await fetchHrEmployeeTasksFromSupabase();
        if (res.success && res.data) {
          MockDatabase.saveEmployeeTasks(res.data);
          syncedTables.push('hr_employee_tasks');
        }
      }
    },
    {
      name: 'driver_locations',
      run: async () => {
        const res = await fetchDriverLocationsFromSupabase(300);
        if (res.success && res.data) {
          MockDatabase.saveDriverLocations(res.data);
          syncedTables.push('driver_locations');
        }
      }
    }
  ];

  await Promise.allSettled(tasks.map(t => t.run()));
  return { success: syncedTables.length > 0, syncedTables, errors };
}

// ==============================================================================
// FASE 2: RECURSOS HUMANOS (ASISTENCIA, NÓMINAS, PERMISOS/VACACIONES, ACTIVIDADES)
// ==============================================================================

export async function fetchHrAttendanceFromSupabase(): Promise<{ success: boolean; data?: AttendanceRecord[]; error?: string }> {
  try {
    const { data, error } = await supabase
      .from('hr_attendance')
      .select('*')
      .order('date', { ascending: false });
    if (error) throw error;
    const formatted: AttendanceRecord[] = (data || []).map((r: any) => ({
      id: String(r.id),
      employeeId: String(r.employee_id || ''),
      employeeName: String(r.employee_name || 'Empleado'),
      date: String(r.date || new Date().toISOString().split('T')[0]),
      checkIn: r.check_in || '',
      checkOut: r.check_out || '',
      workedHours: Number(r.worked_hours || 0),
      overtimeHours: Number(r.overtime_hours || 0),
      status: (r.status || 'puntual') as AttendanceRecord['status'],
      notes: r.notes || '',
      createdAt: r.created_at || new Date().toISOString()
    }));
    return { success: true, data: formatted };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al obtener asistencia' };
  }
}

export async function saveHrAttendanceToSupabase(record: AttendanceRecord): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('hr_attendance').upsert({
      id: record.id,
      employee_id: record.employeeId,
      employee_name: record.employeeName,
      date: record.date,
      check_in: record.checkIn || null,
      check_out: record.checkOut || null,
      worked_hours: Number(record.workedHours || 0),
      overtime_hours: Number(record.overtimeHours || 0),
      status: record.status || 'puntual',
      notes: record.notes || ''
    });
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al guardar asistencia' };
  }
}

export async function deleteHrAttendanceInSupabase(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('hr_attendance').delete().eq('id', id);
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al eliminar asistencia' };
  }
}

export async function fetchHrPayrollsFromSupabase(): Promise<{ success: boolean; data?: PayrollRecord[]; error?: string }> {
  try {
    const { data, error } = await supabase
      .from('hr_payrolls')
      .select('*')
      .order('payment_date', { ascending: false });
    if (error) throw error;
    const formatted: PayrollRecord[] = (data || []).map((p: any) => ({
      id: String(p.id),
      folio: String(p.folio || ''),
      employeeId: String(p.employee_id || ''),
      employeeName: String(p.employee_name || 'Empleado'),
      jobTitle: p.job_title || '',
      department: p.department || '',
      periodType: (p.period_type || 'Quincenal') as PayrollRecord['periodType'],
      periodStart: String(p.period_start || ''),
      periodEnd: String(p.period_end || ''),
      paymentDate: String(p.payment_date || ''),
      baseSalary: Number(p.base_salary || 0),
      overtimeHours: Number(p.overtime_hours || 0),
      overtimeAmount: Number(p.overtime_amount || 0),
      bonuses: Number(p.bonuses || 0),
      bonusNotes: p.bonus_notes || '',
      deductions: Number(p.deductions || 0),
      deductionNotes: p.deduction_notes || '',
      netTotal: Number(p.net_total || 0),
      status: (p.status || 'borrador') as PayrollRecord['status'],
      paymentMethod: (p.payment_method || 'Transferencia SPEI') as PayrollRecord['paymentMethod'],
      notes: p.notes || '',
      createdAt: p.created_at || new Date().toISOString()
    }));
    return { success: true, data: formatted };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al obtener nóminas' };
  }
}

export async function saveHrPayrollToSupabase(payroll: PayrollRecord): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('hr_payrolls').upsert({
      id: payroll.id,
      folio: payroll.folio,
      employee_id: payroll.employeeId,
      employee_name: payroll.employeeName,
      job_title: payroll.jobTitle || '',
      department: payroll.department || '',
      period_type: payroll.periodType,
      period_start: payroll.periodStart,
      period_end: payroll.periodEnd,
      payment_date: payroll.paymentDate,
      base_salary: Number(payroll.baseSalary || 0),
      overtime_hours: Number(payroll.overtimeHours || 0),
      overtime_amount: Number(payroll.overtimeAmount || 0),
      bonuses: Number(payroll.bonuses || 0),
      bonus_notes: payroll.bonusNotes || '',
      deductions: Number(payroll.deductions || 0),
      deduction_notes: payroll.deductionNotes || '',
      net_total: Number(payroll.netTotal || 0),
      status: payroll.status || 'borrador',
      payment_method: payroll.paymentMethod || 'Transferencia SPEI',
      notes: payroll.notes || ''
    });
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al guardar nómina' };
  }
}

export async function deleteHrPayrollInSupabase(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('hr_payrolls').delete().eq('id', id);
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al eliminar nómina' };
  }
}

export async function fetchHrTimeOffFromSupabase(): Promise<{ success: boolean; data?: TimeOffRequest[]; error?: string }> {
  try {
    const { data, error } = await supabase
      .from('hr_time_off')
      .select('*')
      .order('start_date', { ascending: false });
    if (error) throw error;
    const formatted: TimeOffRequest[] = (data || []).map((t: any) => ({
      id: String(t.id),
      employeeId: String(t.employee_id || ''),
      employeeName: String(t.employee_name || 'Empleado'),
      type: (t.type || 'permiso_con_goce') as TimeOffRequest['type'],
      startDate: String(t.start_date || ''),
      endDate: String(t.end_date || ''),
      days: Number(t.days || 1),
      status: (t.status || 'pendiente') as TimeOffRequest['status'],
      reason: t.reason || '',
      approvedBy: t.approved_by || '',
      notes: t.notes || '',
      createdAt: t.created_at || new Date().toISOString()
    }));
    return { success: true, data: formatted };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al obtener permisos/vacaciones' };
  }
}

export async function saveHrTimeOffToSupabase(req: TimeOffRequest): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('hr_time_off').upsert({
      id: req.id,
      employee_id: req.employeeId,
      employee_name: req.employeeName,
      type: req.type,
      start_date: req.startDate,
      end_date: req.endDate,
      days: Number(req.days || 1),
      status: req.status || 'pendiente',
      reason: req.reason || '',
      approved_by: req.approvedBy || '',
      notes: req.notes || ''
    });
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al guardar permiso/vacaciones' };
  }
}

export async function deleteHrTimeOffInSupabase(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('hr_time_off').delete().eq('id', id);
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al eliminar solicitud' };
  }
}

export async function fetchHrEmployeeTasksFromSupabase(): Promise<{ success: boolean; data?: EmployeeTask[]; error?: string }> {
  try {
    const { data, error } = await supabase
      .from('hr_employee_tasks')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    const formatted: EmployeeTask[] = (data || []).map((t: any) => ({
      id: String(t.id),
      employeeId: String(t.employee_id || ''),
      employeeName: String(t.employee_name || 'Empleado'),
      title: String(t.title || 'Actividad'),
      description: t.description || '',
      category: t.category || 'General',
      priority: (t.priority || 'normal') as EmployeeTask['priority'],
      status: (t.status || 'pendiente') as EmployeeTask['status'],
      dueDate: t.due_date || '',
      assignedBy: t.assigned_by || '',
      completedAt: t.completed_at || '',
      notes: t.notes || '',
      createdAt: t.created_at || new Date().toISOString()
    }));
    return { success: true, data: formatted };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al obtener actividades' };
  }
}

export async function saveHrEmployeeTaskToSupabase(task: EmployeeTask): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('hr_employee_tasks').upsert({
      id: task.id,
      employee_id: task.employeeId,
      employee_name: task.employeeName,
      title: task.title,
      description: task.description || '',
      category: task.category || 'General',
      priority: task.priority || 'normal',
      status: task.status || 'pendiente',
      due_date: task.dueDate || null,
      assigned_by: task.assignedBy || '',
      completed_at: task.completedAt || null,
      notes: task.notes || ''
    });
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al guardar actividad' };
  }
}

export async function deleteHrEmployeeTaskInSupabase(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('hr_employee_tasks').delete().eq('id', id);
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al eliminar actividad' };
  }
}

// ==============================================================================
// FASE 3: RASTREO GPS DE CHOFERES EN RUTA (driver_locations)
// ==============================================================================

export async function fetchDriverLocationsFromSupabase(limit = 300): Promise<{ success: boolean; data?: DriverLocationPing[]; error?: string }> {
  try {
    const { data, error } = await supabase
      .from('driver_locations')
      .select('*')
      .order('recorded_at', { ascending: false })
      .limit(limit);
    if (error) throw error;

    const formatted: DriverLocationPing[] = (data || []).map((row: any) => ({
      id: String(row.id),
      driverId: row.driver_id || undefined,
      driverName: String(row.driver_name || 'Chofer'),
      routeId: row.route_id || undefined,
      clientName: row.client_name || undefined,
      vehicleLabel: row.vehicle_label || undefined,
      lat: Number(row.lat),
      lng: Number(row.lng),
      speedKmh: row.speed_kmh !== null && row.speed_kmh !== undefined ? Number(row.speed_kmh) : undefined,
      heading: row.heading !== null && row.heading !== undefined ? Number(row.heading) : undefined,
      accuracyM: row.accuracy_m !== null && row.accuracy_m !== undefined ? Number(row.accuracy_m) : undefined,
      isTrackingActive: Boolean(row.is_tracking_active),
      recordedAt: row.recorded_at || new Date().toISOString()
    }));

    return { success: true, data: formatted };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al obtener historial GPS' };
  }
}

export async function saveDriverLocationToSupabase(ping: DriverLocationPing): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase.from('driver_locations').upsert({
      id: ping.id,
      driver_id: ping.driverId || null,
      driver_name: ping.driverName,
      route_id: ping.routeId || null,
      client_name: ping.clientName || null,
      vehicle_label: ping.vehicleLabel || null,
      lat: ping.lat,
      lng: ping.lng,
      speed_kmh: ping.speedKmh !== undefined ? ping.speedKmh : null,
      heading: ping.heading !== undefined ? ping.heading : null,
      accuracy_m: ping.accuracyM !== undefined ? ping.accuracyM : null,
      is_tracking_active: Boolean(ping.isTrackingActive),
      recorded_at: ping.recordedAt || new Date().toISOString()
    });
    if (error) throw error;
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al registrar ubicación GPS' };
  }
}

// ==============================================================================
// CONFIGURACIÓN DE PORCENTAJES DE PRECIOS Y DESCUENTOS (system_config)
// ==============================================================================

export async function fetchSystemConfigFromSupabase(): Promise<{ success: boolean; data?: SystemConfig; error?: string }> {
  try {
    const { data, error } = await supabase
      .from('system_config')
      .select('*')
      .eq('id', 'default')
      .maybeSingle();

    if (error) throw error;
    if (!data) return { success: true, data: MockDatabase.getSystemConfig() };

    const local = MockDatabase.getSystemConfig();
    const merged: SystemConfig = {
      ...INITIAL_SYSTEM_CONFIG,
      ...local,
      maxDiscountPublic: Number(data.max_discount_public ?? local.maxDiscountPublic ?? 5),
      maxDiscountWholesale: Number(data.max_discount_wholesale ?? local.maxDiscountWholesale ?? 12),
      maxDiscountDistributor: Number(data.max_discount_distributor ?? local.maxDiscountDistributor ?? 20),
      creditDaysAllowed: Number(data.credit_days_allowed ?? local.creditDaysAllowed ?? 60),
      markupMenudeo: data.markup_menudeo !== undefined && data.markup_menudeo !== null
        ? Number(data.markup_menudeo)
        : (local.markupMenudeo ?? 30),
      markupMedioMayoreo: data.markup_medio_mayoreo !== undefined && data.markup_medio_mayoreo !== null
        ? Number(data.markup_medio_mayoreo)
        : (local.markupMedioMayoreo ?? 20),
      markupMayoreo: data.markup_mayoreo !== undefined && data.markup_mayoreo !== null
        ? Number(data.markup_mayoreo)
        : (local.markupMayoreo ?? 10),
      discountPresets: Array.isArray(data.discount_presets) && data.discount_presets.length > 0
        ? data.discount_presets.map((n: any) => Number(n)).filter((n: number) => Number.isFinite(n) && n > 0)
        : (local.discountPresets ?? [5, 10, 15, 20]),
      minManualDiscount: data.min_manual_discount !== undefined && data.min_manual_discount !== null
        ? Number(data.min_manual_discount)
        : (local.minManualDiscount ?? 1),
      maxManualDiscount: data.max_manual_discount !== undefined && data.max_manual_discount !== null
        ? Number(data.max_manual_discount)
        : (local.maxManualDiscount ?? 50),
    };

    return { success: true, data: merged };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al obtener configuración de precios' };
  }
}

export async function saveSystemConfigToSupabase(config: SystemConfig): Promise<{
  success: boolean;
  cloudSyncedExtended?: boolean;
  error?: string;
}> {
  try {
    const fullPayload = {
      id: 'default',
      max_discount_public: Number(config.maxDiscountPublic ?? 5),
      max_discount_wholesale: Number(config.maxDiscountWholesale ?? 12),
      max_discount_distributor: Number(config.maxManualDiscount ?? config.maxDiscountDistributor ?? 50),
      credit_days_allowed: Number(config.creditDaysAllowed ?? 60),
      markup_menudeo: Number(config.markupMenudeo ?? 30),
      markup_medio_mayoreo: Number(config.markupMedioMayoreo ?? 20),
      markup_mayoreo: Number(config.markupMayoreo ?? 10),
      discount_presets: Array.isArray(config.discountPresets) ? config.discountPresets : [5, 10, 15, 20],
      min_manual_discount: Number(config.minManualDiscount ?? 1),
      max_manual_discount: Number(config.maxManualDiscount ?? 50),
      updated_at: new Date().toISOString()
    };

    const { error } = await supabase.from('system_config').upsert(fullPayload);
    if (!error) {
      return { success: true, cloudSyncedExtended: true };
    }

    // Graceful fallback if extended percentage columns have not yet been added via SQL
    const { error: baseErr } = await supabase.from('system_config').upsert({
      id: 'default',
      max_discount_public: Number(config.maxDiscountPublic ?? 5),
      max_discount_wholesale: Number(config.maxDiscountWholesale ?? 12),
      max_discount_distributor: Number(config.maxManualDiscount ?? config.maxDiscountDistributor ?? 50),
      credit_days_allowed: Number(config.creditDaysAllowed ?? 60),
      updated_at: new Date().toISOString()
    });
    if (baseErr) throw baseErr;
    return { success: true, cloudSyncedExtended: false };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Error al guardar configuración en Supabase' };
  }
}






