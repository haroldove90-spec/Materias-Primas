import { RawMaterial, Formula, ProductionOrder, StockMovement, Client, Sale, DeliveryRoute, AuditLog, User, SystemConfig, PurchaseOrder, TransferSheet, SaleNote, Supplier, AccountReceivable, ReceivablePayment, AttendanceRecord, PayrollRecord, TimeOffRequest, EmployeeTask, DriverLocationPing } from './types';

export const INITIAL_USERS: User[] = [
  { 
    id: 'u-harold', 
    name: 'Harold Anguiano Morales', 
    username: 'haroldo90', 
    email: 'haroldo90@hotmail.com', 
    phone: '',
    role: 'admin', 
    pin: 'Chevropar#1970', 
    active: true, 
    jobTitle: 'Administrador General',
    department: 'Dirección General',
    permissions: ['*'] 
  },
  { 
    id: 'u-1', 
    name: 'Jonathan (Gerente)', 
    username: 'jonathan', 
    email: 'gerencia@miauloo.com', 
    phone: '55-4190-2210',
    role: 'admin', 
    pin: '1111', 
    active: true, 
    jobTitle: 'Director General & Operaciones',
    department: 'Dirección General',
    permissions: ['*'] 
  },
  { 
    id: 'u-2', 
    name: 'Diana (Producción)', 
    username: 'diana_prod', 
    email: 'produccion@miauloo.com', 
    phone: '55-3210-9944',
    role: 'production', 
    pin: '2222', 
    active: true, 
    jobTitle: 'Jefa de Planta y Control de Calidad',
    department: 'Planta Química',
    permissions: ['formulas', 'ordenes', 'mrp'] 
  },
  { 
    id: 'u-3', 
    name: 'Carlos (Almacenista)', 
    username: 'carlos_alm', 
    email: 'almacen@miauloo.com', 
    phone: '55-8822-1100',
    role: 'warehouse', 
    pin: '3333', 
    active: true, 
    jobTitle: 'Encargado de Almacén y Compras',
    department: 'Almacén y Logística',
    permissions: ['inventario', 'trazabilidad', 'purchasing', 'suppliers'] 
  },
  { 
    id: 'u-4', 
    name: 'Mariana (Agente Ventas)', 
    username: 'mariana_vta', 
    email: 'ventas@miauloo.com', 
    phone: '55-6677-8899',
    role: 'sales', 
    pin: '4444', 
    active: true, 
    jobTitle: 'Ejecutiva Comercial y Facturación',
    department: 'Ventas y Atención al Cliente',
    permissions: ['crm', 'caja', 'pos', 'cobranza', 'notas'] 
  },
  { 
    id: 'u-5', 
    name: 'Pedro (Repartidor)', 
    username: 'pedro_rep', 
    email: 'reparto@miauloo.com', 
    phone: '55-1122-3344',
    role: 'delivery', 
    pin: '5555', 
    active: true, 
    jobTitle: 'Operador de Ruta y Envíos',
    department: 'Distribución y Rutas',
    permissions: ['entregas', 'rutas'] 
  },
  { 
    id: 'u-6', 
    name: 'Sofía (Recursos Humanos)', 
    username: 'sofia_rh', 
    email: 'rh@miauloo.com', 
    phone: '55-7788-9900',
    role: 'hr', 
    pin: '6666', 
    active: true, 
    jobTitle: 'Jefa de Recursos Humanos',
    department: 'Recursos Humanos',
    permissions: ['rh', 'expedientes', 'asistencia', 'nominas', 'permisos', 'actividades'] 
  },
  { 
    id: 'u-7', 
    name: 'Monitor GPS (Rastreo)', 
    username: 'rastreo', 
    email: 'rastreo@miauloo.com', 
    phone: '55-9900-7711',
    role: 'tracking', 
    pin: '7777', 
    active: true, 
    jobTitle: 'Monitorista de Flotilla y Rastreo GPS',
    department: 'Logística y Monitoreo GPS',
    permissions: ['rastreo', 'mapa', 'recorridos', 'rutas'] 
  },
];

export const INITIAL_SUPPLIERS: Supplier[] = [
  {
    id: 'prov-1',
    name: 'Distribuidora Harinera del Centro S.A. de C.V.',
    rfc: 'DHC090415KT3',
    contactName: 'Ing. Fernando Morales',
    email: 'ventas@harineracentro.com.mx',
    phone: '55-5390-8800',
    address: 'Av. Industrial Molinera #120, Parque Industrial Vallejo, CDMX',
    category: 'Materia Prima',
    paymentTerms: 'Crédito 30 días',
    creditDays: 30,
    creditLimit: 120000,
    currentDebt: 15000,
    active: true,
    rating: 5,
    notes: 'Proveedor certificado ISO-9001. Entrega en 48 horas tras emisión de OC.',
    createdAt: '2026-06-01T08:00:00Z'
  },
  {
    id: 'prov-2',
    name: 'Grenetinas Premium y Aditivos de Occidente',
    rfc: 'GPA140822MN8',
    contactName: 'Lic. Sofía Villaseñor',
    email: 'contacto@grenetinasoccidente.com',
    phone: '33-3810-4422',
    address: 'Calzada González Gallo #1450, Guadalajara, Jalisco',
    category: 'Materia Prima',
    paymentTerms: 'Crédito 15 días',
    creditDays: 15,
    creditLimit: 80000,
    currentDebt: 25000,
    active: true,
    rating: 5,
    notes: 'Especialista en grenetinas 280-300 Bloom y agentes gelificantes.',
    createdAt: '2026-06-10T10:30:00Z'
  },
  {
    id: 'prov-3',
    name: 'Envases y Termoformados Plásticos del Bajío',
    rfc: 'ETP180210RR1',
    contactName: 'Roberto Garza Treviño',
    email: 'pedidos@envasesbajio.mx',
    phone: '477-710-5588',
    address: 'Blvd. Aeropuerto Km 8.5, León, Guanajuato',
    category: 'Empaques',
    paymentTerms: 'Contado',
    creditDays: 0,
    creditLimit: 0,
    currentDebt: 0,
    active: true,
    rating: 4,
    notes: 'Suministra domos pasteleros, charolas doradas y vasos grado alimenticio.',
    createdAt: '2026-06-15T12:00:00Z'
  },
  {
    id: 'prov-4',
    name: 'Esencias, Fragancias y Colorantes DOW-GIV',
    rfc: 'EFC120305HY9',
    contactName: 'Química Laura Benítez',
    email: 'atencion@dowgiv-mexico.com',
    phone: '55-5872-9011',
    address: 'Circuito Químico Industrial #40, Tlalnepantla, Edo. Méx.',
    category: 'Químicos',
    paymentTerms: 'Crédito 45 días',
    creditDays: 45,
    creditLimit: 200000,
    currentDebt: 0,
    active: true,
    rating: 5,
    notes: 'Hojas de seguridad (MSDS) y certificados de lote incluidos en cada entrega.',
    createdAt: '2026-06-20T14:15:00Z'
  },
  {
    id: 'prov-5',
    name: 'Desechables e Insumos Comerciales San Juan',
    rfc: 'DIC200901PP4',
    contactName: 'Héctor Jiménez Cruz',
    email: 'ventas@desechablessanjuan.com',
    phone: '427-116-8800',
    address: 'Av. Juárez Poniente #305, San Juan del Río, Qro.',
    category: 'Desechables',
    paymentTerms: 'Crédito 15 días',
    creditDays: 15,
    creditLimit: 40000,
    currentDebt: 0,
    active: true,
    rating: 4,
    notes: 'Proveedor local para abastecimiento rápido de consumibles y papelería.',
    createdAt: '2026-07-01T09:00:00Z'
  }
];

