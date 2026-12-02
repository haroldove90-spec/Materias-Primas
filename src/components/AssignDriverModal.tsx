import React, { useEffect, useMemo, useState } from 'react';
import {
  Truck,
  X,
  User as UserIcon,
  MapPin,
  Phone,
  Calendar,
  Package,
  DollarSign,
  CheckCircle2,
  AlertCircle,
  Loader2,
  FileText
} from 'lucide-react';
import { Client, DeliveryRoute, User } from '../types';
import { MockDatabase } from '../data';
import {
  fetchUsersFromSupabase,
  fetchClientsFromSupabase,
  fetchDeliveryRoutesFromSupabase,
  saveDeliveryRouteToSupabase
} from '../services/supabaseService';

export type RouteSourceType = 'sale_note' | 'transfer_sheet' | 'sale';

export interface AssignDriverTarget {
  sourceType: RouteSourceType;
  sourceId: string;
  sourceFolio: string;
  sourceLabel: string;
  clientName: string;
  address?: string;
  phone?: string;
  itemsSummary: string;
  totalAmount: number;
  defaultDriverName?: string;
  defaultScheduledDate?: string;
  defaultPaymentMethod?: string;
  defaultNotes?: string;
}

export function buildSourceReferenceId(sourceType: RouteSourceType, sourceId: string): string {
  if (sourceType === 'sale_note') return `SN:${sourceId}`;
  if (sourceType === 'transfer_sheet') return `TS:${sourceId}`;
  return sourceId;
}

export function findRouteForSource(
  routes: DeliveryRoute[],
  sourceType: RouteSourceType,
  sourceId: string,
  sourceFolio?: string
): DeliveryRoute | undefined {
  const canonicalRef = buildSourceReferenceId(sourceType, sourceId);
  return routes.find(r => {
    if (r.active === false) return false;
    if (r.saleId === canonicalRef) return true;
    if (r.saleId === sourceId) return true;
    if (sourceFolio && r.saleId === sourceFolio) return true;
    return false;
  });
}

export function getRouteStatusChip(status: DeliveryRoute['status']): { label: string; className: string } {
  switch (status) {
    case 'entregado':
      return { label: 'Entregado', className: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
    case 'en_ruta':
      return { label: 'En Ruta', className: 'bg-sky-100 text-sky-800 border-sky-200' };
    case 'cancelado':
      return { label: 'Cancelado', className: 'bg-rose-100 text-rose-700 border-rose-200' };
    default:
      return { label: 'Pendiente', className: 'bg-amber-100 text-amber-800 border-amber-200' };
  }
}

interface AssignDriverModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User;
  target: AssignDriverTarget | null;
  existingRoute?: DeliveryRoute | null;
  onAssigned: (route: DeliveryRoute, cloudSynced: boolean, errorMessage?: string) => void;
}

