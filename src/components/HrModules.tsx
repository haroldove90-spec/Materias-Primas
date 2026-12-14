import React, { useState, useEffect, useMemo } from 'react';
import {
  Clock, DollarSign, CalendarDays, ClipboardList, Plus, Edit, Trash2,
  CheckCircle2, XCircle, Printer, Download, FileText, RefreshCw, Search,
  X, Save, Play, Check, AlertTriangle, LogIn, LogOut, Award, Sparkles
} from 'lucide-react';
import {
  User,
  AttendanceRecord,
  PayrollRecord,
  TimeOffRequest,
  EmployeeTask
} from '../types';
import { MockDatabase } from '../data';
import {
  fetchHrAttendanceFromSupabase,
  saveHrAttendanceToSupabase,
  deleteHrAttendanceInSupabase,
  fetchHrPayrollsFromSupabase,
  saveHrPayrollToSupabase,
  deleteHrPayrollInSupabase,
  fetchHrTimeOffFromSupabase,
  saveHrTimeOffToSupabase,
  deleteHrTimeOffInSupabase,
  fetchHrEmployeeTasksFromSupabase,
  saveHrEmployeeTaskToSupabase,
  deleteHrEmployeeTaskInSupabase
} from '../services/supabaseService';
import {
  exportToExcel,
  exportToPDF,
  printTableReport,
  printPayrollReceipt,
  exportPayrollReceiptToPDF
} from '../utils/exportUtils';

const todayISO = () => new Date().toISOString().split('T')[0];

const nowHHMM = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

function computeHoursBetween(checkIn?: string, checkOut?: string): { worked: number; overtime: number } {
  if (!checkIn || !checkOut) return { worked: 0, overtime: 0 };
  const [h1, m1] = checkIn.split(':').map(Number);
  const [h2, m2] = checkOut.split(':').map(Number);
  if ([h1, m1, h2, m2].some(n => Number.isNaN(n))) return { worked: 0, overtime: 0 };
  let diffMins = (h2 * 60 + m2) - (h1 * 60 + m1);
  if (diffMins < 0) diffMins += 24 * 60; // turno nocturno
  const worked = Math.round((diffMins / 60) * 100) / 100;
  const overtime = worked > 8 ? Math.round((worked - 8) * 100) / 100 : 0;
  return { worked, overtime };
}