export const INITIAL_RAW_MATERIALS: RawMaterial[] = [
  // CATEGORÍA 1: INGREDIENTES Y MATERIA PRIMA
  { id: 'mat-1', name: 'Harina de Trigo Extra Fina', sku: 'MP-HARI-01', stock: 1500, unit: 'kg', minStock: 200, costPerUnit: 18.0, loteProveedor: 'PROV-HARI-901', expiryDate: '2027-06-30' },
  { id: 'mat-2', name: 'Azúcar Estándar Premium', sku: 'MP-AZUC-02', stock: 1200, unit: 'kg', minStock: 150, costPerUnit: 22.0, loteProveedor: 'PROV-AZUC-554', expiryDate: '2027-12-15' },
  { id: 'mat-3', name: 'Grenetina Hidrolizada 290 Bloom', sku: 'MP-GREN-03', stock: 350, unit: 'kg', minStock: 50, costPerUnit: 140.0, loteProveedor: 'PROV-GREN-302', expiryDate: '2028-04-10' },
  { id: 'mat-4', name: 'Cocoa en Polvo Alcalina', sku: 'MP-COCO-04', stock: 400, unit: 'kg', minStock: 60, costPerUnit: 110.0, loteProveedor: 'PROV-COCO-112', expiryDate: '2027-09-22' },
  { id: 'mat-5', name: 'Esencia de Vainilla Concentrada', sku: 'MP-VAIN-05', stock: 150, unit: 'L', minStock: 20, costPerUnit: 95.0, loteProveedor: 'PROV-SABO-880', expiryDate: '2028-02-18' },
  { id: 'mat-6', name: 'Colorante Rojo Fresa Grado Alimenticio', sku: 'MP-COLR-06', stock: 80, unit: 'L', minStock: 15, costPerUnit: 120.0, loteProveedor: 'PROV-COLO-403', expiryDate: '2028-08-11' },
  { id: 'mat-7', name: 'Mantequilla sin Sal', sku: 'MP-MANT-07', stock: 600, unit: 'kg', minStock: 80, costPerUnit: 85.0, loteProveedor: 'PROV-LACT-711', expiryDate: '2026-11-20' },
  { id: 'mat-8', name: 'Crema Chantilly para Batir', sku: 'MP-CREM-08', stock: 450, unit: 'L', minStock: 60, costPerUnit: 65.0, loteProveedor: 'PROV-LACT-712', expiryDate: '2026-12-05' },

  // CATEGORÍA 2: ARTÍCULOS DESECHABLES
  { id: 'mat-9', name: 'Domo de Plástico para Pastel Grande', sku: 'DES-DOMO-09', stock: 300, unit: 'pzs', minStock: 50, costPerUnit: 15.0, loteProveedor: 'PROV-DESE-220', expiryDate: '2030-01-01' },
  { id: 'mat-10', name: 'Capacillo para Cupcake #72', sku: 'DES-CAPA-10', stock: 8000, unit: 'pzs', minStock: 1000, costPerUnit: 0.15, loteProveedor: 'PROV-DESE-221', expiryDate: '2030-01-01' },
  { id: 'mat-11', name: 'Charola de Cartón Dorada Redonda 30cm', sku: 'DES-CHAR-11', stock: 500, unit: 'pzs', minStock: 100, costPerUnit: 8.0, loteProveedor: 'PROV-DESE-222', expiryDate: '2030-01-01' },
  { id: 'mat-12', name: 'Vaso de Plástico Cristal 12oz', sku: 'DES-VASO-12', stock: 4000, unit: 'pzs', minStock: 500, costPerUnit: 1.20, loteProveedor: 'PROV-DESE-223', expiryDate: '2030-01-01' },

  // CATEGORÍA 3: UTENSILIOS Y DECORACIÓN
  { id: 'mat-13', name: 'Molde de Silicón para Gelatina Corona', sku: 'UTE-MOLD-13', stock: 120, unit: 'pzs', minStock: 20, costPerUnit: 75.0, loteProveedor: 'PROV-UTEN-101', expiryDate: '2031-01-01' },
  { id: 'mat-14', name: 'Manga Pastelera Desechable con 6 Duyas', sku: 'UTE-MANG-14', stock: 250, unit: 'pzs', minStock: 30, costPerUnit: 45.0, loteProveedor: 'PROV-UTEN-102', expiryDate: '2031-01-01' },
  { id: 'mat-15', name: 'Vela de Bengala Infantil de Cumpleaños', sku: 'UTE-VELA-15', stock: 600, unit: 'pzs', minStock: 100, costPerUnit: 12.0, loteProveedor: 'PROV-DECO-330', expiryDate: '2029-01-01' },

  // PRODUCTOS PREPARADOS / ENSAMBLADOS (Productos Terminados)
  { id: 'pt-1', name: 'Mezcla Preparada para Pastel de Chocolate (Bolsa 1kg)', sku: 'PT-MEZC-CH', stock: 120, unit: 'pzs', minStock: 20, costPerUnit: 25.50, loteProveedor: 'LOTE-REC-101', expiryDate: '2027-05-01' },
  { id: 'pt-2', name: 'Polvo Preparado para Gelatina de Fresa (Bolsa 1kg)', sku: 'PT-GELA-FR', stock: 85, unit: 'pzs', minStock: 15, costPerUnit: 34.20, loteProveedor: 'LOTE-REC-102', expiryDate: '2027-04-15' },
];

export const INITIAL_FORMULAS: Formula[] = [
  {
    id: 'f-1',
    name: 'Mezcla de Harina Preparada para Pastel de Chocolate (Lote 100kg / 100 Bolsas)',
    description: 'Fórmula de mezcla seca homogénea lista para repostería casera. Solo requiere agregar huevo y leche.',
    batchSizeLiters: 100, // represent as 100 kg/pcs
    ingredients: [
      { materialId: 'mat-1', percentage: 65, amountPerThousandLiters: 65 }, // Harina
      { materialId: 'mat-2', percentage: 20, amountPerThousandLiters: 20 }, // Azúcar
      { materialId: 'mat-4', percentage: 15, amountPerThousandLiters: 15 }, // Cocoa
    ],
    packaging: [
      { materialId: 'mat-11', quantity: 1, cost: 8.0 }, // Charola o bolsa empaque
    ],
    laborCost: 150,
    otherCost: 50,
  },
  {
    id: 'f-2',
    name: 'Mezcla de Polvo Preparado para Gelatina de Fresa (Lote 100kg / 100 Bolsas)',
    description: 'Formulación de grenetina extra bloom con saborizante de vainilla y colorante rojo fresa brillante.',
    batchSizeLiters: 100,
    ingredients: [
      { materialId: 'mat-2', percentage: 80, amountPerThousandLiters: 80 }, // Azúcar
      { materialId: 'mat-3', percentage: 19, amountPerThousandLiters: 19 }, // Grenetina
      { materialId: 'mat-5', percentage: 0.5, amountPerThousandLiters: 0.5 }, // Esencia vainilla
      { materialId: 'mat-6', percentage: 0.5, amountPerThousandLiters: 0.5 }, // Colorante rojo
    ],
    packaging: [
      { materialId: 'mat-11', quantity: 1, cost: 8.0 },
    ],
    laborCost: 180,
    otherCost: 60,
  }
];

