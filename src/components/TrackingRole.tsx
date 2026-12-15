import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  InfoWindow,
  useMap
} from '@vis.gl/react-google-maps';
import {
  Radio, Navigation, MapPin, Truck, RefreshCw, Search, Clock,
  Gauge, ShieldCheck, Route as RouteIcon, Layers, Maximize2,
  Phone, MessageSquare, Download, Printer, CheckCircle2, AlertCircle,
  Crosshair, Compass, Eye, EyeOff, Calendar, X, Smartphone
} from 'lucide-react';
import { MockDatabase } from '../data';
import { DeliveryRoute, DriverLocationPing, User } from '../types';
import {
  fetchDeliveryRoutesFromSupabase,
  fetchDriverLocationsFromSupabase,
  fetchUsersFromSupabase,
  saveDriverLocationToSupabase
} from '../services/supabaseService';
import {
  exportToExcel, exportToPDF, printTableReport, MIAULOO_LOGO
} from '../utils/exportUtils';

export type TrackingTabType = 'live_map' | 'history' | 'deliveries';

interface TrackingRoleProps {
  onBack: () => void;
  currentUser: User;
  embeddedInAdmin?: boolean;
  externalActiveTab?: TrackingTabType;
  onTabChange?: (tab: TrackingTabType) => void;
}

interface FleetUnitSummary {
  key: string;
  driverName: string;
  driverId?: string;
  vehicleLabel: string;
  phone?: string;
  lat: number;
  lng: number;
  speedKmh: number;
  accuracyM?: number;
  recordedAt: string;
  isLive: boolean;
  freshness: 'live' | 'recent' | 'stopped';
  routeId?: string;
  clientName?: string;
  routeStatus?: DeliveryRoute['status'];
  address?: string;
  pingCount: number;
}

