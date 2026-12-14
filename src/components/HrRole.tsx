import React, { useState } from 'react';
import { Users, LogOut, Clock, DollarSign, CalendarDays, ClipboardList } from 'lucide-react';
import { User } from '../types';
import { EmployeesManager, HrTabId } from './EmployeesManager';

interface HrRoleProps {
  onBack: () => void;
  currentUser: User;
  activeTab?: HrTabId;
  setActiveTab?: (tab: HrTabId) => void;
}

export default function HrRole({
  onBack,
  currentUser,
  activeTab: propsActiveTab,
  setActiveTab: propsSetActiveTab
}: HrRoleProps) {
  const [internalTab, setInternalTab] = useState<HrTabId>('expedientes');
  const activeTab: HrTabId = propsActiveTab || internalTab;
  const setActiveTab = (tab: HrTabId) => {
    setInternalTab(tab);
    if (propsSetActiveTab) propsSetActiveTab(tab);
  };

  const tabLabels: Record<HrTabId, { title: string; icon: React.ComponentType<any> }> = {
    expedientes: { title: 'Expedientes, Altas, Bajas y Cumpleaños', icon: Users },
    asistencia: { title: 'Asistencia, Reloj Checador y Horas Extras', icon: Clock },
    nominas: { title: 'Nóminas, Bonos y Recibos Oficiales', icon: DollarSign },
    permisos: { title: 'Permisos, Vacaciones (LFT) e Incapacidades', icon: CalendarDays },
    actividades: { title: 'Actividades y Tareas por Empleado', icon: ClipboardList },
  };

  const ActiveIcon = tabLabels[activeTab]?.icon || Users;

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col font-sans">
      {/* Top Corporate Header for Dedicated HR Role */}
      <header className="bg-[#032B4E] text-white px-4 sm:px-6 py-4 shadow-md border-b border-[#043b6b]">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-teal-500/20 border border-teal-300/40 flex items-center justify-center text-teal-200 shrink-0">
              <ActiveIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-widest text-teal-300 truncate">
                Módulo de Recursos Humanos (RH) • Miauloo ERP
              </div>
              <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-white truncate">
                {tabLabels[activeTab]?.title || 'Recursos Humanos'}
              </h1>
              <p className="text-xs text-sky-200 truncate">
                Conectado como: <span className="font-bold text-white">{currentUser.name}</span>
              </p>
            </div>
          </div>

          <button
            onClick={onBack}
            className="self-start sm:self-auto px-3.5 py-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Cerrar Sesión RH</span>
          </button>
        </div>
      </header>

      {/* Main HR Hub Content */}
      <div className="max-w-7xl w-full mx-auto p-4 sm:p-6 flex-1">
        <EmployeesManager
          currentUser={currentUser}
          activeTab={activeTab}
          onTabChange={setActiveTab}
        />
      </div>
    </div>
  );
}