export const INITIAL_PRODUCTION_ORDERS: ProductionOrder[] = [
  { id: 'op-1', formulaId: 'f-1', quantityLiters: 100, status: 'completed', createdAt: '2026-07-02T09:00:00Z', startedAt: '2026-07-02T10:00:00Z', completedAt: '2026-07-02T14:30:00Z', preCheckPassed: true, lote: 'LOTE-REC-101', operator: 'Diana' },
  { id: 'op-2', formulaId: 'f-2', quantityLiters: 100, status: 'completed', createdAt: '2026-07-05T08:30:00Z', startedAt: '2026-07-05T09:15:00Z', completedAt: '2026-07-05T13:45:00Z', preCheckPassed: true, lote: 'LOTE-REC-102', operator: 'Diana' },
  { id: 'op-3', formulaId: 'f-1', quantityLiters: 100, status: 'pending', createdAt: '2026-07-08T11:00:00Z', preCheckPassed: false, operator: 'Diana' },
];

export const INITIAL_CLIENTS: Client[] = [
  { 
    id: 'cli-1', 
    name: 'Pastelería "El Maná del Cielo"', 
    rfc: 'PMC180412AA1', 
    email: 'contacto@pasteleriaelmana.com', 
    phone: '477-123-4567', 
    whatsapp: '477-123-4567',
    address: 'Blvd. Adolfo López Mateos #1402, Centro, León, Gto.',
    priceList: 'Distribuidor', 
    creditDays: 30, 
    creditLimit: 50000, 
    currentDebt: 15000 
  },
  { 
    id: 'cli-2', 
    name: 'Repostera Dulces Creaciones S.A.', 
    rfc: 'RDC200511XX2', 
    email: 'ventas@dulcescreaciones.com', 
    phone: '333-987-6543', 
    whatsapp: '333-987-6543',
    address: 'Av. Vallarta #2850, Col. Arcos Vallarta, Guadalajara, Jal.',
    priceList: 'Mayoreo', 
    creditDays: 15, 
    creditLimit: 30000, 
    currentDebt: 6500 
  },
  { 
    id: 'cli-3', 
    name: 'Gelatinas y Postres Doña Tere', 
    rfc: 'GPD150228BB9', 
    email: 'donatere@gmail.com', 
    phone: '322-555-1234', 
    whatsapp: '322-555-1234',
    address: 'Calle Francisco I. Madero #88, Col. Centro, Puerto Vallarta, Jal.',
    priceList: 'Público', 
    creditDays: 0, 
    creditLimit: 0, 
    currentDebt: 0 
  },
  { 
    id: 'cli-4', 
    name: 'Panificadora El Buen Trigo', 
    rfc: 'PBT120915CC3', 
    email: 'panaderia@buentrigo.com', 
    phone: '818-444-9988', 
    whatsapp: '818-444-9988',
    address: 'Av. Gonzalitos #450 Norte, Monterrey, N.L.',
    priceList: 'Mayoreo', 
    creditDays: 45, 
    creditLimit: 25000, 
    currentDebt: 24000 
  },
];

export const INITIAL_SALES: Sale[] = [
  {
    id: 'vta-1',
    clientId: 'cli-1',
    clientName: 'Pastelería "El Maná del Cielo"',
    items: [
      { id: 'item-1', productName: 'Mezcla Preparada para Pastel de Chocolate (Bolsa 1kg)', quantity: 50, unit: 'pzs', unitPrice: 42.0, total: 2100 },
      { id: 'item-2', productName: 'Domo de Plástico para Pastel Grande', quantity: 100, unit: 'pzs', unitPrice: 24.0, total: 2400 },
      { id: 'item-3', productName: 'Charola de Cartón Dorada Redonda 30cm', quantity: 100, unit: 'pzs', unitPrice: 15.0, total: 1500 }
    ],
    subtotal: 6000,
    tax: 960,
    total: 6960,
    paymentType: 'Crédito',
    status: 'Pedido Activo',
    billingType: 'CFDI',
    cfdiStatus: 'Timbrado exitosamente (UUID: 4A8B-91F2)',
    createdAt: '2026-07-07T14:30:00Z',
    creditDaysLeft: 29,
    amountPaid: 0
  },
  {
    id: 'vta-2',
    clientId: 'cli-2',
    clientName: 'Repostera Dulces Creaciones S.A.',
    items: [
      { id: 'item-4', productName: 'Polvo Preparado para Gelatina de Fresa (Bolsa 1kg)', quantity: 30, unit: 'pzs', unitPrice: 55.0, total: 1650 },
      { id: 'item-5', productName: 'Molde de Silicón para Gelatina Corona', quantity: 5, unit: 'pzs', unitPrice: 120.0, total: 600 }
    ],
    subtotal: 2250,
    tax: 360,
    total: 2610,
    paymentType: 'Contado',
    status: 'Entregado',
    billingType: 'Remisión',
    createdAt: '2026-07-06T10:15:00Z',
    amountPaid: 2610
  },
  {
    id: 'vta-3',
    clientId: 'cli-3',
    clientName: 'Gelatinas y Postres Doña Tere',
    items: [
      { id: 'item-6', productName: 'Manga Pastelera Desechable con 6 Duyas', quantity: 2, unit: 'pzs', unitPrice: 75.0, total: 150 },
      { id: 'item-7', productName: 'Vela de Bengala Infantil de Cumpleaños', quantity: 20, unit: 'pzs', unitPrice: 20.0, total: 400 }
    ],
    subtotal: 550,
    tax: 88,
    total: 638,
    paymentType: 'Contado',
    status: 'Cotización',
    billingType: 'Remisión',
    createdAt: '2026-07-08T15:00:00Z',
    amountPaid: 0
  }
];

export const INITIAL_DELIVERY_ROUTES: DeliveryRoute[] = [
  {
    id: 'rut-1',
    saleId: 'vta-1',
    clientName: 'Pastelería "El Maná del Cielo"',
    address: 'Blvd. Adolfo López Mateos 1820, Col. Centro, León, Gto.',
    status: 'en_ruta',
    itemsSummary: '50 Bolsas Pastel Chocolate, 100 Domos Pastel, 100 Charolas Doradas',
  },
  {
    id: 'rut-2',
    saleId: 'vta-2',
    clientName: 'Repostera Dulces Creaciones S.A.',
    address: 'Calzada Independencia Sur 445, Sector Reforma, Guadalajara, Jal.',
    status: 'entregado',
    deliveredAt: '2026-07-07T12:00:00Z',
    evidenceSignature: 'FIRMA_DULCES_CREACIONES_MA',
    evidencePhoto: 'recepcion_reposteria.jpg',
    paymentCollected: 2610,
    paymentMethod: 'Efectivo',
    itemsSummary: '30 Bolsas Gelatina de Fresa, 5 Moldes de Silicón',
  }
];

export const INITIAL_STOCK_MOVEMENTS: StockMovement[] = [
  { id: 'mov-1', materialId: 'mat-1', type: 'entrada_compra', quantity: 1500, date: '2026-07-01T10:00:00Z', loteProveedor: 'PROV-HARI-901', user: 'Carlos', notes: 'Abastecimiento Harina Fina - Factura 309' },
  { id: 'mov-2', materialId: 'mat-1', type: 'salida_produccion', quantity: 65, date: '2026-07-02T10:15:00Z', lote: 'LOTE-REC-101', user: 'Diana', notes: 'Consumo para OP-1 Mezcla de Chocolate' },
  { id: 'mov-3', materialId: 'pt-1', type: 'entrada_compra', quantity: 100, date: '2026-07-02T14:30:00Z', lote: 'LOTE-REC-101', user: 'Diana', notes: 'Empaque final de OP-1 (+100 Bolsas)' },
  { id: 'mov-4', materialId: 'pt-1', type: 'salida_venta', quantity: 50, date: '2026-07-07T14:45:00Z', user: 'Mariana', notes: 'Salida para Pastelería El Maná' },
  { id: 'mov-5', materialId: 'mat-5', type: 'merma', quantity: 1, date: '2026-07-07T16:00:00Z', user: 'Carlos', notes: 'Esencia derramada en zona de fraccionamiento' }
];

