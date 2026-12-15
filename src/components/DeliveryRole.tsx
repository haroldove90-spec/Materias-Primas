import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Truck, Navigation, FileText, CheckCircle, Smartphone, Camera,
  Trash2, CreditCard, DollarSign, Clock, MapPin, ChevronRight, PenTool,
  Download, Printer, Plus, Edit, RefreshCw, Search, X, Save, User as UserIcon,
  Calendar, AlertCircle, CheckCircle2, Phone, Radio, Square, Gauge, ShieldCheck, Send
} from 'lucide-react';
import { MockDatabase } from '../data';
import { DeliveryRoute, Sale, Client, User, DriverLocationPing } from '../types';
import {
  exportToExcel, exportToPDF, printTableReport, printElement,
  MIAULOO_LOGO, MIAULOO_ADDRESS
} from '../utils/exportUtils';
import {
  fetchDeliveryRoutesFromSupabase,
  saveDeliveryRouteToSupabase,
  deleteDeliveryRouteInSupabase,
  fetchSalesFromSupabase,
  saveSaleToSupabase,
  fetchClientsFromSupabase,
  fetchUsersFromSupabase,
  saveDriverLocationToSupabase
} from '../services/supabaseService';
import { recordSaveTelemetry } from '../services/supabaseTelemetry';

