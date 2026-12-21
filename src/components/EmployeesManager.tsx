import React, { useState, useEffect, useMemo } from 'react';
import { 
  Users, UserPlus, Shield, Lock, Eye, EyeOff, Sparkles, 
  Search, Edit, Trash2, CheckCircle, XCircle, RefreshCw, 
  Mail, Phone, Briefcase, Building2, Download, FileText, Printer,
  KeyRound, ShieldCheck, Check, X, AlertTriangle, MessageSquare, Copy, Share2, ExternalLink,
  Clock, DollarSign, CalendarDays, ClipboardList, Cake, UserX, Calendar
} from 'lucide-react';
import { User, RoleType } from '../types';
import { MockDatabase } from '../data';
import { 
  fetchUsersFromSupabase, 
  saveUserToSupabase, 
  deleteUserFromSupabase 
} from '../services/supabaseService';
import { exportToExcel, exportToPDF, printTableReport } from '../utils/exportUtils';
import {
  ALL_ROLE_TYPES,
  ROLE_DISPLAY_META,
  formatUserRolesList,
  getUserExplicitRoles,
  stripRoleTokens
} from '../utils/roleUtils';
import {
  HrAttendanceTab,
  HrPayrollTab,
  HrTimeOffTab,
  HrTasksTab,
  getLegalVacationDays
} from './HrModules';

export type HrTabId = 'expedientes' | 'asistencia' | 'nominas' | 'permisos' | 'actividades';

interface EmployeesManagerProps {
  currentUser: User;
  activeTab?: HrTabId;
  onTabChange?: (tab: HrTabId) => void;
}

const AVAILABLE_PERMISSIONS = [
  { id: 'dashboard', label: 'Dashboard & Estadísticas', group: 'General' },
  { id: 'finanzas', label: 'Finanzas y Crédito', group: 'Administración' },
  { id: 'configuracion', label: 'Configuración del Sistema', group: 'Administración' },
  { id: 'rh', label: 'Recursos Humanos (RH)', group: 'Recursos Humanos' },
  { id: 'expedientes', label: 'Expedientes, Altas y Bajas', group: 'Recursos Humanos' },
  { id: 'asistencia', label: 'Asistencia y Horas Extras', group: 'Recursos Humanos' },
  { id: 'nominas', label: 'Nóminas y Bonos', group: 'Recursos Humanos' },
  { id: 'permisos', label: 'Permisos y Vacaciones', group: 'Recursos Humanos' },
  { id: 'actividades', label: 'Actividades de Personal', group: 'Recursos Humanos' },
  { id: 'formulas', label: 'Fórmulas y Recetas', group: 'Producción' },
  { id: 'ordenes', label: 'Órdenes de Producción', group: 'Producción' },
  { id: 'inventario', label: 'Inventario y Almacén', group: 'Almacén' },
  { id: 'trazabilidad', label: 'Kárdex y Trazabilidad', group: 'Almacén' },
  { id: 'purchasing', label: 'Órdenes de Compra', group: 'Compras' },
  { id: 'suppliers', label: 'Catálogo de Proveedores', group: 'Compras' },
  { id: 'crm', label: 'Clientes y Cotizaciones', group: 'Ventas' },
  { id: 'caja', label: 'Punto de Venta / Caja', group: 'Ventas' },
  { id: 'notas', label: 'Notas de Venta Miauloo', group: 'Ventas' },
  { id: 'entregas', label: 'Rutas y Envíos Logísticos', group: 'Logística' },
  { id: 'rastreo', label: 'Monitoreo GPS de Flotilla', group: 'Rastreo GPS' },
  { id: 'mapa', label: 'Mapa en Vivo de Unidades', group: 'Rastreo GPS' },
  { id: 'recorridos', label: 'Historial de Recorridos GPS', group: 'Rastreo GPS' },
];