export const INITIAL_AUDIT_LOGS: AuditLog[] = [
  { id: 'aud-1', user: 'Jonathan', action: 'Inició sesión en el sistema', module: 'Autenticación', timestamp: '2026-07-08T17:30:00Z', details: 'Navegación general al sistema' },
  { id: 'aud-2', user: 'Diana', action: 'Actualizó receta de Gelatina', module: 'Fórmulas', timestamp: '2026-07-08T12:15:00Z', details: 'Ajustó proporción de colorante para mejorar tonalidad' },
  { id: 'aud-3', user: 'Carlos', action: 'Registró merma de insumos', module: 'Inventario', timestamp: '2026-07-07T16:00:00Z', details: 'Derrame de 1 litro de Esencia de Vainilla' },
  { id: 'aud-4', user: 'Jonathan', action: 'Autorizó crédito para cliente', module: 'Finanzas', timestamp: '2026-07-05T14:00:00Z', details: 'Estableció límite para Panificadora El Buen Trigo' }
];

export const INITIAL_SYSTEM_CONFIG: SystemConfig = {
  maxDiscountPublic: 5,
  maxDiscountWholesale: 12,
  maxDiscountDistributor: 20,
  creditDaysAllowed: 60,
  markupMenudeo: 30,
  markupMedioMayoreo: 20,
  markupMayoreo: 10,
  discountPresets: [5, 10, 15, 20],
  minManualDiscount: 1,
  maxManualDiscount: 50,
};

export const INITIAL_PURCHASE_ORDERS: PurchaseOrder[] = [
  {
    id: 'oc-1',
    supplierName: 'Distribuidora Harinera del Centro',
    items: [
      { materialId: 'mat-1', materialName: 'Harina de Trigo Extra Fina', quantity: 1000, unitPrice: 15.0, total: 15000 }
    ],
    subtotal: 15000,
    tax: 0,
    total: 15000,
    status: 'received',
    createdAt: '2026-07-01T09:00:00Z',
    receivedAt: '2026-07-01T14:00:00Z',
    invoiceNumber: 'FAC-8892'
  },
  {
    id: 'oc-2',
    supplierName: 'Grenetinas Premium de Occidente',
    items: [
      { materialId: 'mat-3', materialName: 'Grenetina Hidrolizada 290 Bloom', quantity: 200, unitPrice: 125.0, total: 25000 }
    ],
    subtotal: 25000,
    tax: 0,
    total: 25000,
    status: 'ordered',
    createdAt: '2026-07-08T10:00:00Z'
  }
];

export const INITIAL_TRANSFER_SHEETS: TransferSheet[] = [
  {
    id: 'ts-1',
    folio: 'SIM-270726',
    date: '2026-07-27',
    expeditedIn: 'San Juan del Rio, Qro.',
    elaboratedBy: 'Areli Antonia Mireles Cruz',
    clientName: 'JORGE LUIS',
    destination: 'SAN JUAN DEL RIO',
    address: 'Av. Juárez #104, Col. Centro',
    cp: '76800',
    colonia: 'Centro',
    fiscalRegimen: '601 - General de Ley Personas Morales',
    phone: '(52) 427 116 9640',
    clientNo: 'CLI-0042',
    rfc: 'BAMN8611098PA',
    curp: 'BAMN8611098HQT',
    paymentForm: 'PPD - Pago en parcialidades o diferido',
    operator: 'Pedro (Chofer Logistics)',
    plateNo: 'UK-882-J',
    items: [
      { quantity: 20, unit: 'LTS', description: 'SOSA CAUSTICA', unitPrice: 18.00, total: 360.00 },
      { quantity: 20, unit: 'LTS', description: 'HIPOCLORITO', unitPrice: 11.00, total: 220.00 }
    ],
    subtotal: 580.00,
    tax: 0,
    total: 580.00,
    notes: 'Entregar en horario matutino. Verificar sellos de seguridad.',
    createdAt: '2026-07-27T09:30:00Z'
  }
];

export const INITIAL_SALE_NOTES: SaleNote[] = [
  {
    id: 'sn-1',
    noteNo: '5075',
    date: '2026-07-28',
    clientName: 'MIAULOO S.A. DE C.V.',
    phone: '4271169640',
    city: 'San Juan del Río, Qro.',
    items: [
      { pieces: 5, product: 'SOSA CAUSTICA LIQUIDA 1L', unitPrice: 35.00, total: 175.00 },
      { pieces: 10, product: 'HIPOCLORITO DE SODIO CONCENTRADO 1L', unitPrice: 22.00, total: 220.00 }
    ],
    subtotal: 395.00,
    tax: 0,
    total: 395.00,
    createdAt: '2026-07-28T11:00:00Z'
  }
];

export const INITIAL_RECEIVABLE_PAYMENTS: ReceivablePayment[] = [
  {
    id: 'pay-1',
    receivableId: 'cxc-1',
    clientId: 'cli-1',
    date: '2026-07-15',
    amount: 5000,
    paymentMethod: 'Transferencia SPEI',
    reference: 'SPEI-BBVA-90812',
    receivedBy: 'Jonathan (Gerente)',
    notes: 'Abono inicial a cuenta de factura 4A8B',
    createdAt: '2026-07-15T12:00:00Z'
  }
];

export const INITIAL_ACCOUNTS_RECEIVABLE: AccountReceivable[] = [
  {
    id: 'cxc-1',
    folio: 'CXC-00101',
    clientId: 'cli-1',
    clientName: 'Pastelería "El Maná del Cielo"',
    saleId: 'vta-1',
    concept: 'Venta a crédito de Insumos y Envases Pastelería (Factura CFDI 4A8B-91F2)',
    issueDate: '2026-07-07',
    dueDate: '2026-08-06',
    creditDays: 30,
    totalAmount: 20000,
    amountPaid: 5000,
    remainingBalance: 15000,
    status: 'parcial',
    notes: 'Abono parcial recibido de $5,000 vía SPEI. Saldo restante de $15,000 en curso.',
    payments: [
      {
        id: 'pay-1',
        receivableId: 'cxc-1',
        clientId: 'cli-1',
        date: '2026-07-15',
        amount: 5000,
        paymentMethod: 'Transferencia SPEI',
        reference: 'SPEI-BBVA-90812',
        receivedBy: 'Jonathan (Gerente)',
        notes: 'Abono inicial a cuenta de factura 4A8B',
        createdAt: '2026-07-15T12:00:00Z'
      }
    ],
    createdAt: '2026-07-07T14:30:00Z',
    active: true
  },
  {
    id: 'cxc-2',
    folio: 'CXC-00102',
    clientId: 'cli-2',
    clientName: 'Repostera Dulces Creaciones S.A.',
    saleId: 'vta-2',
    concept: 'Suministro de Gelatinas y Moldes (Remisión R-204)',
    issueDate: '2026-07-12',
    dueDate: '2026-07-27',
    creditDays: 15,
    totalAmount: 6500,
    amountPaid: 0,
    remainingBalance: 6500,
    status: 'pendiente',
    notes: 'Crédito a 15 días autorizado por ventas.',
    payments: [],
    createdAt: '2026-07-12T10:00:00Z',
    active: true
  },
  {
    id: 'cxc-3',
    folio: 'CXC-00103',
    clientId: 'cli-4',
    clientName: 'Panificadora El Buen Trigo',
    saleId: 'vta-4',
    concept: 'Pedido Harinas Extra Fina y Mejoradores Especiales',
    issueDate: '2026-06-15',
    dueDate: '2026-07-30',
    creditDays: 45,
    totalAmount: 24000,
    amountPaid: 0,
    remainingBalance: 24000,
    status: 'pendiente',
    notes: 'Cliente en seguimiento de límite de crédito ($24,000 de $25,000).',
    payments: [],
    createdAt: '2026-06-15T09:00:00Z',
    active: true
  }
];

