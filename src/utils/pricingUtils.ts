import { Client, PriceTier, RawMaterial, SystemConfig } from '../types';
import { MockDatabase, INITIAL_SYSTEM_CONFIG } from '../data';

export interface PriceTierMeta {
  id: PriceTier;
  label: string;
  shortLabel: string;
  badgeClass: string;
}

export interface ActivePricingConfig {
  markupMenudeo: number;
  markupMedioMayoreo: number;
  markupMayoreo: number;
  discountPresets: number[];
  minManualDiscount: number;
  maxManualDiscount: number;
}

export const PRICING_CONFIG_EVENT = 'miauloo-pricing-config-updated';

export const PRICE_TIER_OPTIONS: PriceTierMeta[] = [
  {
    id: 'menudeo',
    label: 'Precio Menudeo',
    shortLabel: 'Menudeo',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  {
    id: 'medio_mayoreo',
    label: 'Precio Medio Mayoreo',
    shortLabel: 'Medio Mayoreo',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  {
    id: 'mayoreo',
    label: 'Precio Mayoreo',
    shortLabel: 'Mayoreo',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    id: 'lista',
    label: 'Precio de Lista (Adquisición)',
    shortLabel: 'Lista / Adq.',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
];

export const PRICE_MARKUP_RATES = {
  menudeo: 0.30,       // +30% por default sobre Precio de Lista
  medio_mayoreo: 0.20, // +20% por default sobre Precio de Lista
  mayoreo: 0.10,       // +10% por default sobre Precio de Lista
} as const;

export const DISTINGUISHED_DISCOUNT_PRESETS = [5, 10, 15, 20] as const;

export const roundMoney = (value: number): number =>
  Math.round((Number(value) || 0) * 100) / 100;

export const sanitizePercent = (val: unknown, fallback: number, min = 0, max = 500): number => {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  const clamped = Math.min(max, Math.max(min, num));
  return Math.round(clamped * 100) / 100;
};

/**
 * Reads active configurable markup & discount percentages from SystemConfig (with safe defaults).
 */
export function getActivePricingConfig(): ActivePricingConfig {
  const cfg = MockDatabase.getSystemConfig();
  const rawPresets = Array.isArray(cfg.discountPresets) && cfg.discountPresets.length > 0
    ? cfg.discountPresets
    : (INITIAL_SYSTEM_CONFIG.discountPresets || [5, 10, 15, 20]);

  const maxManualDiscount = sanitizePercent(
    cfg.maxManualDiscount ?? INITIAL_SYSTEM_CONFIG.maxManualDiscount ?? 50,
    50,
    1,
    100
  );
  const minManualDiscount = sanitizePercent(
    cfg.minManualDiscount ?? INITIAL_SYSTEM_CONFIG.minManualDiscount ?? 1,
    1,
    0,
    maxManualDiscount
  );

  const cleanPresets = Array.from(
    new Set(
      rawPresets
        .map((p) => sanitizePercent(p, 5, 1, maxManualDiscount))
        .filter((p) => p > 0)
    )
  ).sort((a, b) => a - b);

  return {
    markupMenudeo: sanitizePercent(cfg.markupMenudeo ?? 30, 30, 0, 500),
    markupMedioMayoreo: sanitizePercent(cfg.markupMedioMayoreo ?? 20, 20, 0, 500),
    markupMayoreo: sanitizePercent(cfg.markupMayoreo ?? 10, 10, 0, 500),
    discountPresets: cleanPresets.length > 0 ? cleanPresets : [5, 10, 15, 20],
    minManualDiscount,
    maxManualDiscount,
  };
}

/**
 * Persists updated markup & discount configuration locally and notifies mounted UI components.
 */
export function savePricingConfig(partial: Partial<ActivePricingConfig>): SystemConfig {
  const current = MockDatabase.getSystemConfig();
  const active = getActivePricingConfig();

  const nextMaxManual = sanitizePercent(
    partial.maxManualDiscount ?? active.maxManualDiscount,
    active.maxManualDiscount,
    1,
    100
  );
  const nextMinManual = sanitizePercent(
    partial.minManualDiscount ?? active.minManualDiscount,
    active.minManualDiscount,
    0,
    nextMaxManual
  );

  const nextPresets = Array.isArray(partial.discountPresets) && partial.discountPresets.length > 0
    ? Array.from(
        new Set(
          partial.discountPresets
            .map((p) => sanitizePercent(p, 5, 1, nextMaxManual))
            .filter((p) => p > 0)
        )
      ).sort((a, b) => a - b)
    : active.discountPresets;

  const updated: SystemConfig = {
    ...current,
    markupMenudeo: sanitizePercent(partial.markupMenudeo ?? active.markupMenudeo, 30, 0, 500),
    markupMedioMayoreo: sanitizePercent(partial.markupMedioMayoreo ?? active.markupMedioMayoreo, 20, 0, 500),
    markupMayoreo: sanitizePercent(partial.markupMayoreo ?? active.markupMayoreo, 10, 0, 500),
    discountPresets: nextPresets.length > 0 ? nextPresets : [5, 10, 15, 20],
    minManualDiscount: nextMinManual,
    maxManualDiscount: nextMaxManual,
    maxDiscountDistributor: nextMaxManual,
  };

  MockDatabase.saveSystemConfig(updated);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(PRICING_CONFIG_EVENT));
  }
  return updated;
}

/**
 * Calculates Menudeo, Medio Mayoreo, and Mayoreo automatically from Precio de Lista
 * using either the provided custom percentages or the active configured percentages (default +30% / +20% / +10%).
 */
export function calculateTierPricesFromList(
  listPrice: number,
  customMarkups?: { menudeo?: number; medio_mayoreo?: number; mayoreo?: number }
): {
  lista: number;
  menudeo: number;
  medio_mayoreo: number;
  mayoreo: number;
} {
  const lista = roundMoney(Math.max(0, Number(listPrice) || 0));
  if (lista <= 0) {
    return { lista: 0, menudeo: 0, medio_mayoreo: 0, mayoreo: 0 };
  }
  const active = getActivePricingConfig();
  const pctMenudeo = sanitizePercent(customMarkups?.menudeo ?? active.markupMenudeo, 30, 0, 500);
  const pctMedio = sanitizePercent(customMarkups?.medio_mayoreo ?? active.markupMedioMayoreo, 20, 0, 500);
  const pctMayoreo = sanitizePercent(customMarkups?.mayoreo ?? active.markupMayoreo, 10, 0, 500);

  return {
    lista,
    menudeo: roundMoney(lista * (1 + pctMenudeo / 100)),
    medio_mayoreo: roundMoney(lista * (1 + pctMedio / 100)),
    mayoreo: roundMoney(lista * (1 + pctMayoreo / 100)),
  };
}

/**
 * Resolves all 4 effective prices for a material/product.
 * Uses exact configured values when present, and falls back to automatic configured percentages over Precio de Lista.
 */
export function getMaterialPrices(mat?: RawMaterial | null): {
  lista: number;
  menudeo: number;
  medio_mayoreo: number;
  mayoreo: number;
} {
  if (!mat) {
    return { lista: 0, menudeo: 0, medio_mayoreo: 0, mayoreo: 0 };
  }
  const auto = calculateTierPricesFromList(Number(mat.costPerUnit || 0));
  const menudeo =
    mat.salePrice !== undefined && mat.salePrice !== null && Number(mat.salePrice) > 0
      ? roundMoney(Number(mat.salePrice))
      : auto.menudeo;
  const medio_mayoreo =
    mat.halfWholesalePrice !== undefined && mat.halfWholesalePrice !== null && Number(mat.halfWholesalePrice) > 0
      ? roundMoney(Number(mat.halfWholesalePrice))
      : auto.medio_mayoreo;
  const mayoreo =
    mat.wholesalePrice !== undefined && mat.wholesalePrice !== null && Number(mat.wholesalePrice) > 0
      ? roundMoney(Number(mat.wholesalePrice))
      : auto.mayoreo;

  return { lista: auto.lista, menudeo, medio_mayoreo, mayoreo };
}

export function getMaterialPriceByTier(mat: RawMaterial | undefined | null, tier: PriceTier): number {
  const prices = getMaterialPrices(mat);
  return prices[tier] ?? prices.menudeo;
}

export function getPriceTierLabel(tier?: PriceTier): string {
  return PRICE_TIER_OPTIONS.find((t) => t.id === tier)?.label || 'Precio Menudeo';
}

export function clientPriceListToTier(priceList?: Client['priceList'] | string): PriceTier {
  switch (priceList) {
    case 'Medio Mayoreo':
      return 'medio_mayoreo';
    case 'Mayoreo':
    case 'Distribuidor':
      return 'mayoreo';
    case 'Público':
    case 'Menudeo':
    default:
      return 'menudeo';
  }
}

/**
 * Validates any manual discount percentage cleanly between 0% and the configured maxManualDiscount (default 50%).
 */
export function clampDistinguishedDiscount(percent: number): number {
  const num = Number(percent);
  if (!Number.isFinite(num) || num <= 0) return 0;
  const { maxManualDiscount } = getActivePricingConfig();
  if (num > maxManualDiscount) return maxManualDiscount;
  return Math.round(num * 100) / 100;
}

export function computeTotalsWithDiscount(
  rawSubtotal: number,
  discountPercent: number,
  includeIva: boolean
): {
  subtotal: number;
  discountPercent: number;
  discountAmount: number;
  netSubtotal: number;
  tax: number;
  total: number;
} {
  const subtotal = roundMoney(rawSubtotal);
  const validPercent = clampDistinguishedDiscount(discountPercent);
  const discountAmount = validPercent > 0 ? roundMoney(subtotal * (validPercent / 100)) : 0;
  const netSubtotal = roundMoney(Math.max(0, subtotal - discountAmount));
  const tax = includeIva ? roundMoney(netSubtotal * 0.16) : 0;
  const total = roundMoney(netSubtotal + tax);
  return {
    subtotal,
    discountPercent: validPercent,
    discountAmount,
    netSubtotal,
    tax,
    total,
  };
}
