import React, { useState, useEffect, Suspense, lazy } from 'react';
import { 
  Shield, Beaker, Package, ShoppingCart, Truck, RefreshCw, Home, LogOut,
  BarChart3, DollarSign, Settings, Activity, Layers, Users, FileCheck, MapPin,
  FileText, Receipt, Database, ChevronRight, Lock, User as UserIcon, Edit3, Landmark, Trash2,
  Clock, CalendarDays, ClipboardList, Radio, Route, ShieldCheck
} from 'lucide-react';
import { MockDatabase, INITIAL_USERS } from './data';
import { User, RoleType } from './types';
import { fetchUsersFromSupabase, hydrateAllFromSupabase } from './services/supabaseService';
import {
  extractRolesFromUserRecord,
  getUserAccessibleRoles,
  getUserExplicitRoles,
  isUserAdmin,
  stripRoleTokens,
  userCanAccessRole
} from './utils/roleUtils';

import { RoleAuthModal } from './components/RoleAuthModal';
import { SupabaseSmartButton } from './components/SupabaseSmartButton';
import { SaveTelemetryToast } from './components/SaveTelemetryToast';
import { UserProfileModal } from './components/UserProfileModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { recordSaveTelemetry } from './services/supabaseTelemetry';
import { SUPABASE_PROJECT_INFO } from './lib/supabase';

const AdminRole = lazy(() => import('./components/AdminRole'));
const ProductionRole = lazy(() => import('./components/ProductionRole'));
const WarehouseRole = lazy(() => import('./components/WarehouseRole'));
const SalesRole = lazy(() => import('./components/SalesRole'));
const DeliveryRole = lazy(() => import('./components/DeliveryRole'));
const HrRole = lazy(() => import('./components/HrRole'));
const TrackingRole = lazy(() => import('./components/TrackingRole'));
const SupabaseModal = lazy(() => import('./components/SupabaseModal').then(m => ({ default: m.SupabaseModal })));

const resolveDirectRoleFromPathname = (pathname: string): { role: RoleType; defaultTab: string } | null => {
  const cleanPath = String(pathname || '')
    .toLowerCase()
    .replace(/^\/+|\/+$/g, '');
  if (cleanPath === 'pos' || cleanPath === 'ventas' || cleanPath === 'caja') {
    return { role: 'sales', defaultTab: 'pos' };
  }
  return null;
};