function calcMetersBetween(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

interface DeliveryRoleProps {
  onBack: () => void;
  currentUser: User;
  embeddedInAdmin?: boolean;
}

const STATUS_OPTIONS: Array<{ value: DeliveryRoute['status']; label: string; badgeClass: string }> = [
  { value: 'pendiente', label: 'Pendiente', badgeClass: 'bg-amber-100 text-amber-800 border-amber-200' },
  { value: 'en_ruta', label: 'En Ruta', badgeClass: 'bg-blue-100 text-blue-800 border-blue-200' },
  { value: 'entregado', label: 'Entregado', badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  { value: 'cancelado', label: 'Cancelado', badgeClass: 'bg-rose-100 text-rose-800 border-rose-200' }
];

export default function DeliveryRole({ onBack, currentUser, embeddedInAdmin = false }: DeliveryRoleProps) {
  // Database States
  const [routes, setRoutes] = useState<DeliveryRoute[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [drivers, setDrivers] = useState<User[]>([]);

  // Sync & Feedback States
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filter States
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | DeliveryRoute['status']>('all');
  const [driverFilter, setDriverFilter] = useState<string>('all');

  const isDriverView = !embeddedInAdmin && currentUser.role === 'delivery';

  // Detail & Delivery Execution States
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [photoEvidence, setPhotoEvidence] = useState<string | null>(null);
  const [isCashCollected, setIsCashCollected] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('Efectivo en Sitio');

  // Create / Edit Route Modal States
  const [showRouteModal, setShowRouteModal] = useState(false);
  const [editingRoute, setEditingRoute] = useState<DeliveryRoute | null>(null);
  const [formSelectedClientId, setFormSelectedClientId] = useState('');
  const [formSaleId, setFormSaleId] = useState('');
  const [formClientName, setFormClientName] = useState('');
  const [formAddress, setFormAddress] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formDriverName, setFormDriverName] = useState('');
  const [formVehicleLabel, setFormVehicleLabel] = useState('');
  const [formScheduledDate, setFormScheduledDate] = useState(new Date().toISOString().split('T')[0]);
  const [formStatus, setFormStatus] = useState<DeliveryRoute['status']>('pendiente');
  const [formItemsSummary, setFormItemsSummary] = useState('');
  const [formPaymentCollected, setFormPaymentCollected] = useState<number>(0);
  const [formPaymentMethod, setFormPaymentMethod] = useState('');
  const [formNotes, setFormNotes] = useState('');

  // Delete Confirmation Modal State
  const [deletingRoute, setDeletingRoute] = useState<DeliveryRoute | null>(null);

  // Fase 3: Live Mobile GPS Broadcaster States (Explicit Opt-In & Revocable)
  const [gpsActive, setGpsActive] = useState(false);
  const [gpsStatusMsg, setGpsStatusMsg] = useState<string>('');
  const [gpsError, setGpsError] = useState<string>('');
  const [gpsRouteId, setGpsRouteId] = useState<string>('');
  const [vehicleLabel, setVehicleLabel] = useState<string>(() => {
    try {
      return localStorage.getItem('miauloo_driver_vehicle') || '';
    } catch {
      return '';
    }
  });
  const [lastGpsFix, setLastGpsFix] = useState<{
    lat: number;
    lng: number;
    speedKmh: number;
    accuracyM: number;
    recordedAt: string;
  } | null>(null);
  const [pingsSentCount, setPingsSentCount] = useState(0);

  // Refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const hasDrawnRef = useRef(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const lastPingMetaRef = useRef<{ ts: number; lat: number; lng: number } | null>(null);
  const routesRef = useRef<DeliveryRoute[]>(routes);
  const gpsRouteIdRef = useRef<string>(gpsRouteId);
  const vehicleLabelRef = useRef<string>(vehicleLabel);

  useEffect(() => {
    routesRef.current = routes;
  }, [routes]);

  useEffect(() => {
    gpsRouteIdRef.current = gpsRouteId;
  }, [gpsRouteId]);

  useEffect(() => {
    vehicleLabelRef.current = vehicleLabel;
    try {
      localStorage.setItem('miauloo_driver_vehicle', vehicleLabel);
    } catch {
      // ignore storage errors
    }
  }, [vehicleLabel]);

  // Cleanup geolocation watcher on unmount
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, []);

  const showNotice = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback(prev => (prev?.text === text ? null : prev));
    }, 4500);
  };

  // Load from local first, then hydrate authoritatively from Supabase
  const loadDatabase = async (showToast = false) => {
    setRoutes(MockDatabase.getDeliveryRoutes());
    setSales(MockDatabase.getSales());
    setClients(MockDatabase.getClients());
    setDrivers(MockDatabase.getUsers().filter(u => u.active !== false));

    setIsSyncing(true);
    try {
      const [routesRes, salesRes, clientsRes, usersRes] = await Promise.all([
        fetchDeliveryRoutesFromSupabase(),
        fetchSalesFromSupabase(),
        fetchClientsFromSupabase(),
        fetchUsersFromSupabase().catch(() => ({ success: false, data: [] as User[] }))
      ]);

      if (routesRes.success && routesRes.data) {
        MockDatabase.saveDeliveryRoutes(routesRes.data);
        setRoutes(routesRes.data);
      }
      if (salesRes.success && salesRes.data) {
        MockDatabase.saveSales(salesRes.data);
        setSales(salesRes.data);
      }
      if (clientsRes.success && clientsRes.data) {
        MockDatabase.saveClients(clientsRes.data);
        setClients(clientsRes.data);
      }
      if (usersRes.success && usersRes.data && usersRes.data.length > 0) {
        MockDatabase.saveUsers(usersRes.data);
        setDrivers(usersRes.data.filter(u => u.active !== false));
      }

      if (showToast) {
        if (routesRes.success) {
          showNotice('success', `Rutas sincronizadas con Supabase (${routesRes.data?.length ?? 0} registros en nube).`);
        } else {
          showNotice('error', routesRes.error || 'No se pudo sincronizar rutas desde Supabase.');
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
    // Auto-refresh assigned routes in background every 45s so drivers see new assignments from Sales automatically
    const intervalId = window.setInterval(async () => {
      try {
        const res = await fetchDeliveryRoutesFromSupabase();
        if (res.success && res.data) {
          MockDatabase.saveDeliveryRoutes(res.data);
          setRoutes(res.data);
        }
      } catch {
        // Silent background refresh
      }
    }, 45000);
    return () => window.clearInterval(intervalId);
  }, []);

  // Initialize Canvas for Signature Drawing when selecting an open route
  useEffect(() => {
    if (selectedRouteId) {
      const current = routes.find(r => r.id === selectedRouteId);
      setSignatureDataUrl(current?.evidenceSignature || null);
      setPhotoEvidence(current?.evidencePhoto || null);
      setIsCashCollected(Boolean(current?.paymentCollected && current.paymentCollected > 0));
      setPaymentMethod(current?.paymentMethod || 'Efectivo en Sitio');
      hasDrawnRef.current = false;

      if (canvasRef.current) {
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 2.5;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
      }
    }
  }, [selectedRouteId]);

  // Drawing event handlers
  const getCoordinates = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
    canvas: HTMLCanvasElement
  ) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    if ('touches' in e) {
      if (e.touches.length === 0) return { x: 0, y: 0 };
      return {
        x: (e.touches[0].clientX - rect.left) * scaleX,
        y: (e.touches[0].clientY - rect.top) * scaleY
      };
    }
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY
    };
  };

  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    isDrawingRef.current = true;
    hasDrawnRef.current = true;
    const pos = getCoordinates(e, canvas);
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (e.cancelable) e.preventDefault();
    const pos = getCoordinates(e, canvas);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    isDrawingRef.current = false;
  };

  const clearCanvas = () => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    hasDrawnRef.current = false;
    setSignatureDataUrl(null);
  };

  const saveSignature = () => {
    if (!canvasRef.current) return;
    if (!hasDrawnRef.current) {
      showNotice('error', 'Dibuja primero la firma en el recuadro antes de guardarla.');
      return;
    }
    const dataUrl = canvasRef.current.toDataURL('image/png');
    setSignatureDataUrl(dataUrl);
    showNotice('success', 'Firma digital capturada correctamente.');
  };

  // Real Photo Upload / Camera Capture (compressed to JPEG data URL)
  const handlePhotoSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxWidth = 900;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = Math.round(img.width * scale);
        tempCanvas.height = Math.round(img.height * scale);
        const ctx = tempCanvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, tempCanvas.width, tempCanvas.height);
          setPhotoEvidence(tempCanvas.toDataURL('image/jpeg', 0.72));
          showNotice('success', `Evidencia fotográfica "${file.name}" cargada.`);
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // --- CRUD HANDLERS: CREATE / EDIT / STATUS / DELETE ---

  const handleOpenCreateRoute = () => {
    setEditingRoute(null);
    setFormSelectedClientId('');
    setFormSaleId('');
    setFormClientName('');
    setFormAddress('');
    setFormPhone('');
    setFormDriverName(currentUser.role === 'delivery' ? currentUser.name : (drivers.find(d => d.role === 'delivery')?.name || ''));
    setFormVehicleLabel(vehicleLabel || '');
    setFormScheduledDate(new Date().toISOString().split('T')[0]);
    setFormStatus('pendiente');
    setFormItemsSummary('');
    setFormPaymentCollected(0);
    setFormPaymentMethod('');
    setFormNotes('');
    setShowRouteModal(true);
  };

  const handleOpenEditRoute = (route: DeliveryRoute) => {
    setEditingRoute(route);
    const matchedClient = clients.find(c => c.name.toLowerCase() === (route.clientName || '').toLowerCase());
    setFormSelectedClientId(matchedClient?.id || '');
    setFormSaleId(route.saleId || '');
    setFormClientName(route.clientName || '');
    setFormAddress(route.address || '');
    setFormPhone(route.phone || matchedClient?.phone || '');
    setFormDriverName(route.driverName || '');
    setFormVehicleLabel(route.vehicleLabel || '');
    setFormScheduledDate(route.scheduledDate || (route.createdAt ? route.createdAt.split('T')[0] : new Date().toISOString().split('T')[0]));
    setFormStatus(route.status || 'pendiente');
    setFormItemsSummary(route.itemsSummary || '');
    setFormPaymentCollected(Number(route.paymentCollected || 0));
    setFormPaymentMethod(route.paymentMethod || '');
    setFormNotes(route.notes || '');
    setShowRouteModal(true);
  };

  const handleSelectClientForRoute = (clientId: string) => {
    setFormSelectedClientId(clientId);
    const client = clients.find(c => c.id === clientId);
    if (client) {
      setFormClientName(client.name);
      if (client.address) setFormAddress(client.address);
      if (client.phone || client.whatsapp) setFormPhone(client.phone || client.whatsapp || '');
    }
  };

  const handleSelectSaleForRoute = (saleId: string) => {
    setFormSaleId(saleId);
    const sale = sales.find(s => s.id === saleId);
    if (sale) {
      setFormClientName(sale.clientName);
      const client = clients.find(c => c.id === sale.clientId || c.name.toLowerCase() === sale.clientName.toLowerCase());
      if (client) {
        setFormSelectedClientId(client.id);
        if (client.address) setFormAddress(client.address);
        if (client.phone || client.whatsapp) setFormPhone(client.phone || client.whatsapp || '');
      }
      if (sale.items && sale.items.length > 0) {
        setFormItemsSummary(sale.items.map(it => `${it.quantity} ${it.unit} ${it.productName}`).join(', '));
      }
      const pendingBalance = Math.max(0, Number(sale.total || 0) - Number(sale.amountPaid || 0));
      setFormPaymentCollected(pendingBalance);
    }
  };

  const handleSaveRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formClientName.trim() || !formAddress.trim()) {
      showNotice('error', 'El nombre del cliente y la dirección de entrega son obligatorios.');
      return;
    }

    setIsSaving(true);
    const prevCount = routes.length;

    const routeRecord: DeliveryRoute = {
      id: editingRoute ? editingRoute.id : `rut-${Date.now()}`,
      saleId: formSaleId.trim(),
      clientName: formClientName.trim(),
      address: formAddress.trim(),
      phone: formPhone.trim() || undefined,
      driverName: formDriverName.trim() || undefined,
      vehicleLabel: formVehicleLabel.trim() || editingRoute?.vehicleLabel || undefined,
      scheduledDate: formScheduledDate || undefined,
      status: formStatus,
      deliveredAt:
        formStatus === 'entregado'
          ? (editingRoute?.deliveredAt || new Date().toISOString())
          : undefined,
      evidenceSignature: editingRoute?.evidenceSignature,
      evidencePhoto: editingRoute?.evidencePhoto,
      paymentCollected: Number(formPaymentCollected) || 0,
      paymentMethod: formPaymentMethod.trim() || undefined,
      itemsSummary: formItemsSummary.trim(),
      notes: formNotes.trim() || undefined,
      active: true,
      createdAt: editingRoute?.createdAt || new Date().toISOString(),
      lastLat: editingRoute?.lastLat,
      lastLng: editingRoute?.lastLng,
      lastSpeedKmh: editingRoute?.lastSpeedKmh,
      lastAccuracyM: editingRoute?.lastAccuracyM,
      lastGpsAt: editingRoute?.lastGpsAt,
      gpsActive: editingRoute?.gpsActive,
      deliveryLat: editingRoute?.deliveryLat,
      deliveryLng: editingRoute?.deliveryLng
    };

    const updatedRoutes = editingRoute
      ? routes.map(r => (r.id === editingRoute.id ? routeRecord : r))
      : [routeRecord, ...routes];

    MockDatabase.saveDeliveryRoutes(updatedRoutes);
    setRoutes(updatedRoutes);

    MockDatabase.addAuditLog(
      currentUser.name,
      editingRoute ? `Editó ruta de entrega ${routeRecord.id}` : `Creó nueva ruta de entrega ${routeRecord.id}`,
      'Logística / Rutas',
      `Cliente: ${routeRecord.clientName} • Estatus: ${routeRecord.status} • Chofer: ${routeRecord.driverName || 'Sin asignar'}`
    );

    const cloudRes = await saveDeliveryRouteToSupabase(routeRecord);
    setIsSaving(false);
    setShowRouteModal(false);
    setEditingRoute(null);

    recordSaveTelemetry({
      table: 'delivery_routes',
      folio: routeRecord.id,
      action: editingRoute ? 'Ruta Editada' : 'Nueva Ruta Registrada',
      countBefore: prevCount,
      countAfter: updatedRoutes.length,
      status: cloudRes.success ? 'success' : 'error',
      payloadSummary: `${routeRecord.clientName} • ${routeRecord.status}`,
      errorMessage: cloudRes.error,
      source: 'cloud_sync'
    });

    if (cloudRes.success) {
      showNotice('success', editingRoute ? `Ruta "${routeRecord.id}" actualizada en Supabase.` : `Ruta "${routeRecord.id}" creada y guardada en Supabase.`);
    } else {
      showNotice('error', `Guardada en local, pero Supabase devolvió error: ${cloudRes.error}`);
    }
  };

  const handleQuickStatusChange = async (route: DeliveryRoute, newStatus: DeliveryRoute['status']) => {
    const updatedRoute: DeliveryRoute = {
      ...route,
      status: newStatus,
      deliveredAt: newStatus === 'entregado' ? (route.deliveredAt || new Date().toISOString()) : undefined
    };

    const updatedRoutes = routes.map(r => (r.id === route.id ? updatedRoute : r));
    MockDatabase.saveDeliveryRoutes(updatedRoutes);
    setRoutes(updatedRoutes);

    MockDatabase.addAuditLog(
      currentUser.name,
      `Cambió estatus de ruta ${route.id} a ${newStatus}`,
      'Logística / Rutas',
      `Cliente: ${route.clientName}`
    );

    const cloudRes = await saveDeliveryRouteToSupabase(updatedRoute);
    if (cloudRes.success) {
      showNotice('success', `Estatus de ruta ${route.id} actualizado a "${newStatus.replace('_', ' ')}".`);
    } else {
      showNotice('error', `Error al sincronizar estatus en Supabase: ${cloudRes.error}`);
    }
  };

  const handleConfirmDeleteRoute = async () => {
    if (!deletingRoute) return;
    const target = deletingRoute;
    const updatedRoutes = routes.filter(r => r.id !== target.id);
    MockDatabase.saveDeliveryRoutes(updatedRoutes);
    setRoutes(updatedRoutes);
    if (selectedRouteId === target.id) setSelectedRouteId(null);
    setDeletingRoute(null);

    MockDatabase.addAuditLog(
      currentUser.name,
      `Eliminó ruta de entrega ${target.id}`,
      'Logística / Rutas',
      `Cliente: ${target.clientName}`
    );

    const cloudRes = await deleteDeliveryRouteInSupabase(target.id);
    if (cloudRes.success) {
      showNotice('success', `Ruta "${target.id}" eliminada permanentemente de Supabase.`);
    } else {
      showNotice('error', `Eliminada en local, pero error al borrar en Supabase: ${cloudRes.error}`);
    }
  };

  // ============================================================================
  // FASE 3: BROADCASTER GPS MÓVIL DEL CHOFER (OPT-IN EXPLÍCITO Y REVOCABLE)
  // ============================================================================
  const publishGpsPosition = async (pos: GeolocationPosition, force = false, markActive = true) => {
    const lat = Number(pos.coords.latitude.toFixed(6));
    const lng = Number(pos.coords.longitude.toFixed(6));
    const rawSpeedMs = pos.coords.speed;
    const speedKmh = rawSpeedMs !== null && rawSpeedMs !== undefined && !Number.isNaN(rawSpeedMs) && rawSpeedMs >= 0
      ? Math.round(rawSpeedMs * 3.6)
      : 0;
    const accuracyM = Math.round(pos.coords.accuracy || 0);
    const heading = pos.coords.heading !== null && pos.coords.heading !== undefined && !Number.isNaN(pos.coords.heading)
      ? Math.round(pos.coords.heading)
      : undefined;
    const nowMs = Date.now();

    if (!force && lastPingMetaRef.current) {
      const elapsedMs = nowMs - lastPingMetaRef.current.ts;
      const movedM = calcMetersBetween(lastPingMetaRef.current.lat, lastPingMetaRef.current.lng, lat, lng);
      if (elapsedMs < 12000 && movedM < 25) {
        return;
      }
    }

    lastPingMetaRef.current = { ts: nowMs, lat, lng };
    const nowIso = new Date().toISOString();

    const activeRoute = gpsRouteIdRef.current
      ? routesRef.current.find(r => r.id === gpsRouteIdRef.current)
      : undefined;

    const unitLabel = vehicleLabelRef.current.trim() || activeRoute?.vehicleLabel || 'Unidad Móvil';
    const ping: DriverLocationPing = {
      id: `gps-${currentUser.id}-${nowMs}`,
      driverId: currentUser.id,
      driverName: currentUser.name,
      routeId: activeRoute?.id,
      clientName: activeRoute?.clientName,
      vehicleLabel: unitLabel,
      lat,
      lng,
      speedKmh,
      heading,
      accuracyM,
      isTrackingActive: markActive,
      recordedAt: nowIso
    };

    MockDatabase.appendDriverLocation(ping);
    setLastGpsFix({ lat, lng, speedKmh, accuracyM, recordedAt: nowIso });
    setPingsSentCount(c => c + 1);
    setGpsError('');

    const pingRes = await saveDriverLocationToSupabase(ping);
    if (pingRes.success) {
      setGpsStatusMsg(markActive ? 'Transmitiendo en vivo a Centro de Rastreo' : 'GPS detenido y registrado');
    } else {
      setGpsStatusMsg('Guardado local (verifica SQL de Fase 3 en Supabase)');
    }

    if (activeRoute) {
      const updatedRoute: DeliveryRoute = {
        ...activeRoute,
        status: markActive && activeRoute.status === 'pendiente' ? 'en_ruta' : activeRoute.status,
        vehicleLabel: unitLabel,
        lastLat: lat,
        lastLng: lng,
        lastSpeedKmh: speedKmh,
        lastAccuracyM: accuracyM,
        lastGpsAt: nowIso,
        gpsActive: markActive
      };
      const nextRoutes = routesRef.current.map(r => (r.id === activeRoute.id ? updatedRoute : r));
      MockDatabase.saveDeliveryRoutes(nextRoutes);
      setRoutes(nextRoutes);
      await saveDeliveryRouteToSupabase(updatedRoute);
    }
  };

  const handleStartGpsTracking = (explicitRouteId?: string) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsError('Este navegador o dispositivo no soporta geolocalización GPS.');
      showNotice('error', 'Este navegador no soporta geolocalización GPS.');
      return;
    }

    if (explicitRouteId) {
      setGpsRouteId(explicitRouteId);
      gpsRouteIdRef.current = explicitRouteId;
    }

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }

    setGpsError('');
    setGpsActive(true);
    setGpsStatusMsg('Obteniendo señal satelital GPS...');
    lastPingMetaRef.current = null;

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        publishGpsPosition(pos, false, true);
      },
      (err) => {
        let msg = 'No se pudo obtener ubicación GPS.';
        if (err.code === err.PERMISSION_DENIED) {
          msg = 'Permiso de ubicación denegado. Habilita la ubicación del navegador para transmitir tu ruta.';
          setGpsActive(false);
          if (watchIdRef.current !== null) {
            navigator.geolocation.clearWatch(watchIdRef.current);
            watchIdRef.current = null;
          }
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          msg = 'Señal GPS no disponible temporalmente. Reintentando...';
        } else if (err.code === err.TIMEOUT) {
          msg = 'Tiempo de espera agotado al buscar señal GPS. Reintentando...';
        }
        setGpsError(msg);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );

    MockDatabase.addAuditLog(
      currentUser.name,
      'Activó transmisión GPS en vivo',
      'Rastreo GPS',
      `Unidad: ${vehicleLabelRef.current || 'Unidad Móvil'} • Ruta: ${explicitRouteId || gpsRouteIdRef.current || 'General'}`
    );
    showNotice('success', 'GPS activado. Tu ubicación se enviará al mapa de Rastreo mientras esté encendido.');
  };

  const handleStopGpsTracking = async () => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setGpsActive(false);
    setGpsStatusMsg('Transmisión GPS detenida por el operador');

    const activeRoute = gpsRouteIdRef.current
      ? routesRef.current.find(r => r.id === gpsRouteIdRef.current)
      : undefined;

    if (lastGpsFix) {
      const stopPing: DriverLocationPing = {
        id: `gps-stop-${currentUser.id}-${Date.now()}`,
        driverId: currentUser.id,
        driverName: currentUser.name,
        routeId: activeRoute?.id,
        clientName: activeRoute?.clientName,
        vehicleLabel: vehicleLabelRef.current.trim() || activeRoute?.vehicleLabel || 'Unidad Móvil',
        lat: lastGpsFix.lat,
        lng: lastGpsFix.lng,
        speedKmh: 0,
        accuracyM: lastGpsFix.accuracyM,
        isTrackingActive: false,
        recordedAt: new Date().toISOString()
      };
      MockDatabase.appendDriverLocation(stopPing);
      await saveDriverLocationToSupabase(stopPing);
    }

    if (activeRoute) {
      const updatedRoute: DeliveryRoute = {
        ...activeRoute,
        gpsActive: false,
        lastSpeedKmh: 0,
        lastGpsAt: new Date().toISOString()
      };
      const nextRoutes = routesRef.current.map(r => (r.id === activeRoute.id ? updatedRoute : r));
      MockDatabase.saveDeliveryRoutes(nextRoutes);
      setRoutes(nextRoutes);
      await saveDeliveryRouteToSupabase(updatedRoute);
    }

    showNotice('success', 'Transmisión GPS detenida.');
  };

  const handleSendSinglePing = () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsError('Tu dispositivo no soporta geolocalización GPS.');
      return;
    }
    setGpsStatusMsg('Enviando punto GPS manual...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        publishGpsPosition(pos, true, gpsActive || true);
        showNotice('success', 'Punto GPS enviado al Centro de Rastreo.');
      },
      (err) => {
        setGpsError(err.code === err.PERMISSION_DENIED ? 'Permiso de ubicación denegado en el navegador.' : 'No se pudo leer la ubicación actual.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const captureBestEffortGeoSeal = (): Promise<{ lat: number; lng: number } | null> => {
    return new Promise((resolve) => {
      if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
        resolve(lastGpsFix ? { lat: lastGpsFix.lat, lng: lastGpsFix.lng } : null);
        return;
      }
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(lastGpsFix ? { lat: lastGpsFix.lat, lng: lastGpsFix.lng } : null);
        }
      }, 4000);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (!settled) {
            settled = true;
            window.clearTimeout(timer);
            resolve({
              lat: Number(pos.coords.latitude.toFixed(6)),
              lng: Number(pos.coords.longitude.toFixed(6))
            });
          }
        },
        () => {
          if (!settled) {
            settled = true;
            window.clearTimeout(timer);
            resolve(lastGpsFix ? { lat: lastGpsFix.lat, lng: lastGpsFix.lng } : null);
          }
        },
        { enableHighAccuracy: true, timeout: 3800, maximumAge: 15000 }
      );
    });
  };

  // COMPLETAR ENTREGA EN RUTA
  const handleCompleteDelivery = async (routeId: string) => {
    const route = routes.find(r => r.id === routeId);
    if (!route) return;

    const sale = sales.find(s => s.id === route.saleId);
    const requireCollection = sale?.paymentType === 'Contado' && sale.amountPaid === 0;

    if (requireCollection && !isCashCollected) {
      showNotice('error', 'Este pedido es Pago Contra Entrega. Marca la casilla de Cobro en Sitio antes de confirmar.');
      return;
    }

    // Auto-capture canvas if user drew on it without pressing "Guardar Firma"
    let finalSignature = signatureDataUrl;
    if (!finalSignature && hasDrawnRef.current && canvasRef.current) {
      finalSignature = canvasRef.current.toDataURL('image/png');
      setSignatureDataUrl(finalSignature);
    }

    if (!finalSignature && !photoEvidence) {
      showNotice('error', 'Captura la Firma Digital del cliente o sube una Foto de Evidencia antes de confirmar.');
      return;
    }

    setIsSaving(true);
    const geoSeal = await captureBestEffortGeoSeal();
    const nowIso = new Date().toISOString();

    const updatedRoute: DeliveryRoute = {
      ...route,
      status: 'entregado',
      deliveredAt: nowIso,
      evidenceSignature: finalSignature || undefined,
      evidencePhoto: photoEvidence || undefined,
      paymentCollected: requireCollection ? (sale?.total || route.paymentCollected || 0) : route.paymentCollected,
      paymentMethod: requireCollection ? paymentMethod : route.paymentMethod,
      vehicleLabel: vehicleLabel.trim() || route.vehicleLabel,
      deliveryLat: geoSeal?.lat ?? route.deliveryLat,
      deliveryLng: geoSeal?.lng ?? route.deliveryLng,
      lastLat: geoSeal?.lat ?? route.lastLat,
      lastLng: geoSeal?.lng ?? route.lastLng,
      lastGpsAt: geoSeal ? nowIso : route.lastGpsAt,
      gpsActive: false
    };

    if (geoSeal) {
      const deliveryPing: DriverLocationPing = {
        id: `gps-del-${route.id}-${Date.now()}`,
        driverId: currentUser.id,
        driverName: route.driverName || currentUser.name,
        routeId: route.id,
        clientName: route.clientName,
        vehicleLabel: updatedRoute.vehicleLabel || 'Unidad Móvil',
        lat: geoSeal.lat,
        lng: geoSeal.lng,
        speedKmh: 0,
        isTrackingActive: false,
        recordedAt: nowIso
      };
      MockDatabase.appendDriverLocation(deliveryPing);
      await saveDriverLocationToSupabase(deliveryPing);
    }

    const updatedRoutes = routes.map(r => (r.id === routeId ? updatedRoute : r));
    MockDatabase.saveDeliveryRoutes(updatedRoutes);
    setRoutes(updatedRoutes);

    let updatedSale: Sale | null = null;
    if (sale) {
      updatedSale = {
        ...sale,
        status: 'Entregado',
        amountPaid: sale.paymentType === 'Contado' ? sale.total : sale.amountPaid
      };
      const updatedSales = sales.map(s => (s.id === sale.id ? updatedSale! : s));
      MockDatabase.saveSales(updatedSales);
      setSales(updatedSales);
    }

    MockDatabase.addAuditLog(
      currentUser.name,
      'Confirmó entrega en ruta',
      'Logística / Rutas',
      `Ruta: ${route.id} • Pedido: ${route.saleId || 'Manual'} • Cliente: ${route.clientName}${geoSeal ? ` • Geo-sello: ${geoSeal.lat}, ${geoSeal.lng}` : ''}`
    );

    const routeRes = await saveDeliveryRouteToSupabase(updatedRoute);
    if (updatedSale) {
      await saveSaleToSupabase(updatedSale);
    }

    setIsSaving(false);
    setSelectedRouteId(null);

    if (routeRes.success) {
      showNotice(
        'success',
        `Entrega de ${route.clientName} confirmada${geoSeal ? ' con Geo-sello GPS' : ''} y sincronizada en Supabase.`
      );
    } else {
      showNotice('error', `Entrega guardada en local, pero error al subir a Supabase: ${routeRes.error}`);
    }
  };

  const normalizeDriverText = (val?: string) =>
    (val || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const routeBelongsToCurrentDriver = (route: DeliveryRoute) => {
    const rDriver = normalizeDriverText(route.driverName);
    if (!rDriver) return false;
    const uName = normalizeDriverText(currentUser?.name);
    const uUsername = normalizeDriverText(currentUser?.username);
    if (uName && (rDriver === uName || (rDriver.length >= 3 && uName.includes(rDriver)) || (uName.length >= 3 && rDriver.includes(uName)))) {
      return true;
    }
    if (uUsername && rDriver === uUsername) return true;
    return false;
  };

  // Unique driver names for Admin filter dropdown
  const availableDriverNames = useMemo(() => {
    const set = new Set<string>();
    drivers.filter(d => d.role === 'delivery').forEach(d => d.name && set.add(d.name.trim()));
    routes.forEach(r => r.driverName && set.add(r.driverName.trim()));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [drivers, routes]);

  // Base routes scoped by role (drivers see only routes assigned to them; admin can filter by driver)
  const scopedRoutes = useMemo(() => {
    if (isDriverView) {
      return routes.filter(routeBelongsToCurrentDriver);
    }
    if (driverFilter === 'unassigned') {
      return routes.filter(r => !(r.driverName || '').trim());
    }
    if (driverFilter !== 'all') {
      const target = normalizeDriverText(driverFilter);
      return routes.filter(r => normalizeDriverText(r.driverName) === target);
    }
    return routes;
  }, [routes, isDriverView, driverFilter, currentUser?.name, currentUser?.username]);

  // Filtered routes
  const filteredRoutes = useMemo(() => {
    return scopedRoutes.filter(r => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        return (
          (r.id || '').toLowerCase().includes(q) ||
          (r.clientName || '').toLowerCase().includes(q) ||
          (r.address || '').toLowerCase().includes(q) ||
          (r.driverName || '').toLowerCase().includes(q) ||
          (r.saleId || '').toLowerCase().includes(q) ||
          (r.itemsSummary || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [scopedRoutes, statusFilter, searchTerm]);

  const pendingCount = scopedRoutes.filter(r => r.status === 'pendiente' || r.status === 'en_ruta').length;
  const deliveredCount = scopedRoutes.filter(r => r.status === 'entregado').length;
  const selectedRoute = scopedRoutes.find(r => r.id === selectedRouteId) || null;
  const selectedSale = selectedRoute?.saleId ? sales.find(s => s.id === selectedRoute.saleId) : null;
  const isPaymentPending = Boolean(selectedSale && selectedSale.paymentType === 'Contado' && selectedSale.amountPaid === 0);

  // Sanitized export data
  const getRouteRowData = () => {
    return filteredRoutes.map(r => {
      const sale = r.saleId ? sales.find(s => s.id === r.saleId) : null;
      const client = clients.find(c => c.name.toLowerCase() === (r.clientName || '').toLowerCase());
      const amount = Number(sale?.total ?? r.paymentCollected ?? 0);
      const phone = r.phone || client?.phone || 'Sin registrar';
      const statusLabel =
        r.status === 'entregado' ? 'ENTREGADO' :
        r.status === 'en_ruta' ? 'EN RUTA' :
        r.status === 'cancelado' ? 'CANCELADO' : 'PENDIENTE';
      return {
        folio: r.id,
        client: r.clientName || 'Cliente',
        address: r.address || 'Sin dirección',
        phone,
        driver: r.driverName || 'Sin asignar',
        date: r.scheduledDate || (r.createdAt ? r.createdAt.split('T')[0] : '-'),
        amountFormatted: `$${amount.toFixed(2)}`,
        rawAmount: amount,
        status: statusLabel,
        items: r.itemsSummary || (sale?.items ? sale.items.map(it => `${it.quantity} ${it.unit} ${it.productName}`).join(', ') : '-')
      };
    });
  };

  const handleExportExcel = () => {
    const data = getRouteRowData().map(d => ({
      'Folio Ruta': d.folio,
      'Fecha': d.date,
      'Cliente': d.client,
      'Dirección': d.address,
      'Teléfono': d.phone,
      'Chofer / Operador': d.driver,
      'Mercancía': d.items,
      'Monto ($ MXN)': d.rawAmount,
      'Estatus': d.status
    }));
    exportToExcel(data, `Rutas_Distribucion_Miauloo_${new Date().toISOString().slice(0, 10)}`);
  };

  const handleExportPDF = () => {
    const headers = ['Folio', 'Fecha', 'Cliente', 'Dirección', 'Chofer', 'Monto ($)', 'Estatus'];
    const rows = getRouteRowData().map(d => [d.folio, d.date, d.client, d.address, d.driver, d.amountFormatted, d.status]);
    exportToPDF('Hoja de Ruta de Distribución y Entregas - Miauloo', headers, rows, `Rutas_Distribucion_${new Date().toISOString().slice(0, 10)}`);
  };

  const handlePrintReport = () => {
    const headers = ['Folio', 'Fecha', 'Cliente', 'Dirección', 'Chofer', 'Monto ($)', 'Estatus'];
    const rows = getRouteRowData().map(d => [d.folio, d.date, d.client, d.address, d.driver, d.amountFormatted, d.status]);
    printTableReport('Hoja de Ruta de Distribución y Entregas - Miauloo', headers, rows);
  };

  const getStatusBadge = (status: DeliveryRoute['status']) => {
    const opt = STATUS_OPTIONS.find(o => o.value === status) || STATUS_OPTIONS[0];
    return (
      <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border uppercase tracking-wide ${opt.badgeClass}`}>
        {opt.label}
      </span>
    );
  };

  return (
    <div className={embeddedInAdmin ? 'space-y-6 font-sans text-slate-800' : 'min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans'} id="delivery_root">
      {/* Top Header when in standalone Delivery role */}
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
              <span className="text-[10px] md:text-xs font-extrabold tracking-wider text-sky-300 uppercase block">
                Miauloo • Soluciones integrales de abasto
              </span>
              <h1 className="text-lg md:text-xl font-bold tracking-tight text-white leading-tight">
                Logística, Rutas y Entregas
              </h1>
              <p className="text-xs text-sky-200/80">
                Operador activo: <span className="text-sky-300 font-semibold">{currentUser?.name || 'Repartidor'}</span>
              </p>
            </div>
          </div>
          <button
            onClick={onBack}
            className="bg-white/10 hover:bg-white/20 text-white px-3.5 py-2 rounded-xl text-xs md:text-sm font-semibold transition-all border border-white/20 cursor-pointer"
            id="btn_del_logout"
          >
            Cerrar Sesión Reparto
          </button>
        </header>
      )}

      <div className={embeddedInAdmin ? 'space-y-6' : 'flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 max-w-7xl mx-auto w-full'}>
        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between shadow-sm ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
              <span>{feedback.text}</span>
            </div>
            <button onClick={() => setFeedback(null)} className="p-1 hover:opacity-70">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* FASE 3: CONTROL GPS MÓVIL DEL CHOFER (SIN EQUIPOS EXTRA) */}
        <div
          className={`rounded-2xl border p-4 sm:p-5 shadow-sm transition-all ${
            gpsActive
              ? 'bg-emerald-950 text-white border-emerald-700'
              : 'bg-white text-slate-800 border-slate-200'
          }`}
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                  gpsActive ? 'bg-emerald-500/20 text-emerald-300 ring-2 ring-emerald-400/40' : 'bg-sky-50 text-sky-700 border border-sky-200'
                }`}
              >
                <Radio className={`w-5 h-5 ${gpsActive ? 'animate-pulse' : ''}`} />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className={`text-sm sm:text-base font-extrabold ${gpsActive ? 'text-white' : 'text-slate-900'}`}>
                    Rastreo GPS desde Celular del Chofer
                  </h3>
                  <span
                    className={`text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                      gpsActive
                        ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {gpsActive ? 'Transmitiendo en Vivo' : 'GPS Apagado'}
                  </span>
                </div>
                <p className={`text-xs mt-0.5 ${gpsActive ? 'text-emerald-100/80' : 'text-slate-500'}`}>
                  {gpsActive
                    ? (gpsStatusMsg || 'Enviando tu ubicación al Centro de Monitoreo GPS mientras mantengas esta pantalla activa.')
                    : 'Actívalo al iniciar tu recorrido para que el monitorista vea tu ubicación en tiempo real. Puedes apagarlo cuando termines.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!gpsActive ? (
                <button
                  type="button"
                  onClick={() => handleStartGpsTracking()}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl flex items-center gap-2 shadow-sm transition-all cursor-pointer"
                  id="btn_start_driver_gps"
                >
                  <Radio className="w-4 h-4" /> Iniciar Ruta y Activar GPS
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleSendSinglePing}
                    className="bg-white/15 hover:bg-white/25 text-white text-xs font-bold px-3 py-2.5 rounded-xl flex items-center gap-1.5 border border-white/20 transition-all cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" /> Enviar Punto Ahora
                  </button>
                  <button
                    type="button"
                    onClick={handleStopGpsTracking}
                    className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl flex items-center gap-2 shadow-sm transition-all cursor-pointer"
                    id="btn_stop_driver_gps"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" /> Detener GPS
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 mt-4 pt-3.5 border-t border-current/10">
            <div className="md:col-span-4">
              <label className={`block text-[10px] font-bold uppercase tracking-wider mb-1 ${gpsActive ? 'text-emerald-200' : 'text-slate-500'}`}>
                Unidad / Placas del Vehículo
              </label>
              <input
                type="text"
                value={vehicleLabel}
                onChange={(e) => setVehicleLabel(e.target.value)}
                placeholder="Ej. NP300 Blanca • UK-882-J"
                className={`w-full px-3 py-2 rounded-xl text-xs font-semibold border focus:outline-none focus:ring-2 ${
                  gpsActive
                    ? 'bg-emerald-900/60 border-emerald-600 text-white placeholder:text-emerald-300/60 focus:ring-emerald-400/40'
                    : 'bg-slate-50 border-slate-200 text-slate-900 focus:ring-blue-500/30'
                }`}
              />
            </div>

            <div className="md:col-span-4">
              <label className={`block text-[10px] font-bold uppercase tracking-wider mb-1 ${gpsActive ? 'text-emerald-200' : 'text-slate-500'}`}>
                Ruta Activa Vinculada (Opcional)
              </label>
              <select
                value={gpsRouteId}
                onChange={(e) => setGpsRouteId(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl text-xs font-semibold border focus:outline-none focus:ring-2 ${
                  gpsActive
                    ? 'bg-emerald-900/60 border-emerald-600 text-white focus:ring-emerald-400/40'
                    : 'bg-slate-50 border-slate-200 text-slate-900 focus:ring-blue-500/30'
                }`}
              >
                <option value="" className="text-slate-900">-- Recorrido general (sin ruta fija) --</option>
                {scopedRoutes
                  .filter(r => r.status === 'pendiente' || r.status === 'en_ruta')
                  .map(r => (
                    <option key={r.id} value={r.id} className="text-slate-900">
                      {r.id} • {r.clientName}
                    </option>
                  ))}
              </select>
            </div>

            <div className="md:col-span-4 flex items-center">
              {lastGpsFix ? (
                <div className={`w-full rounded-xl p-2.5 border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                  gpsActive ? 'bg-emerald-900/50 border-emerald-700 text-emerald-100' : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}>
                  <div>
                    <span className="font-mono font-bold block">
                      {lastGpsFix.lat.toFixed(5)}, {lastGpsFix.lng.toFixed(5)}
                    </span>
                    <span className="text-[10px] opacity-80">
                      Último envío: {new Date(lastGpsFix.recordedAt).toLocaleTimeString('es-MX')} • ±{lastGpsFix.accuracyM}m
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="font-mono font-extrabold text-xs flex items-center gap-1 justify-end">
                      <Gauge className="w-3.5 h-3.5" /> {lastGpsFix.speedKmh} km/h
                    </span>
                    <span className="text-[10px] opacity-80">{pingsSentCount} puntos</span>
                  </div>
                </div>
              ) : (
                <div className={`w-full rounded-xl p-2.5 border text-[11px] flex items-center gap-2 ${
                  gpsActive ? 'bg-emerald-900/40 border-emerald-700 text-emerald-200' : 'bg-slate-50 border-slate-200 text-slate-500'
                }`}>
                  <Smartphone className="w-4 h-4 shrink-0" />
                  <span>Sin señal capturada aún. Al confirmar entregas también se guarda el Geo-sello GPS.</span>
                </div>
              )}
            </div>
          </div>

          {gpsError && (
            <div className="mt-3 p-2.5 rounded-xl bg-rose-500/15 border border-rose-400/40 text-xs font-semibold flex items-center gap-2 text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span className={gpsActive ? 'text-rose-100' : 'text-rose-700'}>{gpsError}</span>
            </div>
          )}
        </div>

        {/* Header KPIs & Actions */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                <Truck className="w-5 h-5 text-blue-600" />
                {isDriverView ? 'Mis Entregas Asignadas' : 'Gestión de Rutas de Entrega'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isDriverView ? (
                  <>
                    Mostrando únicamente las rutas asignadas por Ventas a <strong className="text-slate-800">{currentUser.name}</strong>.
                  </>
                ) : (
                  'Crea, edita, asigna choferes y registra evidencias reales sincronizadas con Supabase Cloud.'
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleOpenCreateRoute}
                className="bg-[#032B4E] hover:bg-[#043b6b] text-white text-xs font-bold px-4 py-2.5 rounded-xl flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
                id="btn_create_route"
              >
                <Plus className="w-4 h-4" /> Nueva Ruta
              </button>
              <button
                onClick={() => loadDatabase(true)}
                disabled={isSyncing}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-3 py-2.5 rounded-xl flex items-center gap-1.5 border border-slate-200 transition-all cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                {isSyncing ? 'Sincronizando...' : 'Sincronizar Nube'}
              </button>
              <button
                onClick={handleExportExcel}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-2.5 rounded-xl flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Excel
              </button>
              <button
                onClick={handleExportPDF}
                className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-3 py-2.5 rounded-xl flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> PDF
              </button>
              <button
                onClick={handlePrintReport}
                className="bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold px-3 py-2.5 rounded-xl flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Imprimir
              </button>
            </div>
          </div>

          {/* Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">
                {isDriverView ? 'Mis Rutas' : 'Total Rutas'}
              </span>
              <span className="text-xl font-extrabold text-slate-900">{scopedRoutes.length}</span>
            </div>
            <div className="bg-amber-50/70 border border-amber-200/70 rounded-xl p-3">
              <span className="text-[10px] font-bold uppercase text-amber-700 block">Activas / En Ruta</span>
              <span className="text-xl font-extrabold text-amber-800">{pendingCount}</span>
            </div>
            <div className="bg-emerald-50/70 border border-emerald-200/70 rounded-xl p-3">
              <span className="text-[10px] font-bold uppercase text-emerald-700 block">Entregadas</span>
              <span className="text-xl font-extrabold text-emerald-800">{deliveredCount}</span>
            </div>
            <div className="bg-blue-50/70 border border-blue-200/70 rounded-xl p-3">
              <span className="text-[10px] font-bold uppercase text-blue-700 block">Por Cobrar / Cobrado</span>
              <span className="text-xl font-extrabold text-blue-900 font-mono">
                ${scopedRoutes.reduce((sum, r) => sum + Number(r.paymentCollected || 0), 0).toLocaleString()}
              </span>
            </div>
          </div>

          {/* Search & Filter */}
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por folio, cliente, dirección, chofer o mercancía..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:bg-white"
              />
            </div>
            {!isDriverView && (
              <select
                value={driverFilter}
                onChange={(e) => setDriverFilter(e.target.value)}
                className="px-3 py-2 text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                title="Filtrar rutas por chofer asignado"
              >
                <option value="all">Todos los Choferes</option>
                <option value="unassigned">Sin chofer asignado</option>
                {availableDriverNames.map(name => (
                  <option key={name} value={name}>
                    Chofer: {name}
                  </option>
                ))}
              </select>
            )}
            <div className="flex flex-wrap gap-1.5">
              {[
                { key: 'all', label: 'Todas' },
                { key: 'pendiente', label: 'Pendientes' },
                { key: 'en_ruta', label: 'En Ruta' },
                { key: 'entregado', label: 'Entregadas' },
                { key: 'cancelado', label: 'Canceladas' }
              ].map(f => (
                <button
                  key={f.key}
                  onClick={() => setStatusFilter(f.key as any)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                    statusFilter === f.key
                      ? 'bg-[#032B4E] text-white border-[#032B4E]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Main 2-Column Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: Route List */}
          <div className="lg:col-span-5 space-y-3">
            {filteredRoutes.length === 0 ? (
              <div className="bg-white p-8 rounded-2xl border border-dashed border-slate-300 text-center space-y-3">
                <Truck className="w-10 h-10 text-slate-300 mx-auto" />
                <div>
                  <p className="text-sm font-bold text-slate-700">
                    {isDriverView ? 'No tienes entregas asignadas por ahora' : 'No hay rutas que coincidan'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {isDriverView
                      ? 'Cuando Ventas confirme un pedido y te asigne como chofer, aparecerá aquí automáticamente.'
                      : 'Registra una nueva ruta con el botón "+ Nueva Ruta" o asigna chofer desde Ventas.'}
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2 flex-wrap">
                  <button
                    onClick={() => loadDatabase(true)}
                    disabled={isSyncing}
                    className="inline-flex items-center gap-1.5 bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold px-4 py-2 rounded-xl hover:bg-slate-200 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} /> Actualizar Entregas
                  </button>
                  <button
                    onClick={handleOpenCreateRoute}
                    className="inline-flex items-center gap-1.5 bg-[#032B4E] text-white text-xs font-bold px-4 py-2 rounded-xl hover:bg-[#043b6b] cursor-pointer"
                  >
                    <Plus className="w-4 h-4" /> Nueva Ruta Manual
                  </button>
                </div>
              </div>
            ) : (
              filteredRoutes.map(route => {
                const isSelected = selectedRouteId === route.id;
                const linkedSale = route.saleId ? sales.find(s => s.id === route.saleId) : null;
                return (
                  <div
                    key={route.id}
                    className={`p-4 rounded-2xl border transition-all bg-white shadow-xs ${
                      isSelected
                        ? 'border-blue-600 ring-2 ring-blue-100'
                        : 'border-slate-200 hover:border-blue-300'
                    }`}
                  >
                    <div
                      onClick={() => setSelectedRouteId(route.id)}
                      className="cursor-pointer space-y-2"
                    >
                      <div className="flex justify-between items-start gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                              {route.id}
                            </span>
                            {route.saleId && (
                              <span className="font-mono text-[10px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100">
                                Pedido {route.saleId}
                              </span>
                            )}
                            {getStatusBadge(route.status)}
                            {route.gpsActive && (
                              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> GPS Vivo
                              </span>
                            )}
                            {route.status === 'entregado' && route.deliveryLat && route.deliveryLng && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 flex items-center gap-1">
                                <ShieldCheck className="w-3 h-3" /> Geo-sello
                              </span>
                            )}
                          </div>
                          <h4 className="font-extrabold text-sm text-slate-900 mt-1.5 truncate">
                            {route.clientName}
                          </h4>
                        </div>
                        <ChevronRight className={`w-4 h-4 shrink-0 mt-1 ${isSelected ? 'text-blue-600' : 'text-slate-400'}`} />
                      </div>

                      <p className="text-xs text-slate-600 flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-blue-500 shrink-0 mt-0.5" />
                        <span className="line-clamp-2">{route.address}</span>
                      </p>

                      {route.itemsSummary && (
                        <p className="text-[11px] text-slate-600 bg-slate-50 p-2 rounded-lg border border-slate-100 line-clamp-2">
                          {route.itemsSummary}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 pt-1">
                        {route.driverName && (
                          <span className="flex items-center gap-1">
                            <UserIcon className="w-3 h-3 text-slate-400" /> {route.driverName}
                          </span>
                        )}
                        {route.scheduledDate && (
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-slate-400" /> {route.scheduledDate}
                          </span>
                        )}
                        {route.phone && (
                          <span className="flex items-center gap-1">
                            <Phone className="w-3 h-3 text-slate-400" /> {route.phone}
                          </span>
                        )}
                        {(linkedSale?.total || route.paymentCollected) ? (
                          <span className="font-mono font-bold text-slate-800 ml-auto">
                            ${Number(linkedSale?.total ?? route.paymentCollected ?? 0).toLocaleString()}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {/* Card CRUD Actions */}
                    <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                      <select
                        value={route.status}
                        onChange={(e) => handleQuickStatusChange(route, e.target.value as DeliveryRoute['status'])}
                        className="text-[11px] font-bold bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 cursor-pointer"
                        title="Cambiar estatus de ruta"
                      >
                        {STATUS_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEditRoute(route)}
                          className="px-2.5 py-1.5 text-[11px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg flex items-center gap-1 transition-all cursor-pointer"
                          title="Editar registro de ruta"
                        >
                          <Edit className="w-3 h-3" /> Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingRoute(route)}
                          className="p-1.5 text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-all cursor-pointer"
                          title="Eliminar ruta"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* RIGHT: Route Detail, Evidence & Delivery Execution */}
          <div className="lg:col-span-7">
            {selectedRoute ? (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="bg-slate-900 text-white p-5 flex flex-col sm:flex-row justify-between sm:items-center gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs bg-white/10 px-2 py-0.5 rounded text-sky-300 font-bold">
                        {selectedRoute.id}
                      </span>
                      {getStatusBadge(selectedRoute.status)}
                    </div>
                    <h3 className="text-lg font-extrabold mt-1">{selectedRoute.clientName}</h3>
                    <p className="text-xs text-slate-300 mt-0.5 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      {selectedRoute.address}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleOpenEditRoute(selectedRoute)}
                      className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs px-3 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit className="w-3.5 h-3.5" /> Editar Ruta
                    </button>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(selectedRoute.address)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bg-sky-500 hover:bg-sky-600 text-white font-bold text-xs px-3 py-2 rounded-xl flex items-center gap-1.5"
                    >
                      <Navigation className="w-3.5 h-3.5" /> Google Maps
                    </a>
                  </div>
                </div>

                <div className="p-5 space-y-5">
                  {/* Route Metadata Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Chofer / Operador</span>
                      <span className="font-bold text-slate-800">{selectedRoute.driverName || 'Sin asignar'}</span>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Teléfono</span>
                      <span className="font-bold text-slate-800">{selectedRoute.phone || 'Sin registrar'}</span>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Fecha Programada</span>
                      <span className="font-bold text-slate-800">{selectedRoute.scheduledDate || '-'}</span>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Pedido Vinculado</span>
                      <span className="font-mono font-bold text-indigo-700">{selectedRoute.saleId || 'Ruta Independiente'}</span>
                    </div>
                  </div>

                  {/* Merchandise Summary */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-extrabold uppercase text-slate-600 flex items-center gap-1.5">
                        <FileText className="w-4 h-4 text-blue-600" /> Mercancía / Artículos a Entregar
                      </h4>
                      <button
                        onClick={() => printElement('printable-delivery-proof', `Comprobante_Ruta_${selectedRoute.id}`)}
                        className="text-xs font-bold text-blue-700 hover:text-blue-900 flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" /> Imprimir Acuse
                      </button>
                    </div>
                    <p className="text-xs text-slate-800 font-medium whitespace-pre-wrap">
                      {selectedRoute.itemsSummary || 'Sin descripción de mercancía capturada.'}
                    </p>
                    {selectedRoute.notes && (
                      <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5 mt-2">
                        <strong>Notas:</strong> {selectedRoute.notes}
                      </p>
                    )}
                  </div>

                  {/* Completed Evidence View OR Active Delivery Capture */}
                  {selectedRoute.status === 'entregado' ? (
                    <div className="space-y-4">
                      <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center justify-between">
                        <div className="flex items-center gap-2 text-emerald-800">
                          <CheckCircle className="w-5 h-5 text-emerald-600" />
                          <div>
                            <p className="text-xs font-extrabold">Entrega Completada</p>
                            <p className="text-[11px] text-emerald-700">
                              {selectedRoute.deliveredAt
                                ? `Entregado el ${new Date(selectedRoute.deliveredAt).toLocaleString('es-MX')}`
                                : 'Fecha de entrega registrada'}
                            </p>
                          </div>
                        </div>
                        {selectedRoute.paymentCollected ? (
                          <div className="text-right">
                            <span className="text-[10px] uppercase font-bold text-emerald-700 block">Monto Cobrado</span>
                            <span className="text-sm font-mono font-extrabold text-emerald-900">
                              ${Number(selectedRoute.paymentCollected).toLocaleString()} MXN
                            </span>
                          </div>
                        ) : null}
                      </div>

                      {selectedRoute.deliveryLat !== undefined && selectedRoute.deliveryLng !== undefined && (
                        <div className="bg-sky-50 border border-sky-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-sky-900">
                            <ShieldCheck className="w-5 h-5 text-sky-600 shrink-0" />
                            <div>
                              <p className="text-xs font-extrabold">Geo-sello GPS de Entrega Verificado</p>
                              <p className="text-[11px] font-mono text-sky-700">
                                Lat: {selectedRoute.deliveryLat.toFixed(6)} • Lng: {selectedRoute.deliveryLng.toFixed(6)}
                              </p>
                            </div>
                          </div>
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${selectedRoute.deliveryLat},${selectedRoute.deliveryLng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-bold bg-sky-600 hover:bg-sky-700 text-white px-3 py-1.5 rounded-lg shrink-0"
                          >
                            <MapPin className="w-3.5 h-3.5" /> Ver Punto Exacto
                          </a>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="border border-slate-200 rounded-xl p-3 bg-slate-50">
                          <span className="text-[10px] uppercase font-bold text-slate-500 block mb-2">Firma de Conformidad</span>
                          {selectedRoute.evidenceSignature?.startsWith('data:image') ? (
                            <img src={selectedRoute.evidenceSignature} alt="Firma cliente" className="w-full h-32 object-contain bg-white rounded-lg border border-slate-200" />
                          ) : (
                            <p className="text-xs text-slate-500 italic py-6 text-center">
                              {selectedRoute.evidenceSignature ? `Registro: ${selectedRoute.evidenceSignature}` : 'Sin firma registrada'}
                            </p>
                          )}
                        </div>
                        <div className="border border-slate-200 rounded-xl p-3 bg-slate-50">
                          <span className="text-[10px] uppercase font-bold text-slate-500 block mb-2">Foto de Evidencia</span>
                          {selectedRoute.evidencePhoto?.startsWith('data:image') ? (
                            <img src={selectedRoute.evidencePhoto} alt="Evidencia entrega" className="w-full h-32 object-cover rounded-lg border border-slate-200" />
                          ) : (
                            <p className="text-xs text-slate-500 italic py-6 text-center">
                              {selectedRoute.evidencePhoto ? `Archivo: ${selectedRoute.evidencePhoto}` : 'Sin foto adjunta'}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {/* Payment Collection Section (when COD) */}
                      {isPaymentPending && selectedSale && (
                        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-extrabold text-amber-900 flex items-center gap-1.5">
                              <DollarSign className="w-4 h-4 text-amber-700" /> Pago Contra Entrega Requerido
                            </span>
                            <span className="font-mono font-extrabold text-base text-amber-900">
                              ${selectedSale.total.toLocaleString()} MXN
                            </span>
                          </div>
                          <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
                            <label className="flex items-center gap-2 text-xs font-bold text-amber-950 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={isCashCollected}
                                onChange={(e) => setIsCashCollected(e.target.checked)}
                                className="w-4 h-4 rounded accent-amber-600"
                              />
                              Confirmo haber recibido el pago en sitio
                            </label>
                            <select
                              value={paymentMethod}
                              onChange={(e) => setPaymentMethod(e.target.value)}
                              className="text-xs bg-white border border-amber-300 rounded-lg px-2.5 py-1.5 font-semibold text-slate-800"
                            >
                              <option value="Efectivo en Sitio">Efectivo en Sitio</option>
                              <option value="Transferencia SPEI">Transferencia SPEI</option>
                              <option value="Tarjeta / Terminal">Tarjeta / Terminal</option>
                            </select>
                          </div>
                        </div>
                      )}

                      {/* Signature Pad */}
                      <div className="border border-slate-200 rounded-xl p-4 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                            <PenTool className="w-4 h-4 text-blue-600" /> Firma Digital de Conformidad
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={clearCanvas}
                              className="text-[11px] font-bold text-slate-500 hover:text-rose-600 px-2 py-1 rounded hover:bg-slate-100 cursor-pointer"
                            >
                              Limpiar
                            </button>
                            <button
                              type="button"
                              onClick={saveSignature}
                              className="text-[11px] font-bold bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1 rounded-lg cursor-pointer"
                            >
                              Guardar Firma
                            </button>
                          </div>
                        </div>
                        <canvas
                          ref={canvasRef}
                          width={560}
                          height={150}
                          onMouseDown={startDrawing}
                          onMouseMove={draw}
                          onMouseUp={stopDrawing}
                          onMouseLeave={stopDrawing}
                          onTouchStart={startDrawing}
                          onTouchMove={draw}
                          onTouchEnd={stopDrawing}
                          className="w-full h-36 bg-white border-2 border-dashed border-slate-300 rounded-xl touch-none cursor-crosshair"
                        />
                        {signatureDataUrl && (
                          <p className="text-[11px] text-emerald-700 font-bold flex items-center gap-1">
                            <CheckCircle className="w-3.5 h-3.5" /> Firma capturada y lista para guardarse.
                          </p>
                        )}
                      </div>

                      {/* Real Photo Evidence Upload */}
                      <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                            <Camera className="w-4 h-4 text-blue-600" /> Foto de Evidencia / Recibo Firmado
                          </span>
                          <input
                            ref={photoInputRef}
                            type="file"
                            accept="image/*"
                            capture="environment"
                            onChange={handlePhotoSelected}
                            className="hidden"
                          />
                          <button
                            type="button"
                            onClick={() => photoInputRef.current?.click()}
                            className="text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer"
                          >
                            <Camera className="w-3.5 h-3.5" /> Tomar / Subir Foto
                          </button>
                        </div>

                        {photoEvidence && photoEvidence.startsWith('data:image') && (
                          <div className="relative">
                            <img src={photoEvidence} alt="Evidencia" className="w-full max-h-48 object-cover rounded-xl border border-slate-200" />
                            <button
                              type="button"
                              onClick={() => setPhotoEvidence(null)}
                              className="absolute top-2 right-2 bg-slate-900/80 text-white p-1 rounded-full hover:bg-rose-600 cursor-pointer"
                              title="Quitar foto"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Confirm Delivery CTA */}
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleCompleteDelivery(selectedRoute.id)}
                        className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm rounded-xl shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle className="w-5 h-5" />
                        {isSaving ? 'Guardando entrega en Supabase...' : 'Confirmar Entrega y Sincronizar'}
                      </button>
                    </div>
                  )}

                  {/* Hidden Printable Proof Block */}
                  <div id="printable-delivery-proof" className="hidden">
                    <div style={{ fontFamily: 'sans-serif', padding: '20px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #032B4E', paddingBottom: '12px', marginBottom: '16px' }}>
                        <div>
                          <h2 style={{ margin: 0, color: '#032B4E' }}>MIAULOO — ACUSE DE ENTREGA EN RUTA</h2>
                          <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#475569' }}>{MIAULOO_ADDRESS}</p>
                        </div>
                        <div style={{ textAlign: 'right', fontSize: '12px' }}>
                          <strong>Folio Ruta:</strong> {selectedRoute.id}<br />
                          <strong>Fecha:</strong> {selectedRoute.scheduledDate || new Date().toLocaleDateString('es-MX')}<br />
                          <strong>Estatus:</strong> {selectedRoute.status.toUpperCase()}
                        </div>
                      </div>
                      <p><strong>Cliente:</strong> {selectedRoute.clientName}</p>
                      <p><strong>Dirección:</strong> {selectedRoute.address}</p>
                      <p><strong>Teléfono:</strong> {selectedRoute.phone || 'N/A'}</p>
                      <p><strong>Operador / Chofer:</strong> {selectedRoute.driverName || 'N/A'}</p>
                      <p><strong>Mercancía:</strong> {selectedRoute.itemsSummary || '-'}</p>
                      {selectedRoute.notes && <p><strong>Notas:</strong> {selectedRoute.notes}</p>}
                      {selectedRoute.evidenceSignature?.startsWith('data:image') && (
                        <div style={{ marginTop: '20px' }}>
                          <strong>Firma de Conformidad:</strong><br />
                          <img src={selectedRoute.evidenceSignature} alt="Firma" style={{ maxHeight: '120px', border: '1px solid #cbd5e1', marginTop: '8px' }} />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
                <div className="w-14 h-14 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mx-auto">
                  <MapPin className="w-7 h-7" />
                </div>
                <h3 className="text-base font-bold text-slate-800">Selecciona una ruta para ver o gestionar entrega</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Haz clic en cualquier ruta de la lista para abrir Google Maps, capturar firma digital y evidencia fotográfica, o usa el botón <strong>Editar</strong> en cada tarjeta para modificar sus datos.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* MODAL: CREAR / EDITAR RUTA DE ENTREGA */}
      {showRouteModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 bg-[#032B4E] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center">
                  <Truck className="w-5 h-5 text-sky-300" />
                </div>
                <div>
                  <h3 className="text-base font-bold">
                    {editingRoute ? `Editar Ruta (${editingRoute.id})` : 'Registrar Nueva Ruta de Entrega'}
                  </h3>
                  <p className="text-[11px] text-sky-200">
                    Todos los cambios se sincronizan automáticamente con Supabase Cloud.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => { setShowRouteModal(false); setEditingRoute(null); }}
                className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveRoute} className="p-6 overflow-y-auto space-y-4 flex-1 text-xs">
              {/* Quick autofill from registered client or existing sale */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Autocompletar desde Cliente Registrado</label>
                  <select
                    value={formSelectedClientId}
                    onChange={(e) => handleSelectClientForRoute(e.target.value)}
                    className="w-full p-2 bg-white border border-slate-300 rounded-lg font-medium text-slate-800"
                  >
                    <option value="">-- Seleccionar cliente (opcional) --</option>
                    {clients.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Vincular a Pedido / Venta (opcional)</label>
                  <select
                    value={formSaleId}
                    onChange={(e) => handleSelectSaleForRoute(e.target.value)}
                    className="w-full p-2 bg-white border border-slate-300 rounded-lg font-medium text-slate-800"
                  >
                    <option value="">-- Sin pedido vinculado (Ruta manual) --</option>
                    {sales.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.id} • {s.clientName} (${Number(s.total || 0).toLocaleString()})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">Nombre del Cliente / Destinatario *</label>
                  <input
                    type="text"
                    required
                    value={formClientName}
                    onChange={(e) => setFormClientName(e.target.value)}
                    placeholder="Ej. Pastelería El Maná del Cielo"
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-semibold text-slate-900"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">Dirección de Entrega *</label>
                  <input
                    type="text"
                    required
                    value={formAddress}
                    onChange={(e) => setFormAddress(e.target.value)}
                    placeholder="Calle, número, colonia, ciudad y referencias"
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Teléfono de Contacto</label>
                  <input
                    type="text"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="Ej. 427-116-9640"
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Chofer / Operador Asignado</label>
                  <input
                    type="text"
                    list="drivers-list"
                    value={formDriverName}
                    onChange={(e) => setFormDriverName(e.target.value)}
                    placeholder="Nombre del repartidor"
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-slate-900"
                  />
                  <datalist id="drivers-list">
                    {drivers.map(d => (
                      <option key={d.id} value={d.name} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Vehículo / Placas (para Rastreo GPS)</label>
                  <input
                    type="text"
                    value={formVehicleLabel}
                    onChange={(e) => setFormVehicleLabel(e.target.value)}
                    placeholder="Ej. NP300 Blanca • UK-882-J"
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Fecha Programada</label>
                  <input
                    type="date"
                    value={formScheduledDate}
                    onChange={(e) => setFormScheduledDate(e.target.value)}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Estatus de Ruta</label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as DeliveryRoute['status'])}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-bold text-slate-900"
                  >
                    {STATUS_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Monto a Cobrar / Cobrado ($ MXN)</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={formPaymentCollected}
                    onChange={(e) => setFormPaymentCollected(Number(e.target.value))}
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-mono font-bold text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Método de Cobro (si aplica)</label>
                  <input
                    type="text"
                    value={formPaymentMethod}
                    onChange={(e) => setFormPaymentMethod(e.target.value)}
                    placeholder="Efectivo, Transferencia, Crédito..."
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-slate-900"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">Resumen de Mercancía / Artículos *</label>
                  <textarea
                    rows={2}
                    required
                    value={formItemsSummary}
                    onChange={(e) => setFormItemsSummary(e.target.value)}
                    placeholder="Ej. 20 LTS Sosa Cáustica, 10 LTS Hipoclorito, 5 Cajas..."
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-slate-900"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">Observaciones / Horario de Entrega</label>
                  <textarea
                    rows={2}
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Horario de recepción, persona que recibe, instrucciones especiales..."
                    className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-slate-900"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => { setShowRouteModal(false); setEditingRoute(null); }}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2.5 rounded-xl bg-[#032B4E] hover:bg-[#043b6b] text-white font-bold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {isSaving ? 'Guardando...' : editingRoute ? 'Guardar Cambios' : 'Registrar Ruta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRMAR ELIMINACIÓN DE RUTA */}
      {deletingRoute && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <div className="flex items-center gap-3 text-rose-700">
              <div className="w-10 h-10 rounded-xl bg-rose-100 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Eliminar Ruta de Entrega</h3>
                <p className="text-xs text-slate-500">Esta acción eliminará el registro también en Supabase.</p>
              </div>
            </div>
            <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200">
              ¿Confirmas eliminar la ruta <strong>{deletingRoute.id}</strong> del cliente <strong>{deletingRoute.clientName}</strong>?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingRoute(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteRoute}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                Sí, Eliminar Ruta
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