export const AssignDriverModal: React.FC<AssignDriverModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  target,
  existingRoute,
  onAssigned
}) => {
  const [users, setUsers] = useState<User[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [driverMode, setDriverMode] = useState<'registered' | 'custom'>('registered');
  const [selectedDriverName, setSelectedDriverName] = useState('');
  const [customDriverName, setCustomDriverName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [scheduledDate, setScheduledDate] = useState(new Date().toISOString().split('T')[0]);
  const [amountToCollect, setAmountToCollect] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState('Por definir en entrega');
  const [itemsSummary, setItemsSummary] = useState('');
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const deliveryDrivers = useMemo(
    () =>
      users
        .filter(u => u.active !== false && u.role === 'delivery')
        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es')),
    [users]
  );

  const otherUsers = useMemo(
    () =>
      users
        .filter(u => u.active !== false && u.role !== 'delivery')
        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es')),
    [users]
  );

  const allRegisteredNames = useMemo(
    () => new Set(users.filter(u => u.active !== false).map(u => (u.name || '').trim())),
    [users]
  );

  useEffect(() => {
    if (!isOpen || !target) return;

    setLocalError(null);
    const localUsers = MockDatabase.getUsers().filter(u => u.active !== false);
    const localClients = MockDatabase.getClients();
    setUsers(localUsers);
    setClients(localClients);

    // Resolve client address/phone from catalog if missing in note/order
    const normalizeText = (v?: string) => (v || '').trim().toLowerCase();
    const matchedClient = localClients.find(
      c => normalizeText(c.name) === normalizeText(target.clientName)
    );

    const resolvedAddress =
      existingRoute?.address ||
      (target.address && target.address.trim()) ||
      matchedClient?.address ||
      '';

    const resolvedPhone =
      existingRoute?.phone ||
      (target.phone && target.phone.trim()) ||
      matchedClient?.phone ||
      matchedClient?.whatsapp ||
      '';

    setAddress(resolvedAddress);
    setPhone(resolvedPhone);
    setScheduledDate(
      existingRoute?.scheduledDate ||
        target.defaultScheduledDate ||
        new Date().toISOString().split('T')[0]
    );
    setAmountToCollect(
      existingRoute?.paymentCollected !== undefined
        ? Number(existingRoute.paymentCollected)
        : Number(target.totalAmount || 0)
    );
    setPaymentMethod(
      existingRoute?.paymentMethod ||
        target.defaultPaymentMethod ||
        'Por definir en entrega'
    );
    setItemsSummary(existingRoute?.itemsSummary || target.itemsSummary || '');
    setNotes(
      existingRoute?.notes ||
        target.defaultNotes ||
        `Asignado desde ${target.sourceLabel} por ${currentUser.name}`
    );

    // Pre-select driver
    const initialDriver = (existingRoute?.driverName || target.defaultDriverName || '').trim();
    const activeDelivery = localUsers.filter(u => u.role === 'delivery');

    if (initialDriver) {
      const exactMatch = localUsers.find(
        u => normalizeText(u.name) === normalizeText(initialDriver)
      );
      if (exactMatch) {
        setDriverMode('registered');
        setSelectedDriverName(exactMatch.name);
        setCustomDriverName('');
      } else {
        setDriverMode('custom');
        setSelectedDriverName('');
        setCustomDriverName(initialDriver);
      }
    } else if (activeDelivery.length > 0) {
      setDriverMode('registered');
      setSelectedDriverName(activeDelivery[0].name);
      setCustomDriverName('');
    } else {
      setDriverMode('registered');
      setSelectedDriverName('');
      setCustomDriverName('');
    }

    // Refresh users and clients from Supabase in background so new drivers/clients appear
    let cancelled = false;
    (async () => {
      try {
        const [usersRes, clientsRes] = await Promise.all([
          fetchUsersFromSupabase().catch(() => ({ success: false, data: [] as User[] })),
          fetchClientsFromSupabase().catch(() => ({ success: false, data: [] as Client[] }))
        ]);
        if (cancelled) return;

        if (usersRes.success && usersRes.data && usersRes.data.length > 0) {
          MockDatabase.saveUsers(usersRes.data);
          const activeCloudUsers = usersRes.data.filter(u => u.active !== false);
          setUsers(activeCloudUsers);

          if (!initialDriver) {
            const cloudDelivery = activeCloudUsers.filter(u => u.role === 'delivery');
            if (cloudDelivery.length > 0) {
              setSelectedDriverName(prev => prev || cloudDelivery[0].name);
            }
          } else {
            const cloudMatch = activeCloudUsers.find(
              u => normalizeText(u.name) === normalizeText(initialDriver)
            );
            if (cloudMatch) {
              setDriverMode('registered');
              setSelectedDriverName(cloudMatch.name);
            }
          }
        }

        if (clientsRes.success && clientsRes.data && clientsRes.data.length > 0) {
          MockDatabase.saveClients(clientsRes.data);
          setClients(clientsRes.data);
          const cloudClient = clientsRes.data.find(
            c => normalizeText(c.name) === normalizeText(target.clientName)
          );
          if (cloudClient) {
            if (!resolvedAddress && cloudClient.address) {
              setAddress(prev => prev || cloudClient.address || '');
            }
            if (!resolvedPhone && (cloudClient.phone || cloudClient.whatsapp)) {
              setPhone(prev => prev || cloudClient.phone || cloudClient.whatsapp || '');
            }
          }
        }
      } catch {
        // Keep local fallback quietly
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, target, existingRoute, currentUser.name]);

  if (!isOpen || !target) return null;

  const finalDriverName =
    driverMode === 'custom' ? customDriverName.trim() : selectedDriverName.trim();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (!finalDriverName) {
      setLocalError('Por favor selecciona o escribe el nombre del chofer asignado.');
      return;
    }

    const cleanAddress = address.trim() || 'Dirección por confirmar con Ventas';
    setIsSaving(true);

    const referenceId = buildSourceReferenceId(target.sourceType, target.sourceId);

    // Sync latest routes before updating so we never overwrite another user's route
    let currentRoutes = MockDatabase.getDeliveryRoutes();
    try {
      const latestRes = await fetchDeliveryRoutesFromSupabase();
      if (latestRes.success && latestRes.data) {
        currentRoutes = latestRes.data;
      }
    } catch {
      // fallback to local list
    }

    const matchedExisting =
      existingRoute ||
      findRouteForSource(currentRoutes, target.sourceType, target.sourceId, target.sourceFolio);

    const routeRecord: DeliveryRoute = matchedExisting
      ? {
          ...matchedExisting,
          saleId: matchedExisting.saleId || referenceId,
          clientName: target.clientName.trim(),
          address: cleanAddress,
          phone: phone.trim() || undefined,
          driverName: finalDriverName,
          scheduledDate: scheduledDate || undefined,
          status: matchedExisting.status === 'cancelado' ? 'pendiente' : matchedExisting.status,
          paymentCollected: Number(amountToCollect || 0),
          paymentMethod: paymentMethod || undefined,
          itemsSummary: itemsSummary.trim() || undefined,
          notes: notes.trim() || undefined,
          active: true
        }
      : {
          id: `RUTA-${Date.now().toString().slice(-6)}`,
          saleId: referenceId,
          clientName: target.clientName.trim(),
          address: cleanAddress,
          phone: phone.trim() || undefined,
          driverName: finalDriverName,
          scheduledDate: scheduledDate || new Date().toISOString().split('T')[0],
          status: 'pendiente',
          paymentCollected: Number(amountToCollect || 0),
          paymentMethod: paymentMethod || undefined,
          itemsSummary: itemsSummary.trim() || undefined,
          notes: notes.trim() || undefined,
          active: true,
          createdAt: new Date().toISOString()
        };

    const existsInList = currentRoutes.some(r => r.id === routeRecord.id);
    const updatedRoutes = existsInList
      ? currentRoutes.map(r => (r.id === routeRecord.id ? routeRecord : r))
      : [routeRecord, ...currentRoutes];

    MockDatabase.saveDeliveryRoutes(updatedRoutes);
    MockDatabase.addAuditLog(
      currentUser.name,
      matchedExisting ? 'Reasignó Chofer en Reparto' : 'Asignó Chofer y Envió a Reparto',
      'Ventas → Logística y Reparto',
      `${target.sourceLabel} • Cliente: ${routeRecord.clientName} • Chofer: ${finalDriverName} • Folio Ruta: ${routeRecord.id}`
    );

    const cloudRes = await saveDeliveryRouteToSupabase(routeRecord);
    setIsSaving(false);
    onAssigned(routeRecord, cloudRes.success, cloudRes.error);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-xs z-[60] flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-lg w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden my-auto">
        {/* Header */}
        <div className="bg-[#032B4E] text-white px-5 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-sky-500/20 border border-sky-400/30 rounded-xl">
              <Truck className="w-5 h-5 text-sky-300" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold leading-tight">
                {existingRoute ? 'Reasignar Chofer / Actualizar Reparto' : 'Asignar Chofer y Enviar a Reparto'}
              </h3>
              <p className="text-[11px] text-sky-200/90 mt-0.5">
                {target.sourceLabel} • {target.clientName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto flex-1 space-y-4 text-xs">
          {existingRoute && (
            <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-between text-sky-900">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0" />
                <div>
                  <span className="font-bold block">Ruta ya creada ({existingRoute.id})</span>
                  <span className="text-[11px] text-sky-700">
                    Chofer actual: <strong>{existingRoute.driverName || 'Sin asignar'}</strong> • Al guardar se actualizará sin duplicarla.
                  </span>
                </div>
              </div>
            </div>
          )}

          {localError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{localError}</span>
            </div>
          )}

          {/* Driver Selector */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="font-extrabold text-slate-800 flex items-center gap-1.5">
                <UserIcon className="w-4 h-4 text-[#032B4E]" />
                Chofer / Repartidor Asignado *
              </label>
              <button
                type="button"
                onClick={() => {
                  if (driverMode === 'registered') {
                    setDriverMode('custom');
                  } else {
                    setDriverMode('registered');
                    if (!selectedDriverName && deliveryDrivers.length > 0) {
                      setSelectedDriverName(deliveryDrivers[0].name);
                    }
                  }
                }}
                className="text-[11px] font-bold text-blue-700 hover:underline cursor-pointer"
              >
                {driverMode === 'registered' ? 'Escribir otro nombre' : 'Elegir de la lista'}
              </button>
            </div>

            {driverMode === 'registered' ? (
              <select
                required
                value={selectedDriverName}
                onChange={e => setSelectedDriverName(e.target.value)}
                className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                <option value="">-- Seleccionar chofer --</option>
                {deliveryDrivers.length > 0 && (
                  <optgroup label="Repartidores Registrados">
                    {deliveryDrivers.map(d => (
                      <option key={d.id} value={d.name}>
                        {d.name} (Repartidor)
                      </option>
                    ))}
                  </optgroup>
                )}
                {otherUsers.length > 0 && (
                  <optgroup label="Otros Usuarios del Sistema">
                    {otherUsers.map(u => (
                      <option key={u.id} value={u.name}>
                        {u.name} ({u.role})
                      </option>
                    ))}
                  </optgroup>
                )}
                {selectedDriverName && !allRegisteredNames.has(selectedDriverName) && (
                  <option value={selectedDriverName}>{selectedDriverName}</option>
                )}
              </select>
            ) : (
              <input
                type="text"
                required
                value={customDriverName}
                onChange={e => setCustomDriverName(e.target.value)}
                placeholder="Escribe el nombre completo del chofer..."
                className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            )}

            <p className="text-[11px] text-slate-500">
              Al guardar, este pedido aparecerá de inmediato en el módulo de Reparto del chofer seleccionado.
            </p>
          </div>

          {/* Address & Phone */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-slate-400" />
                Dirección de Entrega *
              </label>
              <input
                type="text"
                required
                value={address}
                onChange={e => setAddress(e.target.value)}
                placeholder="Calle, número, colonia, ciudad..."
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              {!address.trim() && clients.length > 0 && (
                <span className="text-[10px] text-amber-600 mt-0.5 block">
                  No se encontró dirección guardada para este cliente; escríbela para que el chofer pueda abrir Google Maps.
                </span>
              )}
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1">
                <Phone className="w-3.5 h-3.5 text-slate-400" />
                Teléfono del Cliente
              </label>
              <input
                type="text"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                placeholder="Ej. 427 116 9640"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                Fecha Programada
              </label>
              <input
                type="date"
                value={scheduledDate}
                onChange={e => setScheduledDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1">
                <DollarSign className="w-3.5 h-3.5 text-slate-400" />
                Monto a Cobrar ($ MXN)
              </label>
              <input
                type="number"
                min={0}
                step="any"
                value={amountToCollect}
                onChange={e => setAmountToCollect(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Método de Pago</label>
              <select
                value={paymentMethod}
                onChange={e => setPaymentMethod(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                <option value="Por definir en entrega">Por definir en entrega</option>
                <option value="Efectivo en Sitio">Efectivo en Sitio</option>
                <option value="Transferencia">Transferencia</option>
                <option value="Tarjeta / Terminal">Tarjeta / Terminal</option>
                <option value="Crédito / Ya Pagado">Crédito / Ya Pagado</option>
              </select>
            </div>
          </div>

          {/* Items Summary */}
          <div>
            <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1">
              <Package className="w-3.5 h-3.5 text-slate-400" />
              Mercancía / Productos a Entregar
            </label>
            <textarea
              rows={2}
              value={itemsSummary}
              onChange={e => setItemsSummary(e.target.value)}
              placeholder="Resumen de productos y cantidades..."
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          {/* Notes */}
          <div>
            <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1">
              <FileText className="w-3.5 h-3.5 text-slate-400" />
              Indicaciones para el Chofer
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Ej. Entregar antes de las 3:00 pm, preguntar por el encargado..."
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          {/* Footer Actions */}
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-60"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Enviando a Reparto...</span>
                </>
              ) : (
                <>
                  <Truck className="w-4 h-4" />
                  <span>{existingRoute ? 'Guardar Cambios de Chofer' : 'Confirmar y Enviar al Chofer'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
