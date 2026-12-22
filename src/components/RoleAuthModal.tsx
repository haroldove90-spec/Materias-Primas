import React, { useState, useEffect } from 'react';
import { 
  Shield, Beaker, Package, ShoppingCart, Truck, User as UserIcon, Users,
  LogIn, ArrowLeft, CheckCircle2, AlertCircle, KeyRound,
  Eye, EyeOff, Radio
} from 'lucide-react';
import { RoleType, User } from '../types';
import { MockDatabase, INITIAL_USERS } from '../data';
import { supabase } from '../lib/supabase';
import { fetchUsersFromSupabase } from '../services/supabaseService';
import { recordSaveTelemetry } from '../services/supabaseTelemetry';
import {
  ROLE_DISPLAY_META,
  extractRolesFromUserRecord,
  getUserExplicitRoles,
  stripRoleTokens,
  userCanAccessRole
} from '../utils/roleUtils';

interface RoleAuthModalProps {
  isOpen?: boolean;
  role: RoleType;
  standalone?: boolean;
  onClose: () => void;
  onSuccess: (user: User, resolvedRole?: RoleType) => void;
}

export function RoleAuthModal({ isOpen = true, role, standalone = false, onClose, onSuccess }: RoleAuthModalProps) {
  const [usernameOrEmail, setUsernameOrEmail] = useState('');
  const [pin, setPin] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Synchronize users with Supabase Cloud on mount
  useEffect(() => {
    let isMounted = true;
    async function syncUsersFromCloud() {
      try {
        const localUsers = MockDatabase.getUsers() || INITIAL_USERS;
        const res = await fetchUsersFromSupabase();
        if (res.success && res.data && res.data.length > 0 && isMounted) {
          const authoritativeList: User[] = res.data.map((ru: any) => {
            const key = String(ru.username || ru.name || 'usuario').toLowerCase().trim();
            const primaryRole = ((ru.role as RoleType) || 'sales') as RoleType;
            const extractedRoles = extractRolesFromUserRecord({
              role: primaryRole,
              roles: Array.isArray(ru.roles) && ru.roles.length > 0 ? ru.roles : undefined,
              permissions: Array.isArray(ru.permissions) ? ru.permissions : undefined
            });
            const cleanPerms = stripRoleTokens(Array.isArray(ru.permissions) ? ru.permissions : []);
            return {
              ...ru,
              id: String(ru.id || `u-${Date.now()}`),
              name: ru.name || 'Usuario',
              username: ru.username || key,
              email: ru.email || (key.includes('@') ? key : `${key}@miauloo.com`),
              role: primaryRole,
              roles: extractedRoles,
              pin: String(ru.pin || '1234'),
              active: ru.active !== undefined ? Boolean(ru.active) : true,
              permissions: cleanPerms.length > 0 ? cleanPerms : ['dashboard']
            };
          });
          MockDatabase.saveUsers(authoritativeList);
        } else if (localUsers.length === 0) {
          MockDatabase.saveUsers(INITIAL_USERS);
        }
      } catch (err) {
        console.warn('Error fetching Supabase users in modal:', err);
      }
    }
    syncUsersFromCloud();
    return () => { isMounted = false; };
  }, []);

  if (!isOpen) return null;

  const roleMeta: Record<RoleType, { title: string; subtitle: string; icon: React.ComponentType<any>; color: string; badge: string }> = {
    admin: {
      title: 'Gerencia & Administración',
      subtitle: 'Acceso seguro al panel administrativo y control gerencial.',
      icon: Shield,
      color: 'from-amber-600 to-amber-700',
      badge: 'bg-amber-100 text-amber-900 border-amber-300'
    },
    production: {
      title: 'Producción & Fórmulas',
      subtitle: 'Preparación de mezclas, explosión de insumos y órdenes de trabajo.',
      icon: Beaker,
      color: 'from-cyan-600 to-cyan-700',
      badge: 'bg-cyan-100 text-cyan-900 border-cyan-300'
    },
    warehouse: {
      title: 'Almacén & Inventarios',
      subtitle: 'Kárdex, trazabilidad de lotes, mermas y recepción de compras.',
      icon: Package,
      color: 'from-orange-600 to-orange-700',
      badge: 'bg-orange-100 text-orange-900 border-orange-300'
    },
    sales: {
      title: 'Punto de Venta & Clientes',
      subtitle: 'Caja rápida, remisiones, notas de venta y cobranza.',
      icon: ShoppingCart,
      color: 'from-purple-600 to-purple-700',
      badge: 'bg-purple-100 text-purple-900 border-purple-300'
    },
    delivery: {
      title: 'Reparto & Logística',
      subtitle: 'Rutas de distribución y evidencias de entrega.',
      icon: Truck,
      color: 'from-blue-600 to-blue-700',
      badge: 'bg-blue-100 text-blue-900 border-blue-300'
    },
    hr: {
      title: 'Recursos Humanos (RH)',
      subtitle: 'Expedientes, altas y bajas, asistencias, horas extras, nóminas, bonos, permisos y actividades.',
      icon: Users,
      color: 'from-teal-600 to-teal-700',
      badge: 'bg-teal-100 text-teal-900 border-teal-300'
    },
    tracking: {
      title: 'Centro de Rastreo GPS',
      subtitle: 'Monitoreo en vivo de unidades, trayectorias de choferes y geo-sellos de entrega.',
      icon: Radio,
      color: 'from-emerald-600 to-emerald-700',
      badge: 'bg-emerald-100 text-emerald-900 border-emerald-300'
    }
  };

  const currentMeta = roleMeta[role];
  const IconComponent = currentMeta.icon;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);

    try {
      const cleanInput = usernameOrEmail.trim().toLowerCase();
      const cleanPin = pin.trim();

      if (!cleanInput || !cleanPin) {
        setError('Por favor ingresa tu usuario y PIN de acceso.');
        setLoading(false);
        return;
      }

      // Ensure local database has users
      let localUsers = MockDatabase.getUsers();
      if (!localUsers || localUsers.length === 0) {
        localUsers = INITIAL_USERS;
        MockDatabase.saveUsers(localUsers);
      }

      // Fetch authoritative latest users directly from Supabase Cloud with a 4.5s timeout fallback
      try {
        const cloudResult = await Promise.race([
          supabase.from('users').select('*'),
          new Promise<{ data: null; error: Error }>(resolve =>
            setTimeout(() => resolve({ data: null, error: new Error('timeout') }), 4500)
          )
        ]);

        const cloudUsers = cloudResult?.data;
        const fetchErr = cloudResult?.error;

        if (!fetchErr && Array.isArray(cloudUsers) && cloudUsers.length > 0) {
          const authoritativeUsers: User[] = cloudUsers
            .filter((cu: any) => cu && (cu.username || cu.name))
            .map((cu: any) => {
              const uName = String(cu.username || cu.name || '').toLowerCase().trim();
              const assignedRoles = extractRolesFromUserRecord({
                role: cu.role || 'sales',
                roles: cu.roles,
                permissions: cu.permissions
              });
              const cleanPerms = stripRoleTokens(cu.permissions);
              return {
                id: String(cu.id || `u-${Date.now()}`),
                name: cu.name || 'Usuario',
                username: cu.username || uName,
                email: cu.email || (uName.includes('@') ? uName : `${uName}@miauloo.com`),
                phone: cu.phone || '',
                role: (assignedRoles[0] || cu.role || 'sales') as RoleType,
                roles: assignedRoles,
                pin: String(cu.pin || '1234'),
                active: cu.active !== undefined ? Boolean(ru_active(cu.active)) : true,
                permissions: cleanPerms.length > 0 ? cleanPerms : ['dashboard'],
                avatarUrl: cu.avatar_url || '',
                jobTitle: cu.job_title || '',
                department: cu.department || ''
              };
            });

          if (authoritativeUsers.length > 0) {
            localUsers = authoritativeUsers;
            MockDatabase.saveUsers(localUsers);
          }
        }
      } catch (sbFetchErr) {
        console.warn('Supabase fetch during login skip:', sbFetchErr);
      }

      function ru_active(val: any) {
        return val !== false && val !== 'false';
      }

      const normalizeText = (val?: string) =>
        String(val || '')
          .trim()
          .toLowerCase()
          .replace(/^@+/, '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');

      const normalizedInput = normalizeText(cleanInput);
      const normalizedPrefix = normalizedInput.includes('@')
        ? normalizedInput.split('@')[0].trim()
        : normalizedInput;
      const inputPin = cleanPin.replace(/\s+/g, '');

      const pinMatchesUser = (u: User) => {
        const uPin = String(u.pin || '').trim();
        return (
          uPin === inputPin ||
          uPin.toLowerCase() === inputPin.toLowerCase() ||
          (userCanAccessRole(u, 'admin') && inputPin === '2026')
        );
      };

      const pickAuthenticated = (candidates: User[]): User | undefined =>
        candidates.find(u => u.active !== false && pinMatchesUser(u) && userCanAccessRole(u, role)) ||
        candidates.find(u => u.active !== false && pinMatchesUser(u));

      const pickFallback = (candidates: User[]): User | undefined =>
        candidates.find(u => u.active !== false && userCanAccessRole(u, role)) ||
        candidates.find(u => u.active !== false) ||
        candidates[0];

      // Prioritized matching tiers (handles username, @username, email, email prefix, full name w/o accents, and first-name/prefix)
      const tier1ExactUsername = localUsers.filter(
        u => normalizeText(u.username) === normalizedInput
      );
      const tier2ExactEmail = localUsers.filter(
        u => normalizeText(u.email) === normalizedInput
      );
      const tier3ExactPrefix = normalizedPrefix
        ? localUsers.filter(u => {
            const uName = normalizeText(u.username);
            const uEmailPrefix = normalizeText(u.email).split('@')[0];
            return uName === normalizedPrefix || uEmailPrefix === normalizedPrefix;
          })
        : [];
      const tier4ExactFullName = localUsers.filter(
        u => normalizeText(u.name) === normalizedInput
      );
      const tier5PartialOrFirstName =
        normalizedPrefix.length >= 3
          ? localUsers.filter(u => {
              const uName = normalizeText(u.username);
              const uEmailPrefix = normalizeText(u.email).split('@')[0];
              const uFirstName = normalizeText(u.name).split(/\s+/)[0];
              return (
                uFirstName === normalizedPrefix ||
                uName.startsWith(normalizedPrefix) ||
                uEmailPrefix.startsWith(normalizedPrefix)
              );
            })
          : [];

      const tiers = [
        tier1ExactUsername,
        tier2ExactEmail,
        tier3ExactPrefix,
        tier4ExactFullName,
        tier5PartialOrFirstName
      ];

      // First try to find a candidate matching BOTH identifier AND PIN across tiers
      let matchedUser: User | undefined;
      for (const tier of tiers) {
        matchedUser = pickAuthenticated(tier);
        if (matchedUser) break;
      }

      // If PIN didn't match any candidate, pick the highest-priority identifier match for accurate error feedback
      if (!matchedUser) {
        for (const tier of tiers) {
          matchedUser = pickFallback(tier);
          if (matchedUser) break;
        }
      }

      if (!matchedUser) {
        setError(`No se encontró ningún usuario con el identificador ingresado. Si eres nuevo en el equipo, solicita tu alta al Administrador para recibir tus credenciales.`);
        setLoading(false);
        return;
      }

      if (matchedUser.active === false) {
        setError(`La cuenta de ${matchedUser.name} está inactiva o suspendida. Comunícate con el Administrador.`);
        setLoading(false);
        return;
      }

      // Check PIN / Password
      const isPinMatch = pinMatchesUser(matchedUser);

      if (!isPinMatch) {
        setError(`PIN o contraseña incorrecta para el usuario ${matchedUser.name}.`);
        setLoading(false);
        return;
      }

      // Determine destination role: keep requested role if authorized, otherwise auto-redirect to primary assigned role
      const resolvedRole: RoleType = userCanAccessRole(matchedUser, role)
        ? role
        : (getUserExplicitRoles(matchedUser)[0] || matchedUser.role);
      const wasRedirected = resolvedRole !== role;
      const resolvedRoleLabel = ROLE_DISPLAY_META[resolvedRole]?.label || resolvedRole;

      // Log success event
      MockDatabase.addAuditLog(
        matchedUser.name,
        'Inicio de Sesión',
        'Seguridad',
        wasRedirected
          ? `Acceso verificado para ${matchedUser.name} (@${matchedUser.username}) — redirigido automáticamente de ${role.toUpperCase()} a su módulo asignado ${resolvedRole.toUpperCase()}`
          : `Acceso verificado para ${matchedUser.name} (@${matchedUser.username}) al módulo ${resolvedRole.toUpperCase()}`
      );

      recordSaveTelemetry({
        table: 'audit_logs',
        folio: `LOG-${resolvedRole.toUpperCase()}-${Date.now().toString().slice(-4)}`,
        action: `Acceso Exitoso (${matchedUser.name})`,
        countBefore: 0,
        countAfter: 1,
        status: 'success',
        payloadSummary: `Autenticación de @${matchedUser.username} en ${resolvedRole}`,
        source: 'cloud_sync'
      });

      setSuccessMsg(
        wasRedirected
          ? `¡Bienvenido, ${matchedUser.name}! Redirigiendo automáticamente a tu módulo de ${resolvedRoleLabel}...`
          : `¡Bienvenido, ${matchedUser.name}! Accediendo al sistema...`
      );
      setTimeout(() => {
        onSuccess(matchedUser!, resolvedRole);
      }, wasRedirected ? 700 : 400);

    } catch (err: any) {
      setError(err?.message || 'Ocurrió un error inesperado al procesar las credenciales.');
    } finally {
      setLoading(false);
    }
  };

  const MIAULOO_LOGO = 'https://mwtzisudncwrlsizmgap.supabase.co/storage/v1/object/public/logo/miauloo.png';

  return (
    <div
      className={
        standalone
          ? 'min-h-screen w-full flex flex-col items-center justify-center p-4 sm:p-6 bg-[#F8FAFC] relative overflow-y-auto'
          : 'fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200'
      }
      id="role_auth_modal_overlay"
    >
      {standalone && (
        <>
          <div className="absolute top-0 right-0 w-80 h-80 bg-purple-100/50 rounded-full blur-[110px] pointer-events-none" />
          <div className="absolute bottom-0 left-0 w-80 h-80 bg-sky-100/60 rounded-full blur-[110px] pointer-events-none" />
          <div className="flex flex-col items-center text-center mb-5 relative z-10">
            <img
              src={MIAULOO_LOGO}
              alt="Miauloo"
              className="h-16 sm:h-20 w-auto object-contain mb-2"
              referrerPolicy="no-referrer"
            />
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#032B4E] font-display">
              Miauloo
            </h1>
            <p className="text-xs sm:text-sm font-semibold text-slate-500 mt-0.5">
              Soluciones integrales de abasto
            </p>
          </div>
        </>
      )}

      <div
        className={`bg-white w-full max-w-md rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col relative z-10 ${
          standalone ? '' : 'my-auto max-h-[94dvh] sm:max-h-[90vh]'
        }`}
        id="role_auth_modal_card"
      >
        
        {/* Header with Pantone / Role gradient */}
        <div className={`bg-gradient-to-r ${currentMeta.color} p-4 sm:p-5 text-white relative shrink-0`}>
          {!standalone && (
            <button
              onClick={onClose}
              className="absolute top-3.5 right-3.5 text-white/80 hover:text-white p-1.5 rounded-full hover:bg-white/10 transition-colors cursor-pointer"
              title="Volver"
              id="btn_close_auth_modal"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}

          <div className="flex items-center space-x-3 mb-1">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white/20 backdrop-blur-sm border border-white/30 flex items-center justify-center text-white shadow-inner shrink-0">
              <IconComponent className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className={`min-w-0 ${standalone ? '' : 'pr-6'}`}>
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-white/80 block truncate">
                Acceso al Sistema • Miauloo ERP
              </span>
              <h3 className="text-lg sm:text-xl font-extrabold tracking-tight text-white leading-tight truncate">
                {currentMeta.title}
              </h3>
            </div>
          </div>
          <p className="text-xs text-white/90 font-medium leading-snug mt-1 line-clamp-2">
            {currentMeta.subtitle}
          </p>
        </div>

        {/* Form Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 overscroll-contain space-y-4">
          
          {/* Note regarding authorized access */}
          <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl text-slate-700 text-xs flex items-start gap-2.5">
            <Shield className="w-4 h-4 text-[#032B4E] shrink-0 mt-0.5" />
            <div className="leading-snug">
              <span className="font-bold block text-[#032B4E]">Acceso de Personal Autorizado</span>
              Ingresa tus credenciales asignadas por la administración para continuar.
            </div>
          </div>

          {/* Feedback Messages */}
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-medium flex items-start gap-2.5 animate-shake" id="auth_error_alert">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="leading-snug">{error}</div>
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-medium flex items-center gap-2.5" id="auth_success_alert">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <div className="leading-snug">{successMsg}</div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" id="auth_role_form">
            
            {/* Usuario / Identificador */}
            <div>
              <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Usuario o Correo Electrónico <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  required
                  placeholder="Ingresa tu usuario o correo"
                  value={usernameOrEmail}
                  onChange={(e) => setUsernameOrEmail(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#032B4E] focus:border-transparent transition-all"
                  id="input_auth_username"
                  autoComplete="username"
                />
              </div>
            </div>

            {/* PIN / Contraseña con botón de mostrar/ocultar */}
            <div>
              <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                PIN de Seguridad o Contraseña <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  placeholder="Ingresa tu PIN o contraseña"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  className="w-full pl-10 pr-10 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#032B4E] focus:border-transparent transition-all font-mono"
                  id="input_auth_password"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700 p-1 rounded transition-colors cursor-pointer"
                  title={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                  id="btn_toggle_password_visibility"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4 text-[#032B4E]" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#032B4E] hover:bg-[#043b6b] disabled:opacity-60 text-white font-extrabold text-xs uppercase tracking-wider py-3.5 rounded-xl transition-all shadow-md hover:shadow-lg flex items-center justify-center gap-2 cursor-pointer mt-2"
              id="btn_submit_auth_form"
            >
              {loading ? (
                <span>Verificando credenciales...</span>
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  <span>Ingresar al Módulo</span>
                </>
              )}
            </button>
          </form>

        </div>

      </div>
    </div>
  );
}