export class MockDatabase {
  static get<T>(key: string, defaultValue: T): T {
    try {
      const val = localStorage.getItem(`mp_db_${key}`);
      if (val === null || val === undefined || val === '' || val === 'null' || val === 'undefined') {
        return defaultValue;
      }
      const parsed = JSON.parse(val);
      if (parsed === null || parsed === undefined) {
        return defaultValue;
      }
      if (Array.isArray(defaultValue) && !Array.isArray(parsed)) {
        return defaultValue;
      }
      if (
        typeof defaultValue === 'object' &&
        defaultValue !== null &&
        !Array.isArray(defaultValue) &&
        (typeof parsed !== 'object' || Array.isArray(parsed))
      ) {
        return defaultValue;
      }
      return parsed as T;
    } catch {
      return defaultValue;
    }
  }

  static set<T>(key: string, value: T): void {
    try {
      localStorage.setItem(`mp_db_${key}`, JSON.stringify(value));
    } catch (e) {
      console.error('Failed to save to localStorage:', e);
    }
  }

  static reset(): void {
    try {
      localStorage.clear();
    } catch (e) {
      console.warn('Error clearing localStorage:', e);
    }
    window.location.reload();
  }

  static isSampleDataCleared(): boolean {
    try {
      return localStorage.getItem('mp_sample_data_cleared') === 'true';
    } catch {
      return false;
    }
  }

  static getUsers(): User[] {
    const defaultAdmins = INITIAL_USERS.filter(u => u.role === 'admin');
    const raw = this.isSampleDataCleared()
      ? this.get<User[]>('users', defaultAdmins)
      : this.get<User[]>('users', INITIAL_USERS);
    
    const users: User[] = (Array.isArray(raw) ? raw : [])
      .filter((u): u is User => Boolean(u && typeof u === 'object'))
      .map((u, idx) => ({
        ...u,
        id: String(u.id || `u-local-${idx}`),
        name: String(u.name || u.username || 'Usuario'),
        username: String(u.username || u.email || `user_${idx}`),
        email: u.email ? String(u.email) : undefined,
        role: (['admin', 'production', 'warehouse', 'sales', 'delivery', 'hr', 'tracking'].includes(u.role) ? u.role : 'sales') as User['role'],
        pin: String(u.pin ?? '1234'),
        active: u.active !== false,
        permissions: Array.isArray(u.permissions) ? u.permissions : ['dashboard']
      }));

    // Ensure Harold Anguiano Morales is always present as administrator
    const harold = INITIAL_USERS.find(u => u.username === 'haroldo90');
    if (harold && !users.some(u => (u.username || '').toLowerCase() === 'haroldo90' || (u.email || '').toLowerCase() === 'haroldo90@hotmail.com')) {
      users.unshift(harold);
      this.saveUsers(users);
    }
    return users;
  }

  static saveUsers(data: User[]) {
    this.set('users', data);
  }

  static getRawMaterials(): RawMaterial[] {
    const raw = this.isSampleDataCleared()
      ? this.get<RawMaterial[]>('raw_materials', [])
      : this.get<RawMaterial[]>('raw_materials', INITIAL_RAW_MATERIALS);
    return (Array.isArray(raw) ? raw : [])
      .filter((m): m is RawMaterial => Boolean(m && typeof m === 'object'))
      .map((m, idx) => ({
        ...m,
        id: String(m.id || `mat-local-${idx}`),
        name: String(m.name || 'Insumo'),
        sku: String(m.sku || ''),
        stock: Number(m.stock || 0),
        minStock: Number(m.minStock || 0),
        unit: String(m.unit || 'kg'),
        costPerUnit: Number(m.costPerUnit || 0),
        salePrice: m.salePrice !== undefined && m.salePrice !== null ? Number(m.salePrice) : undefined,
        active: m.active !== false
      }));
  }

  static saveRawMaterials(data: RawMaterial[]) {
    this.set('raw_materials', data);
  }

  static getFormulas(): Formula[] {
    const raw = this.isSampleDataCleared()
      ? this.get<Formula[]>('formulas', [])
      : this.get<Formula[]>('formulas', INITIAL_FORMULAS);
    return (Array.isArray(raw) ? raw : [])
      .filter((f): f is Formula => Boolean(f && typeof f === 'object'))
      .map((f, idx) => ({
        ...f,
        id: String(f.id || `f-local-${idx}`),
        name: String(f.name || 'Fórmula'),
        description: String(f.description || ''),
        batchSizeLiters: Number(f.batchSizeLiters || 1000),
        ingredients: Array.isArray(f.ingredients) ? f.ingredients : [],
        packaging: Array.isArray(f.packaging) ? f.packaging : [],
        laborCost: Number(f.laborCost || 0),
        otherCost: Number(f.otherCost || 0),
        active: f.active !== false
      }));
  }

  static saveFormulas(data: Formula[]) {
    this.set('formulas', data);
  }

  static getProductionOrders(): ProductionOrder[] {
    const raw = this.isSampleDataCleared()
      ? this.get<ProductionOrder[]>('production_orders', [])
      : this.get<ProductionOrder[]>('production_orders', INITIAL_PRODUCTION_ORDERS);
    return (Array.isArray(raw) ? raw : [])
      .filter((o): o is ProductionOrder => Boolean(o && typeof o === 'object'))
      .map((o, idx) => ({
        ...o,
        id: String(o.id || `op-local-${idx}`),
        formulaId: String(o.formulaId || ''),
        quantityLiters: Number(o.quantityLiters || 0),
        status: (['pending', 'in_progress', 'qa', 'completed', 'cancelled'].includes(o.status) ? o.status : 'pending') as ProductionOrder['status'],
        createdAt: String(o.createdAt || new Date().toISOString()),
        preCheckPassed: Boolean(o.preCheckPassed),
        operator: String(o.operator || 'Operador'),
        active: o.active !== false
      }));
  }

  static saveProductionOrders(data: ProductionOrder[]) {
    this.set('production_orders', data);
  }

  static getClients(): Client[] {
    const raw = this.isSampleDataCleared()
      ? this.get<Client[]>('clients', [])
      : this.get<Client[]>('clients', INITIAL_CLIENTS);
    return (Array.isArray(raw) ? raw : [])
      .filter((c): c is Client => Boolean(c && typeof c === 'object'))
      .map((c, idx) => ({
        ...c,
        id: String(c.id || `cli-local-${idx}`),
        name: String(c.name || 'Cliente'),
        rfc: String(c.rfc || ''),
        email: String(c.email || ''),
        phone: String(c.phone || ''),
        address: String(c.address || ''),
        priceList: (['Público', 'Mayoreo', 'Distribuidor'].includes(c.priceList) ? c.priceList : 'Público') as Client['priceList'],
        creditDays: Number(c.creditDays || 0),
        creditLimit: Number(c.creditLimit || 0),
        currentDebt: Number(c.currentDebt || 0),
        active: c.active !== false
      }));
  }

  static saveClients(data: Client[]) {
    this.set('clients', data);
  }