const DEFAULT_CENTER = { lat: 20.3889, lng: -99.9961 }; // San Juan del Río, Qro.
const GOOGLE_MAPS_API_KEY =
  ((import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env?.VITE_GOOGLE_MAPS_API_KEY) || '';

function calcKmBetween(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatRelativeTime(isoString?: string): string {
  if (!isoString) return 'Sin registro';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoString).getTime()) / 1000));
  if (diffSec < 15) return 'Justo ahora';
  if (diffSec < 60) return `Hace ${diffSec} seg`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Hace ${diffHr} h`;
  const diffDays = Math.floor(diffHr / 24);
  return `Hace ${diffDays} d`;
}

// Declarative Polyline bridge for @vis.gl/react-google-maps
function RouteTrailPolyline({
  path,
  strokeColor = '#0284c7'
}: {
  path: Array<{ lat: number; lng: number }>;
  strokeColor?: string;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps || path.length < 2) return;

    const polyline = new google.maps.Polyline({
      path,
      geodesic: true,
      strokeColor,
      strokeOpacity: 0.88,
      strokeWeight: 4
    });
    polyline.setMap(map);

    return () => {
      polyline.setMap(null);
    };
  }, [map, path, strokeColor]);

  return null;
}

// Map Camera Controller for focusing a specific point or fitting all fleet units
function MapCameraController({
  focusPoint,
  focusTrigger,
  fitPoints,
  fitTrigger
}: {
  focusPoint: { lat: number; lng: number; zoom?: number } | null;
  focusTrigger: number;
  fitPoints: Array<{ lat: number; lng: number }>;
  fitTrigger: number;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || !focusPoint || focusTrigger === 0) return;
    map.panTo({ lat: focusPoint.lat, lng: focusPoint.lng });
    map.setZoom(focusPoint.zoom ?? 15);
  }, [map, focusPoint, focusTrigger]);

  useEffect(() => {
    if (!map || fitTrigger === 0 || typeof google === 'undefined' || !google.maps) return;
    if (fitPoints.length === 0) {
      map.panTo(DEFAULT_CENTER);
      map.setZoom(12);
      return;
    }
    if (fitPoints.length === 1) {
      map.panTo(fitPoints[0]);
      map.setZoom(15);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    fitPoints.forEach(pt => bounds.extend(pt));
    map.fitBounds(bounds, 70);
  }, [map, fitPoints, fitTrigger]);

  return null;
}

export default function TrackingRole({
  onBack,
  currentUser,
  embeddedInAdmin = false,
  externalActiveTab,
  onTabChange
}: TrackingRoleProps) {
  const [internalTab, setInternalTab] = useState<TrackingTabType>(externalActiveTab || 'live_map');
  const activeTab = externalActiveTab || internalTab;

  const setActiveTab = (tab: TrackingTabType) => {
    setInternalTab(tab);
    if (onTabChange) onTabChange(tab);
  };

  // Data States
  const [pings, setPings] = useState<DriverLocationPing[]>([]);
  const [routes, setRoutes] = useState<DeliveryRoute[]>([]);
  const [users, setUsers] = useState<User[]>([]);

  // Sync & UI States
  const [isSyncing, setIsSyncing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>(new Date().toISOString());
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isTestingDeviceGps, setIsTestingDeviceGps] = useState(false);

  // Live Map Controls
  const [unitSearch, setUnitSearch] = useState('');
  const [unitFilter, setUnitFilter] = useState<'all' | 'live' | 'stopped'>('all');
  const [selectedUnitKey, setSelectedUnitKey] = useState<string | null>(null);
  const [selectedGeoSealRouteId, setSelectedGeoSealRouteId] = useState<string | null>(null);
  const [showTrail, setShowTrail] = useState(true);
  const [showDeliverySeals, setShowDeliverySeals] = useState(true);
  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'satellite' | 'hybrid'>('roadmap');
  const [focusPoint, setFocusPoint] = useState<{ lat: number; lng: number; zoom?: number } | null>(null);
  const [focusTrigger, setFocusTrigger] = useState(0);
  const [fitTrigger, setFitTrigger] = useState(0);
  const hasAutoFittedRef = useRef(false);

  // History Tab Filters
  const [historyDriverFilter, setHistoryDriverFilter] = useState<string>('all');
  const [historyRouteFilter, setHistoryRouteFilter] = useState<string>('all');
  const [historyDateFilter, setHistoryDateFilter] = useState<string>('');

  // Deliveries Tab Filter
  const [deliverySearch, setDeliverySearch] = useState('');
  const [deliveryStatusFilter, setDeliveryStatusFilter] = useState<'all' | DeliveryRoute['status']>('all');

  const showNotice = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback(prev => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const loadData = useCallback(async (showToast = false) => {
    // Immediate local hydration
    const localPings = MockDatabase.getDriverLocations();
    const localRoutes = MockDatabase.getDeliveryRoutes();
    const localUsers = MockDatabase.getUsers();
    setPings(prev => (prev.length === 0 ? localPings : prev));
    setRoutes(prev => (prev.length === 0 ? localRoutes : prev));
    setUsers(prev => (prev.length === 0 ? localUsers : prev));

    setIsSyncing(true);
    try {
      const [pingsRes, routesRes, usersRes] = await Promise.all([
        fetchDriverLocationsFromSupabase(400),
        fetchDeliveryRoutesFromSupabase(),
        fetchUsersFromSupabase().catch(() => ({ success: false, data: [] as User[] }))
      ]);

      if (pingsRes.success && pingsRes.data) {
        // Merge cloud pings with any unsynced local pings
        const cloudIds = new Set(pingsRes.data.map(p => p.id));
        const merged = [
          ...pingsRes.data,
          ...localPings.filter(lp => !cloudIds.has(lp.id))
        ]
          .sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime())
          .slice(0, 500);
        MockDatabase.saveDriverLocations(merged);
        setPings(merged);
      } else {
        setPings(localPings);
      }

      if (routesRes.success && routesRes.data) {
        MockDatabase.saveDeliveryRoutes(routesRes.data);
        setRoutes(routesRes.data);
      } else {
        setRoutes(localRoutes);
      }

      if (usersRes.success && usersRes.data && usersRes.data.length > 0) {
        MockDatabase.saveUsers(usersRes.data);
        setUsers(usersRes.data);
      }

      setLastSyncedAt(new Date().toISOString());

      if (showToast) {
        if (pingsRes.success || routesRes.success) {
          showNotice('success', `Mapa sincronizado con Supabase (${pingsRes.data?.length ?? localPings.length} puntos GPS).`);
        } else {
          showNotice('error', pingsRes.error || 'Mostrando datos locales (verifica SQL de Fase 3 en Supabase).');
        }
      }
    } catch {
      if (showToast) {
        showNotice('error', 'No se pudo conectar con Supabase. Mostrando respaldo local.');
      }
    } finally {
      setIsSyncing(false);
    }
  }, [showNotice]);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  // Real-time auto-polling every 10s when autoRefresh is enabled
  useEffect(() => {
    if (!autoRefresh) return;
    const id = window.setInterval(() => {
      loadData(false);
    }, 10000);
    return () => window.clearInterval(id);
  }, [autoRefresh, loadData]);

  // Build latest Fleet Units list from pings + routes with lastLat/lastLng
  const fleetUnits = useMemo<FleetUnitSummary[]>(() => {
    const mapByDriver = new globalThis.Map<string, FleetUnitSummary>();
    const pingCountByDriver = new globalThis.Map<string, number>();

    const sortedPings = [...pings].sort(
      (a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime()
    );

    sortedPings.forEach(p => {
      const key = (p.driverName || 'Chofer').trim().toLowerCase();
      pingCountByDriver.set(key, (pingCountByDriver.get(key) || 0) + 1);
      if (mapByDriver.has(key)) return;

      const linkedRoute = p.routeId
        ? routes.find(r => r.id === p.routeId)
        : routes.find(
            r =>
              (r.status === 'en_ruta' || r.status === 'pendiente') &&
              (r.driverName || '').trim().toLowerCase() === key
          );

      const matchedUser = users.find(
        u => u.id === p.driverId || u.name.trim().toLowerCase() === key
      );

      const ageMs = Date.now() - new Date(p.recordedAt).getTime();
      const freshness: FleetUnitSummary['freshness'] =
        p.isTrackingActive && ageMs < 5 * 60 * 1000
          ? 'live'
          : ageMs < 30 * 60 * 1000
          ? 'recent'
          : 'stopped';

      mapByDriver.set(key, {
        key,
        driverName: p.driverName || 'Chofer',
        driverId: p.driverId || matchedUser?.id,
        vehicleLabel: p.vehicleLabel || linkedRoute?.vehicleLabel || 'Unidad Móvil',
        phone: matchedUser?.phone || linkedRoute?.phone,
        lat: p.lat,
        lng: p.lng,
        speedKmh: Number(p.speedKmh || 0),
        accuracyM: p.accuracyM,
        recordedAt: p.recordedAt,
        isLive: freshness === 'live',
        freshness,
        routeId: p.routeId || linkedRoute?.id,
        clientName: p.clientName || linkedRoute?.clientName,
        routeStatus: linkedRoute?.status,
        address: linkedRoute?.address,
        pingCount: 1
      });
    });

    // Also include routes that have lastLat/lastLng even if driver_locations table hasn't been synced
    routes.forEach(r => {
      if (r.lastLat === undefined || r.lastLng === undefined) return;
      const driverName = r.driverName || 'Operador en Ruta';
      const key = driverName.trim().toLowerCase();
      if (mapByDriver.has(key)) return;

      const recTime = r.lastGpsAt || r.deliveredAt || r.createdAt || new Date().toISOString();
      const ageMs = Date.now() - new Date(recTime).getTime();
      const freshness: FleetUnitSummary['freshness'] =
        r.gpsActive && ageMs < 5 * 60 * 1000
          ? 'live'
          : ageMs < 30 * 60 * 1000
          ? 'recent'
          : 'stopped';

      mapByDriver.set(key, {
        key,
        driverName,
        vehicleLabel: r.vehicleLabel || 'Unidad Móvil',
        phone: r.phone,
        lat: r.lastLat,
        lng: r.lastLng,
        speedKmh: Number(r.lastSpeedKmh || 0),
        accuracyM: r.lastAccuracyM,
        recordedAt: recTime,
        isLive: freshness === 'live',
        freshness,
        routeId: r.id,
        clientName: r.clientName,
        routeStatus: r.status,
        address: r.address,
        pingCount: 1
      });
    });

    const list = Array.from(mapByDriver.values()).map(u => ({
      ...u,
      pingCount: pingCountByDriver.get(u.key) || u.pingCount
    }));

    return list.sort((a, b) => {
      const rank = { live: 0, recent: 1, stopped: 2 };
      if (rank[a.freshness] !== rank[b.freshness]) return rank[a.freshness] - rank[b.freshness];
      return new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime();
    });
  }, [pings, routes, users]);

  const filteredUnits = useMemo(() => {
    return fleetUnits.filter(u => {
      if (unitFilter === 'live' && u.freshness === 'stopped') return false;
      if (unitFilter === 'stopped' && u.freshness !== 'stopped') return false;
      if (unitSearch.trim()) {
        const q = unitSearch.toLowerCase();
        return (
          u.driverName.toLowerCase().includes(q) ||
          u.vehicleLabel.toLowerCase().includes(q) ||
          (u.clientName || '').toLowerCase().includes(q) ||
          (u.routeId || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [fleetUnits, unitFilter, unitSearch]);

  const deliveryGeoSeals = useMemo(() => {
    return routes.filter(
      r => r.status === 'entregado' && r.deliveryLat !== undefined && r.deliveryLng !== undefined
    );
  }, [routes]);

  // All points currently visible for fitBounds
  const allMapPoints = useMemo(() => {
    const pts: Array<{ lat: number; lng: number }> = [];
    filteredUnits.forEach(u => pts.push({ lat: u.lat, lng: u.lng }));
    if (showDeliverySeals) {
      deliveryGeoSeals.forEach(r => {
        if (r.deliveryLat !== undefined && r.deliveryLng !== undefined) {
          pts.push({ lat: r.deliveryLat, lng: r.deliveryLng });
        }
      });
    }
    return pts;
  }, [filteredUnits, deliveryGeoSeals, showDeliverySeals]);

  // Auto-fit once when real coordinates first load
  useEffect(() => {
    if (!hasAutoFittedRef.current && allMapPoints.length > 0) {
      hasAutoFittedRef.current = true;
      setFitTrigger(c => c + 1);
    }
  }, [allMapPoints]);

  // Selected unit & its breadcrumb trail
  const selectedUnit = useMemo(
    () => fleetUnits.find(u => u.key === selectedUnitKey) || null,
    [fleetUnits, selectedUnitKey]
  );

  const selectedUnitTrail = useMemo(() => {
    if (!selectedUnit || !showTrail) return [];
    const driverPings = pings
      .filter(p => (p.driverName || 'Chofer').trim().toLowerCase() === selectedUnit.key)
      .sort((a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime())
      .slice(-80);
    return driverPings.map(p => ({ lat: p.lat, lng: p.lng }));
  }, [selectedUnit, showTrail, pings]);

  const selectedGeoSealRoute = useMemo(
    () => deliveryGeoSeals.find(r => r.id === selectedGeoSealRouteId) || null,
    [deliveryGeoSeals, selectedGeoSealRouteId]
  );

  const handleFocusUnit = (unit: FleetUnitSummary) => {
    setSelectedGeoSealRouteId(null);
    setSelectedUnitKey(unit.key);
    setFocusPoint({ lat: unit.lat, lng: unit.lng, zoom: 16 });
    setFocusTrigger(c => c + 1);
  };

  const handleFocusCoords = (lat: number, lng: number, routeId?: string) => {
    setActiveTab('live_map');
    if (routeId) {
      setSelectedUnitKey(null);
      setSelectedGeoSealRouteId(routeId);
    }
    setFocusPoint({ lat, lng, zoom: 16 });
    setFocusTrigger(c => c + 1);
  };

  // Explicit opt-in device test button so client can verify live GPS immediately
  const handleTestMyDeviceGps = () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      showNotice('error', 'Este navegador no soporta geolocalización GPS.');
      return;
    }
    setIsTestingDeviceGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const speedKmh =
          pos.coords.speed !== null && pos.coords.speed !== undefined && !Number.isNaN(pos.coords.speed) && pos.coords.speed >= 0
            ? Math.round(pos.coords.speed * 3.6)
            : 0;
        const accuracyM = Math.round(pos.coords.accuracy || 0);
        const nowIso = new Date().toISOString();

        const testPing: DriverLocationPing = {
          id: `gps-test-${currentUser.id}-${Date.now()}`,
          driverId: currentUser.id,
          driverName: `${currentUser.name} (Prueba)`,
          vehicleLabel: 'Dispositivo de Prueba',
          lat,
          lng,
          speedKmh,
          accuracyM,
          isTrackingActive: true,
          recordedAt: nowIso
        };

        const nextPings = MockDatabase.appendDriverLocation(testPing);
        setPings(nextPings);
        const res = await saveDriverLocationToSupabase(testPing);

        const unitKey = testPing.driverName.trim().toLowerCase();
        setSelectedUnitKey(unitKey);
        setSelectedGeoSealRouteId(null);
        setFocusPoint({ lat, lng, zoom: 16 });
        setFocusTrigger(c => c + 1);
        setIsTestingDeviceGps(false);

        if (res.success) {
          showNotice('success', 'Ubicación real de tu dispositivo registrada y visible en el mapa.');
        } else {
          showNotice('success', 'Ubicación capturada en el mapa local (ejecuta el SQL de Fase 3 para sincronizar en Supabase).');
        }
      },
      (err) => {
        setIsTestingDeviceGps(false);
        showNotice(
          'error',
          err.code === err.PERMISSION_DENIED
            ? 'Permiso de ubicación denegado. Permite el acceso al GPS en tu navegador para probar.'
            : 'No se pudo obtener tu ubicación actual.'
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  // History Tab Computed Data
  const availableHistoryDrivers = useMemo(() => {
    const set = new Set<string>();
    pings.forEach(p => p.driverName && set.add(p.driverName.trim()));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [pings]);

  const availableHistoryRoutes = useMemo(() => {
    const set = new Set<string>();
    pings.forEach(p => p.routeId && set.add(p.routeId));
    return Array.from(set).sort();
  }, [pings]);

  const filteredHistoryPings = useMemo(() => {
    return pings.filter(p => {
      if (historyDriverFilter !== 'all' && p.driverName.trim() !== historyDriverFilter) return false;
      if (historyRouteFilter !== 'all' && (p.routeId || '') !== historyRouteFilter) return false;
      if (historyDateFilter) {
        const d = p.recordedAt ? p.recordedAt.slice(0, 10) : '';
        if (d !== historyDateFilter) return false;
      }
      return true;
    });
  }, [pings, historyDriverFilter, historyRouteFilter, historyDateFilter]);

  const historyStats = useMemo(() => {
    const chronological = [...filteredHistoryPings].sort(
      (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime()
    );
    let totalKm = 0;
    let maxSpeed = 0;
    for (let i = 0; i < chronological.length; i++) {
      const sp = Number(chronological[i].speedKmh || 0);
      if (sp > maxSpeed) maxSpeed = sp;
      if (i > 0 && chronological[i].driverName === chronological[i - 1].driverName) {
        const seg = calcKmBetween(
          chronological[i - 1].lat,
          chronological[i - 1].lng,
          chronological[i].lat,
          chronological[i].lng
        );
        if (seg < 50) totalKm += seg; // ignore huge GPS teleport glitches
      }
    }
    let durationMin = 0;
    if (chronological.length >= 2) {
      durationMin = Math.round(
        (new Date(chronological[chronological.length - 1].recordedAt).getTime() -
          new Date(chronological[0].recordedAt).getTime()) /
          60000
      );
    }
    return {
      count: filteredHistoryPings.length,
      totalKm: Number(totalKm.toFixed(2)),
      maxSpeed,
      durationMin
    };
  }, [filteredHistoryPings]);

  // Deliveries Tab Computed Data
  const filteredDeliveries = useMemo(() => {
    return routes.filter(r => {
      if (deliveryStatusFilter !== 'all' && r.status !== deliveryStatusFilter) return false;
      if (deliverySearch.trim()) {
        const q = deliverySearch.toLowerCase();
        return (
          r.id.toLowerCase().includes(q) ||
          r.clientName.toLowerCase().includes(q) ||
          (r.driverName || '').toLowerCase().includes(q) ||
          (r.vehicleLabel || '').toLowerCase().includes(q) ||
          r.address.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [routes, deliveryStatusFilter, deliverySearch]);

  // Exports for History
  const handleExportHistoryExcel = () => {
    const rows = filteredHistoryPings.map(p => ({
      'Fecha y Hora': new Date(p.recordedAt).toLocaleString('es-MX'),
      'Chofer / Operador': p.driverName,
      'Unidad / Placas': p.vehicleLabel || 'Unidad Móvil',
      'Ruta': p.routeId || '-',
      'Cliente': p.clientName || '-',
      'Latitud': p.lat,
      'Longitud': p.lng,
      'Velocidad (km/h)': p.speedKmh ?? 0,
      'Precisión (m)': p.accuracyM ?? '-',
      'Estado GPS': p.isTrackingActive ? 'En Vivo' : 'Detenido'
    }));
    exportToExcel(rows, `Recorridos_GPS_Miauloo_${new Date().toISOString().slice(0, 10)}`);
  };

  const handleExportHistoryPDF = () => {
    const headers = ['Fecha/Hora', 'Chofer', 'Unidad', 'Ruta / Cliente', 'Coordenadas', 'Vel. (km/h)', 'Estado'];
    const rows = filteredHistoryPings.slice(0, 200).map(p => [
      new Date(p.recordedAt).toLocaleString('es-MX'),
      p.driverName,
      p.vehicleLabel || 'Unidad',
      p.routeId ? `${p.routeId} - ${p.clientName || ''}` : 'Recorrido General',
      `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`,
      `${p.speedKmh ?? 0} km/h`,
      p.isTrackingActive ? 'En Vivo' : 'Detenido'
    ]);
    exportToPDF('Bitácora de Recorridos GPS de Flotilla - Miauloo', headers, rows, `Recorridos_GPS_${new Date().toISOString().slice(0, 10)}`);
  };

  const handlePrintHistory = () => {
    const headers = ['Fecha/Hora', 'Chofer', 'Unidad', 'Ruta / Cliente', 'Coordenadas', 'Vel. (km/h)', 'Estado'];
    const rows = filteredHistoryPings.slice(0, 200).map(p => [
      new Date(p.recordedAt).toLocaleString('es-MX'),
      p.driverName,
      p.vehicleLabel || 'Unidad',
      p.routeId ? `${p.routeId} - ${p.clientName || ''}` : 'Recorrido General',
      `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`,
      `${p.speedKmh ?? 0} km/h`,
      p.isTrackingActive ? 'En Vivo' : 'Detenido'
    ]);
    printTableReport('Bitácora de Recorridos GPS de Flotilla - Miauloo', headers, rows);
  };

  // KPI Counters
  const liveUnitsCount = fleetUnits.filter(u => u.freshness === 'live').length;
  const activeRoutesCount = routes.filter(r => r.status === 'en_ruta' || r.status === 'pendiente').length;
  const geoSealedDeliveriesCount = deliveryGeoSeals.length;

  return (
    <div
      className={
        embeddedInAdmin
          ? 'space-y-5 font-sans text-slate-800'
          : 'min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans'
      }
      id="tracking_root"
    >
      {/* Standalone Desktop Header */}
      {!embeddedInAdmin && (
        <header className="hidden lg:flex bg-[#032B4E] text-white shadow-md py-3.5 px-6 justify-between items-center shrink-0 border-b border-[#043b6b]">
          <div className="flex items-center space-x-3.5">
            <img
              src={MIAULOO_LOGO}
              alt="Miauloo"
              className="h-10 w-auto object-contain shrink-0"
              referrerPolicy="no-referrer"
            />
            <div>
              <span className="text-[10px] font-extrabold tracking-wider text-emerald-300 uppercase block">
                Miauloo • Centro de Monitoreo GPS en Tiempo Real
              </span>
              <h1 className="text-lg font-bold tracking-tight text-white leading-tight">
                Rastreo Satelital de Unidades y Rutas
              </h1>
              <p className="text-xs text-sky-200/80">
                Monitorista activo: <span className="text-emerald-300 font-semibold">{currentUser?.name || 'Rastreo'}</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {[
              { id: 'live_map', label: 'Mapa en Vivo', icon: Radio },
              { id: 'history', label: 'Recorridos GPS', icon: RouteIcon },
              { id: 'deliveries', label: 'Rutas y Geo-sellos', icon: ShieldCheck }
            ].map(tab => {
              const Icon = tab.icon;
              const isAct = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as TrackingTabType)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                    isAct
                      ? 'bg-emerald-500 text-white shadow-sm'
                      : 'bg-white/10 text-sky-100 hover:bg-white/20'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
            <button
              onClick={onBack}
              className="ml-2 bg-white/10 hover:bg-white/20 text-white px-3.5 py-2 rounded-xl text-xs font-semibold transition-all border border-white/20 cursor-pointer"
              id="btn_tracking_logout"
            >
              Cerrar Sesión
            </button>
          </div>
        </header>
      )}

      <div className={embeddedInAdmin ? 'space-y-5' : 'flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 max-w-[1520px] mx-auto w-full'}>
        {/* Feedback Notice */}
        {feedback && (
          <div
            className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between shadow-sm ${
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

        {/* Top Control Bar & KPIs */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-4">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                <Radio className={`w-5 h-5 ${liveUnitsCount > 0 ? 'animate-pulse' : ''}`} />
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-slate-900 leading-tight">
                  Centro de Monitoreo GPS de Flotilla
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Rastreo en vivo vía celular del chofer (sin equipos extra) • Última sincronización:{' '}
                  <span className="font-mono font-bold text-slate-700">
                    {new Date(lastSyncedAt).toLocaleTimeString('es-MX')}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {embeddedInAdmin && (
                <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
                  {[
                    { id: 'live_map', label: 'Mapa en Vivo' },
                    { id: 'history', label: 'Recorridos' },
                    { id: 'deliveries', label: 'Geo-sellos' }
                  ].map(t => (
                    <button
                      key={t.id}
                      onClick={() => setActiveTab(t.id as TrackingTabType)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        activeTab === t.id
                          ? 'bg-[#032B4E] text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => setAutoRefresh(v => !v)}
                className={`px-3 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-all cursor-pointer ${
                  autoRefresh
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${autoRefresh ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
                Auto-actualizar (10s)
              </button>

              <button
                type="button"
                onClick={() => loadData(true)}
                disabled={isSyncing}
                className="bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold px-3.5 py-2 rounded-xl border border-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                {isSyncing ? 'Actualizando...' : 'Actualizar Mapa'}
              </button>

              <button
                type="button"
                onClick={handleTestMyDeviceGps}
                disabled={isTestingDeviceGps}
                className="bg-[#032B4E] hover:bg-[#043b6b] text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                title="Envía un punto GPS real desde tu dispositivo actual para verificar el mapa"
              >
                <Crosshair className={`w-3.5 h-3.5 ${isTestingDeviceGps ? 'animate-spin' : ''}`} />
                {isTestingDeviceGps ? 'Ubicando...' : 'Probar GPS con mi dispositivo'}
              </button>
            </div>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-xl p-3 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase text-emerald-700 block">Unidades en Vivo</span>
                <span className="text-2xl font-extrabold text-emerald-900">{liveUnitsCount}</span>
              </div>
              <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <Radio className="w-4 h-4" />
              </div>
            </div>

            <div className="bg-sky-50/70 border border-sky-200/80 rounded-xl p-3 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase text-sky-700 block">Unidades con Señal</span>
                <span className="text-2xl font-extrabold text-sky-900">{fleetUnits.length}</span>
              </div>
              <div className="w-9 h-9 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
                <Truck className="w-4 h-4" />
              </div>
            </div>

            <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-3 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase text-amber-700 block">Rutas Pendientes / Camino</span>
                <span className="text-2xl font-extrabold text-amber-900">{activeRoutesCount}</span>
              </div>
              <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                <Navigation className="w-4 h-4" />
              </div>
            </div>

            <div className="bg-indigo-50/70 border border-indigo-200/80 rounded-xl p-3 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase text-indigo-700 block">Entregas con Geo-sello</span>
                <span className="text-2xl font-extrabold text-indigo-900">{geoSealedDeliveriesCount}</span>
              </div>
              <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
                <ShieldCheck className="w-4 h-4" />
              </div>
            </div>
          </div>
        </div>

        {/* ================================================================= */}
        {/* TAB 1: MAPA EN VIVO                                               */}
        {/* ================================================================= */}
        {activeTab === 'live_map' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT SIDEBAR: FLEET UNIT CARDS */}
            <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col max-h-[680px]">
              <div className="p-4 border-b border-slate-100 space-y-3 bg-slate-50/70">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Truck className="w-4 h-4 text-[#032B4E]" /> Unidades Monitoreadas ({filteredUnits.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedUnitKey(null);
                      setSelectedGeoSealRouteId(null);
                      setFitTrigger(c => c + 1);
                    }}
                    className="text-[11px] font-bold text-sky-700 hover:text-sky-900 flex items-center gap-1 cursor-pointer"
                  >
                    <Maximize2 className="w-3 h-3" /> Ver Todas
                  </button>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={unitSearch}
                    onChange={(e) => setUnitSearch(e.target.value)}
                    placeholder="Buscar chofer, placas, ruta o cliente..."
                    className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  />
                </div>

                <div className="flex gap-1.5">
                  {[
                    { key: 'all', label: `Todas (${fleetUnits.length})` },
                    { key: 'live', label: `Activas (${fleetUnits.filter(u => u.freshness !== 'stopped').length})` },
                    { key: 'stopped', label: `Detenidas (${fleetUnits.filter(u => u.freshness === 'stopped').length})` }
                  ].map(f => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setUnitFilter(f.key as any)}
                      className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                        unitFilter === f.key
                          ? 'bg-[#032B4E] text-white border-[#032B4E]'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                {filteredUnits.length === 0 ? (
                  <div className="p-6 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                      <Smartphone className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="text-xs font-extrabold text-slate-800">Sin unidades transmitiendo aún</p>
                      <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                        Pide a tu chofer que entre a <strong>Reparto y Entregas</strong> desde su celular y pulse{' '}
                        <strong>"Iniciar Ruta y Activar GPS"</strong>, o usa <strong>"Probar GPS con mi dispositivo"</strong>.
                      </p>
                    </div>
                  </div>
                ) : (
                  filteredUnits.map(unit => {
                    const isSel = selectedUnitKey === unit.key;
                    const statusStyles =
                      unit.freshness === 'live'
                        ? { dot: 'bg-emerald-500 animate-pulse', badge: 'bg-emerald-100 text-emerald-800 border-emerald-200', label: 'En Vivo' }
                        : unit.freshness === 'recent'
                        ? { dot: 'bg-amber-500', badge: 'bg-amber-100 text-amber-800 border-amber-200', label: 'Reciente' }
                        : { dot: 'bg-slate-400', badge: 'bg-slate-100 text-slate-600 border-slate-200', label: 'Detenido' };

                    const cleanPhone = (unit.phone || '').replace(/\D/g, '');

                    return (
                      <div
                        key={unit.key}
                        onClick={() => handleFocusUnit(unit)}
                        className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
                          isSel
                            ? 'bg-sky-50/70 border-sky-500 ring-2 ring-sky-200'
                            : 'bg-white border-slate-200 hover:border-sky-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${statusStyles.dot}`} />
                              <h4 className="text-xs font-extrabold text-slate-900 truncate">{unit.driverName}</h4>
                            </div>
                            <p className="text-[11px] font-semibold text-slate-600 mt-0.5 truncate">
                              {unit.vehicleLabel}
                            </p>
                          </div>
                          <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border shrink-0 ${statusStyles.badge}`}>
                            {statusStyles.label}
                          </span>
                        </div>

                        {unit.clientName && (
                          <div className="mt-2 bg-slate-50 border border-slate-100 rounded-lg p-2 text-[11px]">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">
                              Destino {unit.routeId ? `(${unit.routeId})` : ''}
                            </span>
                            <span className="font-bold text-slate-800 line-clamp-1">{unit.clientName}</span>
                          </div>
                        )}

                        <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
                          <span className="flex items-center gap-1 font-mono font-bold text-slate-700">
                            <Gauge className="w-3.5 h-3.5 text-sky-600" /> {unit.speedKmh} km/h
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3" /> {formatRelativeTime(unit.recordedAt)}
                          </span>
                        </div>

                        <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleFocusUnit(unit);
                            }}
                            className="text-[11px] font-bold text-[#032B4E] bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer"
                          >
                            <Compass className="w-3 h-3" /> Enfocar
                          </button>

                          <div className="flex items-center gap-1">
                            {cleanPhone.length >= 10 && (
                              <>
                                <a
                                  href={`tel:${cleanPhone}`}
                                  onClick={(e) => e.stopPropagation()}
                                  className="p-1.5 rounded-lg bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200"
                                  title={`Llamar a ${unit.driverName}`}
                                >
                                  <Phone className="w-3.5 h-3.5" />
                                </a>
                                <a
                                  href={`https://wa.me/52${cleanPhone.slice(-10)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200"
                                  title={`WhatsApp a ${unit.driverName}`}
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                </a>
                              </>
                            )}
                            <a
                              href={`https://www.google.com/maps/search/?api=1&query=${unit.lat},${unit.lng}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="p-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200"
                              title="Abrir ubicación en Google Maps"
                            >
                              <Navigation className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* RIGHT MAIN CANVAS: GOOGLE MAPS */}
            <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              {/* Map Toolbar */}
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-slate-500" />
                  {([
                    { id: 'roadmap', label: 'Mapa' },
                    { id: 'satellite', label: 'Satélite' },
                    { id: 'hybrid', label: 'Híbrido' }
                  ] as const).map(m => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMapTypeId(m.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                        mapTypeId === m.id
                          ? 'bg-[#032B4E] text-white border-[#032B4E]'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowTrail(v => !v)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1 cursor-pointer ${
                      showTrail
                        ? 'bg-sky-50 text-sky-800 border-sky-200'
                        : 'bg-white text-slate-500 border-slate-200'
                    }`}
                  >
                    <RouteIcon className="w-3.5 h-3.5" />
                    {showTrail ? 'Trayectoria: ON' : 'Trayectoria: OFF'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowDeliverySeals(v => !v)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1 cursor-pointer ${
                      showDeliverySeals
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-white text-slate-500 border-slate-200'
                    }`}
                  >
                    {showDeliverySeals ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    Geo-sellos ({deliveryGeoSeals.length})
                  </button>

                  <button
                    type="button"
                    onClick={() => setFitTrigger(c => c + 1)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" /> Encuadrar Todo
                  </button>
                </div>
              </div>

              {/* Explicit Height Map Container (CF2) */}
              <div className="relative w-full h-[540px] lg:h-[620px] bg-slate-100">
                {GOOGLE_MAPS_API_KEY ? (
                  <APIProvider
                    apiKey={GOOGLE_MAPS_API_KEY}
                    libraries={['marker']}
                    language="es"
                    region="MX"
                  >
                    <GoogleMap
                      defaultCenter={DEFAULT_CENTER}
                      defaultZoom={12}
                      mapId="DEMO_MAP_ID"
                      mapTypeId={mapTypeId}
                      gestureHandling="greedy"
                      streetViewControl={false}
                      fullscreenControl={true}
                      internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                      onClick={() => {
                        setSelectedUnitKey(null);
                        setSelectedGeoSealRouteId(null);
                      }}
                      className="w-full h-full"
                    >
                      <MapCameraController
                        focusPoint={focusPoint}
                        focusTrigger={focusTrigger}
                        fitPoints={allMapPoints}
                        fitTrigger={fitTrigger}
                      />

                      {/* Breadcrumb Polyline for Selected Unit */}
                      {selectedUnitTrail.length >= 2 && (
                        <RouteTrailPolyline path={selectedUnitTrail} strokeColor="#0284c7" />
                      )}

                      {/* Live Fleet Unit Markers */}
                      {filteredUnits.map(unit => {
                        const isSel = selectedUnitKey === unit.key;
                        const markerBg =
                          unit.freshness === 'live'
                            ? 'bg-emerald-600 border-white text-white'
                            : unit.freshness === 'recent'
                            ? 'bg-amber-500 border-white text-white'
                            : 'bg-slate-700 border-white text-white';

                        return (
                          <AdvancedMarker
                            key={unit.key}
                            position={{ lat: unit.lat, lng: unit.lng }}
                            title={`${unit.driverName} — ${unit.vehicleLabel}`}
                            onClick={() => {
                              setSelectedGeoSealRouteId(null);
                              setSelectedUnitKey(unit.key);
                            }}
                          >
                            <div className="relative flex flex-col items-center cursor-pointer group">
                              {unit.freshness === 'live' && (
                                <span className="absolute -inset-1.5 rounded-full bg-emerald-400/40 animate-ping pointer-events-none" />
                              )}
                              <div
                                className={`relative flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border-2 shadow-lg transition-transform ${markerBg} ${
                                  isSel ? 'scale-110 ring-4 ring-sky-400/50' : 'group-hover:scale-105'
                                }`}
                              >
                                <Truck className="w-3.5 h-3.5 shrink-0" />
                                <span className="text-[11px] font-extrabold whitespace-nowrap max-w-[110px] truncate">
                                  {unit.driverName.split(' ')[0]}
                                </span>
                              </div>
                              <div className="w-2.5 h-2.5 rotate-45 -mt-1.5 bg-current border-r border-b border-white shadow-xs text-slate-800" />
                            </div>
                          </AdvancedMarker>
                        );
                      })}

                      {/* Verified Delivery Geo-Seal Markers */}
                      {showDeliverySeals &&
                        deliveryGeoSeals.map(route => (
                          <AdvancedMarker
                            key={`seal-${route.id}`}
                            position={{ lat: route.deliveryLat!, lng: route.deliveryLng! }}
                            title={`Entrega Verificada: ${route.clientName}`}
                            onClick={() => {
                              setSelectedUnitKey(null);
                              setSelectedGeoSealRouteId(route.id);
                            }}
                          >
                            <div className="w-8 h-8 rounded-full bg-indigo-600 text-white border-2 border-white shadow-lg flex items-center justify-center cursor-pointer hover:scale-110 transition-transform">
                              <ShieldCheck className="w-4 h-4" />
                            </div>
                          </AdvancedMarker>
                        ))}

                      {/* InfoWindow for Selected Fleet Unit */}
                      {selectedUnit && (
                        <InfoWindow
                          position={{ lat: selectedUnit.lat, lng: selectedUnit.lng }}
                          onCloseClick={() => setSelectedUnitKey(null)}
                          pixelOffset={[0, -34]}
                        >
                          <div className="p-1 min-w-[230px] max-w-[270px] font-sans text-slate-800 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-xs font-extrabold text-slate-900">{selectedUnit.driverName}</p>
                                <p className="text-[11px] font-semibold text-slate-500">{selectedUnit.vehicleLabel}</p>
                              </div>
                              <span
                                className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                                  selectedUnit.freshness === 'live'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : selectedUnit.freshness === 'recent'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {selectedUnit.freshness === 'live' ? 'En Vivo' : selectedUnit.freshness === 'recent' ? 'Reciente' : 'Detenido'}
                              </span>
                            </div>

                            {selectedUnit.clientName && (
                              <div className="bg-slate-50 rounded-lg p-2 border border-slate-200 text-[11px]">
                                <span className="font-bold text-slate-900 block">{selectedUnit.clientName}</span>
                                {selectedUnit.address && (
                                  <span className="text-slate-500 line-clamp-2">{selectedUnit.address}</span>
                                )}
                              </div>
                            )}

                            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                              <div className="bg-sky-50 rounded-lg px-2 py-1">
                                <span className="text-[9px] uppercase font-bold text-sky-600 block">Velocidad</span>
                                <span className="font-mono font-extrabold text-sky-900">{selectedUnit.speedKmh} km/h</span>
                              </div>
                              <div className="bg-slate-50 rounded-lg px-2 py-1">
                                <span className="text-[9px] uppercase font-bold text-slate-500 block">Último Reporte</span>
                                <span className="font-bold text-slate-800">{formatRelativeTime(selectedUnit.recordedAt)}</span>
                              </div>
                            </div>

                            <div className="text-[10px] font-mono text-slate-500">
                              {selectedUnit.lat.toFixed(6)}, {selectedUnit.lng.toFixed(6)}
                              {selectedUnit.accuracyM ? ` (±${selectedUnit.accuracyM}m)` : ''}
                            </div>

                            <a
                              href={`https://www.google.com/maps/search/?api=1&query=${selectedUnit.lat},${selectedUnit.lng}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block w-full text-center bg-[#032B4E] hover:bg-[#043b6b] text-white text-[11px] font-bold py-1.5 rounded-lg"
                            >
                              Abrir en Google Maps
                            </a>
                          </div>
                        </InfoWindow>
                      )}

                      {/* InfoWindow for Selected Delivery Geo-Seal */}
                      {selectedGeoSealRoute && selectedGeoSealRoute.deliveryLat !== undefined && selectedGeoSealRoute.deliveryLng !== undefined && (
                        <InfoWindow
                          position={{ lat: selectedGeoSealRoute.deliveryLat, lng: selectedGeoSealRoute.deliveryLng }}
                          onCloseClick={() => setSelectedGeoSealRouteId(null)}
                          pixelOffset={[0, -24]}
                        >
                          <div className="p-1 min-w-[220px] max-w-[260px] font-sans text-slate-800 space-y-1.5">
                            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full">
                              <ShieldCheck className="w-3 h-3" /> Entrega Verificada (Geo-sello)
                            </span>
                            <p className="text-xs font-extrabold text-slate-900">{selectedGeoSealRoute.clientName}</p>
                            <p className="text-[11px] text-slate-600">{selectedGeoSealRoute.address}</p>
                            <p className="text-[11px] text-slate-500">
                              <strong>Chofer:</strong> {selectedGeoSealRoute.driverName || 'N/A'}
                            </p>
                            {selectedGeoSealRoute.deliveredAt && (
                              <p className="text-[10px] text-slate-500">
                                {new Date(selectedGeoSealRoute.deliveredAt).toLocaleString('es-MX')}
                              </p>
                            )}
                            <a
                              href={`https://www.google.com/maps/search/?api=1&query=${selectedGeoSealRoute.deliveryLat},${selectedGeoSealRoute.deliveryLng}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block w-full text-center bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold py-1.5 rounded-lg"
                            >
                              Ver Punto en Google Maps
                            </a>
                          </div>
                        </InfoWindow>
                      )}
                    </GoogleMap>
                  </APIProvider>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center space-y-3 bg-slate-100">
                    <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
                      <AlertCircle className="w-7 h-7" />
                    </div>
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Falta configurar la clave de Google Maps (VITE_GOOGLE_MAPS_API_KEY)
                    </h3>
                    <p className="text-xs text-slate-600 max-w-md">
                      Agrega la variable de entorno <code className="bg-white px-1.5 py-0.5 rounded border">VITE_GOOGLE_MAPS_API_KEY</code> en tu servidor de producción (Vercel) para mostrar el mapa interactivo de Google Maps.
                    </p>
                  </div>
                )}

                {/* Legend overlay */}
                <div className="absolute bottom-3 left-3 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl px-3 py-2 shadow-md flex flex-wrap items-center gap-3 text-[11px] font-bold text-slate-700 pointer-events-auto">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> En Vivo (&lt;5 min)
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Reciente (&lt;30 min)
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-600" /> Detenido
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" /> Geo-sello Entrega
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 2: RECORRIDOS GPS (HISTORIAL Y REPORTES)                      */}
        {/* ================================================================= */}
        {activeTab === 'history' && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-5">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <RouteIcon className="w-5 h-5 text-sky-600" /> Historial de Recorridos GPS
                </h3>
                <p className="text-xs text-slate-500">
                  Consulta distancias recorridas, velocidades y coordenadas exactas enviadas por los choferes.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExportHistoryExcel}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Excel
                </button>
                <button
                  type="button"
                  onClick={handleExportHistoryPDF}
                  className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> PDF
                </button>
                <button
                  type="button"
                  onClick={handlePrintHistory}
                  className="bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Imprimir
                </button>
              </div>
            </div>

            {/* Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Chofer / Operador</label>
                <select
                  value={historyDriverFilter}
                  onChange={(e) => setHistoryDriverFilter(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                >
                  <option value="all">Todos los choferes</option>
                  {availableHistoryDrivers.map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Ruta Vinculada</label>
                <select
                  value={historyRouteFilter}
                  onChange={(e) => setHistoryRouteFilter(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                >
                  <option value="all">Todas las rutas</option>
                  {availableHistoryRoutes.map(rId => (
                    <option key={rId} value={rId}>{rId}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Filtrar por Fecha</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    value={historyDateFilter}
                    onChange={(e) => setHistoryDateFilter(e.target.value)}
                    className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                  />
                  {historyDateFilter && (
                    <button
                      type="button"
                      onClick={() => setHistoryDateFilter('')}
                      className="p-2 bg-white border border-slate-200 rounded-xl text-slate-500 hover:text-rose-600 cursor-pointer"
                      title="Limpiar fecha"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* History Summary Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                <span className="text-[10px] font-bold uppercase text-slate-500 block">Puntos Registrados</span>
                <span className="text-xl font-extrabold text-slate-900">{historyStats.count}</span>
              </div>
              <div className="bg-sky-50 border border-sky-200 rounded-xl p-3">
                <span className="text-[10px] font-bold uppercase text-sky-700 block">Distancia Estimada</span>
                <span className="text-xl font-extrabold text-sky-900 font-mono">{historyStats.totalKm} km</span>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                <span className="text-[10px] font-bold uppercase text-amber-700 block">Velocidad Máxima</span>
                <span className="text-xl font-extrabold text-amber-900 font-mono">{historyStats.maxSpeed} km/h</span>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                <span className="text-[10px] font-bold uppercase text-emerald-700 block">Lapso Cubierto</span>
                <span className="text-xl font-extrabold text-emerald-900 font-mono">{historyStats.durationMin} min</span>
              </div>
            </div>

            {/* Pings Table */}
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500 font-extrabold">
                    <th className="py-3 px-3.5">Fecha y Hora</th>
                    <th className="py-3 px-3.5">Chofer / Unidad</th>
                    <th className="py-3 px-3.5">Ruta / Cliente</th>
                    <th className="py-3 px-3.5">Coordenadas</th>
                    <th className="py-3 px-3.5">Velocidad</th>
                    <th className="py-3 px-3.5">Estado</th>
                    <th className="py-3 px-3.5 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredHistoryPings.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500">
                        No hay registros de recorrido GPS con los filtros actuales.
                      </td>
                    </tr>
                  ) : (
                    filteredHistoryPings.slice(0, 150).map(p => (
                      <tr key={p.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-3.5 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                          {new Date(p.recordedAt).toLocaleString('es-MX')}
                        </td>
                        <td className="py-2.5 px-3.5">
                          <span className="font-bold text-slate-900 block">{p.driverName}</span>
                          <span className="text-[10px] text-slate-500">{p.vehicleLabel || 'Unidad Móvil'}</span>
                        </td>
                        <td className="py-2.5 px-3.5">
                          {p.routeId ? (
                            <>
                              <span className="font-mono text-[10px] font-bold bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded">
                                {p.routeId}
                              </span>
                              <span className="block text-[11px] text-slate-700 mt-0.5">{p.clientName || '-'}</span>
                            </>
                          ) : (
                            <span className="text-slate-400">Recorrido General</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono text-[11px] text-slate-700">
                          {p.lat.toFixed(5)}, {p.lng.toFixed(5)}
                          {p.accuracyM ? <span className="block text-[10px] text-slate-400">±{p.accuracyM} m</span> : null}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono font-bold text-slate-800">
                          {p.speedKmh ?? 0} km/h
                        </td>
                        <td className="py-2.5 px-3.5">
                          <span
                            className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                              p.isTrackingActive
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {p.isTrackingActive ? 'En Vivo' : 'Detenido'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleFocusCoords(p.lat, p.lng)}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 px-2.5 py-1 rounded-lg cursor-pointer"
                          >
                            <MapPin className="w-3 h-3" /> Ver en Mapa
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 3: RUTAS Y GEO-SELLOS DE ENTREGA                              */}
        {/* ================================================================= */}
        {activeTab === 'deliveries' && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-indigo-600" /> Tablero de Rutas y Geo-sellos de Entrega
                </h3>
                <p className="text-xs text-slate-500">
                  Verifica en qué punto exacto del mapa se completó cada entrega y qué rutas están activas con GPS.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 w-full md:w-auto">
                <div className="relative flex-1 md:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={deliverySearch}
                    onChange={(e) => setDeliverySearch(e.target.value)}
                    placeholder="Buscar cliente, chofer o folio..."
                    className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <select
                  value={deliveryStatusFilter}
                  onChange={(e) => setDeliveryStatusFilter(e.target.value as any)}
                  className="px-3 py-2 text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl text-slate-700"
                >
                  <option value="all">Todos los estatus</option>
                  <option value="pendiente">Pendientes</option>
                  <option value="en_ruta">En Ruta</option>
                  <option value="entregado">Entregadas</option>
                  <option value="cancelado">Canceladas</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredDeliveries.length === 0 ? (
                <div className="col-span-full py-12 text-center text-xs text-slate-500 border border-dashed border-slate-300 rounded-2xl">
                  No se encontraron rutas con los filtros seleccionados.
                </div>
              ) : (
                filteredDeliveries.map(route => {
                  const hasGeoSeal = route.deliveryLat !== undefined && route.deliveryLng !== undefined;
                  const hasLiveCoord = route.lastLat !== undefined && route.lastLng !== undefined;
                  return (
                    <div
                      key={route.id}
                      className="p-4 rounded-2xl border border-slate-200 bg-white hover:border-sky-300 transition-all flex flex-col justify-between gap-3 shadow-xs"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-mono text-[10px] font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded">
                            {route.id}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {route.gpsActive && (
                              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                                GPS Vivo
                              </span>
                            )}
                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                                route.status === 'entregado'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : route.status === 'en_ruta'
                                  ? 'bg-sky-50 text-sky-700 border-sky-200'
                                  : route.status === 'cancelado'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-amber-50 text-amber-700 border-amber-200'
                              }`}
                            >
                              {route.status.replace('_', ' ')}
                            </span>
                          </div>
                        </div>

                        <h4 className="text-sm font-extrabold text-slate-900">{route.clientName}</h4>
                        <p className="text-xs text-slate-600 flex items-start gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
                          <span className="line-clamp-2">{route.address}</span>
                        </p>

                        <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] text-slate-600">
                          <div>
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">Chofer</span>
                            <span className="font-semibold text-slate-800">{route.driverName || 'Sin asignar'}</span>
                          </div>
                          <div>
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">Unidad / Fecha</span>
                            <span className="font-semibold text-slate-800 flex items-center gap-1">
                              <Calendar className="w-3 h-3 text-slate-400" />
                              {route.vehicleLabel || route.scheduledDate || '-'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                        {hasGeoSeal ? (
                          <span className="text-[11px] font-extrabold text-indigo-700 flex items-center gap-1">
                            <ShieldCheck className="w-4 h-4 text-indigo-600" /> Geo-sello Verificado
                          </span>
                        ) : hasLiveCoord ? (
                          <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                            <Radio className="w-3.5 h-3.5" /> {formatRelativeTime(route.lastGpsAt)}
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">Sin coordenadas aún</span>
                        )}

                        {hasGeoSeal ? (
                          <button
                            type="button"
                            onClick={() => handleFocusCoords(route.deliveryLat!, route.deliveryLng!, route.id)}
                            className="text-[11px] font-bold bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-xl flex items-center gap-1 cursor-pointer"
                          >
                            <MapPin className="w-3.5 h-3.5" /> Ubicar Entrega
                          </button>
                        ) : hasLiveCoord ? (
                          <button
                            type="button"
                            onClick={() => handleFocusCoords(route.lastLat!, route.lastLng!)}
                            className="text-[11px] font-bold bg-[#032B4E] hover:bg-[#043b6b] text-white px-3 py-1.5 rounded-xl flex items-center gap-1 cursor-pointer"
                          >
                            <Navigation className="w-3.5 h-3.5" /> Ver Unidad
                          </button>
                        ) : (
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(route.address)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-xl flex items-center gap-1"
                          >
                            <Navigation className="w-3.5 h-3.5" /> Dirección
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