export const EmployeesManager: React.FC<EmployeesManagerProps> = ({ currentUser, activeTab: controlledTab, onTabChange }) => {
  const [internalHrTab, setInternalHrTab] = useState<HrTabId>(controlledTab || 'expedientes');
  const activeHrTab: HrTabId = controlledTab || internalHrTab;
  const setActiveHrTab = (tab: HrTabId) => {
    setInternalHrTab(tab);
    if (onTabChange) onTabChange(tab);
  };
  const [users, setUsers] = useState<User[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [isSyncing, setIsSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modal State
  const [showModal, setShowModal] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [viewingUser, setViewingUser] = useState<User | null>(null);
  const [terminatingUser, setTerminatingUser] = useState<User | null>(null);
  const [terminationDateInput, setTerminationDateInput] = useState(() => new Date().toISOString().split('T')[0]);
  const [terminationReasonInput, setTerminationReasonInput] = useState('Renuncia voluntaria');

  // Form Fields
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<RoleType>('sales');
  const [selectedRoles, setSelectedRoles] = useState<RoleType[]>(['sales']);
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [jobTitle, setJobTitle] = useState('');
  const [department, setDepartment] = useState('');
  const [active, setActive] = useState(true);
  const [notes, setNotes] = useState('');
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>(['dashboard']);
  // Fase 2 HR profile fields
  const [birthDate, setBirthDate] = useState('');
  const [hireDate, setHireDate] = useState('');
  const [baseSalary, setBaseSalary] = useState('');
  const [paymentPeriod, setPaymentPeriod] = useState<'Semanal' | 'Quincenal' | 'Mensual'>('Quincenal');
  const [overtimeHourlyRate, setOvertimeHourlyRate] = useState('');
  const [workSchedule, setWorkSchedule] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [curp, setCurp] = useState('');
  const [rfc, setRfc] = useState('');
  const [nss, setNss] = useState('');

  const loadUsers = async () => {
    const local = MockDatabase.getUsers();
    setUsers(local);

    try {
      const res = await fetchUsersFromSupabase();
      if (res.success && res.data && res.data.length > 0) {
        const map = new Map<string, User>();
        local.forEach(u => map.set(u.username.toLowerCase(), u));
        res.data.forEach(ru => map.set(ru.username.toLowerCase(), ru));
        const merged = Array.from(map.values());
        MockDatabase.saveUsers(merged);
        setUsers(merged);
      }
    } catch (e) {
      console.warn('Sync users error:', e);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const handleManualSync = async () => {
    setIsSyncing(true);
    setFeedback(null);
    try {
      const res = await fetchUsersFromSupabase();
      if (res.success && res.data) {
        MockDatabase.saveUsers(res.data);
        setUsers(res.data);
        setFeedback({ type: 'success', text: `¡${res.data.length} empleados sincronizados desde Supabase Cloud!` });
      } else {
        setFeedback({ type: 'error', text: res.error || 'No se pudieron descargar usuarios de la nube' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Error de conexión con Supabase' });
    } finally {
      setIsSyncing(false);
      setTimeout(() => setFeedback(null), 3500);
    }
  };

  // Generate strong PIN or password
  const generateSecurePin = (length: number = 6) => {
    const chars = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    let res = '';
    for (let i = 0; i < length; i++) {
      res += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setPin(res);
  };

  const handleOpenCreate = () => {
    setEditingUser(null);
    setName('');
    setUsername('');
    setEmail('');
    setPhone('');
    setRole('sales');
    setSelectedRoles(['sales']);
    generateSecurePin(4);
    setJobTitle('');
    setDepartment('');
    setActive(true);
    setNotes('');
    setSelectedPermissions(['dashboard', 'crm', 'caja']);
    setBirthDate('');
    setHireDate(new Date().toISOString().split('T')[0]);
    setBaseSalary('');
    setPaymentPeriod('Quincenal');
    setOvertimeHourlyRate('');
    setWorkSchedule('L-V 08:00 - 17:00');
    setEmergencyContact('');
    setCurp('');
    setRfc('');
    setNss('');
    setFeedback(null);
    setShowModal(true);
  };

  const handleOpenEdit = (u: User) => {
    setEditingUser(u);
    setName(u.name);
    setUsername(u.username);
    setEmail(u.email || '');
    setPhone(u.phone || '');
    setRole(u.role);
    setSelectedRoles(getUserExplicitRoles(u));
    setPin(u.pin);
    setJobTitle(u.jobTitle || '');
    setDepartment(u.department || '');
    setActive(u.active ?? true);
    setNotes(u.notes || '');
    setSelectedPermissions(stripRoleTokens(u.permissions || []));
    setBirthDate(u.birthDate || '');
    setHireDate(u.hireDate || '');
    setBaseSalary(u.baseSalary ? String(u.baseSalary) : '');
    setPaymentPeriod(u.paymentPeriod || 'Quincenal');
    setOvertimeHourlyRate(u.overtimeHourlyRate ? String(u.overtimeHourlyRate) : '');
    setWorkSchedule(u.workSchedule || '');
    setEmergencyContact(u.emergencyContact || '');
    setCurp(u.curp || '');
    setRfc(u.rfc || '');
    setNss(u.nss || '');
    setFeedback(null);
    setShowModal(true);
  };

  const handleOpenView = (u: User) => {
    setViewingUser(u);
    setShowViewModal(true);
  };

  // Suggest default permissions on role change
  const handleRoleChange = (newRole: RoleType) => {
    const prevPrimary = role;
    setRole(newRole);
    setSelectedRoles(prev => {
      const cleaned = !editingUser ? prev.filter(r => r !== prevPrimary) : prev;
      return Array.from(new Set<RoleType>([newRole, ...cleaned]));
    });
    if (!editingUser) {
      switch (newRole) {
        case 'admin':
          setSelectedPermissions(AVAILABLE_PERMISSIONS.map(p => p.id));
          break;
        case 'production':
          setSelectedPermissions(['dashboard', 'formulas', 'ordenes']);
          break;
        case 'warehouse':
          setSelectedPermissions(['dashboard', 'inventario', 'trazabilidad', 'purchasing', 'suppliers']);
          break;
        case 'sales':
          setSelectedPermissions(['dashboard', 'crm', 'caja', 'notas']);
          break;
        case 'delivery':
          setSelectedPermissions(['dashboard', 'entregas']);
          break;
        case 'hr':
          setSelectedPermissions(['dashboard', 'rh', 'expedientes', 'asistencia', 'nominas', 'permisos', 'actividades']);
          break;
        case 'tracking':
          setSelectedPermissions(['dashboard', 'rastreo', 'mapa', 'recorridos', 'entregas']);
          break;
      }
    }
  };

  const handleToggleAssignedRole = (targetRole: RoleType) => {
    // Primary role always remains active
    if (targetRole === role) return;
    setSelectedRoles(prev => {
      const exists = prev.includes(targetRole);
      const next = exists ? prev.filter(r => r !== targetRole) : [...prev, targetRole];
      return Array.from(new Set<RoleType>([role, ...next]));
    });
  };

  const handleTogglePermission = (permId: string) => {
    if (selectedPermissions.includes(permId)) {
      setSelectedPermissions(selectedPermissions.filter(p => p !== permId));
    } else {
      setSelectedPermissions([...selectedPermissions, permId]);
    }
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !username.trim() || !pin.trim()) {
      setFeedback({ type: 'error', text: 'Nombre, nombre de usuario y clave/PIN son obligatorios.' });
      return;
    }

    const cleanUsername = username.trim().toLowerCase().replace(/\s+/g, '_');
    const resolvedEmail = (email.trim() || `${cleanUsername}@miauloo.com`).toLowerCase();
    const normalizedRoles = Array.from(new Set<RoleType>([role, ...selectedRoles]));
    const cleanPermissions = stripRoleTokens(selectedPermissions);

    const currentList = MockDatabase.getUsers();
    const otherUsers = editingUser
      ? currentList.filter(u => u.id !== editingUser.id)
      : currentList;

    if (otherUsers.some(u => (u.username || '').trim().toLowerCase() === cleanUsername)) {
      setFeedback({ type: 'error', text: `El nombre de usuario "${cleanUsername}" ya está registrado. Elige otro distinto.` });
      return;
    }

    const duplicateEmailOwner = otherUsers.find(
      u => (u.email || '').trim().toLowerCase() === resolvedEmail
    );
    if (duplicateEmailOwner) {
      setFeedback({
        type: 'error',
        text: `El correo "${resolvedEmail}" ya pertenece a ${duplicateEmailOwner.name} (@${duplicateEmailOwner.username}). Usa un correo distinto o déjalo vacío para generar ${cleanUsername}@miauloo.com.`
      });
      return;
    }

    const newUser: User = {
      id: editingUser ? editingUser.id : `u-${Date.now()}`,
      name: name.trim(),
      username: cleanUsername,
      email: resolvedEmail,
      phone: phone.trim(),
      role,
      roles: normalizedRoles,
      pin: pin.trim(),
      active,
      permissions: cleanPermissions,
      jobTitle: jobTitle.trim(),
      department: department.trim(),
      notes: notes.trim(),
      birthDate: birthDate || '',
      hireDate: hireDate || '',
      baseSalary: Number(baseSalary || 0),
      paymentPeriod,
      overtimeHourlyRate: Number(overtimeHourlyRate || 0),
      workSchedule: workSchedule.trim(),
      emergencyContact: emergencyContact.trim(),
      curp: curp.trim().toUpperCase(),
      rfc: rfc.trim().toUpperCase(),
      nss: nss.trim(),
      terminationDate: active ? '' : (editingUser?.terminationDate || ''),
      terminationReason: active ? '' : (editingUser?.terminationReason || ''),
      avatarUrl: editingUser?.avatarUrl || '',
      createdAt: editingUser?.createdAt || new Date().toISOString()
    };

    const updatedList: User[] = editingUser
      ? currentList.map(u => u.id === editingUser.id ? newUser : u)
      : [...currentList, newUser];

    MockDatabase.saveUsers(updatedList);
    setUsers(updatedList);

    MockDatabase.addAuditLog(
      currentUser.name,
      editingUser ? 'Actualizó expediente de empleado' : 'Registró alta de empleado',
      'Recursos Humanos',
      `Empleado: ${newUser.name} (${newUser.username}) - Roles: ${formatUserRolesList(newUser)} - Sueldo: $${Number(newUser.baseSalary || 0)}`
    );

    setShowModal(false);
    setFeedback({ type: 'success', text: `Expediente de ${newUser.name} ${editingUser ? 'actualizado' : 'registrado'} con éxito.` });

    // Sync to Supabase Cloud
    try {
      await saveUserToSupabase(newUser);
    } catch (err) {
      console.warn('Supabase save user error:', err);
    }

    setTimeout(() => setFeedback(null), 3500);
  };

  const handleOpenTerminationModal = (u: User) => {
    if (u.id === currentUser.id) {
      setFeedback({ type: 'error', text: 'No puedes dar de baja tu propia cuenta activa.' });
      setTimeout(() => setFeedback(null), 3500);
      return;
    }
    setTerminatingUser(u);
    setTerminationDateInput(new Date().toISOString().split('T')[0]);
    setTerminationReasonInput('Renuncia voluntaria');
  };

  const handleConfirmTermination = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!terminatingUser) return;
    const updatedUser: User = {
      ...terminatingUser,
      active: false,
      terminationDate: terminationDateInput,
      terminationReason: terminationReasonInput.trim() || 'Baja administrativa'
    };
    const updatedList = users.map(u => u.id === terminatingUser.id ? updatedUser : u);
    MockDatabase.saveUsers(updatedList);
    setUsers(updatedList);
    setTerminatingUser(null);

    MockDatabase.addAuditLog(
      currentUser.name,
      'Registró baja de empleado',
      'Recursos Humanos',
      `Baja de ${updatedUser.name} (${updatedUser.terminationDate}) • Motivo: ${updatedUser.terminationReason}`
    );

    try {
      await saveUserToSupabase(updatedUser);
    } catch { /* fallback local */ }

    setFeedback({ type: 'success', text: `Baja registrada para ${updatedUser.name}. Su historial se conserva en RH.` });
    setTimeout(() => setFeedback(null), 4000);
  };

  const handleToggleActive = async (u: User) => {
    if (u.id === currentUser.id) {
      alert('No puedes desactivar tu propia cuenta activa.');
      return;
    }
    const updated = { ...u, active: !u.active };
    const currentList = MockDatabase.getUsers();
    const list = currentList.map(item => item.id === u.id ? updated : item);
    MockDatabase.saveUsers(list);
    setUsers(list);

    try {
      await saveUserToSupabase(updated);
    } catch (e) {
      console.warn('Supabase toggle active user error:', e);
    }
  };

  const handleDelete = async (u: User) => {
    if (u.id === currentUser.id || u.username === currentUser.username) {
      alert('No puedes eliminar tu propio usuario de administrador en sesión.');
      return;
    }
    if (!confirm(`¿Estás seguro de eliminar permanentemente al empleado "${u.name}" (@${u.username})?`)) return;

    const currentList = MockDatabase.getUsers();
    const updated = currentList.filter(item => item.id !== u.id);
    MockDatabase.saveUsers(updated);
    setUsers(updated);

    MockDatabase.addAuditLog(
      currentUser.name,
      'Eliminó empleado',
      'Personal',
      `Usuario: ${u.username}`
    );

    setFeedback({ type: 'success', text: `Empleado "${u.name}" eliminado.` });

    try {
      await deleteUserFromSupabase(u.id);
    } catch (e) {
      console.warn('Supabase delete user error:', e);
    }

    setTimeout(() => setFeedback(null), 3500);
  };

  const handleExportExcel = () => {
    const data = filteredUsers.map(u => ({
      'ID': u.id,
      'Nombre': u.name,
      'Usuario (Login)': u.username,
      'Roles Asignados': formatUserRolesList(u),
      'Correo': u.email || 'N/A',
      'Teléfono': u.phone || 'N/A',
      'Puesto / Cargo': u.jobTitle || 'N/A',
      'Departamento': u.department || 'N/A',
      'Estado': u.active ? 'Activo' : 'Inactivo',
      'PIN / Clave': u.pin,
      'Permisos Asignados': stripRoleTokens(u.permissions || []).join(', ')
    }));
    exportToExcel(data, `Empleados_Credenciales_Miauloo_${new Date().toISOString().slice(0, 10)}`);
  };

  const handleExportPDF = () => {
    const headers = ['Nombre', 'Usuario', 'Roles Asignados', 'Puesto / Depto', 'Teléfono', 'Estado'];
    const rows = filteredUsers.map(u => [
      u.name,
      `@${u.username}`,
      formatUserRolesList(u),
      `${u.jobTitle || '-'} / ${u.department || '-'}`,
      u.phone || '-',
      u.active ? 'Activo' : 'Inactivo'
    ]);
    exportToPDF('Directorio de Empleados y Accesos - Miauloo ERP', headers, rows, `Empleados_Miauloo_${new Date().toISOString().slice(0, 10)}`);
  };

  const handlePrintReport = () => {
    const headers = ['Nombre', 'Usuario', 'Roles Asignados', 'Puesto / Depto', 'Teléfono', 'Estado'];
    const rows = filteredUsers.map(u => [
      u.name,
      `@${u.username}`,
      formatUserRolesList(u),
      `${u.jobTitle || '-'} / ${u.department || '-'}`,
      u.phone || '-',
      u.active ? 'Activo' : 'Inactivo'
    ]);
    printTableReport('Directorio de Empleados y Accesos - Miauloo ERP', headers, rows, `Empleados_Miauloo_${new Date().toISOString().slice(0, 10)}`);
  };

  // Filtering
  const filteredUsers = users.filter(u => {
    const matchesSearch = 
      u.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (u.email && u.email.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (u.phone && u.phone.includes(searchTerm)) ||
      (u.jobTitle && u.jobTitle.toLowerCase().includes(searchTerm.toLowerCase()));

    const matchesRole = roleFilter === 'all' || getUserExplicitRoles(u).includes(roleFilter as RoleType);
    const matchesStatus = 
      statusFilter === 'all' || 
      (statusFilter === 'active' && u.active) || 
      (statusFilter === 'inactive' && !u.active);

    return matchesSearch && matchesRole && matchesStatus;
  });

  const getRoleBadge = (r: RoleType) => {
    switch (r) {
      case 'admin':
        return <span className="bg-purple-100 text-purple-800 border border-purple-300 font-bold px-2.5 py-0.5 rounded-full text-xs">Administrador</span>;
      case 'production':
        return <span className="bg-amber-100 text-amber-800 border border-amber-300 font-bold px-2.5 py-0.5 rounded-full text-xs">Producción</span>;
      case 'warehouse':
        return <span className="bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold px-2.5 py-0.5 rounded-full text-xs">Almacén</span>;
      case 'sales':
        return <span className="bg-blue-100 text-blue-800 border border-blue-300 font-bold px-2.5 py-0.5 rounded-full text-xs">Ventas</span>;
      case 'delivery':
        return <span className="bg-indigo-100 text-indigo-800 border border-indigo-300 font-bold px-2.5 py-0.5 rounded-full text-xs">Reparto</span>;
      case 'hr':
        return <span className="bg-teal-100 text-teal-800 border border-teal-300 font-bold px-2.5 py-0.5 rounded-full text-xs">Recursos Humanos</span>;
      case 'tracking':
        return <span className="bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold px-2.5 py-0.5 rounded-full text-xs">Rastreo GPS</span>;
    }
  };

  const getRoleDisplayName = (r: RoleType) => {
    switch (r) {
      case 'admin': return 'Administrador (Control Total)';
      case 'production': return 'Producción y Control de Calidad';
      case 'warehouse': return 'Almacén, Inventarios y Compras';
      case 'sales': return 'Ventas, Clientes y Facturación';
      case 'delivery': return 'Reparto y Rutas de Entrega';
      case 'hr': return 'Recursos Humanos (RH y Nóminas)';
      case 'tracking': return 'Rastreo GPS y Monitoreo de Flotilla';
      default: return r;
    }
  };

  const handleShareCredentialsWhatsApp = (u: User) => {
    const currentOrigin = window.location.origin || 'https://ais-dev-pg74g2k2lbbjzkr3zjjamw-742180616653.us-east1.run.app';
    const assignedRoles = getUserExplicitRoles(u);
    const roleLabel = assignedRoles.length > 1 ? formatUserRolesList(u) : getRoleDisplayName(u.role);
    const multiRoleHint = assignedRoles.length > 1
      ? '\n4. Al ingresar, podrás cambiar entre tus roles asignados directamente desde tu panel sin cerrar sesión.'
      : '';
    
    const message = `👋 *¡Hola ${u.name}!*

Te compartimos tus credenciales de acceso para el sistema *ERP Miauloo*:

🌐 *Enlace del Sistema:*
${currentOrigin}

👤 *Nombre de Usuario:* \`${u.username}\`
🔑 *Contraseña / PIN:* \`${u.pin}\`
🎭 *${assignedRoles.length > 1 ? 'Roles Asignados' : 'Rol Asignado'}:* ${roleLabel}

*Instrucciones de Ingreso:*
1. Abre el enlace en tu celular o computadora.
2. Ingresa con tu usuario y contraseña/PIN en cualquiera de tus módulos asignados.
3. Puedes personalizar tu foto y datos en el botón *"Mi Perfil"*.${multiRoleHint}

¡Que tengas una excelente jornada laboral! 🚀`;

    const cleanPhone = (u.phone || '').replace(/\D/g, '');
    let url = '';
    if (cleanPhone.length >= 10) {
      const fullPhone = cleanPhone.length === 10 ? `52${cleanPhone}` : cleanPhone;
      url = `https://api.whatsapp.com/send?phone=${fullPhone}&text=${encodeURIComponent(message)}`;
    } else {
      url = `https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`;
    }
    
    window.open(url, '_blank');
  };

  const handleCopyCredentials = (u: User) => {
    const currentOrigin = window.location.origin || 'https://ais-dev-pg74g2k2lbbjzkr3zjjamw-742180616653.us-east1.run.app';
    const assignedRoles = getUserExplicitRoles(u);
    const roleLabel = assignedRoles.length > 1 ? formatUserRolesList(u) : getRoleDisplayName(u.role);
    const text = `*ERP Miauloo - Credenciales de Acceso*
Sistema: ${currentOrigin}
Empleado: ${u.name}
Usuario: ${u.username}
Contraseña / PIN: ${u.pin}
${assignedRoles.length > 1 ? 'Roles' : 'Rol'}: ${roleLabel}`;

    navigator.clipboard.writeText(text);
    setFeedback({ type: 'success', text: `¡Credenciales de @${u.username} copiadas al portapapeles!` });
    setTimeout(() => setFeedback(null), 3000);
  };

  // Cumpleaños del mes actual
  const monthlyBirthdays = useMemo(() => {
    const now = new Date();
    const curMonth = now.getMonth() + 1; // 1-12
    const curDay = now.getDate();
    return users
      .filter(u => u.active !== false && u.birthDate && u.birthDate.includes('-'))
      .map(u => {
        const parts = (u.birthDate || '').split('-');
        const month = Number(parts[1]);
        const day = Number(parts[2]);
        return { user: u, month, day, isToday: month === curMonth && day === curDay };
      })
      .filter(b => b.month === curMonth)
      .sort((a, b) => a.day - b.day);
  }, [users]);

  const monthNameEs = new Date().toLocaleDateString('es-MX', { month: 'long' });

  return (
    <div className="space-y-6">
      
      {/* Top Banner — Centro Integral de Recursos Humanos */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-[#032B4E] text-white rounded-xl shadow-md shadow-blue-900/20">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-800">Recursos Humanos (RH) y Accesos</h1>
              <p className="text-sm text-slate-500">Expedientes, altas y bajas, cumpleaños, asistencias, horas extras, nóminas, bonos, vacaciones y actividades</p>
            </div>
          </div>

          {activeHrTab === 'expedientes' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleManualSync}
                disabled={isSyncing}
                className="px-3 py-2 rounded-xl border border-slate-200 text-slate-700 bg-white hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
                title="Sincronizar expedientes con Supabase Cloud"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#032B4E] ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'Sincronizando...' : 'Sincronizar'}</span>
              </button>
              <button
                onClick={handleExportExcel}
                className="px-3 py-2 rounded-xl border border-emerald-200 text-emerald-700 bg-emerald-50/70 hover:bg-emerald-100 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Excel</span>
              </button>
              <button
                onClick={handleExportPDF}
                className="px-3 py-2 rounded-xl border border-rose-200 text-rose-700 bg-rose-50/70 hover:bg-rose-100 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
                title="Descargar listado en PDF"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>PDF</span>
              </button>
              <button
                onClick={handlePrintReport}
                className="px-3 py-2 rounded-xl border border-slate-200 text-slate-700 bg-slate-100 hover:bg-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
                title="Mandar a la impresora"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimir</span>
              </button>
              <button
                onClick={handleOpenCreate}
                className="px-4 py-2 rounded-xl bg-[#032B4E] hover:bg-[#053e6f] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>Alta de Empleado</span>
              </button>
            </div>
          )}
        </div>

        {/* Sub-navegación del Módulo RH */}
        <div className="flex flex-wrap gap-1.5 pt-3 border-t border-slate-100">
          {([
            { id: 'expedientes', label: 'Expedientes, Altas y Bajas', icon: Users },
            { id: 'asistencia', label: 'Asistencia y Horas Extras', icon: Clock },
            { id: 'nominas', label: 'Nóminas y Bonos', icon: DollarSign },
            { id: 'permisos', label: 'Permisos y Vacaciones', icon: CalendarDays },
            { id: 'actividades', label: 'Actividades', icon: ClipboardList }
          ] as const).map(tab => {
            const Icon = tab.icon;
            const isActive = activeHrTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveHrTab(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[#032B4E] text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Sub-módulos especializados de RH */}
      {activeHrTab === 'asistencia' && <HrAttendanceTab users={users} currentUser={currentUser} />}
      {activeHrTab === 'nominas' && <HrPayrollTab users={users} currentUser={currentUser} />}
      {activeHrTab === 'permisos' && <HrTimeOffTab users={users} currentUser={currentUser} />}
      {activeHrTab === 'actividades' && <HrTasksTab users={users} currentUser={currentUser} />}

      {activeHrTab === 'expedientes' && (
        <>
          {/* Alerta de Cumpleaños del Mes */}
          {monthlyBirthdays.length > 0 && (
            <div className="bg-gradient-to-r from-amber-50 via-orange-50 to-rose-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-sm shrink-0">
                  <Cake className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-xs font-black uppercase tracking-wide text-amber-900">
                    Cumpleaños de {monthNameEs}
                  </h3>
                  <div className="flex flex-wrap gap-2 mt-1">
                    {monthlyBirthdays.map(b => (
                      <span
                        key={b.user.id}
                        className={`text-xs px-2.5 py-0.5 rounded-full font-bold ${
                          b.isToday
                            ? 'bg-rose-600 text-white shadow-xs'
                            : 'bg-white text-amber-900 border border-amber-200'
                        }`}
                      >
                        {b.isToday ? 'HOY: ' : `Día ${b.day}: `}{b.user.name}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

      {feedback && (
        <div className={`p-4 rounded-xl text-sm font-medium flex items-center gap-2.5 animate-in fade-in duration-200 ${
          feedback.type === 'success' 
            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' 
            : 'bg-rose-50 text-rose-800 border border-rose-200'
        }`}>
          {feedback.type === 'success' ? <CheckCircle className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-rose-600" />}
          {feedback.text}
        </div>
      )}

      {/* Filters and Search Bar */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input 
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por nombre, usuario (@login), correo, teléfono o puesto..."
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
            >
              <option value="all">Todos los Roles</option>
              <option value="admin">Administrador</option>
              <option value="production">Producción</option>
              <option value="warehouse">Almacén</option>
              <option value="sales">Ventas</option>
              <option value="delivery">Reparto</option>
              <option value="hr">Recursos Humanos (RH)</option>
              <option value="tracking">Rastreo GPS</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
            >
              <option value="all">Todos los Estados</option>
              <option value="active">Activos</option>
              <option value="inactive">Inactivos</option>
            </select>
          </div>
        </div>
      </div>

      {/* Employees Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filteredUsers.map((u) => (
          <div 
            key={u.id}
            className={`bg-white rounded-2xl border transition-all duration-200 p-5 flex flex-col justify-between hover:shadow-md ${
              u.active ? 'border-slate-200/90' : 'border-slate-200/60 opacity-75 bg-slate-50/50'
            }`}
          >
            <div>
              {/* Header */}
              <div className="flex items-start justify-between gap-3 mb-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-full overflow-hidden bg-gradient-to-tr from-purple-500 to-indigo-600 p-0.5 shadow-sm flex items-center justify-center shrink-0">
                    {u.avatarUrl ? (
                      <img src={u.avatarUrl} alt={u.name} className="w-full h-full object-cover rounded-full bg-white" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="w-full h-full bg-white rounded-full flex items-center justify-center text-purple-700 font-bold text-lg">
                        {u.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-800 text-base leading-snug">{u.name}</h3>
                    <p className="text-xs font-mono text-slate-500 font-medium">@{u.username}</p>
                  </div>
                </div>

                <div className="shrink-0 flex flex-col items-end gap-1 max-w-[52%]">
                  <div className="flex flex-wrap justify-end gap-1">
                    {getUserExplicitRoles(u).map((r) => (
                      <React.Fragment key={r}>{getRoleBadge(r)}</React.Fragment>
                    ))}
                  </div>
                  <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                    u.active ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-500 border border-slate-200'
                  }`}>
                    {u.active ? 'Activo' : 'Inactivo'}
                  </span>
                </div>
              </div>

              {/* Job and Department */}
              {(u.jobTitle || u.department) && (
                <div className="bg-slate-50 rounded-xl px-3 py-2 text-xs text-slate-600 mb-3 flex items-center gap-2">
                  <Briefcase className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-medium text-slate-700">{u.jobTitle || 'Empleado'}</span>
                  {u.department && <span className="text-slate-400">· {u.department}</span>}
                </div>
              )}

              {/* Contact Info */}
              <div className="space-y-1.5 text-xs text-slate-600 mb-3 border-t border-slate-100 pt-3">
                {u.email && (
                  <div className="flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{u.email}</span>
                  </div>
                )}
                {u.phone && (
                  <div className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{u.phone}</span>
                  </div>
                )}
                <div className="flex items-center gap-2 pt-0.5 text-purple-700 font-mono text-[11px]">
                  <KeyRound className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                  <span>PIN de Acceso: <strong>•••• (Configurado)</strong></span>
                </div>
                {(u.baseSalary || u.hireDate || u.birthDate || u.workSchedule) && (
                  <div className="flex flex-wrap gap-1.5 pt-1.5">
                    {Number(u.baseSalary || 0) > 0 && (
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                        ${Number(u.baseSalary).toLocaleString()} / {u.paymentPeriod || 'Quincenal'}
                      </span>
                    )}
                    {u.hireDate && (
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200 font-semibold">
                        Alta: {u.hireDate}
                      </span>
                    )}
                    {u.birthDate && (
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                        Cumple: {u.birthDate.slice(5)}
                      </span>
                    )}
                    {u.workSchedule && (
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                        {u.workSchedule}
                      </span>
                    )}
                  </div>
                )}
                {!u.active && (u.terminationDate || u.terminationReason) && (
                  <div className="mt-1.5 p-2 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-800">
                    <strong>Baja{u.terminationDate ? ` (${u.terminationDate})` : ''}:</strong> {u.terminationReason || 'Inactivo'}
                  </div>
                )}
              </div>

              {/* Permissions Tags */}
              <div className="border-t border-slate-100 pt-2 mb-3">
                <span className="text-[11px] font-semibold text-slate-400 block mb-1.5">Permisos activos:</span>
                <div className="flex flex-wrap gap-1">
                  {stripRoleTokens(u.permissions).slice(0, 4).map((p) => (
                    <span key={p} className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                      {p}
                    </span>
                  ))}
                  {stripRoleTokens(u.permissions).length > 4 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 font-bold">
                      +{stripRoleTokens(u.permissions).length - 4} más
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Actions Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
              <div className="flex items-center gap-1.5">
                {u.active ? (
                  <button
                    onClick={() => handleOpenTerminationModal(u)}
                    className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors text-rose-700 bg-rose-50/70 hover:bg-rose-100 border-rose-200 cursor-pointer"
                    title="Registrar baja formal conservando el historial"
                  >
                    <UserX className="w-3.5 h-3.5" />
                    <span>Dar Baja</span>
                  </button>
                ) : (
                  <button
                    onClick={() => handleToggleActive(u)}
                    className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border-emerald-200 cursor-pointer"
                    title="Reactivar empleado"
                  >
                    <CheckCircle className="w-3.5 h-3.5" />
                    <span>Reactivar</span>
                  </button>
                )}

                <button
                  onClick={() => handleShareCredentialsWhatsApp(u)}
                  className="px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
                  title="Compartir link del sistema, usuario y contraseña por WhatsApp"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                  <span>WhatsApp</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => handleOpenView(u)}
                  className="p-1.5 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg border border-slate-200 transition-colors"
                  title="Ver detalles completos del empleado"
                >
                  <Eye className="w-4 h-4" />
                </button>

                <button
                  onClick={() => handleCopyCredentials(u)}
                  className="p-1.5 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg border border-slate-200 transition-colors"
                  title="Copiar credenciales al portapapeles"
                >
                  <Copy className="w-4 h-4" />
                </button>

                <button
                  onClick={() => handleOpenEdit(u)}
                  className="p-1.5 text-slate-600 hover:text-purple-600 hover:bg-purple-50 rounded-lg border border-slate-200 transition-colors"
                  title="Editar datos y credenciales"
                >
                  <Edit className="w-4 h-4" />
                </button>

                {u.id !== currentUser.id && (
                  <button
                    onClick={() => handleDelete(u)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg border border-slate-200 transition-colors"
                    title="Eliminar empleado"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* MODAL CREAR / EDITAR EMPLEADO */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
            
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-purple-500/10 via-indigo-500/5 to-transparent">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center shadow-md shadow-purple-600/20">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-800">
                    {editingUser ? 'Editar Empleado y Credenciales' : 'Registrar Nuevo Empleado'}
                  </h2>
                  <p className="text-xs text-slate-500">Asigna nombre de usuario, contraseña segura y permisos de operación</p>
                </div>
              </div>
              <button 
                onClick={() => setShowModal(false)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} autoComplete="off" className="p-6 overflow-y-auto space-y-5 flex-1 text-slate-700">
              {feedback?.type === 'error' && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-semibold flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{feedback.text}</span>
                </div>
              )}
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Nombre Completo *</label>
                  <input 
                    type="text"
                    name="emp_full_name"
                    autoComplete="off"
                    required
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (!editingUser && !username) {
                        setUsername(e.target.value.toLowerCase().replace(/\s+/g, '_').slice(0, 12));
                      }
                    }}
                    placeholder="Ej. Roberto Morales García"
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 font-medium text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Nombre de Usuario (Login) *</label>
                  <input 
                    type="text"
                    name="emp_login_handle"
                    autoComplete="off"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s+/g, '_'))}
                    placeholder="ej. r_morales"
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Correo Electrónico</label>
                  <input 
                    type="email"
                    name="emp_contact_email"
                    autoComplete="off"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Opcional (si se deja vacío usa usuario@miauloo.com)"
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Teléfono / WhatsApp</label>
                  <input 
                    type="tel"
                    name="emp_phone_number"
                    autoComplete="off"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Ej. 55-4433-2211"
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Rol Principal en el Sistema *</label>
                  <select
                    value={role}
                    onChange={(e) => handleRoleChange(e.target.value as RoleType)}
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                  >
                    <option value="admin">Administrador (Acceso Total)</option>
                    <option value="production">Producción (Fórmulas y Órdenes)</option>
                    <option value="warehouse">Almacén (Stock, Kárdex, Compras, Proveedores)</option>
                    <option value="sales">Ventas (Cotizaciones, POS, Cobranza, Notas)</option>
                    <option value="delivery">Reparto (Rutas, Evidencias, Cobros)</option>
                    <option value="hr">Recursos Humanos (Expedientes, Asistencia, Nóminas, Vacaciones, Actividades)</option>
                    <option value="tracking">Rastreo GPS (Mapa en Vivo, Recorridos y Geo-sellos de Entrega)</option>
                  </select>
                </div>

                {/* Multi-role selection grid */}
                <div className="md:col-span-2 p-3.5 bg-indigo-50/60 border border-indigo-200/80 rounded-xl space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
                      <div>
                        <span className="text-xs font-bold text-slate-800 block">
                          Roles Adicionales Permitidos (Cambio directo desde Dashboard)
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Marca los módulos extra a los que puede cambiar este empleado sin cerrar sesión.
                        </span>
                      </div>
                    </div>
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-600 text-white">
                      {role === 'admin'
                        ? 'Admin: Acceso total (7 roles)'
                        : `${selectedRoles.length} ${selectedRoles.length === 1 ? 'rol asignado' : 'roles asignados'}`}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                    {ALL_ROLE_TYPES.map((r) => {
                      const isPrimary = r === role;
                      const isChecked = role === 'admin' || isPrimary || selectedRoles.includes(r);
                      return (
                        <label
                          key={r}
                          className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs transition-all ${
                            isPrimary
                              ? 'bg-indigo-600 text-white border-indigo-700 font-bold shadow-xs cursor-default'
                              : isChecked
                                ? 'bg-white border-indigo-400 text-indigo-900 font-semibold shadow-2xs cursor-pointer'
                                : 'bg-white/80 border-slate-200 text-slate-600 hover:bg-white hover:border-indigo-300 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              disabled={isPrimary || role === 'admin'}
                              onChange={() => handleToggleAssignedRole(r)}
                              className="rounded text-indigo-600 focus:ring-indigo-500 w-3.5 h-3.5 shrink-0"
                            />
                            <span className="truncate">{ROLE_DISPLAY_META[r].shortLabel}</span>
                          </div>
                          {isPrimary && (
                            <span className="text-[9px] uppercase tracking-wide bg-white/20 px-1.5 py-0.5 rounded shrink-0">
                              Principal
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Puesto / Cargo</label>
                  <input 
                    type="text"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder="Ej. Supervisor de Calidad"
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Departamento</label>
                  <input 
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Ej. Planta de Producción"
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                  />
                </div>

                <div className="flex items-center gap-3 pt-4">
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={active} 
                      onChange={(e) => setActive(e.target.checked)} 
                      className="sr-only peer" 
                    />
                    <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-purple-600"></div>
                    <span className="ml-3 text-xs font-semibold text-slate-700">
                      {active ? 'Empleado Activo' : 'Empleado Dado de Baja / Inactivo'}
                    </span>
                  </label>
                </div>

              </div>

              {/* Datos de Expediente RH (Fase 2) */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                <div className="flex items-center gap-2 text-slate-800 font-bold text-xs uppercase tracking-wide">
                  <Calendar className="w-4 h-4 text-[#032B4E]" />
                  <span>Expediente de Recursos Humanos (Sueldo, Cumpleaños, Datos Fiscales)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Fecha de Nacimiento (Cumpleaños)</label>
                    <input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Fecha de Alta / Ingreso</label>
                    <input type="date" value={hireDate} onChange={(e) => setHireDate(e.target.value)} className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Horario Laboral</label>
                    <input type="text" value={workSchedule} onChange={(e) => setWorkSchedule(e.target.value)} placeholder="L-V 08:00 - 17:00" className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs" />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Sueldo Base ($ MXN)</label>
                    <input type="number" step="0.01" min="0" value={baseSalary} onChange={(e) => setBaseSalary(e.target.value)} placeholder="Ej. 4500" className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Periodicidad de Nómina</label>
                    <select value={paymentPeriod} onChange={(e) => setPaymentPeriod(e.target.value as any)} className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs">
                      <option value="Semanal">Semanal</option>
                      <option value="Quincenal">Quincenal</option>
                      <option value="Mensual">Mensual</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tarifa Hora Extra ($ / hr)</label>
                    <input type="number" step="0.01" min="0" value={overtimeHourlyRate} onChange={(e) => setOvertimeHourlyRate(e.target.value)} placeholder="Opcional (auto)" className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs" />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">RFC</label>
                    <input type="text" value={rfc} onChange={(e) => setRfc(e.target.value.toUpperCase())} placeholder="RFC 13 caracteres" className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono uppercase" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">CURP</label>
                    <input type="text" value={curp} onChange={(e) => setCurp(e.target.value.toUpperCase())} placeholder="CURP 18 caracteres" className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono uppercase" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">NSS (IMSS)</label>
                    <input type="text" value={nss} onChange={(e) => setNss(e.target.value)} placeholder="11 dígitos" className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono" />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Contacto de Emergencia (Nombre y Teléfono)</label>
                  <input type="text" value={emergencyContact} onChange={(e) => setEmergencyContact(e.target.value)} placeholder="Ej. María López (Esposa) - 427 123 4567" className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs" />
                </div>
              </div>

              {/* Password & Security Card */}
              <div className="p-4 bg-purple-50/60 rounded-xl border border-purple-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-slate-800 font-semibold text-sm">
                    <Lock className="w-4 h-4 text-purple-600" />
                    <span>Contraseña / PIN de Acceso Seguro</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => generateSecurePin(6)}
                    className="text-xs text-purple-700 bg-purple-100 hover:bg-purple-200 px-2.5 py-1 rounded-lg font-bold flex items-center gap-1.5 transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-purple-600" />
                    Generar Clave Aleatoria
                  </button>
                </div>

                <div className="relative flex items-center">
                  <input 
                    type={showPin ? 'text' : 'password'}
                    name="emp_access_pin"
                    autoComplete="new-password"
                    required
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="Contraseña o PIN seguro..."
                    className="w-full px-3.5 pr-10 py-2.5 bg-white border border-purple-300 rounded-xl text-sm font-mono tracking-wider focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 font-bold text-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin(!showPin)}
                    className="absolute right-3 text-slate-400 hover:text-slate-600"
                  >
                    {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  Esta clave será requerida en la pantalla de inicio de sesión o cambio de rol.
                </p>
              </div>

              {/* Granular Permissions Checklist */}
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-2 flex items-center justify-between">
                  <span>Permisos Específicos por Módulo</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedPermissions.length === AVAILABLE_PERMISSIONS.length) {
                        setSelectedPermissions([]);
                      } else {
                        setSelectedPermissions(AVAILABLE_PERMISSIONS.map(p => p.id));
                      }
                    }}
                    className="text-purple-600 hover:underline text-[11px] font-bold"
                  >
                    {selectedPermissions.length === AVAILABLE_PERMISSIONS.length ? 'Deseleccionar todos' : 'Seleccionar todos'}
                  </button>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 max-h-48 overflow-y-auto">
                  {AVAILABLE_PERMISSIONS.map((perm) => (
                    <label 
                      key={perm.id}
                      className={`flex items-center gap-2.5 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                        selectedPermissions.includes(perm.id) 
                          ? 'bg-purple-50 border-purple-300 text-purple-900 font-semibold' 
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <input 
                        type="checkbox"
                        checked={selectedPermissions.includes(perm.id)}
                        onChange={() => handleTogglePermission(perm.id)}
                        className="rounded text-purple-600 focus:ring-purple-500 w-4 h-4"
                      />
                      <span>{perm.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Notes & Internal Observations */}
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Notas / Observaciones Internas
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Información adicional del empleado, horario laboral, observaciones de contrato o responsabilidades..."
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                />
              </div>

              {/* Footer */}
              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (!name || !username || !pin) {
                      alert('Completa al menos el nombre, usuario y clave para generar el mensaje de WhatsApp.');
                      return;
                    }
                    const tempUser: User = {
                      id: editingUser?.id || 'temp',
                      name,
                      username,
                      email,
                      phone,
                      role,
                      roles: Array.from(new Set<RoleType>([role, ...selectedRoles])),
                      pin,
                      active,
                      jobTitle,
                      department,
                      notes,
                      permissions: stripRoleTokens(selectedPermissions)
                    };
                    handleShareCredentialsWhatsApp(tempUser);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-bold flex items-center gap-1.5 transition-colors"
                  title="Enviar credenciales generadas directamente al WhatsApp"
                >
                  <MessageSquare className="w-4 h-4 text-emerald-600" />
                  <span>Compartir por WhatsApp</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-sm font-medium hover:bg-slate-50 transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold shadow-md shadow-purple-600/20 flex items-center gap-2 transition-colors"
                  >
                    <Check className="w-4 h-4" />
                    <span>{editingUser ? 'Guardar Cambios' : 'Crear Empleado'}</span>
                  </button>
                </div>
              </div>

            </form>

          </div>
        </div>
      )}

      {/* MODAL DETALLES DEL EMPLEADO (VIEW MODAL) */}
      {showViewModal && viewingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col my-auto">
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-purple-500/10 via-indigo-500/5 to-transparent">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full overflow-hidden bg-gradient-to-tr from-purple-500 to-indigo-600 p-0.5 shadow-sm flex items-center justify-center shrink-0">
                  {viewingUser.avatarUrl ? (
                    <img src={viewingUser.avatarUrl} alt={viewingUser.name} className="w-full h-full object-cover rounded-full bg-white" referrerPolicy="no-referrer" />
                  ) : (
                    <div className="w-full h-full bg-white rounded-full flex items-center justify-center text-purple-700 font-bold text-xl">
                      {viewingUser.name.charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-800 leading-tight">{viewingUser.name}</h2>
                  <p className="text-xs font-mono text-slate-500">@{viewingUser.username}</p>
                </div>
              </div>
              <button 
                onClick={() => setShowViewModal(false)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs text-slate-700 overflow-y-auto max-h-[70vh]">
              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200/80">
                <div>
                  <span className="font-semibold text-slate-500 block">
                    {getUserExplicitRoles(viewingUser).length > 1 ? 'Roles Asignados:' : 'Rol / Función:'}
                  </span>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {getUserExplicitRoles(viewingUser).map((r) => (
                      <React.Fragment key={r}>{getRoleBadge(r)}</React.Fragment>
                    ))}
                  </div>
                </div>
                <div>
                  <span className="font-semibold text-slate-500 block">Estado del Usuario:</span>
                  <span className={`inline-block mt-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                    viewingUser.active ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-500 border border-slate-200'
                  }`}>
                    {viewingUser.active ? '● Activo en Sistema' : '○ Inactivo / Bloqueado'}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-slate-500 block">Puesto / Cargo:</span>
                  <p className="font-medium text-slate-800 text-sm mt-0.5">{viewingUser.jobTitle || 'No especificado'}</p>
                </div>
                <div>
                  <span className="font-semibold text-slate-500 block">Departamento:</span>
                  <p className="font-medium text-slate-800 text-sm mt-0.5">{viewingUser.department || 'General'}</p>
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-3">
                <h4 className="font-bold text-slate-800 uppercase tracking-wider text-[10px]">Expediente de Recursos Humanos</h4>
                <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                  <div><span className="text-slate-500 block">Sueldo Base:</span><strong>${Number(viewingUser.baseSalary || 0).toLocaleString()} ({viewingUser.paymentPeriod || 'Quincenal'})</strong></div>
                  <div><span className="text-slate-500 block">Horario:</span><strong>{viewingUser.workSchedule || 'No especificado'}</strong></div>
                  <div><span className="text-slate-500 block">Fecha de Alta:</span><strong>{viewingUser.hireDate || 'No registrada'}</strong></div>
                  <div><span className="text-slate-500 block">Cumpleaños:</span><strong>{viewingUser.birthDate || 'No registrado'}</strong></div>
                  <div><span className="text-slate-500 block">Vacaciones LFT / año:</span><strong className="text-cyan-700">{getLegalVacationDays(viewingUser.hireDate).entitledDays} días</strong></div>
                  <div><span className="text-slate-500 block">RFC / NSS:</span><strong className="font-mono">{viewingUser.rfc || 'N/A'} / {viewingUser.nss || 'N/A'}</strong></div>
                  {viewingUser.curp && <div className="col-span-2"><span className="text-slate-500">CURP: </span><strong className="font-mono">{viewingUser.curp}</strong></div>}
                  {viewingUser.emergencyContact && <div className="col-span-2"><span className="text-slate-500">Emergencia: </span><strong>{viewingUser.emergencyContact}</strong></div>}
                </div>
                {viewingUser.terminationDate && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800">
                    <strong>Baja registrada el {viewingUser.terminationDate}:</strong> {viewingUser.terminationReason || 'Sin motivo especificado'}
                  </div>
                )}
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-3">
                <h4 className="font-bold text-slate-800 uppercase tracking-wider text-[10px]">Información de Contacto</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100 flex items-center gap-2">
                    <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="truncate">{viewingUser.email || 'Sin correo'}</span>
                  </div>
                  <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100 flex items-center gap-2">
                    <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>{viewingUser.phone || 'Sin teléfono'}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-3">
                <h4 className="font-bold text-slate-800 uppercase tracking-wider text-[10px]">Credenciales de Acceso</h4>
                <div className="bg-purple-50/70 p-3 rounded-xl border border-purple-200 flex items-center justify-between">
                  <div>
                    <span className="text-[11px] text-purple-700 font-semibold block">PIN / Clave de Acceso</span>
                    <span className="font-mono font-bold text-sm text-purple-950">{viewingUser.pin}</span>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => handleCopyCredentials(viewingUser)}
                      className="px-2.5 py-1.5 bg-white border border-purple-200 rounded-lg text-purple-800 text-xs font-semibold hover:bg-purple-100 flex items-center gap-1"
                    >
                      <Copy className="w-3.5 h-3.5" /> Copiar
                    </button>
                    <button
                      onClick={() => handleShareCredentialsWhatsApp(viewingUser)}
                      className="px-2.5 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold hover:bg-emerald-700 flex items-center gap-1 shadow-sm"
                    >
                      <MessageSquare className="w-3.5 h-3.5" /> WhatsApp
                    </button>
                  </div>
                </div>
              </div>

              {viewingUser.notes && (
                <div className="space-y-1 border-t border-slate-100 pt-3">
                  <h4 className="font-bold text-slate-800 uppercase tracking-wider text-[10px]">Observaciones / Notas Internas</h4>
                  <p className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-700 whitespace-pre-wrap">
                    {viewingUser.notes}
                  </p>
                </div>
              )}

              <div className="space-y-2 border-t border-slate-100 pt-3">
                <h4 className="font-bold text-slate-800 uppercase tracking-wider text-[10px]">Permisos de Módulos</h4>
                <div className="flex flex-wrap gap-1.5">
                  {stripRoleTokens(viewingUser.permissions).map((p) => (
                    <span key={p} className="px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-medium">
                      {p}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-between items-center shrink-0">
              <button
                onClick={() => {
                  setShowViewModal(false);
                  handleOpenEdit(viewingUser);
                }}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm"
              >
                <Edit className="w-3.5 h-3.5" /> Editar Datos
              </button>
              <button
                onClick={() => setShowViewModal(false)}
                className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-xl text-xs font-semibold"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL REGISTRAR BAJA FORMAL DE EMPLEADO */}
      {terminatingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden">
            <div className="bg-rose-700 text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserX className="w-5 h-5" />
                <h3 className="font-bold text-sm">Registrar Baja de Empleado</h3>
              </div>
              <button onClick={() => setTerminatingUser(null)} className="p-1 hover:bg-white/10 rounded-lg cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleConfirmTermination} className="p-5 space-y-4 text-xs">
              <p className="text-slate-600">
                Se desactivará el acceso al sistema de <strong className="text-slate-900">{terminatingUser.name}</strong> y quedará registrada su baja en el expediente (conservando todo su historial de nóminas y asistencias).
              </p>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Fecha de Baja *</label>
                <input
                  type="date"
                  required
                  value={terminationDateInput}
                  onChange={e => setTerminationDateInput(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Motivo de Baja *</label>
                <select
                  value={terminationReasonInput}
                  onChange={e => setTerminationReasonInput(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white mb-2"
                >
                  <option value="Renuncia voluntaria">Renuncia voluntaria</option>
                  <option value="Término de contrato">Término de contrato</option>
                  <option value="Separación / Despido">Separación / Despido</option>
                  <option value="Abandono laboral">Abandono laboral</option>
                  <option value="Reestructuración">Reestructuración</option>
                </select>
                <input
                  type="text"
                  value={terminationReasonInput}
                  onChange={e => setTerminationReasonInput(e.target.value)}
                  placeholder="O escribe el motivo específico..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setTerminatingUser(null)} className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-700 cursor-pointer">Cancelar</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer">Confirmar Baja</button>
              </div>
            </form>
          </div>
        </div>
      )}

        </>
      )}

    </div>
  );
};