  static getSales(): Sale[] {
    const raw = this.isSampleDataCleared()
      ? this.get<Sale[]>('sales', [])
      : this.get<Sale[]>('sales', INITIAL_SALES);
    return (Array.isArray(raw) ? raw : [])
      .filter((s): s is Sale => Boolean(s && typeof s === 'object'))
      .map((s, idx) => ({
        ...s,
        id: String(s.id || `vta-local-${idx}`),
        clientId: String(s.clientId || ''),
        clientName: String(s.clientName || 'Cliente'),
        createdAt: String(s.createdAt || new Date().toISOString()),
        subtotal: Number(s.subtotal || 0),
        tax: Number(s.tax || 0),
        total: Number(s.total || 0),
        amountPaid: Number(s.amountPaid || 0),
        status: (['Cotización', 'Pedido Activo', 'Entregado', 'Cancelado'].includes(s.status) ? s.status : 'Pedido Activo') as Sale['status'],
        paymentType: (['Contado', 'Crédito'].includes(s.paymentType) ? s.paymentType : 'Contado') as Sale['paymentType'],
        billingType: (['Remisión', 'CFDI'].includes(s.billingType) ? s.billingType : 'Remisión') as Sale['billingType'],
        items: (Array.isArray(s.items) ? s.items : []).map(it => ({
          ...it,
          id: String(it?.id || `item-${idx}`),
          productName: String(it?.productName || 'Producto'),
          unit: String(it?.unit || 'pzs'),
          quantity: Number(it?.quantity || 0),
          unitPrice: Number(it?.unitPrice || 0),
          total: Number(it?.total !== undefined && it?.total !== null ? it.total : (Number(it?.quantity || 0) * Number(it?.unitPrice || 0)))
        }))
      }));
  }

  static saveSales(data: Sale[]) {
    this.set('sales', data);
  }

  static getDeliveryRoutes(): DeliveryRoute[] {
    const raw = this.isSampleDataCleared()
      ? this.get<DeliveryRoute[]>('delivery_routes', [])
      : this.get<DeliveryRoute[]>('delivery_routes', INITIAL_DELIVERY_ROUTES);
    return (Array.isArray(raw) ? raw : [])
      .filter((r): r is DeliveryRoute => Boolean(r && typeof r === 'object'))
      .map((r, idx) => ({
        ...r,
        id: String(r.id || `rut-local-${idx}`),
        saleId: String(r.saleId || ''),
        clientName: String(r.clientName || 'Cliente'),
        address: String(r.address || ''),
        phone: r.phone ? String(r.phone) : undefined,
        itemsSummary: String(r.itemsSummary || ''),
        status: r.status || 'pendiente',
        driverName: r.driverName ? String(r.driverName) : undefined,
        vehicleLabel: r.vehicleLabel ? String(r.vehicleLabel) : undefined,
        scheduledDate: r.scheduledDate ? String(r.scheduledDate) : undefined,
        notes: r.notes ? String(r.notes) : undefined,
        active: r.active !== false,
        createdAt: r.createdAt ? String(r.createdAt) : undefined,
        lastLat: r.lastLat !== undefined && r.lastLat !== null ? Number(r.lastLat) : undefined,
        lastLng: r.lastLng !== undefined && r.lastLng !== null ? Number(r.lastLng) : undefined,
        lastSpeedKmh: r.lastSpeedKmh !== undefined && r.lastSpeedKmh !== null ? Number(r.lastSpeedKmh) : undefined,
        lastAccuracyM: r.lastAccuracyM !== undefined && r.lastAccuracyM !== null ? Number(r.lastAccuracyM) : undefined,
        lastGpsAt: r.lastGpsAt ? String(r.lastGpsAt) : undefined,
        gpsActive: Boolean(r.gpsActive),
        deliveryLat: r.deliveryLat !== undefined && r.deliveryLat !== null ? Number(r.deliveryLat) : undefined,
        deliveryLng: r.deliveryLng !== undefined && r.deliveryLng !== null ? Number(r.deliveryLng) : undefined
      }));
  }

  static saveDeliveryRoutes(data: DeliveryRoute[]) {
    this.set('delivery_routes', data);
  }

  static getStockMovements(): StockMovement[] {
    const raw = this.isSampleDataCleared()
      ? this.get<StockMovement[]>('stock_movements', [])
      : this.get<StockMovement[]>('stock_movements', INITIAL_STOCK_MOVEMENTS);
    return (Array.isArray(raw) ? raw : [])
      .filter((m): m is StockMovement => Boolean(m && typeof m === 'object'))
      .map((m, idx) => ({
        ...m,
        id: String(m.id || `mov-local-${idx}`),
        materialId: String(m.materialId || ''),
        type: m.type || 'ajuste',
        quantity: Number(m.quantity || 0),
        date: String(m.date || new Date().toISOString()),
        user: String(m.user || 'Sistema'),
        notes: String(m.notes || '')
      }));
  }

  static saveStockMovements(data: StockMovement[]) {
    this.set('stock_movements', data);
  }

  static getAuditLogs(): AuditLog[] {
    const raw = this.isSampleDataCleared()
      ? this.get<AuditLog[]>('audit_logs', [])
      : this.get<AuditLog[]>('audit_logs', INITIAL_AUDIT_LOGS);
    return (Array.isArray(raw) ? raw : [])
      .filter((l): l is AuditLog => Boolean(l && typeof l === 'object'))
      .map((l, idx) => ({
        ...l,
        id: String(l.id || `aud-local-${idx}`),
        user: String(l.user || 'Sistema'),
        action: String(l.action || ''),
        module: String(l.module || 'Sistema'),
        timestamp: String(l.timestamp || new Date().toISOString()),
        details: String(l.details || '')
      }));
  }

  static saveAuditLogs(data: AuditLog[]) {
    this.set('audit_logs', data);
  }

  static getSystemConfig(): SystemConfig {
    const cfg = this.get<SystemConfig>('system_config', INITIAL_SYSTEM_CONFIG);
    return { ...INITIAL_SYSTEM_CONFIG, ...(cfg && typeof cfg === 'object' ? cfg : {}) };
  }

  static saveSystemConfig(data: SystemConfig) {
    this.set('system_config', data);
  }

  static getPurchaseOrders(): PurchaseOrder[] {
    const raw = this.isSampleDataCleared()
      ? this.get<PurchaseOrder[]>('purchase_orders', [])
      : this.get<PurchaseOrder[]>('purchase_orders', INITIAL_PURCHASE_ORDERS);
    return (Array.isArray(raw) ? raw : [])
      .filter((po): po is PurchaseOrder => Boolean(po && typeof po === 'object'))
      .map((po, idx) => ({
        ...po,
        id: String(po.id || `oc-local-${idx}`),
        supplierName: String(po.supplierName || 'Proveedor'),
        items: Array.isArray(po.items) ? po.items : [],
        status: po.status || 'draft',
        createdAt: String(po.createdAt || new Date().toISOString()),
        total: Number(po.total || 0),
        active: po.active !== false
      }));
  }

  static savePurchaseOrders(data: PurchaseOrder[]) {
    this.set('purchase_orders', data);
  }

