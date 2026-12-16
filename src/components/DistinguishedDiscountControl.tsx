import React, { useEffect, useState } from 'react';
import { Award, Percent, X } from 'lucide-react';
import {
  ActivePricingConfig,
  PRICING_CONFIG_EVENT,
  clampDistinguishedDiscount,
  getActivePricingConfig,
} from '../utils/pricingUtils';

interface DistinguishedDiscountControlProps {
  discountPercent: number;
  discountAmount?: number;
  onChange: (newPercent: number) => void;
  compact?: boolean;
}

export const DistinguishedDiscountControl: React.FC<DistinguishedDiscountControlProps> = ({
  discountPercent,
  discountAmount = 0,
  onChange,
  compact = false,
}) => {
  const [pricingCfg, setPricingCfg] = useState<ActivePricingConfig>(() => getActivePricingConfig());
  const [isOpen, setIsOpen] = useState<boolean>(discountPercent > 0);
  const [manualInput, setManualInput] = useState<string>(discountPercent > 0 ? String(discountPercent) : '');

  useEffect(() => {
    const refresh = () => setPricingCfg(getActivePricingConfig());
    window.addEventListener(PRICING_CONFIG_EVENT, refresh);
    return () => window.removeEventListener(PRICING_CONFIG_EVENT, refresh);
  }, []);

  useEffect(() => {
    if (discountPercent > 0) {
      setIsOpen(true);
      setManualInput((prev) => {
        const parsed = parseFloat(prev);
        return Number.isFinite(parsed) && parsed === discountPercent ? prev : String(discountPercent);
      });
    } else if (discountPercent === 0 && !isOpen) {
      setManualInput('');
    }
  }, [discountPercent, isOpen]);

  const isActive = discountPercent > 0;
  const presets = pricingCfg.discountPresets;
  const maxAllowed = pricingCfg.maxManualDiscount;
  const defaultStartPreset = presets[0] ?? 5;

  const handleToggle = () => {
    if (isOpen || isActive) {
      setIsOpen(false);
      setManualInput('');
      onChange(0);
    } else {
      setIsOpen(true);
      setManualInput(String(defaultStartPreset));
      onChange(defaultStartPreset);
    }
  };

  const handleSelectPreset = (pct: number) => {
    setIsOpen(true);
    setManualInput(String(pct));
    onChange(pct);
  };

  const handleManualChange = (raw: string) => {
    setManualInput(raw);
    if (raw.trim() === '') {
      onChange(0);
      return;
    }
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    const clamped = clampDistinguishedDiscount(parsed);
    onChange(clamped);
  };

  const handleManualBlur = () => {
    if (manualInput.trim() === '') {
      setManualInput(discountPercent > 0 ? String(discountPercent) : '');
      return;
    }
    const parsed = parseFloat(manualInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setManualInput('');
      onChange(0);
    } else {
      const clamped = clampDistinguishedDiscount(parsed);
      setManualInput(String(clamped));
      onChange(clamped);
    }
  };

  return (
    <div
      className={`rounded-xl border transition-all ${
        isOpen || isActive
          ? 'bg-amber-50/90 border-amber-300 shadow-xs'
          : 'bg-slate-50 border-slate-200'
      } ${compact ? 'p-2.5' : 'p-3'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleToggle}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            isOpen || isActive
              ? 'bg-amber-600 text-white hover:bg-amber-700 shadow-xs'
              : 'bg-[#032B4E] text-white hover:bg-[#053e6f]'
          }`}
        >
          <Award className="w-3.5 h-3.5" />
          <span>
            {isActive
              ? `Descuento Cliente Distinguido: ${discountPercent}%`
              : `Descuento Cliente Distinguido (Manual hasta ${maxAllowed}%)`}
          </span>
        </button>

        {(isOpen || isActive) && (
          <div className="flex items-center gap-2">
            {discountAmount > 0 && (
              <span className="text-xs font-extrabold text-amber-900 font-mono">
                -${discountAmount.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MXN
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                setManualInput('');
                onChange(0);
              }}
              className="text-amber-700 hover:text-rose-700 p-1 rounded-lg hover:bg-amber-100 transition-colors cursor-pointer"
              title="Quitar descuento"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {(isOpen || isActive) && (
        <div className="mt-2.5 pt-2.5 border-t border-amber-200/80 flex flex-wrap items-center gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
            Rápido:
          </span>
          <div className="flex flex-wrap items-center gap-1">
            {presets.map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => handleSelectPreset(pct)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                  discountPercent === pct
                    ? 'bg-amber-600 text-white border-amber-700 shadow-xs'
                    : 'bg-white text-amber-900 border-amber-200 hover:bg-amber-100'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 ml-auto bg-white border border-amber-300 rounded-lg px-2 py-1 focus-within:ring-2 focus-within:ring-amber-400/40">
            <span className="text-[10px] font-bold text-amber-800">Manual:</span>
            <input
              type="number"
              min={0}
              max={maxAllowed}
              step="0.5"
              value={manualInput}
              onChange={(e) => handleManualChange(e.target.value)}
              onBlur={handleManualBlur}
              placeholder="0"
              className="w-14 text-xs font-bold text-slate-900 text-center focus:outline-none font-mono"
              title={`Escribe cualquier porcentaje manual entre 0% y ${maxAllowed}%`}
            />
            <Percent className="w-3 h-3 text-amber-600" />
            <span className="text-[10px] font-semibold text-slate-500">máx {maxAllowed}%</span>
          </div>
        </div>
      )}
    </div>
  );
};
