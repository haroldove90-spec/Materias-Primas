import React from 'react';
import { Award, Percent, X } from 'lucide-react';
import { DISTINGUISHED_DISCOUNT_PRESETS, clampDistinguishedDiscount } from '../utils/pricingUtils';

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
  const isActive = discountPercent >= 5;

  const handleToggle = () => {
    if (isActive) {
      onChange(0);
    } else {
      onChange(5);
    }
  };

  return (
    <div
      className={`rounded-xl border transition-all ${
        isActive
          ? 'bg-amber-50/90 border-amber-300 shadow-xs'
          : 'bg-slate-50 border-slate-200'
      } ${compact ? 'p-2.5' : 'p-3'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleToggle}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            isActive
              ? 'bg-amber-600 text-white hover:bg-amber-700 shadow-xs'
              : 'bg-[#032B4E] text-white hover:bg-[#053e6f]'
          }`}
        >
          <Award className="w-3.5 h-3.5" />
          <span>
            {isActive
              ? `Descuento Cliente Distinguido: ${discountPercent}%`
              : 'Descuento Cliente Distinguido (5% – 20%)'}
          </span>
        </button>

        {isActive && (
          <div className="flex items-center gap-2">
            {discountAmount > 0 && (
              <span className="text-xs font-extrabold text-amber-900 font-mono">
                -${discountAmount.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MXN
              </span>
            )}
            <button
              type="button"
              onClick={() => onChange(0)}
              className="text-amber-700 hover:text-rose-700 p-1 rounded-lg hover:bg-amber-100 transition-colors cursor-pointer"
              title="Quitar descuento"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {isActive && (
        <div className="mt-2.5 pt-2.5 border-t border-amber-200/80 flex flex-wrap items-center gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
            Seleccionar %:
          </span>
          <div className="flex items-center gap-1">
            {DISTINGUISHED_DISCOUNT_PRESETS.map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => onChange(pct)}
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

          <div className="flex items-center gap-1.5 ml-auto bg-white border border-amber-300 rounded-lg px-2 py-1">
            <Percent className="w-3 h-3 text-amber-600" />
            <input
              type="number"
              min={5}
              max={20}
              step={1}
              value={discountPercent}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (Number.isNaN(val)) return;
                onChange(clampDistinguishedDiscount(val));
              }}
              className="w-12 text-xs font-bold text-slate-900 text-center focus:outline-none font-mono"
              title="Porcentaje exacto permitido entre 5% y 20%"
            />
            <span className="text-[10px] font-semibold text-slate-500">5–20%</span>
          </div>
        </div>
      )}
    </div>
  );
};