  static getTransferSheets(): TransferSheet[] {
    const raw = this.isSampleDataCleared()
      ? this.get<TransferSheet[]>('transfer_sheets', [])
      : this.get<TransferSheet[]>('transfer_sheets', INITIAL_TRANSFER_SHEETS);
    return (Array.isArray(raw) ? raw : [])
      .filter((s): s is TransferSheet => Boolean(s && typeof s === 'object'))
      .map((s, idx) => ({
        ...s,
        id: String(s.id || `ts-local-${idx}`),
        folio: String(s.folio || ''),
        clientName: String(s.clientName || 'Cliente'),
        date: String(s.date || new Date().toISOString().split('T')[0]),
        subtotal: Number(s.subtotal || 0),
        tax: Number(s.tax || 0),
        total: Number(s.total || 0),
        items: (Array.isArray(s.items) ? s.items : []).map(it => ({
          ...it,
          quantity: Number(it?.quantity || 0),
          unit: String(it?.unit || 'pzs'),
          description: String(it?.description || ''),
          unitPrice: Number(it?.unitPrice || 0),
          total: Number(it?.total !== undefined && it?.total !== null ? it.total : (Number(it?.quantity || 0) * Number(it?.unitPrice || 0)))
        }))
      }));
  }

  static saveTransferSheets(data: TransferSheet[]) {
    this.set('transfer_sheets', data);
  }

  static getSaleNotes(): SaleNote[] {
    const raw = this.isSampleDataCleared()
      ? this.get<SaleNote[]>('sale_notes', [])
      : this.get<SaleNote[]>('sale_notes', INITIAL_SALE_NOTES);
    return (Array.isArray(raw) ? raw : [])
      .filter((n): n is SaleNote => Boolean(n && typeof n === 'object'))
      .map((n, idx) => ({
        ...n,
        id: String(n.id || `sn-local-${idx}`),
        noteNo: String(n.noteNo || ''),
        clientName: String(n.clientName || 'Cliente'),
        date: String(n.date || new Date().toISOString().split('T')[0]),
        subtotal: Number(n.subtotal || 0),
        tax: Number(n.tax || 0),
        total: Number(n.total || 0),
        items: (Array.isArray(n.items) ? n.items : []).map(it => ({
          ...it,
          pieces: Number(it?.pieces || 0),
          product: String(it?.product || ''),
          unitPrice: Number(it?.unitPrice || 0),
          total: Number(it?.total !== undefined && it?.total !== null ? it.total : (Number(it?.pieces || 0) * Number(it?.unitPrice || 0)))
        }))
      }));
  }

  static saveSaleNotes(data: SaleNote[]) {
    this.set('sale_notes', data);
  }

  static getSuppliers(): Supplier[] {
    const raw = this.isSampleDataCleared()
      ? this.get<Supplier[]>('suppliers', [])
      : this.get<Supplier[]>('suppliers', INITIAL_SUPPLIERS);
    return (Array.isArray(raw) ? raw : [])
      .filter((s): s is Supplier => Boolean(s && typeof s === 'object'))
      .map((s, idx) => ({
        ...s,
        id: String(s.id || `sup-local-${idx}`),
        name: String(s.name || 'Proveedor'),
        active: s.active !== false
      }));
  }

  static saveSuppliers(data: Supplier[]) {
    this.set('suppliers', data);
  }

  static getAccountsReceivable(): AccountReceivable[] {
    const raw = this.isSampleDataCleared()
      ? this.get<AccountReceivable[]>('accounts_receivable', [])
      : this.get<AccountReceivable[]>('accounts_receivable', INITIAL_ACCOUNTS_RECEIVABLE);
    return (Array.isArray(raw) ? raw : [])
      .filter((r): r is AccountReceivable => Boolean(r && typeof r === 'object'))
      .map((r, idx) => ({
        ...r,
        id: String(r.id || `cxc-local-${idx}`),
        folio: String(r.folio || ''),
        clientId: String(r.clientId || ''),
        clientName: String(r.clientName || 'Cliente'),
        totalAmount: Number(r.totalAmount || 0),
        amountPaid: Number(r.amountPaid || 0),
        remainingBalance: Number(r.remainingBalance || 0),
        creditDays: Number(r.creditDays || 0),
        status: r.status || 'pendiente',
        payments: Array.isArray(r.payments) ? r.payments : [],
        active: r.active !== false
      }));
  }

  static saveAccountsReceivable(data: AccountReceivable[]) {
    this.set('accounts_receivable', data);
    this.recalculateClientDebts();
  }

  static getReceivablePayments(): ReceivablePayment[] {
    const raw = this.isSampleDataCleared()
      ? this.get<ReceivablePayment[]>('receivable_payments', [])
      : this.get<ReceivablePayment[]>('receivable_payments', INITIAL_RECEIVABLE_PAYMENTS);
    return (Array.isArray(raw) ? raw : [])
      .filter((p): p is ReceivablePayment => Boolean(p && typeof p === 'object'))
      .map((p, idx) => ({
        ...p,
        id: String(p.id || `pay-local-${idx}`),
        receivableId: String(p.receivableId || ''),
        date: String(p.date || new Date().toISOString()),
        amount: Number(p.amount || 0),
        paymentMethod: (['Efectivo', 'Transferencia SPEI', 'Tarjeta Débito/Crédito', 'Cheque', 'Otro'].includes(p.paymentMethod) ? p.paymentMethod : 'Efectivo') as ReceivablePayment['paymentMethod'],
        receivedBy: String(p.receivedBy || 'Sistema')
      }));
  }

  static saveReceivablePayments(data: ReceivablePayment[]) {
    this.set('receivable_payments', data);
  }

  // ============================================================================
  // RECURSOS HUMANOS (FASE 2)
  // ============================================================================
  static getAttendanceRecords(): AttendanceRecord[] {
    const raw = this.get<AttendanceRecord[]>('hr_attendance', []);
    return (Array.isArray(raw) ? raw : [])
      .filter((r): r is AttendanceRecord => Boolean(r && typeof r === 'object'))
      .map((r, idx) => ({
        ...r,
        id: String(r.id || `att-${idx}`),
        employeeId: String(r.employeeId || ''),
        employeeName: String(r.employeeName || 'Empleado'),
        date: String(r.date || new Date().toISOString().split('T')[0]),
        workedHours: Number(r.workedHours || 0),
        overtimeHours: Number(r.overtimeHours || 0),
        status: r.status || 'puntual'
      }));
  }

  static saveAttendanceRecords(data: AttendanceRecord[]) {
    this.set('hr_attendance', data);
  }

  static getPayrollRecords(): PayrollRecord[] {
    const raw = this.get<PayrollRecord[]>('hr_payrolls', []);
    return (Array.isArray(raw) ? raw : [])
      .filter((p): p is PayrollRecord => Boolean(p && typeof p === 'object'))
      .map((p, idx) => ({
        ...p,
        id: String(p.id || `nom-${idx}`),
        folio: String(p.folio || `NOM-${idx + 1}`),
        employeeId: String(p.employeeId || ''),
        employeeName: String(p.employeeName || 'Empleado'),
        periodType: p.periodType || 'Quincenal',
        baseSalary: Number(p.baseSalary || 0),
        overtimeHours: Number(p.overtimeHours || 0),
        overtimeAmount: Number(p.overtimeAmount || 0),
        bonuses: Number(p.bonuses || 0),
        deductions: Number(p.deductions || 0),
        netTotal: Number(p.netTotal || 0),
        status: p.status || 'borrador',
        paymentMethod: p.paymentMethod || 'Transferencia SPEI'
      }));
  }

  static savePayrollRecords(data: PayrollRecord[]) {
    this.set('hr_payrolls', data);
  }

  static getTimeOffRequests(): TimeOffRequest[] {
    const raw = this.get<TimeOffRequest[]>('hr_time_off', []);
    return (Array.isArray(raw) ? raw : [])
      .filter((t): t is TimeOffRequest => Boolean(t && typeof t === 'object'))
      .map((t, idx) => ({
        ...t,
        id: String(t.id || `tof-${idx}`),
        employeeId: String(t.employeeId || ''),
        employeeName: String(t.employeeName || 'Empleado'),
        type: t.type || 'permiso_con_goce',
        startDate: String(t.startDate || new Date().toISOString().split('T')[0]),
        endDate: String(t.endDate || new Date().toISOString().split('T')[0]),
        days: Number(t.days || 1),
        status: t.status || 'pendiente',
        reason: String(t.reason || '')
      }));
  }