export default function App() {
  const initialDirectRoute = typeof window !== 'undefined'
    ? resolveDirectRoleFromPathname(window.location.pathname)
    : null;

  // Authentication & Active States
  const [standaloneDirectRole, setStandaloneDirectRole] = useState<RoleType | null>(initialDirectRoute?.role || null);
  const [activeRole, setActiveRole] = useState<RoleType | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [activeRoleTab, setActiveRoleTab] = useState<string>(initialDirectRoute?.defaultTab || 'analytics');
  const [showSupabaseModal, setShowSupabaseModal] = useState(false);
  const [modalInitialTab, setModalInitialTab] = useState<'status' | 'sync' | 'history' | 'sql' | 'tables' | 'clean'>('status');
  const [showProfileModal, setShowProfileModal] = useState(false);

  // Modal for role-based authentication and registration (only used from main 7-role home)
  const [authModalRole, setAuthModalRole] = useState<RoleType | null>(null);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  // Sync browser back/forward navigation with /pos direct link
  useEffect(() => {
    const handlePopState = () => {
      const directRoute = resolveDirectRoleFromPathname(window.location.pathname);
      if (directRoute) {
        setStandaloneDirectRole(directRoute.role);
        if (currentUser && userCanAccessRole(currentUser, directRoute.role)) {
          setActiveRole(directRoute.role);
          setActiveRoleTab(directRoute.defaultTab);
          setAuthModalRole(null);
        } else {
          setActiveRole(null);
          setAuthModalRole(null);
        }
      } else {
        setStandaloneDirectRole(null);
        if (!currentUser) {
          setAuthModalRole(null);
        }
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [currentUser]);

  // Keep page title aligned with direct /pos route
  useEffect(() => {
    if (activeRole === 'sales' || authModalRole === 'sales' || standaloneDirectRole === 'sales') {
      document.title = 'Miauloo • Punto de Venta (POS)';
    } else {
      document.title = 'Miauloo';
    }
  }, [activeRole, authModalRole, standaloneDirectRole]);

  // Listen for Google Maps Platform demo-key quota exceeded events
  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  // Background sync: synchronize users from Supabase Cloud on initial app load
  useEffect(() => {
    async function initSyncUsers() {
      try {
        const localUsers = MockDatabase.getUsers() || INITIAL_USERS;
        const res = await fetchUsersFromSupabase();
        if (res.success && res.data && res.data.length > 0) {
          const authoritativeUsers: User[] = res.data.map((ru: any) => {
            const key = String(ru.username || ru.name || 'usuario').toLowerCase().trim();
            const assignedRoles = extractRolesFromUserRecord({
              role: ru.role || 'sales',
              roles: ru.roles,
              permissions: ru.permissions
            });
            const cleanPerms = stripRoleTokens(ru.permissions);
            return {
              ...ru,
              id: ru.id || `u-${Date.now()}`,
              name: ru.name || 'Usuario',
              username: ru.username || key,
              email: ru.email || (key.includes('@') ? key : `${key}@miauloo.com`),
              role: (assignedRoles[0] || ru.role || 'sales') as RoleType,
              roles: assignedRoles,
              pin: String(ru.pin || '1234'),
              active: ru.active !== undefined ? Boolean(ru.active) : true,
              permissions: cleanPerms.length > 0 ? cleanPerms : ['dashboard']
            };
          });
          MockDatabase.saveUsers(authoritativeUsers);
        } else if (localUsers.length === 0) {
          MockDatabase.saveUsers(INITIAL_USERS);
        }
      } catch (e) {
        console.warn('Initial cloud users sync error:', e);
      }
    }
    initSyncUsers();
    hydrateAllFromSupabase().catch((e) => console.warn('Initial ERP hydration warning:', e));
  }, []);

  const openSupabaseWithTab = (tab: 'status' | 'sync' | 'history' | 'sql' | 'tables' | 'clean' = 'status') => {
    setModalInitialTab(tab);
    setShowSupabaseModal(true);
  };

  // List of roles with their clean color configuration
  const rolesList = [
    { 
      type: 'admin' as RoleType, 
      title: 'Administrador', 
      shortLabel: 'Admin',
      icon: Shield, 
      colorClass: 'bg-amber-500 text-white shadow-amber-100 border-amber-300',
      activeColor: 'bg-amber-500 text-white border-amber-600',
      inactiveColor: 'text-amber-700 hover:bg-amber-50',
      bgLight: 'bg-amber-50/50'
    },
    { 
      type: 'production' as RoleType, 
      title: 'Producción', 
      shortLabel: 'Prod',
      icon: Beaker, 
      colorClass: 'bg-cyan-500 text-white shadow-cyan-100 border-cyan-300',
      activeColor: 'bg-cyan-500 text-white border-cyan-600',
      inactiveColor: 'text-cyan-700 hover:bg-cyan-50',
      bgLight: 'bg-cyan-50/50'
    },
    { 
      type: 'warehouse' as RoleType, 
      title: 'Almacén', 
      shortLabel: 'Almacén',
      icon: Package, 
      colorClass: 'bg-orange-500 text-white shadow-orange-100 border-orange-300',
      activeColor: 'bg-orange-500 text-white border-orange-600',
      inactiveColor: 'text-orange-700 hover:bg-orange-50',
      bgLight: 'bg-orange-50/50'
    },
    { 
      type: 'sales' as RoleType, 
      title: 'Ventas', 
      shortLabel: 'Ventas',
      icon: ShoppingCart, 
      colorClass: 'bg-purple-500 text-white shadow-purple-100 border-purple-300',
      activeColor: 'bg-purple-500 text-white border-purple-600',
      inactiveColor: 'text-purple-700 hover:bg-purple-50',
      bgLight: 'bg-purple-50/50'
    },
    { 
      type: 'delivery' as RoleType, 
      title: 'Entregas', 
      shortLabel: 'Rutas',
      icon: Truck, 
      colorClass: 'bg-blue-500 text-white shadow-blue-100 border-blue-300',
      activeColor: 'bg-blue-500 text-white border-blue-600',
      inactiveColor: 'text-blue-700 hover:bg-blue-50',
      bgLight: 'bg-blue-50/50'
    },
    { 
      type: 'hr' as RoleType, 
      title: 'Recursos Humanos', 
      shortLabel: 'RH',
      icon: Users, 
      colorClass: 'bg-teal-600 text-white shadow-teal-100 border-teal-300',
      activeColor: 'bg-teal-600 text-white border-teal-700',
      inactiveColor: 'text-teal-700 hover:bg-teal-50',
      bgLight: 'bg-teal-50/50'
    },
    { 
      type: 'tracking' as RoleType, 
      title: 'Rastreo', 
      shortLabel: 'Rastreo',
      icon: Radio, 
      colorClass: 'bg-emerald-600 text-white shadow-emerald-100 border-emerald-300',
      activeColor: 'bg-emerald-600 text-white border-emerald-700',
      inactiveColor: 'text-emerald-700 hover:bg-emerald-50',
      bgLight: 'bg-emerald-50/50'
    }
  ];

  // Map of tabs for each active role
  const tabsByRole: Record<RoleType, Array<{ id: string; label: string; shortLabel: string; icon: React.ComponentType<any> }>> = {
    admin: [
      { id: 'analytics', label: 'Dashboard', shortLabel: 'Dashboard', icon: BarChart3 },
      { id: 'finances', label: 'Finanzas y Crédito', shortLabel: 'Finanzas', icon: DollarSign },
      { id: 'cobranza', label: 'Cuentas por Cobrar', shortLabel: 'Cobranza', icon: Landmark },
      { id: 'sales_orders', label: 'Ventas y Pedidos', shortLabel: 'Ventas', icon: ShoppingCart },
      { id: 'clients', label: 'Clientes y Prospectos', shortLabel: 'Clientes', icon: Users },
      { id: 'notas', label: 'Notas de Venta', shortLabel: 'Notas', icon: Receipt },
      { id: 'traslado', label: 'Hojas de Traslado', shortLabel: 'Traslado', icon: FileText },
      { id: 'routes', label: 'Rutas de Entrega', shortLabel: 'Rutas', icon: MapPin },
      { id: 'tracking', label: 'Rastreo GPS Flotilla', shortLabel: 'Rastreo', icon: Radio },
      { id: 'production', label: 'Producción y Fórmulas', shortLabel: 'Producción', icon: Layers },
      { id: 'suppliers', label: 'Proveedores', shortLabel: 'Proveedores', icon: Truck },
      { id: 'raw_materials', label: 'Inventario Primas', shortLabel: 'Mat. Primas', icon: Package },
      { id: 'employees', label: 'Recursos Humanos (RH)', shortLabel: 'RH', icon: Shield },
      { id: 'config', label: 'Configuración', shortLabel: 'Ajustes', icon: Settings },
    ],
    production: [
      { id: 'orders', label: 'Órdenes de Prod.', shortLabel: 'Órdenes', icon: Activity },
      { id: 'formulas', label: 'Catálogo de Recetas', shortLabel: 'Recetas', icon: Layers },
      { id: 'mrp', label: 'Explosión de Insumos (MRP)', shortLabel: 'MRP', icon: Activity },
    ],
    warehouse: [
      { id: 'inventory', label: 'Inventario Insumos', shortLabel: 'Stock', icon: Package },
      { id: 'traceability', label: 'Kárdex / Historial', shortLabel: 'Kárdex', icon: RefreshCw },
      { id: 'purchasing', label: 'Órdenes de Compra', shortLabel: 'Compras', icon: ShoppingCart },
      { id: 'suppliers', label: 'Proveedores', shortLabel: 'Proveedores', icon: Truck },
    ],
    sales: [
      { id: 'pos', label: 'Punto de Venta / Pedidos', shortLabel: 'Caja', icon: ShoppingCart },
      { id: 'crm', label: 'Clientes y Prospectos', shortLabel: 'Clientes', icon: Users },
      { id: 'cobranza', label: 'Cuentas por Cobrar', shortLabel: 'Cobranza', icon: Landmark },
      { id: 'traslado', label: 'Traslado de Productos', shortLabel: 'Traslado', icon: FileText },
      { id: 'notas', label: 'Notas de Venta', shortLabel: 'Notas', icon: Receipt },
    ],
    delivery: [
      { id: 'routes', label: 'Rutas de Entrega', shortLabel: 'Rutas', icon: MapPin },
    ],
    hr: [
      { id: 'expedientes', label: 'Expedientes y Bajas', shortLabel: 'Personal', icon: Users },
      { id: 'asistencia', label: 'Asistencia y Hrs Extras', shortLabel: 'Asistencia', icon: Clock },
      { id: 'nominas', label: 'Nóminas y Bonos', shortLabel: 'Nóminas', icon: DollarSign },
      { id: 'permisos', label: 'Permisos y Vacaciones', shortLabel: 'Vacaciones', icon: CalendarDays },
      { id: 'actividades', label: 'Actividades', shortLabel: 'Tareas', icon: ClipboardList },
    ],
    tracking: [
      { id: 'live_map', label: 'Mapa en Vivo', shortLabel: 'Mapa', icon: Radio },
      { id: 'history', label: 'Recorridos GPS', shortLabel: 'Recorridos', icon: Route },
      { id: 'deliveries', label: 'Rutas y Geo-sellos', shortLabel: 'Geo-sellos', icon: ShieldCheck },
    ],
  };

  const syncBrowserPath = (targetPath: string) => {
    try {
      if (typeof window !== 'undefined' && window.location.pathname !== targetPath) {
        window.history.replaceState(null, '', targetPath);
      }
    } catch {
      // Ignore history restrictions in embedded preview contexts
    }
  };

  // Handler when clicking a role card on the home screen or switching roles inside dashboard
  const handleRoleCardClick = (roleType: RoleType) => {
    // If current user is authorized for this role (Admin or multi-role employee), switch directly
    if (currentUser && userCanAccessRole(currentUser, roleType)) {
      setActiveRole(roleType);
      if (roleType === 'admin') setActiveRoleTab('analytics');
      else if (roleType === 'production') setActiveRoleTab('orders');
      else if (roleType === 'warehouse') setActiveRoleTab('inventory');
      else if (roleType === 'sales') setActiveRoleTab('pos');
      else if (roleType === 'delivery') setActiveRoleTab('routes');
      else if (roleType === 'hr') setActiveRoleTab('expedientes');
      else if (roleType === 'tracking') setActiveRoleTab('live_map');

      if (standaloneDirectRole && roleType !== standaloneDirectRole) {
        setStandaloneDirectRole(null);
        syncBrowserPath('/');
      }
      return;
    }

    // Otherwise open the dedicated login / register form for this role
    setAuthModalRole(roleType);
  };

  // Handler when user successfully logs in or registers via RoleAuthModal
  const handleAuthSuccess = (authenticatedUser: User, resolvedRole?: RoleType) => {
    const requestedRole = resolvedRole || authModalRole || standaloneDirectRole || authenticatedUser.role;
    const selectedRole: RoleType = userCanAccessRole(authenticatedUser, requestedRole)
      ? requestedRole
      : (getUserExplicitRoles(authenticatedUser)[0] || authenticatedUser.role);

    setCurrentUser(authenticatedUser);
    setActiveRole(selectedRole);
    setAuthModalRole(null);

    // Set default tab for selected role
    if (selectedRole === 'admin') setActiveRoleTab('analytics');
    else if (selectedRole === 'production') setActiveRoleTab('orders');
    else if (selectedRole === 'warehouse') setActiveRoleTab('inventory');
    else if (selectedRole === 'sales') setActiveRoleTab('pos');
    else if (selectedRole === 'delivery') setActiveRoleTab('routes');
    else if (selectedRole === 'hr') setActiveRoleTab('expedientes');
    else if (selectedRole === 'tracking') setActiveRoleTab('live_map');

    if (standaloneDirectRole && selectedRole !== standaloneDirectRole) {
      setStandaloneDirectRole(null);
      syncBrowserPath('/');
    }
  };

  const handleLogout = () => {
    setActiveRole(null);
    setCurrentUser(null);
    setAuthModalRole(null);
    if (!standaloneDirectRole) {
      syncBrowserPath('/');
    }
  };

  const resetAllDatabaseDemo = () => {
    if (window.confirm("¿Seguro que deseas restablecer el inventario, ventas y rutas de entrega al estado demo original?")) {
      MockDatabase.reset();
      window.location.reload();
    }
  };

  // Helper to render active role component
  const renderActiveDashboard = () => {
    if (!activeRole || !currentUser) return null;
    switch (activeRole) {
      case 'admin':
        return <AdminRole onBack={handleLogout} currentUser={currentUser} activeTab={activeRoleTab as any} setActiveTab={setActiveRoleTab as any} onNavigateToRole={handleRoleCardClick} />;
      case 'production':
        return <ProductionRole onBack={handleLogout} currentUser={currentUser} activeTab={activeRoleTab as any} setActiveTab={setActiveRoleTab as any} />;
      case 'warehouse':
        return <WarehouseRole onBack={handleLogout} currentUser={currentUser} activeTab={activeRoleTab as any} setActiveTab={setActiveRoleTab as any} />;
      case 'sales':
        return <SalesRole onBack={handleLogout} currentUser={currentUser} activeTab={activeRoleTab as any} setActiveTab={setActiveRoleTab as any} />;
      case 'delivery':
        return <DeliveryRole onBack={handleLogout} currentUser={currentUser} />;
      case 'hr':
        return <HrRole onBack={handleLogout} currentUser={currentUser} activeTab={activeRoleTab as any} setActiveTab={setActiveRoleTab as any} />;
      case 'tracking':
        return <TrackingRole onBack={handleLogout} currentUser={currentUser} externalActiveTab={activeRoleTab as any} onTabChange={setActiveRoleTab as any} />;
      default:
        return null;
    }
  };

  // MIAULOO BRAND CONSTANTS
  const MIAULOO_LOGO = 'https://mwtzisudncwrlsizmgap.supabase.co/storage/v1/object/public/logo/miauloo.png';

  // STANDALONE DIRECT LINK LOGIN (e.g. /pos -> shows ONLY the POS login form, never the 7-role home)
  if (!activeRole && standaloneDirectRole) {
    return (
      <RoleAuthModal
        isOpen={true}
        role={standaloneDirectRole}
        standalone={true}
        onClose={() => {}}
        onSuccess={handleAuthSuccess}
      />
    );
  }

  // HOME SCREEN (No descriptions, unencapsulated logo, title and the 5 role buttons)
  if (!activeRole) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] text-slate-800 flex flex-col justify-between p-6 md:p-12 font-sans relative" id="homepage_root">
        {/* Background decorative touch */}
        <div className="absolute top-0 right-0 w-80 h-80 bg-slate-100 rounded-full blur-[100px] pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-80 h-80 bg-indigo-50/50 rounded-full blur-[100px] pointer-events-none" />

        {/* Corporate Header */}
        <header className="max-w-4xl mx-auto w-full text-center py-6 sm:py-8 shrink-0 relative z-10 flex flex-col items-center">
          {/* Unencapsulated Miauloo Logo */}
          <div className="flex justify-center items-center mb-3">
            <img 
              src={MIAULOO_LOGO} 
              alt="Miauloo" 
              className="h-20 sm:h-24 md:h-28 w-auto object-contain max-w-[320px] transition-transform hover:scale-105 duration-300"
              referrerPolicy="no-referrer"
            />
          </div>

          <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight text-[#032B4E] font-display">
            Miauloo
          </h1>
          <p className="text-base md:text-lg font-semibold text-slate-600 mt-2 tracking-wide">
            Soluciones integrales de abasto
          </p>
        </header>

        {/* 7 Roles Selection - Strict Visuals (No descriptions, just icon and title) */}
        <main className="max-w-6xl mx-auto w-full flex-1 flex flex-col justify-center items-center relative z-10 my-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-4 w-full justify-center">
            {rolesList.map((role) => {
              const IconComponent = role.icon;
              return (
                <button
                  key={role.type}
                  onClick={() => handleRoleCardClick(role.type)}
                  className={`p-6 bg-white rounded-2xl border border-slate-200/80 hover:border-slate-300 hover:-translate-y-1 transition-all duration-350 cursor-pointer flex flex-col items-center justify-center text-center space-y-4 shadow-sm hover:shadow-md group`}
                  id={`btn_role_select_${role.type}`}
                >
                  {/* Icon Wrapper */}
                  <div className={`p-4 rounded-xl shadow-sm transition-transform group-hover:scale-110 ${role.colorClass}`}>
                    <IconComponent className="w-6 h-6" />
                  </div>

                  {/* Role Title ONLY - Strict compliance */}
                  <h3 className="text-xs font-bold tracking-tight text-slate-700 group-hover:text-slate-900 transition-colors uppercase">
                    {role.title}
                  </h3>
                </button>
              );
            })}
          </div>
        </main>

        {/* Footer controls */}
        <footer className="max-w-5xl mx-auto w-full text-center py-6 text-xs text-slate-400 border-t border-slate-200/60 flex flex-col sm:flex-row justify-between items-center gap-4 shrink-0 relative z-10">
          <p>© 2026 Miauloo. Soluciones integrales de abasto. Todos los derechos reservados.</p>
          <div className="flex items-center gap-2">
            <button 
              onClick={() => openSupabaseWithTab('clean')}
              className="text-rose-700 hover:text-rose-800 bg-rose-50 hover:bg-rose-100 border border-rose-300 px-3 py-1.5 rounded-lg shadow-xs hover:shadow-sm font-bold flex items-center gap-1.5 transition-all cursor-pointer"
              title="Borrar productos, ventas y clientes de prueba"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-500" /> Borrar Datos de Muestra
            </button>
            <button 
              onClick={() => openSupabaseWithTab('history')}
              className="text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 px-3 py-1.5 rounded-lg shadow-xs hover:shadow-sm font-bold flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" /> Historial de Confirmaciones
            </button>
            <button 
              onClick={resetAllDatabaseDemo}
              className="text-slate-500 hover:text-indigo-600 transition-colors flex items-center gap-2 bg-white border border-slate-200 px-3 py-1.5 rounded-lg shadow-xs hover:shadow-sm cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Restablecer Demo
            </button>
          </div>
        </footer>

        {/* Modal de Acceso y Registro específico por Rol */}
        {authModalRole && (
          <RoleAuthModal
            isOpen={true}
            role={authModalRole}
            onClose={() => {
              setAuthModalRole(null);
              syncBrowserPath('/');
            }}
            onSuccess={handleAuthSuccess}
          />
        )}

        {/* Save Telemetry Toast */}
        <SaveTelemetryToast 
          onOpenConfirmationsHistory={() => openSupabaseWithTab('history')} 
          onOpenSqlTab={() => openSupabaseWithTab('sql')}
        />

        {/* Supabase Management Modal */}
        {showSupabaseModal && (
          <Suspense fallback={null}>
            <SupabaseModal 
              isOpen={showSupabaseModal} 
              onClose={() => setShowSupabaseModal(false)} 
              initialTab={modalInitialTab}
            />
          </Suspense>
        )}
      </div>
    );
  }

  // ACTIVE ROLE LAYOUT: Left sidebar on Desktop, Bottom bar on Mobile/Tablet
  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-800 flex flex-col lg:flex-row font-sans" id="app_main_layout">
      
      {/* 1. MOBILE/TABLET HEADER (lg:hidden) - Pantone #032B4E with unencapsulated logo, title & subtitle */}
      <header className="lg:hidden bg-[#032B4E] text-white border-b border-[#043b6b] sticky top-0 z-40 shrink-0 shadow-md">
        <div className="flex items-center justify-between px-3 py-2">
          <div className="flex items-center gap-2.5 min-w-0 pr-2">
            <img 
              src={MIAULOO_LOGO} 
              alt="Miauloo" 
              className="h-9 sm:h-10 w-auto object-contain shrink-0" 
              referrerPolicy="no-referrer"
            />
            <div className="min-w-0">
              <span className="font-extrabold text-sm sm:text-base tracking-tight text-white font-display leading-tight block">
                Miauloo
              </span>
              <span className="text-[9px] sm:text-[10px] text-sky-200 font-medium leading-none block truncate max-w-[150px] sm:max-w-[220px]">
                Soluciones integrales de abasto
              </span>
            </div>
          </div>
          
          {/* Supabase & Cerrar Sesión Button (Mobile & Tablet) */}
          <div className="flex items-center gap-2 shrink-0">
            {currentUser && (
              <button
                onClick={() => setShowProfileModal(true)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-semibold transition-all border border-white/20"
                title="Mi Perfil"
              >
                {currentUser.avatarUrl ? (
                  <img src={currentUser.avatarUrl} alt={currentUser.name} className="w-5 h-5 rounded-full object-cover" referrerPolicy="no-referrer" />
                ) : (
                  <UserIcon className="w-4 h-4 text-amber-300" />
                )}
                <span className="hidden sm:inline">Mi Perfil</span>
              </button>
            )}

            {isUserAdmin(currentUser) && (
              <SupabaseSmartButton 
                onClick={() => openSupabaseWithTab('status')}
                variant="compact"
              />
            )}
            <button 
              onClick={handleLogout}
              className="flex items-center gap-1.5 px-2.5 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold transition-all shadow-xs border border-rose-500/50 cursor-pointer"
              title="Cerrar Sesión"
              id="btn_mobile_tablet_logout"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Cerrar Sesión</span>
              <span className="sm:hidden">Salir</span>
            </button>
          </div>
        </div>

        {/* Mobile/Tablet Multi-Role Switcher Strip (visible when user has 2+ assigned roles) */}
        {(() => {
          const accessible = getUserAccessibleRoles(currentUser);
          if (accessible.length <= 1) return null;
          return (
            <div className="px-3 pb-2 pt-1 border-t border-white/10 flex items-center gap-1.5 overflow-x-auto">
              <span className="text-[9px] font-bold uppercase tracking-wider text-sky-200 shrink-0 mr-1">
                Cambiar Rol:
              </span>
              {rolesList
                .filter((r) => accessible.includes(r.type))
                .map((r) => {
                  const RoleIcon = r.icon;
                  const isCurrent = activeRole === r.type;
                  return (
                    <button
                      key={r.type}
                      onClick={() => handleRoleCardClick(r.type)}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 transition-all cursor-pointer border ${
                        isCurrent
                          ? 'bg-amber-400 text-[#032B4E] border-amber-300 shadow-xs'
                          : 'bg-white/10 text-white/90 hover:bg-white/20 border-white/15'
                      }`}
                    >
                      <RoleIcon className="w-3 h-3 shrink-0" />
                      <span>{r.shortLabel}</span>
                    </button>
                  );
                })}
            </div>
          );
        })()}
      </header>

      {/* 2. FULLSCREEN LEFT SIDEBAR (lg:flex) */}
      <aside className="hidden lg:flex flex-col w-64 bg-white border-r border-slate-200 h-screen max-h-screen sticky top-0 shrink-0 overflow-hidden">
        
        {/* Brand header pinned at top with Pantone #032B4E */}
        <div className="bg-[#032B4E] text-white p-4 border-b border-[#043b6b] flex items-center gap-3 shrink-0">
          <img 
            src={MIAULOO_LOGO} 
            alt="Miauloo" 
            className="h-10 w-auto object-contain shrink-0"
            referrerPolicy="no-referrer"
          />
          <div className="min-w-0">
            <h2 className="font-extrabold text-white text-base tracking-tight font-display leading-tight">
              Miauloo
            </h2>
            <p className="text-[10px] text-sky-200 font-medium leading-tight truncate">
              Soluciones integrales de abasto
            </p>
          </div>
        </div>

        {/* Scrollable navigation area: modules + role switcher */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain [scrollbar-width:thin] [scrollbar-color:#cbd5e1_transparent]">
          {/* Sub-modules for the Active Role */}
          <div className="p-4 flex flex-col gap-1">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-2 mb-2">
              Módulos {activeRole ? `- ${rolesList.find(r => r.type === activeRole)?.title}` : ''}
            </span>

            {(activeRole ? tabsByRole[activeRole] : []).map((tab) => {
              const IconComponent = tab.icon;
              const isActive = activeRoleTab === tab.id;
              const activeRoleColor = rolesList.find(r => r.type === activeRole);
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveRoleTab(tab.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold uppercase tracking-wider text-left transition-all cursor-pointer ${
                    isActive 
                      ? 'bg-[#032B4E] text-white shadow-xs' 
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                  id={`tab_nav_sidebar_${tab.id}`}
                >
                  <div className={`p-1.5 rounded-lg shrink-0 ${
                    isActive ? 'bg-sky-950 text-white' : (activeRoleColor?.bgLight || 'bg-slate-50') + ' ' + (activeRoleColor?.inactiveColor.split(' ')[0] || 'text-slate-500')
                  }`}>
                    <IconComponent className="w-4 h-4" />
                  </div>
                  <span className="leading-snug">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* CAMBIO DE ROL EN DASHBOARD: Admin ve todos; empleados multi-rol ven únicamente sus roles asignados */}
          {(() => {
            const accessibleRoles = getUserAccessibleRoles(currentUser);
            const userIsAdmin = isUserAdmin(currentUser);
            const allowedRoleItems = rolesList.filter((r) => accessibleRoles.includes(r.type));

            if (allowedRoleItems.length > 1) {
              return (
                <div className="px-4 py-3 border-t border-slate-100 flex flex-col gap-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[10px] font-bold text-[#032B4E] uppercase tracking-wider">
                      {userIsAdmin ? 'Navegación Admin' : 'Mis Roles Asignados'}
                    </span>
                    <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                      userIsAdmin ? 'bg-amber-100 text-amber-800' : 'bg-sky-100 text-sky-800'
                    }`}>
                      {userIsAdmin ? 'Todos los Roles' : `${allowedRoleItems.length} Roles`}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {allowedRoleItems.map((r) => {
                      const RoleIcon = r.icon;
                      const isCurrent = activeRole === r.type;
                      return (
                        <button
                          key={r.type}
                          onClick={() => handleRoleCardClick(r.type)}
                          className={`flex items-center gap-1.5 p-2 rounded-lg text-[11px] font-semibold transition-all cursor-pointer border ${
                            isCurrent
                              ? 'bg-[#032B4E] text-white border-[#032B4E] shadow-xs'
                              : 'bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-900 border-slate-200'
                          }`}
                          title={`Cambiar a ${r.title}`}
                        >
                          <RoleIcon className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{r.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            }

            if (currentUser) {
              return (
                <div className="mx-4 my-2 p-2.5 bg-slate-50 rounded-xl border border-slate-200 flex items-center gap-2 text-slate-500 text-[11px]">
                  <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>Rol asignado: <strong className="text-slate-700 uppercase">{currentUser.role}</strong></span>
                </div>
              );
            }

            return null;
          })()}
        </div>

        {/* Bottom profile, Supabase DB & home button pinned at bottom */}
        <div className="p-3.5 border-t border-slate-100 bg-slate-50/50 space-y-2 shrink-0">
          {/* Supabase Smart Card Button - SÓLO VISIBLE EN ROL ADMIN */}
          {isUserAdmin(currentUser) && (
            <SupabaseSmartButton 
              onClick={() => openSupabaseWithTab('status')}
              variant="card"
            />
          )}

          {/* Tarjeta de Perfil de Usuario con foto y botón para editar */}
          {currentUser && (
            <div 
              onClick={() => setShowProfileModal(true)}
              className="p-2.5 bg-white hover:bg-sky-50/60 rounded-xl border border-slate-200 hover:border-sky-300 transition-all cursor-pointer shadow-xs group"
              title="Haz clic para ver o editar tu perfil"
            >
              <div className="flex items-center gap-2.5">
                <div className="relative shrink-0">
                  {currentUser.avatarUrl ? (
                    <img 
                      src={currentUser.avatarUrl} 
                      alt={currentUser.name} 
                      className="w-8 h-8 rounded-full object-cover border border-slate-200"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-[#032B4E] text-white font-bold text-xs flex items-center justify-center">
                      {(currentUser.name || 'U').charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 truncate block group-hover:text-[#032B4E]">
                      {currentUser.name || 'Usuario'}
                    </span>
                    <Edit3 className="w-3 h-3 text-slate-400 group-hover:text-[#032B4E] shrink-0 ml-1" />
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className="text-[9px] bg-slate-100 text-slate-600 px-1.5 py-0.2 rounded font-bold uppercase">
                      {getUserExplicitRoles(currentUser).length > 1
                        ? `${getUserExplicitRoles(currentUser).length} roles`
                        : currentUser.role}
                    </span>
                    {currentUser.phone && (
                      <span className="text-[9px] text-slate-400 truncate">
                        {currentUser.phone}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
          
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-white hover:bg-slate-100 border border-slate-200 hover:border-slate-300 text-slate-600 hover:text-slate-900 text-xs font-semibold rounded-xl transition-all cursor-pointer shadow-xs"
          >
            <LogOut className="w-4 h-4" />
            <span>{standaloneDirectRole ? 'Cerrar Sesión' : 'Volver al Inicio'}</span>
          </button>
        </div>

      </aside>

      {/* 3. MAIN DASHBOARD CONTENT AREA */}
      <main className="flex-1 overflow-auto bg-[#F8FAFC] pb-20 lg:pb-0 min-h-0">
        {gmpQuotaExceeded && (
          <div className="sticky top-0 z-50 bg-amber-50 border-b border-amber-300 px-4 py-3 text-sm text-amber-950 flex items-center justify-between gap-4">
            <span>
              <strong>Google Maps demo quota exceeded.</strong> Your free demo key has hit its daily limit. Switch to a billing-enabled Google Maps API key to continue:{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-medium"
              >
                Quota exceeded troubleshooting
              </a>
            </span>
          </div>
        )}
        <ErrorBoundary scopeLabel={activeRole || 'Dashboard'} onResetScope={handleLogout}>
          <Suspense
            fallback={
              <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-slate-500">
                <RefreshCw className="w-6 h-6 animate-spin text-[#032B4E]" />
                <span className="text-xs font-semibold">Cargando módulo...</span>
              </div>
            }
          >
            {renderActiveDashboard()}
          </Suspense>
        </ErrorBoundary>
      </main>

      {/* User Profile Modal (Visible across ALL roles) */}
      {currentUser && (
        <UserProfileModal 
          isOpen={showProfileModal}
          onClose={() => setShowProfileModal(false)}
          currentUser={currentUser}
          onUpdateUser={(updatedUser) => setCurrentUser(updatedUser)}
        />
      )}

      {/* Save Telemetry Toast */}
      <SaveTelemetryToast 
        onOpenConfirmationsHistory={() => openSupabaseWithTab('history')} 
        onOpenSqlTab={() => openSupabaseWithTab('sql')}
      />

      {/* Supabase Management Modal */}
      {showSupabaseModal && (
        <Suspense fallback={null}>
          <SupabaseModal 
            isOpen={showSupabaseModal} 
            onClose={() => setShowSupabaseModal(false)} 
            initialTab={modalInitialTab}
          />
        </Suspense>
      )}

      {/* Modal de Acceso y Registro específico por Rol */}
      {authModalRole && (
        <RoleAuthModal
          isOpen={true}
          role={authModalRole}
          onClose={() => setAuthModalRole(null)}
          onSuccess={handleAuthSuccess}
        />
      )}

      {/* 4. MOBILE/TABLET BOTTOM NAVIGATION BAR (lg:hidden) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 h-16 bg-white border-t border-slate-200 z-50 flex items-center justify-around px-2 shadow-lg shrink-0">
        {(activeRole ? tabsByRole[activeRole] : []).map((tab) => {
          const IconComponent = tab.icon;
          const isActive = activeRoleTab === tab.id;
          const activeRoleColor = rolesList.find(r => r.type === activeRole);
          return (
            <button
              key={tab.id}
              onClick={() => setActiveRoleTab(tab.id)}
              className={`flex flex-col items-center justify-center flex-1 h-full py-1 text-center transition-all ${
                isActive ? 'text-slate-900 font-bold scale-105' : 'text-slate-400 hover:text-slate-600'
              }`}
              id={`tab_nav_bottom_${tab.id}`}
            >
              <div className={`p-1.5 rounded-lg ${
                isActive ? (activeRoleColor?.colorClass || 'bg-slate-900 text-white') : 'bg-transparent'
              }`}>
                <IconComponent className="w-4 h-4" />
              </div>
              <span className="text-[9px] font-semibold uppercase tracking-wider mt-1">
                {tab.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>

    </div>
  );
}