function calcInclusiveDays(start: string, end: string): number {
  if (!start || !end) return 1;
  const s = new Date(`${start}T00:00:00`);
  const e = new Date(`${end}T00:00:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 1;
  const diff = Math.floor((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  return Math.max(1, diff);
}

// Vacaciones de Ley en México (reforma LFT "Vacaciones Dignas")
export function getLegalVacationDays(hireDate?: string): { years: number; entitledDays: number } {
  if (!hireDate) return { years: 0, entitledDays: 12 };
  const start = new Date(`${hireDate}T00:00:00`);
  if (Number.isNaN(start.getTime())) return { years: 0, entitledDays: 12 };
  const now = new Date();
  let years = now.getFullYear() - start.getFullYear();
  const mDiff = now.getMonth() - start.getMonth();
  if (mDiff < 0 || (mDiff === 0 && now.getDate() < start.getDate())) {
    years--;
  }
  years = Math.max(0, years);
  if (years <= 1) return { years, entitledDays: 12 };
  if (years === 2) return { years, entitledDays: 14 };
  if (years === 3) return { years, entitledDays: 16 };
  if (years === 4) return { years, entitledDays: 18 };
  if (years === 5) return { years, entitledDays: 20 };
  const extraBlocks = Math.floor((years - 1) / 5);
  return { years, entitledDays: 20 + extraBlocks * 2 };
}

interface HrTabProps {
  users: User[];
  currentUser: User;
}

// ============================================================================
// 1. ASISTENCIA, ENTRADAS / SALIDAS Y HORAS EXTRAS
// ============================================================================
export const HrAttendanceTab: React.FC<HrTabProps> = ({ users, currentUser }) => {
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [employeeFilter, setEmployeeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().split('T')[0];
  });
  const [dateTo, setDateTo] = useState(todayISO());

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<AttendanceRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AttendanceRecord | null>(null);

  // Form
  const [employeeId, setEmployeeId] = useState('');
  const [date, setDate] = useState(todayISO());
  const [checkIn, setCheckIn] = useState('08:00');
  const [checkOut, setCheckOut] = useState('17:00');
  const [workedHours, setWorkedHours] = useState('8');
  const [overtimeHours, setOvertimeHours] = useState('0');
  const [status, setStatus] = useState<AttendanceRecord['status']>('puntual');
  const [notes, setNotes] = useState('');

  const activeUsers = useMemo(() => users.filter(u => u.active !== false), [users]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 3500);
  };

  const loadAttendance = async (manual = false) => {
    if (manual) setIsSyncing(true);
    const local = MockDatabase.getAttendanceRecords();
    setRecords(local);
    try {
      const res = await fetchHrAttendanceFromSupabase();
      if (res.success && res.data) {
        MockDatabase.saveAttendanceRecords(res.data);
        setRecords(res.data);
        if (manual) showToast('success', `${res.data.length} registros de asistencia sincronizados.`);
      } else if (manual) {
        showToast('error', res.error || 'Aún no existe la tabla hr_attendance en Supabase (ejecuta el SQL Fase 2).');
      }
    } catch {
      if (manual) showToast('error', 'Error de conexión con Supabase.');
    } finally {
      if (manual) setIsSyncing(false);
    }
  };

  useEffect(() => {
    loadAttendance(false);
  }, []);

  const persistRecord = async (rec: AttendanceRecord, isEdit: boolean) => {
    const current = MockDatabase.getAttendanceRecords();
    const updated = isEdit
      ? current.map(r => r.id === rec.id ? rec : r)
      : [rec, ...current];
    MockDatabase.saveAttendanceRecords(updated);
    setRecords(updated);
    MockDatabase.addAuditLog(
      currentUser.name,
      isEdit ? 'Actualizó asistencia' : 'Registró asistencia',
      'Recursos Humanos',
      `${rec.employeeName} (${rec.date}) • ${rec.checkIn || '-'} a ${rec.checkOut || '-'} • H.Extras: ${rec.overtimeHours}`
    );
    const res = await saveHrAttendanceToSupabase(rec);
    if (res.success) {
      showToast('success', `Asistencia de ${rec.employeeName} guardada y sincronizada.`);
    } else {
      showToast('success', `Asistencia guardada localmente (sincroniza en Supabase al ejecutar el SQL Fase 2).`);
    }
  };

  // Quick Check-in / Check-out for today
  const handleQuickPunch = async (emp: User, mode: 'in' | 'out') => {
    const today = todayISO();
    const time = nowHHMM();
    const existing = records.find(r => r.employeeId === emp.id && r.date === today);

    if (mode === 'in') {
      const rec: AttendanceRecord = existing
        ? { ...existing, checkIn: time, status: existing.status || 'puntual' }
        : {
            id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            employeeId: emp.id,
            employeeName: emp.name,
            date: today,
            checkIn: time,
            checkOut: '',
            workedHours: 0,
            overtimeHours: 0,
            status: 'puntual',
            notes: 'Entrada registrada con reloj checador rápido',
            createdAt: new Date().toISOString()
          };
      await persistRecord(rec, Boolean(existing));
    } else {
      const inTime = existing?.checkIn || '08:00';
      const calc = computeHoursBetween(inTime, time);
      const rec: AttendanceRecord = existing
        ? { ...existing, checkOut: time, workedHours: calc.worked, overtimeHours: calc.overtime }
        : {
            id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            employeeId: emp.id,
            employeeName: emp.name,
            date: today,
            checkIn: inTime,
            checkOut: time,
            workedHours: calc.worked,
            overtimeHours: calc.overtime,
            status: 'puntual',
            notes: 'Salida registrada con reloj checador rápido',
            createdAt: new Date().toISOString()
          };
      await persistRecord(rec, Boolean(existing));
    }
  };

  const openCreate = () => {
    setEditing(null);
    setEmployeeId(activeUsers[0]?.id || users[0]?.id || '');
    setDate(todayISO());
    setCheckIn('08:00');
    setCheckOut('17:00');
    const calc = computeHoursBetween('08:00', '17:00');
    setWorkedHours(String(calc.worked));
    setOvertimeHours(String(calc.overtime));
    setStatus('puntual');
    setNotes('');
    setShowModal(true);
  };

  const openEdit = (r: AttendanceRecord) => {
    setEditing(r);
    setEmployeeId(r.employeeId);
    setDate(r.date);
    setCheckIn(r.checkIn || '');
    setCheckOut(r.checkOut || '');
    setWorkedHours(String(r.workedHours || 0));
    setOvertimeHours(String(r.overtimeHours || 0));
    setStatus(r.status);
    setNotes(r.notes || '');
    setShowModal(true);
  };

  const handleTimeChange = (newIn: string, newOut: string) => {
    setCheckIn(newIn);
    setCheckOut(newOut);
    if (newIn && newOut) {
      const calc = computeHoursBetween(newIn, newOut);
      setWorkedHours(String(calc.worked));
      setOvertimeHours(String(calc.overtime));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = users.find(u => u.id === employeeId);
    if (!emp || !date) {
      showToast('error', 'Selecciona un empleado y fecha.');
      return;
    }
    const rec: AttendanceRecord = {
      id: editing ? editing.id : `att-${Date.now()}`,
      employeeId: emp.id,
      employeeName: emp.name,
      date,
      checkIn: status === 'falta' || status === 'vacaciones' || status === 'descanso' ? '' : checkIn,
      checkOut: status === 'falta' || status === 'vacaciones' || status === 'descanso' ? '' : checkOut,
      workedHours: Number(workedHours || 0),
      overtimeHours: Number(overtimeHours || 0),
      status,
      notes: notes.trim(),
      createdAt: editing?.createdAt || new Date().toISOString()
    };
    setShowModal(false);
    await persistRecord(rec, Boolean(editing));
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const updated = records.filter(r => r.id !== deleteTarget.id);
    MockDatabase.saveAttendanceRecords(updated);
    setRecords(updated);
    await deleteHrAttendanceInSupabase(deleteTarget.id);
    setDeleteTarget(null);
    showToast('success', 'Registro de asistencia eliminado.');
  };

  const filtered = useMemo(() => {
    return records.filter(r => {
      const matchEmp = employeeFilter === 'all' || r.employeeId === employeeFilter;
      const matchStatus = statusFilter === 'all' || r.status === statusFilter;
      const matchFrom = !dateFrom || r.date >= dateFrom;
      const matchTo = !dateTo || r.date <= dateTo;
      const matchSearch = !searchTerm.trim() ||
        r.employeeName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (r.notes || '').toLowerCase().includes(searchTerm.toLowerCase());
      return matchEmp && matchStatus && matchFrom && matchTo && matchSearch;
    }).sort((a, b) => b.date.localeCompare(a.date));
  }, [records, employeeFilter, statusFilter, dateFrom, dateTo, searchTerm]);

  const kpis = useMemo(() => {
    return {
      puntuales: filtered.filter(r => r.status === 'puntual').length,
      retardos: filtered.filter(r => r.status === 'retardo').length,
      faltas: filtered.filter(r => r.status === 'falta').length,
      totalExtra: Math.round(filtered.reduce((acc, r) => acc + Number(r.overtimeHours || 0), 0) * 100) / 100
    };
  }, [filtered]);

  const exportCols = ['Fecha', 'Empleado', 'Entrada', 'Salida', 'Horas Lab.', 'Horas Extras', 'Estatus', 'Observaciones'];
  const exportRows = filtered.map(r => [
    r.date,
    r.employeeName,
    r.checkIn || '-',
    r.checkOut || '-',
    `${r.workedHours} h`,
    `${r.overtimeHours} h`,
    r.status.toUpperCase(),
    r.notes || '-'
  ]);

  const statusPill = (s: AttendanceRecord['status']) => {
    const map: Record<AttendanceRecord['status'], string> = {
      puntual: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      retardo: 'bg-amber-100 text-amber-800 border-amber-200',
      falta: 'bg-rose-100 text-rose-800 border-rose-200',
      permiso: 'bg-blue-100 text-blue-800 border-blue-200',
      vacaciones: 'bg-cyan-100 text-cyan-800 border-cyan-200',
      incapacidad: 'bg-purple-100 text-purple-800 border-purple-200',
      descanso: 'bg-slate-100 text-slate-700 border-slate-200'
    };
    return `px-2 py-0.5 rounded-full text-[11px] font-bold uppercase border ${map[s] || map.puntual}`;
  };

  return (
    <div className="space-y-5">
      {feedback && (
        <div className={`p-3.5 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
          feedback.type === 'success' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'
        }`}>
          {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Reloj Checador Rápido Hoy */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-black text-slate-800 flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#032B4E]" />
              Reloj Checador Rápido — Hoy ({todayISO()})
            </h3>
            <p className="text-xs text-slate-500">Marca entrada o salida con un clic; el sistema calcula horas trabajadas y horas extras automáticamente (jornada base 8 hrs).</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => loadAttendance(true)} disabled={isSyncing} className="px-3 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} /> Sincronizar
            </button>
            <button onClick={() => exportToExcel(filtered.map(r => ({ Fecha: r.date, Empleado: r.employeeName, Entrada: r.checkIn || '', Salida: r.checkOut || '', Horas: r.workedHours, HorasExtras: r.overtimeHours, Estatus: r.status, Notas: r.notes || '' })), `Asistencia_Miauloo_${todayISO()}`)} className="px-3 py-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <Download className="w-3.5 h-3.5" /> Excel
            </button>
            <button onClick={() => exportToPDF('Control de Asistencia y Horas Extras - Miauloo RH', exportCols, exportRows, `Asistencia_Miauloo_${todayISO()}`)} className="px-3 py-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <FileText className="w-3.5 h-3.5" /> PDF
            </button>
            <button onClick={() => printTableReport('Control de Asistencia y Horas Extras - Miauloo RH', exportCols, exportRows, `Asistencia_Miauloo_${todayISO()}`)} className="px-3 py-2 rounded-xl bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <Printer className="w-3.5 h-3.5" /> Imprimir
            </button>
            <button onClick={openCreate} className="px-3.5 py-2 rounded-xl bg-[#032B4E] hover:bg-[#053e6f] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer">
              <Plus className="w-4 h-4" /> Registrar Asistencia
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {activeUsers.map(emp => {
            const todayRec = records.find(r => r.employeeId === emp.id && r.date === todayISO());
            return (
              <div key={emp.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-800 truncate">{emp.name}</div>
                  <div className="text-[11px] text-slate-500">
                    {todayRec ? (
                      <span>
                        Ent: <strong className="text-emerald-700">{todayRec.checkIn || '--:--'}</strong> • Sal: <strong className="text-blue-700">{todayRec.checkOut || '--:--'}</strong>
                        {todayRec.overtimeHours > 0 && <span className="ml-1 text-amber-700 font-bold">(+{todayRec.overtimeHours}h ext)</span>}
                      </span>
                    ) : (
                      <span>Sin registro hoy {emp.workSchedule ? `• ${emp.workSchedule}` : ''}</span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => handleQuickPunch(emp, 'in')}
                    className="px-2 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    title="Marcar hora de entrada actual"
                  >
                    <LogIn className="w-3 h-3" /> Ent.
                  </button>
                  <button
                    onClick={() => handleQuickPunch(emp, 'out')}
                    className="px-2 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    title="Marcar hora de salida actual"
                  >
                    <LogOut className="w-3 h-3" /> Sal.
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-[11px] font-bold text-slate-500 uppercase">Asistencias Puntuales</div>
          <div className="text-2xl font-black text-emerald-700 mt-1">{kpis.puntuales}</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-[11px] font-bold text-slate-500 uppercase">Retardos</div>
          <div className="text-2xl font-black text-amber-600 mt-1">{kpis.retardos}</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-[11px] font-bold text-slate-500 uppercase">Faltas</div>
          <div className="text-2xl font-black text-rose-600 mt-1">{kpis.faltas}</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-[11px] font-bold text-slate-500 uppercase">Horas Extras (Periodo)</div>
          <div className="text-2xl font-black text-[#032B4E] mt-1">{kpis.totalExtra} hrs</div>
        </div>
      </div>

      {/* Filters + Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 grid grid-cols-1 md:grid-cols-5 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Buscar empleado o nota..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
          </div>
          <select value={employeeFilter} onChange={e => setEmployeeFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white">
            <option value="all">Todos los empleados</option>
            {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white">
            <option value="all">Todos los estatus</option>
            <option value="puntual">Puntual</option>
            <option value="retardo">Retardo</option>
            <option value="falta">Falta</option>
            <option value="permiso">Permiso</option>
            <option value="vacaciones">Vacaciones</option>
            <option value="incapacidad">Incapacidad</option>
            <option value="descanso">Descanso</option>
          </select>
          <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-xl" title="Desde" />
          <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-xl" title="Hasta" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="p-3">Fecha</th>
                <th className="p-3">Empleado</th>
                <th className="p-3">Entrada</th>
                <th className="p-3">Salida</th>
                <th className="p-3">Horas Lab.</th>
                <th className="p-3">Horas Extras</th>
                <th className="p-3">Estatus</th>
                <th className="p-3">Notas</th>
                <th className="p-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-slate-400">
                    No hay registros de asistencia en este periodo. Usa el reloj checador rápido o el botón "Registrar Asistencia".
                  </td>
                </tr>
              ) : filtered.map(r => (
                <tr key={r.id} className="hover:bg-slate-50/80">
                  <td className="p-3 font-mono font-semibold text-slate-700">{r.date}</td>
                  <td className="p-3 font-bold text-slate-900">{r.employeeName}</td>
                  <td className="p-3 font-mono text-emerald-700 font-semibold">{r.checkIn || '--:--'}</td>
                  <td className="p-3 font-mono text-blue-700 font-semibold">{r.checkOut || '--:--'}</td>
                  <td className="p-3 font-semibold">{r.workedHours} h</td>
                  <td className="p-3">
                    {r.overtimeHours > 0 ? (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">+{r.overtimeHours} h</span>
                    ) : <span className="text-slate-400">0 h</span>}
                  </td>
                  <td className="p-3"><span className={statusPill(r.status)}>{r.status}</span></td>
                  <td className="p-3 text-slate-500 max-w-[200px] truncate">{r.notes || '-'}</td>
                  <td className="p-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button onClick={() => openEdit(r)} className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 cursor-pointer" title="Editar"><Edit className="w-3.5 h-3.5" /></button>
                      <button onClick={() => setDeleteTarget(r)} className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer" title="Eliminar"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden">
            <div className="bg-[#032B4E] text-white px-5 py-4 flex items-center justify-between">
              <h3 className="font-bold text-sm">{editing ? 'Editar Asistencia' : 'Registrar Asistencia y Horas Extras'}</h3>
              <button onClick={() => setShowModal(false)} className="p-1 hover:bg-white/10 rounded-lg cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Empleado *</label>
                  <select value={employeeId} onChange={e => setEmployeeId(e.target.value)} required className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white">
                    {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Fecha *</label>
                  <input type="date" value={date} onChange={e => setDate(e.target.value)} required className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Hora Entrada</label>
                  <input type="time" value={checkIn} onChange={e => handleTimeChange(e.target.value, checkOut)} className="w-full px-2.5 py-2 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Hora Salida</label>
                  <input type="time" value={checkOut} onChange={e => handleTimeChange(checkIn, e.target.value)} className="w-full px-2.5 py-2 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Horas Lab.</label>
                  <input type="number" step="0.25" min="0" value={workedHours} onChange={e => setWorkedHours(e.target.value)} className="w-full px-2.5 py-2 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block font-bold text-amber-700 mb-1">Horas Extras</label>
                  <input type="number" step="0.25" min="0" value={overtimeHours} onChange={e => setOvertimeHours(e.target.value)} className="w-full px-2.5 py-2 border border-amber-300 bg-amber-50/40 rounded-xl font-bold" />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Estatus</label>
                <select value={status} onChange={e => setStatus(e.target.value as AttendanceRecord['status'])} className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white">
                  <option value="puntual">Puntual</option>
                  <option value="retardo">Retardo</option>
                  <option value="falta">Falta</option>
                  <option value="permiso">Permiso</option>
                  <option value="vacaciones">Vacaciones</option>
                  <option value="incapacidad">Incapacidad</option>
                  <option value="descanso">Descanso</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Observaciones</label>
                <textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Motivo de retardo, horas extras autorizadas, etc." className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-semibold cursor-pointer">Cancelar</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#032B4E] hover:bg-[#053e6f] text-white font-bold flex items-center gap-1.5 cursor-pointer">
                  <Save className="w-4 h-4" /> Guardar Asistencia
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-xl">
            <h4 className="font-bold text-slate-900 text-sm">¿Eliminar registro de asistencia?</h4>
            <p className="text-xs text-slate-600">Se eliminará la asistencia de <strong>{deleteTarget.employeeName}</strong> del día <strong>{deleteTarget.date}</strong>.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeleteTarget(null)} className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold cursor-pointer">Cancelar</button>
              <button onClick={handleConfirmDelete} className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer">Eliminar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 2. NÓMINAS, HORAS EXTRAS Y BONOS (CON RECIBO IMPRIMIBLE / PDF)
// ============================================================================
export const HrPayrollTab: React.FC<HrTabProps> = ({ users, currentUser }) => {
  const [payrolls, setPayrolls] = useState<PayrollRecord[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<PayrollRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PayrollRecord | null>(null);

  // Form
  const [employeeId, setEmployeeId] = useState('');
  const [periodType, setPeriodType] = useState<PayrollRecord['periodType']>('Quincenal');
  const [periodStart, setPeriodStart] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() <= 15 ? 1 : 16);
    return d.toISOString().split('T')[0];
  });
  const [periodEnd, setPeriodEnd] = useState(todayISO());
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [baseSalary, setBaseSalary] = useState('0');
  const [overtimeHours, setOvertimeHours] = useState('0');
  const [overtimeAmount, setOvertimeAmount] = useState('0');
  const [bonuses, setBonuses] = useState('0');
  const [bonusNotes, setBonusNotes] = useState('');
  const [deductions, setDeductions] = useState('0');
  const [deductionNotes, setDeductionNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PayrollRecord['paymentMethod']>('Transferencia SPEI');
  const [status, setStatus] = useState<PayrollRecord['status']>('borrador');
  const [notes, setNotes] = useState('');

  const showToast = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 3500);
  };

  const loadPayrolls = async (manual = false) => {
    if (manual) setIsSyncing(true);
    const local = MockDatabase.getPayrollRecords();
    setPayrolls(local);
    try {
      const res = await fetchHrPayrollsFromSupabase();
      if (res.success && res.data) {
        MockDatabase.savePayrollRecords(res.data);
        setPayrolls(res.data);
        if (manual) showToast('success', `${res.data.length} recibos de nómina sincronizados.`);
      } else if (manual) {
        showToast('error', res.error || 'Ejecuta el SQL Fase 2 en Supabase para activar hr_payrolls.');
      }
    } catch {
      if (manual) showToast('error', 'Error de conexión con Supabase.');
    } finally {
      if (manual) setIsSyncing(false);
    }
  };

  useEffect(() => {
    loadPayrolls(false);
  }, []);

  const netTotal = useMemo(() => {
    const total = Number(baseSalary || 0) + Number(overtimeAmount || 0) + Number(bonuses || 0) - Number(deductions || 0);
    return Math.max(0, Math.round(total * 100) / 100);
  }, [baseSalary, overtimeAmount, bonuses, deductions]);

  const calculateOvertimeFromAttendance = (empId: string, start: string, end: string, overrideSalary?: number) => {
    const emp = users.find(u => u.id === empId);
    const att = MockDatabase.getAttendanceRecords().filter(
      a => a.employeeId === empId && a.date >= start && a.date <= end
    );
    const sumHrs = Math.round(att.reduce((acc, a) => acc + Number(a.overtimeHours || 0), 0) * 100) / 100;
    const sal = overrideSalary !== undefined ? overrideSalary : Number(emp?.baseSalary || baseSalary || 0);
    // Estimate hourly rate if employee has no explicit overtimeHourlyRate
    const divisor = (emp?.paymentPeriod || periodType) === 'Semanal' ? 48 : (emp?.paymentPeriod || periodType) === 'Mensual' ? 240 : 120;
    const hourlyRate = Number(emp?.overtimeHourlyRate || 0) > 0
      ? Number(emp?.overtimeHourlyRate)
      : Math.round(((sal / divisor) * 2) * 100) / 100;
    const amount = Math.round(sumHrs * hourlyRate * 100) / 100;
    setOvertimeHours(String(sumHrs));
    setOvertimeAmount(String(amount));
  };

  const handleSelectEmployee = (empId: string) => {
    setEmployeeId(empId);
    const emp = users.find(u => u.id === empId);
    if (emp) {
      const sal = Number(emp.baseSalary || 0);
      setBaseSalary(String(sal));
      if (emp.paymentPeriod) setPeriodType(emp.paymentPeriod);
      calculateOvertimeFromAttendance(empId, periodStart, periodEnd, sal);
    }
  };

  const openCreate = () => {
    setEditing(null);
    const defaultEmp = users.find(u => u.active !== false) || users[0];
    const empId = defaultEmp?.id || '';
    setEmployeeId(empId);
    setPeriodType(defaultEmp?.paymentPeriod || 'Quincenal');
    const sal = Number(defaultEmp?.baseSalary || 0);
    setBaseSalary(String(sal));
    setBonuses('0');
    setBonusNotes('');
    setDeductions('0');
    setDeductionNotes('');
    setPaymentMethod('Transferencia SPEI');
    setStatus('borrador');
    setPaymentDate(todayISO());
    setNotes('');
    if (empId) {
      calculateOvertimeFromAttendance(empId, periodStart, periodEnd, sal);
    } else {
      setOvertimeHours('0');
      setOvertimeAmount('0');
    }
    setShowModal(true);
  };

  const openEdit = (p: PayrollRecord) => {
    setEditing(p);
    setEmployeeId(p.employeeId);
    setPeriodType(p.periodType);
    setPeriodStart(p.periodStart);
    setPeriodEnd(p.periodEnd);
    setPaymentDate(p.paymentDate);
    setBaseSalary(String(p.baseSalary));
    setOvertimeHours(String(p.overtimeHours));
    setOvertimeAmount(String(p.overtimeAmount));
    setBonuses(String(p.bonuses));
    setBonusNotes(p.bonusNotes || '');
    setDeductions(String(p.deductions));
    setDeductionNotes(p.deductionNotes || '');
    setPaymentMethod(p.paymentMethod);
    setStatus(p.status);
    setNotes(p.notes || '');
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = users.find(u => u.id === employeeId);
    if (!emp) {
      showToast('error', 'Selecciona un empleado.');
      return;
    }
    const rec: PayrollRecord = {
      id: editing ? editing.id : `nom-${Date.now()}`,
      folio: editing ? editing.folio : `NOM-${String(payrolls.length + 1).padStart(4, '0')}`,
      employeeId: emp.id,
      employeeName: emp.name,
      jobTitle: emp.jobTitle || '',
      department: emp.department || '',
      periodType,
      periodStart,
      periodEnd,
      paymentDate,
      baseSalary: Number(baseSalary || 0),
      overtimeHours: Number(overtimeHours || 0),
      overtimeAmount: Number(overtimeAmount || 0),
      bonuses: Number(bonuses || 0),
      bonusNotes: bonusNotes.trim(),
      deductions: Number(deductions || 0),
      deductionNotes: deductionNotes.trim(),
      netTotal,
      status,
      paymentMethod,
      notes: notes.trim(),
      createdAt: editing?.createdAt || new Date().toISOString()
    };

    const current = MockDatabase.getPayrollRecords();
    const updated = editing ? current.map(p => p.id === rec.id ? rec : p) : [rec, ...current];
    MockDatabase.savePayrollRecords(updated);
    setPayrolls(updated);
    setShowModal(false);

    MockDatabase.addAuditLog(
      currentUser.name,
      editing ? 'Actualizó nómina' : 'Generó recibo de nómina',
      'Recursos Humanos',
      `${rec.folio} • ${rec.employeeName} • Neto: $${rec.netTotal.toFixed(2)}`
    );

    const res = await saveHrPayrollToSupabase(rec);
    showToast('success', res.success ? `Nómina ${rec.folio} guardada y sincronizada.` : `Nómina ${rec.folio} guardada localmente.`);
  };

  const handleMarkPaid = async (p: PayrollRecord) => {
    const updatedRec: PayrollRecord = { ...p, status: 'pagado', paymentDate: p.paymentDate || todayISO() };
    const updated = payrolls.map(item => item.id === p.id ? updatedRec : item);
    MockDatabase.savePayrollRecords(updated);
    setPayrolls(updated);
    await saveHrPayrollToSupabase(updatedRec);
    showToast('success', `Nómina ${p.folio} marcada como PAGADA.`);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const updated = payrolls.filter(p => p.id !== deleteTarget.id);
    MockDatabase.savePayrollRecords(updated);
    setPayrolls(updated);
    await deleteHrPayrollInSupabase(deleteTarget.id);
    setDeleteTarget(null);
    showToast('success', 'Recibo de nómina eliminado.');
  };

  const filtered = useMemo(() => {
    return payrolls.filter(p => {
      const matchStatus = statusFilter === 'all' || p.status === statusFilter;
      const matchSearch = !searchTerm.trim() ||
        p.employeeName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.folio.toLowerCase().includes(searchTerm.toLowerCase());
      return matchStatus && matchSearch;
    });
  }, [payrolls, statusFilter, searchTerm]);

  const kpis = useMemo(() => ({
    totalPaid: filtered.filter(p => p.status === 'pagado').reduce((a, b) => a + b.netTotal, 0),
    totalPending: filtered.filter(p => p.status === 'borrador').reduce((a, b) => a + b.netTotal, 0),
    totalBonuses: filtered.filter(p => p.status !== 'cancelado').reduce((a, b) => a + b.bonuses, 0),
    totalOvertime: filtered.filter(p => p.status !== 'cancelado').reduce((a, b) => a + b.overtimeAmount, 0)
  }), [filtered]);

  const cols = ['Folio', 'Empleado', 'Periodo', 'Fecha Pago', 'Sueldo Base', 'H. Extras ($)', 'Bonos', 'Deducciones', 'Neto a Pagar', 'Estatus'];
  const rows = filtered.map(p => [
    p.folio,
    p.employeeName,
    `${p.periodType} (${p.periodStart} a ${p.periodEnd})`,
    p.paymentDate,
    `$${p.baseSalary.toFixed(2)}`,
    `$${p.overtimeAmount.toFixed(2)} (${p.overtimeHours}h)`,
    `$${p.bonuses.toFixed(2)}`,
    `$${p.deductions.toFixed(2)}`,
    `$${p.netTotal.toFixed(2)}`,
    p.status.toUpperCase()
  ]);

  return (
    <div className="space-y-5">
      {feedback && (
        <div className={`p-3.5 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
          feedback.type === 'success' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'
        }`}>
          {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Toolbar */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-black text-slate-800 flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-emerald-600" />
            Control de Nóminas, Horas Extras y Bonos
          </h3>
          <p className="text-xs text-slate-500">Calcula pagos semanales/quincenales/mensuales, importa horas extras de asistencia y genera recibos oficiales imprimibles o en PDF.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => loadPayrolls(true)} disabled={isSyncing} className="px-3 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} /> Sincronizar
          </button>
          <button onClick={() => exportToExcel(filtered.map(p => ({ Folio: p.folio, Empleado: p.employeeName, Periodo: p.periodType, Inicio: p.periodStart, Fin: p.periodEnd, FechaPago: p.paymentDate, SueldoBase: p.baseSalary, HorasExtras: p.overtimeHours, MontoExtras: p.overtimeAmount, Bonos: p.bonuses, Deducciones: p.deductions, Neto: p.netTotal, Estatus: p.status })), `Nominas_Miauloo_${todayISO()}`)} className="px-3 py-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button onClick={() => exportToPDF('Resumen de Nóminas y Bonos - Miauloo RH', cols, rows, `Nominas_Miauloo_${todayISO()}`)} className="px-3 py-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <FileText className="w-3.5 h-3.5" /> PDF
          </button>
          <button onClick={() => printTableReport('Resumen de Nóminas y Bonos - Miauloo RH', cols, rows, `Nominas_Miauloo_${todayISO()}`)} className="px-3 py-2 rounded-xl bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <Printer className="w-3.5 h-3.5" /> Imprimir
          </button>
          <button onClick={openCreate} className="px-3.5 py-2 rounded-xl bg-[#032B4E] hover:bg-[#053e6f] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer">
            <Plus className="w-4 h-4" /> Nueva Nómina
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-[11px] font-bold text-slate-500 uppercase">Nómina Pagada</div>
          <div className="text-2xl font-black text-emerald-700 mt-1">${kpis.totalPaid.toLocaleString('es-MX', { minimumFractionDigits: 2 })}</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-[11px] font-bold text-slate-500 uppercase">En Borrador / Por Pagar</div>
          <div className="text-2xl font-black text-amber-600 mt-1">${kpis.totalPending.toLocaleString('es-MX', { minimumFractionDigits: 2 })}</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-[11px] font-bold text-slate-500 uppercase">Total Bonos e Incentivos</div>
          <div className="text-2xl font-black text-indigo-700 mt-1">${kpis.totalBonuses.toLocaleString('es-MX', { minimumFractionDigits: 2 })}</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-[11px] font-bold text-slate-500 uppercase">Total Horas Extras ($)</div>
          <div className="text-2xl font-black text-[#032B4E] mt-1">${kpis.totalOvertime.toLocaleString('es-MX', { minimumFractionDigits: 2 })}</div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input value={searchTerm} onChange={e => setSearchTerm(e.target.value)} placeholder="Buscar por empleado o folio NOM-..." className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl" />
          </div>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white">
            <option value="all">Todos los estatus</option>
            <option value="borrador">Borrador / Pendiente</option>
            <option value="pagado">Pagado</option>
            <option value="cancelado">Cancelado</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="p-3">Folio</th>
                <th className="p-3">Empleado</th>
                <th className="p-3">Periodo</th>
                <th className="p-3 text-right">Base</th>
                <th className="p-3 text-right">H. Extras</th>
                <th className="p-3 text-right">Bonos</th>
                <th className="p-3 text-right">Deducc.</th>
                <th className="p-3 text-right">Neto</th>
                <th className="p-3">Estatus</th>
                <th className="p-3 text-right">Recibo / Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-slate-400">
                    Aún no hay recibos de nómina generados. Haz clic en "Nueva Nómina" para calcular el primero.
                  </td>
                </tr>
              ) : filtered.map(p => {
                const empObj = users.find(u => u.id === p.employeeId);
                return (
                  <tr key={p.id} className="hover:bg-slate-50/80">
                    <td className="p-3 font-mono font-bold text-[#032B4E]">{p.folio}</td>
                    <td className="p-3">
                      <div className="font-bold text-slate-900">{p.employeeName}</div>
                      <div className="text-[11px] text-slate-500">{p.paymentMethod} • Pago: {p.paymentDate}</div>
                    </td>
                    <td className="p-3 text-slate-600">
                      <div className="font-semibold">{p.periodType}</div>
                      <div className="text-[11px]">{p.periodStart} al {p.periodEnd}</div>
                    </td>
                    <td className="p-3 text-right font-mono">${p.baseSalary.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono text-amber-700">${p.overtimeAmount.toFixed(2)}<div className="text-[10px] text-slate-400">{p.overtimeHours}h</div></td>
                    <td className="p-3 text-right font-mono text-indigo-700">+${p.bonuses.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono text-rose-600">-${p.deductions.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono font-black text-slate-900">${p.netTotal.toFixed(2)}</td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                        p.status === 'pagado' ? 'bg-emerald-100 text-emerald-800' :
                        p.status === 'cancelado' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'
                      }`}>{p.status}</span>
                    </td>
                    <td className="p-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {p.status === 'borrador' && (
                          <button onClick={() => handleMarkPaid(p)} className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer" title="Marcar como pagada">
                            Pagar
                          </button>
                        )}
                        <button onClick={() => printPayrollReceipt(p, empObj)} className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer" title="Imprimir Recibo de Nómina">
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => exportPayrollReceiptToPDF(p, empObj)} className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer" title="Descargar Recibo PDF">
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => openEdit(p)} className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 cursor-pointer" title="Editar">
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => setDeleteTarget(p)} className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer" title="Eliminar">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payroll Create/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden my-6">
            <div className="bg-[#032B4E] text-white px-5 py-4 flex items-center justify-between">
              <h3 className="font-bold text-sm">{editing ? `Editar Nómina ${editing.folio}` : 'Generar Recibo de Nómina'}</h3>
              <button onClick={() => setShowModal(false)} className="p-1 hover:bg-white/10 rounded-lg cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs max-h-[82vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Empleado *</label>
                  <select value={employeeId} onChange={e => handleSelectEmployee(e.target.value)} required className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white">
                    {users.map(u => <option key={u.id} value={u.id}>{u.name} {u.baseSalary ? `($${u.baseSalary})` : ''}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tipo de Periodo</label>
                  <select value={periodType} onChange={e => setPeriodType(e.target.value as PayrollRecord['periodType'])} className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white">
                    <option value="Semanal">Semanal</option>
                    <option value="Quincenal">Quincenal</option>
                    <option value="Mensual">Mensual</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Inicio Periodo</label>
                  <input type="date" value={periodStart} onChange={e => setPeriodStart(e.target.value)} required className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Fin Periodo</label>
                  <input type="date" value={periodEnd} onChange={e => setPeriodEnd(e.target.value)} required className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Fecha de Pago</label>
                  <input type="date" value={paymentDate} onChange={e => setPaymentDate(e.target.value)} required className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-[11px] text-blue-900 font-semibold">
                  ¿Ya registraste entradas/salidas en Asistencia? Importa las horas extras del periodo automáticamente:
                </span>
                <button
                  type="button"
                  onClick={() => calculateOvertimeFromAttendance(employeeId, periodStart, periodEnd)}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Importar Horas Extras
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Sueldo Base ($)</label>
                  <input type="number" step="0.01" min="0" value={baseSalary} onChange={e => setBaseSalary(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-xl font-bold" />
                </div>
                <div>
                  <label className="block font-bold text-amber-700 mb-1">Horas Extras (Cant.)</label>
                  <input type="number" step="0.25" min="0" value={overtimeHours} onChange={e => setOvertimeHours(e.target.value)} className="w-full px-3 py-2 border border-amber-300 rounded-xl" />
                </div>
                <div>
                  <label className="block font-bold text-amber-700 mb-1">Pago Horas Extras ($)</label>
                  <input type="number" step="0.01" min="0" value={overtimeAmount} onChange={e => setOvertimeAmount(e.target.value)} className="w-full px-3 py-2 border border-amber-300 rounded-xl font-bold" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/40 space-y-2">
                  <label className="block font-bold text-indigo-900">Bonos / Incentivos ($)</label>
                  <input type="number" step="0.01" min="0" value={bonuses} onChange={e => setBonuses(e.target.value)} className="w-full px-3 py-2 border border-indigo-200 rounded-xl bg-white font-bold" />
                  <input type="text" value={bonusNotes} onChange={e => setBonusNotes(e.target.value)} placeholder="Concepto (puntualidad, productividad, ventas...)" className="w-full px-3 py-1.5 border border-indigo-200 rounded-xl bg-white" />
                </div>
                <div className="p-3 rounded-xl border border-rose-200 bg-rose-50/40 space-y-2">
                  <label className="block font-bold text-rose-900">Deducciones / Descuentos ($)</label>
                  <input type="number" step="0.01" min="0" value={deductions} onChange={e => setDeductions(e.target.value)} className="w-full px-3 py-2 border border-rose-200 rounded-xl bg-white font-bold" />
                  <input type="text" value={deductionNotes} onChange={e => setDeductionNotes(e.target.value)} placeholder="Concepto (préstamo, faltas, IMSS, ISR...)" className="w-full px-3 py-1.5 border border-rose-200 rounded-xl bg-white" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Método de Pago</label>
                  <select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value as PayrollRecord['paymentMethod'])} className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white">
                    <option value="Transferencia SPEI">Transferencia SPEI</option>
                    <option value="Efectivo">Efectivo</option>
                    <option value="Depósito Bancario">Depósito Bancario</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Estatus</label>
                  <select value={status} onChange={e => setStatus(e.target.value as PayrollRecord['status'])} className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white">
                    <option value="borrador">Borrador / Por Pagar</option>
                    <option value="pagado">Pagado</option>
                    <option value="cancelado">Cancelado</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Observaciones del Recibo</label>
                <input type="text" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Notas adicionales..." className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
              </div>

              <div className="p-4 rounded-xl bg-[#032B4E] text-white flex items-center justify-between">
                <div>
                  <div className="text-[11px] uppercase text-blue-200 font-bold">Total Neto a Pagar</div>
                  <div className="text-[11px] text-blue-200">Base + Horas Extras + Bonos - Deducciones</div>
                </div>
                <div className="text-2xl font-black">${netTotal.toLocaleString('es-MX', { minimumFractionDigits: 2 })} MXN</div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-semibold cursor-pointer">Cancelar</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#032B4E] hover:bg-[#053e6f] text-white font-bold flex items-center gap-1.5 cursor-pointer">
                  <Save className="w-4 h-4" /> Guardar Nómina
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-xl">
            <h4 className="font-bold text-slate-900 text-sm">¿Eliminar recibo de nómina {deleteTarget.folio}?</h4>
            <p className="text-xs text-slate-600">Se eliminará la nómina de <strong>{deleteTarget.employeeName}</strong> por <strong>${deleteTarget.netTotal.toFixed(2)}</strong>.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeleteTarget(null)} className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold cursor-pointer">Cancelar</button>
              <button onClick={handleConfirmDelete} className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer">Eliminar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 3. PERMISOS, VACACIONES E INCAPACIDADES
// ============================================================================
export const HrTimeOffTab: React.FC<HrTabProps> = ({ users, currentUser }) => {
  const [requests, setRequests] = useState<TimeOffRequest[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<TimeOffRequest | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TimeOffRequest | null>(null);

  // Form
  const [employeeId, setEmployeeId] = useState('');
  const [type, setType] = useState<TimeOffRequest['type']>('vacaciones');
  const [startDate, setStartDate] = useState(todayISO());
  const [endDate, setEndDate] = useState(todayISO());
  const [days, setDays] = useState('1');
  const [status, setStatus] = useState<TimeOffRequest['status']>('pendiente');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');

  const showToast = (typeT: 'success' | 'error', text: string) => {
    setFeedback({ type: typeT, text });
    setTimeout(() => setFeedback(null), 3500);
  };

  const loadTimeOff = async (manual = false) => {
    if (manual) setIsSyncing(true);
    const local = MockDatabase.getTimeOffRequests();
    setRequests(local);
    try {
      const res = await fetchHrTimeOffFromSupabase();
      if (res.success && res.data) {
        MockDatabase.saveTimeOffRequests(res.data);
        setRequests(res.data);
        if (manual) showToast('success', `${res.data.length} registros de permisos y vacaciones sincronizados.`);
      } else if (manual) {
        showToast('error', res.error || 'Ejecuta el SQL Fase 2 en Supabase para activar hr_time_off.');
      }
    } catch {
      if (manual) showToast('error', 'Error de conexión con Supabase.');
    } finally {
      if (manual) setIsSyncing(false);
    }
  };

  useEffect(() => {
    loadTimeOff(false);
  }, []);

  const currentYear = new Date().getFullYear();
  const activeUsers = useMemo(() => users.filter(u => u.active !== false), [users]);

  const vacationBalances = useMemo(() => {
    return activeUsers.map(u => {
      const { years, entitledDays } = getLegalVacationDays(u.hireDate);
      const usedDays = requests
        .filter(r => r.employeeId === u.id && r.type === 'vacaciones' && r.status === 'aprobado' && r.startDate.startsWith(String(currentYear)))
        .reduce((acc, r) => acc + Number(r.days || 0), 0);
      return {
        user: u,
        years,
        entitledDays,
        usedDays,
        remaining: Math.max(0, entitledDays - usedDays)
      };
    });
  }, [activeUsers, requests, currentYear]);

  const openCreate = () => {
    setEditing(null);
    setEmployeeId(activeUsers[0]?.id || users[0]?.id || '');
    setType('vacaciones');
    setStartDate(todayISO());
    setEndDate(todayISO());
    setDays('1');
    setStatus('pendiente');
    setReason('');
    setNotes('');
    setShowModal(true);
  };

  const openEdit = (r: TimeOffRequest) => {
    setEditing(r);
    setEmployeeId(r.employeeId);
    setType(r.type);
    setStartDate(r.startDate);
    setEndDate(r.endDate);
    setDays(String(r.days));
    setStatus(r.status);
    setReason(r.reason);
    setNotes(r.notes || '');
    setShowModal(true);
  };

  const handleDatesChange = (s: string, e: string) => {
    setStartDate(s);
    setEndDate(e);
    setDays(String(calcInclusiveDays(s, e)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = users.find(u => u.id === employeeId);
    if (!emp) return;
    const rec: TimeOffRequest = {
      id: editing ? editing.id : `tof-${Date.now()}`,
      employeeId: emp.id,
      employeeName: emp.name,
      type,
      startDate,
      endDate,
      days: Number(days || 1),
      status,
      reason: reason.trim() || 'Solicitud de RH',
      approvedBy: status === 'aprobado' ? (editing?.approvedBy || currentUser.name) : '',
      notes: notes.trim(),
      createdAt: editing?.createdAt || new Date().toISOString()
    };
    const current = MockDatabase.getTimeOffRequests();
    const updated = editing ? current.map(i => i.id === rec.id ? rec : i) : [rec, ...current];
    MockDatabase.saveTimeOffRequests(updated);
    setRequests(updated);
    setShowModal(false);
    await saveHrTimeOffToSupabase(rec);
    showToast('success', `Solicitud registrada para ${emp.name}.`);
  };

  const handleDecision = async (req: TimeOffRequest, decision: 'aprobado' | 'rechazado') => {
    const updatedRec: TimeOffRequest = { ...req, status: decision, approvedBy: currentUser.name };
    const updated = requests.map(r => r.id === req.id ? updatedRec : r);
    MockDatabase.saveTimeOffRequests(updated);
    setRequests(updated);
    await saveHrTimeOffToSupabase(updatedRec);
    showToast('success', `Solicitud de ${req.employeeName} marcada como ${decision.toUpperCase()}.`);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const updated = requests.filter(r => r.id !== deleteTarget.id);
    MockDatabase.saveTimeOffRequests(updated);
    setRequests(updated);
    await deleteHrTimeOffInSupabase(deleteTarget.id);
    setDeleteTarget(null);
    showToast('success', 'Solicitud eliminada.');
  };

  const typeLabel: Record<TimeOffRequest['type'], string> = {
    vacaciones: 'Vacaciones',
    permiso_con_goce: 'Permiso con goce',
    permiso_sin_goce: 'Permiso sin goce',
    incapacidad: 'Incapacidad médica',
    falta_justificada: 'Falta justificada'
  };

  const filtered = requests.filter(r =>
    (statusFilter === 'all' || r.status === statusFilter) &&
    (typeFilter === 'all' || r.type === typeFilter)
  );

  const cols = ['Empleado', 'Tipo', 'Inicio', 'Fin', 'Días', 'Estatus', 'Motivo', 'Autorizó'];
  const rows = filtered.map(r => [r.employeeName, typeLabel[r.type], r.startDate, r.endDate, r.days, r.status.toUpperCase(), r.reason, r.approvedBy || '-']);

  return (
    <div className="space-y-5">
      {feedback && (
        <div className={`p-3.5 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
          feedback.type === 'success' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'
        }`}>
          {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Header */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-black text-slate-800 flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-cyan-600" />
            Permisos, Vacaciones e Incapacidades
          </h3>
          <p className="text-xs text-slate-500">Gestiona autorizaciones de ausencias y consulta el saldo automático de vacaciones por antigüedad (LFT México).</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => loadTimeOff(true)} disabled={isSyncing} className="px-3 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} /> Sincronizar
          </button>
          <button onClick={() => exportToExcel(filtered.map(r => ({ Empleado: r.employeeName, Tipo: typeLabel[r.type], Inicio: r.startDate, Fin: r.endDate, Dias: r.days, Estatus: r.status, Motivo: r.reason, Autorizo: r.approvedBy || '' })), `Permisos_Vacaciones_${todayISO()}`)} className="px-3 py-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button onClick={() => exportToPDF('Permisos, Vacaciones e Incapacidades - Miauloo RH', cols, rows, `Permisos_Vacaciones_${todayISO()}`)} className="px-3 py-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <FileText className="w-3.5 h-3.5" /> PDF
          </button>
          <button onClick={() => printTableReport('Permisos, Vacaciones e Incapacidades - Miauloo RH', cols, rows, `Permisos_Vacaciones_${todayISO()}`)} className="px-3 py-2 rounded-xl bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <Printer className="w-3.5 h-3.5" /> Imprimir
          </button>
          <button onClick={openCreate} className="px-3.5 py-2 rounded-xl bg-[#032B4E] hover:bg-[#053e6f] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer">
            <Plus className="w-4 h-4" /> Nueva Solicitud
          </button>
        </div>
      </div>

      {/* Saldo de Vacaciones por Empleado */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <h4 className="text-xs font-black text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
            <Award className="w-4 h-4 text-cyan-600" />
            Saldos de Vacaciones {currentYear} (Base LFT por Antigüedad)
          </h4>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {vacationBalances.map(b => (
            <div key={b.user.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 flex items-center justify-between">
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 truncate">{b.user.name}</div>
                <div className="text-[11px] text-slate-500">
                  {b.user.hireDate ? `Ingreso: ${b.user.hireDate} (${b.years} año${b.years === 1 ? '' : 's'})` : 'Sin fecha de ingreso registrada'}
                </div>
              </div>
              <div className="text-right shrink-0 ml-2">
                <div className="text-sm font-black text-cyan-700">{b.remaining} días</div>
                <div className="text-[10px] text-slate-500">de {b.entitledDays} (usó {b.usedDays})</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Requests Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap gap-2.5">
          <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white">
            <option value="all">Todos los tipos</option>
            <option value="vacaciones">Vacaciones</option>
            <option value="permiso_con_goce">Permiso con goce</option>
            <option value="permiso_sin_goce">Permiso sin goce</option>
            <option value="incapacidad">Incapacidad</option>
            <option value="falta_justificada">Falta justificada</option>
          </select>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white">
            <option value="all">Todos los estatus</option>
            <option value="pendiente">Pendientes</option>
            <option value="aprobado">Aprobados</option>
            <option value="rechazado">Rechazados</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
              <tr>
                <th className="p-3">Empleado</th>
                <th className="p-3">Tipo</th>
                <th className="p-3">Fechas</th>
                <th className="p-3 text-center">Días</th>
                <th className="p-3">Motivo</th>
                <th className="p-3">Estatus</th>
                <th className="p-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">No hay solicitudes de permisos o vacaciones registradas.</td>
                </tr>
              ) : filtered.map(r => (
                <tr key={r.id} className="hover:bg-slate-50/80">
                  <td className="p-3 font-bold text-slate-900">{r.employeeName}</td>
                  <td className="p-3 font-semibold text-slate-700">{typeLabel[r.type]}</td>
                  <td className="p-3 font-mono text-slate-600">{r.startDate} → {r.endDate}</td>
                  <td className="p-3 text-center font-black text-[#032B4E]">{r.days}</td>
                  <td className="p-3 text-slate-600 max-w-[240px] truncate">{r.reason}</td>
                  <td className="p-3">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                      r.status === 'aprobado' ? 'bg-emerald-100 text-emerald-800' :
                      r.status === 'rechazado' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
                    }`}>{r.status}</span>
                    {r.approvedBy && <div className="text-[10px] text-slate-400 mt-0.5">Por: {r.approvedBy}</div>}
                  </td>
                  <td className="p-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      {r.status === 'pendiente' && (
                        <>
                          <button onClick={() => handleDecision(r, 'aprobado')} className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer">Aprobar</button>
                          <button onClick={() => handleDecision(r, 'rechazado')} className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold cursor-pointer">Rechazar</button>
                        </>
                      )}
                      <button onClick={() => openEdit(r)} className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 cursor-pointer"><Edit className="w-3.5 h-3.5" /></button>
                      <button onClick={() => setDeleteTarget(r)} className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden">
            <div className="bg-[#032B4E] text-white px-5 py-4 flex items-center justify-between">
              <h3 className="font-bold text-sm">{editing ? 'Editar Solicitud' : 'Nueva Solicitud de Permiso / Vacaciones'}</h3>
              <button onClick={() => setShowModal(false)} className="p-1 hover:bg-white/10 rounded-lg cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Empleado *</label>
                  <select value={employeeId} onChange={e => setEmployeeId(e.target.value)} required className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white">
                    {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tipo *</label>
                  <select value={type} onChange={e => setType(e.target.value as TimeOffRequest['type'])} className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white">
                    <option value="vacaciones">Vacaciones</option>
                    <option value="permiso_con_goce">Permiso con goce de sueldo</option>
                    <option value="permiso_sin_goce">Permiso sin goce de sueldo</option>
                    <option value="incapacidad">Incapacidad médica</option>
                    <option value="falta_justificada">Falta justificada</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Desde *</label>
                  <input type="date" value={startDate} onChange={e => handleDatesChange(e.target.value, endDate)} required className="w-full px-2.5 py-2 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Hasta *</label>
                  <input type="date" value={endDate} onChange={e => handleDatesChange(startDate, e.target.value)} required className="w-full px-2.5 py-2 border border-slate-300 rounded-xl" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Total Días</label>
                  <input type="number" step="0.5" min="0.5" value={days} onChange={e => setDays(e.target.value)} className="w-full px-2.5 py-2 border border-slate-300 rounded-xl font-bold" />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Motivo *</label>
                <input type="text" value={reason} onChange={e => setReason(e.target.value)} required placeholder="Ej. Vacaciones anuales, cita médica, asunto personal..." className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Estatus</label>
                  <select value={status} onChange={e => setStatus(e.target.value as TimeOffRequest['status'])} className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white">
                    <option value="pendiente">Pendiente</option>
                    <option value="aprobado">Aprobado</option>
                    <option value="rechazado">Rechazado</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Notas / Folio IMSS</label>
                  <input type="text" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Opcional" className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-semibold cursor-pointer">Cancelar</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#032B4E] hover:bg-[#053e6f] text-white font-bold flex items-center gap-1.5 cursor-pointer">
                  <Save className="w-4 h-4" /> Guardar Solicitud
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-xl">
            <h4 className="font-bold text-slate-900 text-sm">¿Eliminar solicitud?</h4>
            <p className="text-xs text-slate-600">Se eliminará el registro de <strong>{deleteTarget.employeeName}</strong> ({deleteTarget.startDate}).</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeleteTarget(null)} className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold cursor-pointer">Cancelar</button>
              <button onClick={handleConfirmDelete} className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer">Eliminar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 4. ACTIVIDADES Y TAREAS POR EMPLEADO
// ============================================================================
export const HrTasksTab: React.FC<HrTabProps> = ({ users, currentUser }) => {
  const [tasks, setTasks] = useState<EmployeeTask[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [employeeFilter, setEmployeeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<EmployeeTask | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EmployeeTask | null>(null);

  // Form
  const [employeeId, setEmployeeId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Operaciones');
  const [priority, setPriority] = useState<EmployeeTask['priority']>('normal');
  const [status, setStatus] = useState<EmployeeTask['status']>('pendiente');
  const [dueDate, setDueDate] = useState(todayISO());
  const [notes, setNotes] = useState('');

  const showToast = (typeT: 'success' | 'error', text: string) => {
    setFeedback({ type: typeT, text });
    setTimeout(() => setFeedback(null), 3500);
  };

  const loadTasks = async (manual = false) => {
    if (manual) setIsSyncing(true);
    const local = MockDatabase.getEmployeeTasks();
    setTasks(local);
    try {
      const res = await fetchHrEmployeeTasksFromSupabase();
      if (res.success && res.data) {
        MockDatabase.saveEmployeeTasks(res.data);
        setTasks(res.data);
        if (manual) showToast('success', `${res.data.length} actividades sincronizadas.`);
      } else if (manual) {
        showToast('error', res.error || 'Ejecuta el SQL Fase 2 en Supabase para activar hr_employee_tasks.');
      }
    } catch {
      if (manual) showToast('error', 'Error de conexión con Supabase.');
    } finally {
      if (manual) setIsSyncing(false);
    }
  };

  useEffect(() => {
    loadTasks(false);
  }, []);

  const openCreate = () => {
    setEditing(null);
    setEmployeeId(users.find(u => u.active !== false)?.id || users[0]?.id || '');
    setTitle('');
    setDescription('');
    setCategory('Operaciones');
    setPriority('normal');
    setStatus('pendiente');
    setDueDate(todayISO());
    setNotes('');
    setShowModal(true);
  };

  const openEdit = (t: EmployeeTask) => {
    setEditing(t);
    setEmployeeId(t.employeeId);
    setTitle(t.title);
    setDescription(t.description || '');
    setCategory(t.category || 'Operaciones');
    setPriority(t.priority);
    setStatus(t.status);
    setDueDate(t.dueDate || '');
    setNotes(t.notes || '');
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = users.find(u => u.id === employeeId);
    if (!emp || !title.trim()) return;
    const rec: EmployeeTask = {
      id: editing ? editing.id : `tsk-${Date.now()}`,
      employeeId: emp.id,
      employeeName: emp.name,
      title: title.trim(),
      description: description.trim(),
      category,
      priority,
      status,
      dueDate,
      assignedBy: editing?.assignedBy || currentUser.name,
      completedAt: status === 'completada' ? (editing?.completedAt || new Date().toISOString()) : '',
      notes: notes.trim(),
      createdAt: editing?.createdAt || new Date().toISOString()
    };
    const current = MockDatabase.getEmployeeTasks();
    const updated = editing ? current.map(i => i.id === rec.id ? rec : i) : [rec, ...current];
    MockDatabase.saveEmployeeTasks(updated);
    setTasks(updated);
    setShowModal(false);
    await saveHrEmployeeTaskToSupabase(rec);
    showToast('success', `Actividad asignada a ${emp.name}.`);
  };

  const handleStatusChange = async (task: EmployeeTask, nextStatus: EmployeeTask['status']) => {
    const updatedRec: EmployeeTask = {
      ...task,
      status: nextStatus,
      completedAt: nextStatus === 'completada' ? new Date().toISOString() : ''
    };
    const updated = tasks.map(t => t.id === task.id ? updatedRec : t);
    MockDatabase.saveEmployeeTasks(updated);
    setTasks(updated);
    await saveHrEmployeeTaskToSupabase(updatedRec);
    showToast('success', `Actividad "${task.title}" actualizada a ${nextStatus.replace('_', ' ').toUpperCase()}.`);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const updated = tasks.filter(t => t.id !== deleteTarget.id);
    MockDatabase.saveEmployeeTasks(updated);
    setTasks(updated);
    await deleteHrEmployeeTaskInSupabase(deleteTarget.id);
    setDeleteTarget(null);
    showToast('success', 'Actividad eliminada.');
  };

  const filtered = tasks.filter(t =>
    (employeeFilter === 'all' || t.employeeId === employeeFilter) &&
    (statusFilter === 'all' || t.status === statusFilter) &&
    (priorityFilter === 'all' || t.priority === priorityFilter)
  );

  const cols = ['Empleado', 'Actividad', 'Área', 'Prioridad', 'Fecha Límite', 'Estatus', 'Asignó'];
  const rows = filtered.map(t => [t.employeeName, t.title, t.category || 'General', t.priority.toUpperCase(), t.dueDate || '-', t.status.replace('_', ' ').toUpperCase(), t.assignedBy || '-']);

  const priorityBadge = (p: EmployeeTask['priority']) => {
    const map = {
      baja: 'bg-slate-100 text-slate-600',
      normal: 'bg-blue-100 text-blue-700',
      alta: 'bg-amber-100 text-amber-800',
      urgente: 'bg-rose-100 text-rose-800'
    };
    return `px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${map[p]}`;
  };

  return (
    <div className="space-y-5">
      {feedback && (
        <div className={`p-3.5 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
          feedback.type === 'success' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'
        }`}>
          {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Header */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-black text-slate-800 flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-indigo-600" />
            Actividades y Tareas a Realizar por Empleado
          </h3>
          <p className="text-xs text-slate-500">Asigna pendientes diarios o semanales a cada colaborador y da seguimiento hasta su cumplimiento.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => loadTasks(true)} disabled={isSyncing} className="px-3 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} /> Sincronizar
          </button>
          <button onClick={() => exportToExcel(filtered.map(t => ({ Empleado: t.employeeName, Actividad: t.title, Descripcion: t.description || '', Area: t.category || '', Prioridad: t.priority, FechaLimite: t.dueDate || '', Estatus: t.status })), `Actividades_RH_${todayISO()}`)} className="px-3 py-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button onClick={() => exportToPDF('Plan de Actividades por Empleado - Miauloo RH', cols, rows, `Actividades_RH_${todayISO()}`)} className="px-3 py-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <FileText className="w-3.5 h-3.5" /> PDF
          </button>
          <button onClick={() => printTableReport('Plan de Actividades por Empleado - Miauloo RH', cols, rows, `Actividades_RH_${todayISO()}`)} className="px-3 py-2 rounded-xl bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <Printer className="w-3.5 h-3.5" /> Imprimir
          </button>
          <button onClick={openCreate} className="px-3.5 py-2 rounded-xl bg-[#032B4E] hover:bg-[#053e6f] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer">
            <Plus className="w-4 h-4" /> Asignar Actividad
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-[11px] font-bold text-slate-500 uppercase">Pendientes</div>
          <div className="text-2xl font-black text-amber-600 mt-1">{tasks.filter(t => t.status === 'pendiente').length}</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-[11px] font-bold text-slate-500 uppercase">En Proceso</div>
          <div className="text-2xl font-black text-blue-600 mt-1">{tasks.filter(t => t.status === 'en_proceso').length}</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-[11px] font-bold text-slate-500 uppercase">Completadas</div>
          <div className="text-2xl font-black text-emerald-700 mt-1">{tasks.filter(t => t.status === 'completada').length}</div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="text-[11px] font-bold text-slate-500 uppercase">Urgentes Activas</div>
          <div className="text-2xl font-black text-rose-600 mt-1">{tasks.filter(t => t.priority === 'urgente' && t.status !== 'completada' && t.status !== 'cancelada').length}</div>
        </div>
      </div>

      {/* Filters & Cards */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap gap-2.5">
          <select value={employeeFilter} onChange={e => setEmployeeFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white">
            <option value="all">Todos los empleados</option>
            {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white">
            <option value="all">Todos los estatus</option>
            <option value="pendiente">Pendiente</option>
            <option value="en_proceso">En proceso</option>
            <option value="completada">Completada</option>
            <option value="cancelada">Cancelada</option>
          </select>
          <select value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white">
            <option value="all">Todas las prioridades</option>
            <option value="urgente">Urgente</option>
            <option value="alta">Alta</option>
            <option value="normal">Normal</option>
            <option value="baja">Baja</option>
          </select>
        </div>

        <div className="divide-y divide-slate-100">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No hay actividades asignadas con los filtros actuales. Haz clic en "Asignar Actividad" para crear la primera.
            </div>
          ) : filtered.map(t => {
            const isOverdue = Boolean(t.dueDate && t.dueDate < todayISO() && t.status !== 'completada' && t.status !== 'cancelada');
            return (
              <div key={t.id} className="p-4 hover:bg-slate-50/70 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`text-sm font-bold ${t.status === 'completada' ? 'line-through text-slate-400' : 'text-slate-900'}`}>{t.title}</span>
                    <span className={priorityBadge(t.priority)}>{t.priority}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">{t.category || 'General'}</span>
                    {isOverdue && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">VENCIDA</span>}
                  </div>
                  {t.description && <p className="text-xs text-slate-600">{t.description}</p>}
                  <div className="text-[11px] text-slate-500 flex flex-wrap gap-3">
                    <span>Responsable: <strong className="text-slate-800">{t.employeeName}</strong></span>
                    {t.dueDate && <span>Fecha límite: <strong className="font-mono">{t.dueDate}</strong></span>}
                    {t.assignedBy && <span>Asignó: {t.assignedBy}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {t.status === 'pendiente' && (
                    <button onClick={() => handleStatusChange(t, 'en_proceso')} className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer">
                      <Play className="w-3 h-3" /> Iniciar
                    </button>
                  )}
                  {(t.status === 'pendiente' || t.status === 'en_proceso') && (
                    <button onClick={() => handleStatusChange(t, 'completada')} className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer">
                      <Check className="w-3 h-3" /> Completar
                    </button>
                  )}
                  {t.status === 'completada' && (
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-[11px] font-bold">Completada</span>
                  )}
                  <button onClick={() => openEdit(t)} className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 cursor-pointer" title="Editar"><Edit className="w-3.5 h-3.5" /></button>
                  <button onClick={() => setDeleteTarget(t)} className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer" title="Eliminar"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden">
            <div className="bg-[#032B4E] text-white px-5 py-4 flex items-center justify-between">
              <h3 className="font-bold text-sm">{editing ? 'Editar Actividad' : 'Asignar Nueva Actividad'}</h3>
              <button onClick={() => setShowModal(false)} className="p-1 hover:bg-white/10 rounded-lg cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Empleado Responsable *</label>
                <select value={employeeId} onChange={e => setEmployeeId(e.target.value)} required className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white">
                  {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Título de la Actividad *</label>
                <input type="text" value={title} onChange={e => setTitle(e.target.value)} required placeholder="Ej. Inventario físico de tambores, Limpieza de área..." className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Descripción / Instrucciones</label>
                <textarea rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="Detalles paso a paso..." className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Área</label>
                  <select value={category} onChange={e => setCategory(e.target.value)} className="w-full px-2.5 py-2 border border-slate-300 rounded-xl bg-white">
                    <option value="Operaciones">Operaciones</option>
                    <option value="Producción">Producción</option>
                    <option value="Almacén">Almacén</option>
                    <option value="Ventas">Ventas</option>
                    <option value="Reparto">Reparto</option>
                    <option value="Administración">Administración</option>
                    <option value="Mantenimiento">Mantenimiento</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Prioridad</label>
                  <select value={priority} onChange={e => setPriority(e.target.value as EmployeeTask['priority'])} className="w-full px-2.5 py-2 border border-slate-300 rounded-xl bg-white">
                    <option value="baja">Baja</option>
                    <option value="normal">Normal</option>
                    <option value="alta">Alta</option>
                    <option value="urgente">Urgente</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Fecha Límite</label>
                  <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} className="w-full px-2.5 py-2 border border-slate-300 rounded-xl" />
                </div>
              </div>
              {editing && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Estatus</label>
                  <select value={status} onChange={e => setStatus(e.target.value as EmployeeTask['status'])} className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white">
                    <option value="pendiente">Pendiente</option>
                    <option value="en_proceso">En proceso</option>
                    <option value="completada">Completada</option>
                    <option value="cancelada">Cancelada</option>
                  </select>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-semibold cursor-pointer">Cancelar</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#032B4E] hover:bg-[#053e6f] text-white font-bold flex items-center gap-1.5 cursor-pointer">
                  <Save className="w-4 h-4" /> Guardar Actividad
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-xl">
            <h4 className="font-bold text-slate-900 text-sm">¿Eliminar actividad?</h4>
            <p className="text-xs text-slate-600">Se eliminará la tarea <strong>"{deleteTarget.title}"</strong> asignada a {deleteTarget.employeeName}.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeleteTarget(null)} className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold cursor-pointer">Cancelar</button>
              <button onClick={handleConfirmDelete} className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer">Eliminar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