  static saveTimeOffRequests(data: TimeOffRequest[]) {
    this.set('hr_time_off', data);
  }

  static getEmployeeTasks(): EmployeeTask[] {
    const raw = this.get<EmployeeTask[]>('hr_employee_tasks', []);
    return (Array.isArray(raw) ? raw : [])
      .filter((t): t is EmployeeTask => Boolean(t && typeof t === 'object'))
      .map((t, idx) => ({
        ...t,
        id: String(t.id || `tsk-${idx}`),
        employeeId: String(t.employeeId || ''),
        employeeName: String(t.employeeName || 'Empleado'),
        title: String(t.title || 'Actividad'),
        priority: t.priority || 'normal',
        status: t.status || 'pendiente'
      }));
  }

  static saveEmployeeTasks(data: EmployeeTask[]) {
    this.set('hr_employee_tasks', data);
  }

  // ============================================================================
  // FASE 3: RASTREO GPS EN RUTAS (driver_locations)
  // ============================================================================
  static getDriverLocations(): DriverLocationPing[] {
    const raw = this.get<DriverLocationPing[]>('driver_locations', []);
    return (Array.isArray(raw) ? raw : [])
      .filter((p): p is DriverLocationPing => Boolean(p && typeof p === 'object' && typeof p.lat === 'number' && typeof p.lng === 'number'))
      .map((p, idx) => ({
        ...p,
        id: String(p.id || `gps-${idx}`),
        driverName: String(p.driverName || 'Chofer'),
        lat: Number(p.lat),
        lng: Number(p.lng),
        speedKmh: p.speedKmh !== undefined && p.speedKmh !== null ? Number(p.speedKmh) : undefined,
        heading: p.heading !== undefined && p.heading !== null ? Number(p.heading) : undefined,
        accuracyM: p.accuracyM !== undefined && p.accuracyM !== null ? Number(p.accuracyM) : undefined,
        isTrackingActive: Boolean(p.isTrackingActive),
        recordedAt: String(p.recordedAt || new Date().toISOString())
      }));
  }

  static saveDriverLocations(data: DriverLocationPing[]) {
    // Keep latest 500 pings to avoid localStorage quota bloat
    const trimmed = Array.isArray(data) ? data.slice(0, 500) : [];
    this.set('driver_locations', trimmed);
  }

  static appendDriverLocation(ping: DriverLocationPing): DriverLocationPing[] {
    const existing = this.getDriverLocations();
    const next = [ping, ...existing.filter(p => p.id !== ping.id)].slice(0, 500);
    this.saveDriverLocations(next);
    return next;
  }

  static clearAllSampleData(keepAdmin = true): void {
    try {
      localStorage.setItem('mp_sample_data_cleared', 'true');
      this.saveRawMaterials([]);
      this.saveFormulas([]);
      this.saveProductionOrders([]);
      this.saveClients([]);
      this.saveSales([]);
      this.saveDeliveryRoutes([]);
      this.saveStockMovements([]);
      this.savePurchaseOrders([]);
      this.saveTransferSheets([]);
      this.saveSaleNotes([]);
      this.saveSuppliers([]);
      this.saveAccountsReceivable([]);
      this.saveReceivablePayments([]);
      this.saveAuditLogs([]);

      if (keepAdmin) {
        const users = this.getUsers();
        const admins = users.filter(u => u.role === 'admin');
        this.saveUsers(admins.length > 0 ? admins : [INITIAL_USERS[0]]);
      } else {
        this.saveUsers([INITIAL_USERS[0]]);
      }
    } catch (e) {
      console.error('Error clearing sample data:', e);
    }
  }

  static restoreSampleData(): void {
    try {
      localStorage.removeItem('mp_sample_data_cleared');
      this.saveUsers(INITIAL_USERS);
      this.saveRawMaterials(INITIAL_RAW_MATERIALS);
      this.saveFormulas(INITIAL_FORMULAS);
      this.saveProductionOrders(INITIAL_PRODUCTION_ORDERS);
      this.saveClients(INITIAL_CLIENTS);
      this.saveSales(INITIAL_SALES);
      this.saveDeliveryRoutes(INITIAL_DELIVERY_ROUTES);
      this.saveStockMovements(INITIAL_STOCK_MOVEMENTS);
      this.savePurchaseOrders(INITIAL_PURCHASE_ORDERS);
      this.saveTransferSheets(INITIAL_TRANSFER_SHEETS);
      this.saveSaleNotes(INITIAL_SALE_NOTES);
      this.saveSuppliers(INITIAL_SUPPLIERS);
      this.saveAccountsReceivable(INITIAL_ACCOUNTS_RECEIVABLE);
      this.saveReceivablePayments(INITIAL_RECEIVABLE_PAYMENTS);
      this.saveAuditLogs(INITIAL_AUDIT_LOGS);
      this.saveSystemConfig(INITIAL_SYSTEM_CONFIG);
    } catch (e) {
      console.error('Error restoring sample data:', e);
    }
  }

  static recalculateClientDebts() {
    try {
      const receivables = this.get<AccountReceivable[]>('accounts_receivable', INITIAL_ACCOUNTS_RECEIVABLE);
      const clients = this.getClients();
      
      const debtByClient = new Map<string, number>();
      receivables.forEach(r => {
        if (r.active !== false && r.status !== 'liquidado' && r.status !== 'cancelado') {
          const current = debtByClient.get(r.clientId) || 0;
          debtByClient.set(r.clientId, current + (r.remainingBalance || 0));
        }
      });

      let changed = false;
      const updatedClients = clients.map(c => {
        const calculated = debtByClient.get(c.id) ?? c.currentDebt;
        if (c.currentDebt !== calculated) {
          changed = true;
          return { ...c, currentDebt: calculated };
        }
        return c;
      });

      if (changed) {
        this.set('clients', updatedClients);
      }
    } catch (e) {
      console.warn('Error recalculating client debts:', e);
    }
  }


  static addAuditLog(user: string, action: string, module: string, details: string) {
    const logs = this.getAuditLogs();
    const newLog: AuditLog = {
      id: `aud-${Date.now()}`,
      user,
      action,
      module,
      timestamp: new Date().toISOString(),
      details
    };
    this.saveAuditLogs([newLog, ...logs]);
  }

  static addStockMovement(
    materialId: string, 
    _materialName: string, 
    type: 'in' | 'out' | 'adjustment' | 'entrada_compra' | 'salida_produccion' | 'salida_venta' | 'merma' | 'ajuste', 
    quantity: number, 
    _unit: string, 
    notes: string,
    user: string = 'Admin',
    lote?: string
  ) {
    const current = this.getStockMovements();
    let moveType: StockMovement['type'] = 'ajuste';
    if (type === 'in' || type === 'entrada_compra') moveType = 'entrada_compra';
    else if (type === 'salida_produccion') moveType = 'salida_produccion';
    else if (type === 'salida_venta' || type === 'out') moveType = 'salida_venta';
    else if (type === 'merma') moveType = 'merma';
    else moveType = 'ajuste';

    const newMov: StockMovement = {
      id: `mov-${Date.now()}`,
      materialId,
      type: moveType,
      quantity,
      date: new Date().toISOString(),
      lote,
      user,
      notes
    };
    this.saveStockMovements([newMov, ...current]);
  }
}
