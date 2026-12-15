import { Client, PriceTier, RawMaterial } from '../types';

export interface PriceTierMeta {
  id: PriceTier;
  label: string;
  shortLabel: string;
  badgeClass: string;
}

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

export const DISTINGUISHED_DISCOUNT_PRESETS = [5, 10, 15, 20] as const;

export const roundMoney = (value: number): number =>
  Math.round((Number(value) || 0) * 100) / 100;

/**
 * Resolves all 4 effective prices for a material/product.
 * Uses exact configured values when present, and falls back gracefully so legacy products never show $0 unexpectedly.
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
  const lista = roundMoney(Number(mat.costPerUnit || 0));
  const menudeo =
    mat.salePrice !== undefined && mat.salePrice !== null && Number(mat.salePrice) > 0
      ? roundMoney(Number(mat.salePrice))
      : lista > 0
        ? roundMoney(lista * 1.35)
        : 0;
  const medio_mayoreo =
    mat.halfWholesalePrice !== undefined && mat.halfWholesalePrice !== null && Number(mat.halfWholesalePrice) > 0
      ? roundMoney(Number(mat.halfWholesalePrice))
      : menudeo > 0
        ? roundMoney(menudeo * 0.92)
        : 0;
  const mayoreo =
    mat.wholesalePrice !== undefined && mat.wholesalePrice !== null && Number(mat.wholesalePrice) > 0
      ? roundMoney(Number(mat.wholesalePrice))
      : menudeo > 0
        ? roundMoney(menudeo * 0.85)
        : 0;

  return { lista, menudeo, medio_mayoreo, mayoreo };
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

export function clampDistinguishedDiscount(percent: number): number {
  const num = Number(percent) || 0;
  if (num <= 0) return 0;
  if (num < 5) return 5;
  if (num > 20) return 20;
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
