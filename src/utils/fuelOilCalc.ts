/**
 * The one diesel / smoke / oil calculation, shared by the reports vehicle
 * tab, the reports summary, and the fuel-station screen, so the same
 * operation can never price differently in two places.
 *
 * Price source, per operation: the price recorded on the operation itself
 * wins (it is what that fill actually cost); the current system/station
 * price is only the fallback for rows that carry no price.
 * - Base diesel price: recorded price when it is a positive number,
 *   otherwise the fallback (a recorded 0 means "not recorded").
 * - Smoke price: recorded price whenever one is present — including an
 *   explicit 0, which means that fill had no smoke charge. Only a missing
 *   (null/undefined/blank/unreadable) value falls back.
 */

import { normalizeDigits, toNumber } from './numbers';

export interface FuelOilPricing {
  fuelPricePerLiter: number;
  smokePricePerLiter: number;
  oilPriceLargeCan: number;
  oilPriceSmallCan: number;
}

export interface FuelOilOperationLike {
  fuel_liters?: number | string | null;
  oil_liters?: number | string | null;
  oil_size?: string | null;
  fuel_price_per_liter?: number | string | null;
  fuel_smoke_per_liter?: number | string | null;
}

export interface OperationFuelOil {
  liters: number;
  baseFuelPrice: number;
  smokePrice: number;
  /** Base + smoke: the full price of one litre. */
  fullFuelPrice: number;
  /** Diesel only, without smoke. */
  fuelCost: number;
  smokeCost: number;
  /** Diesel with smoke — what the station charges for the fill. */
  fuelWithSmokeCost: number;
  oilCans: number;
  oilUnitPrice: number;
  oilCost: number;
  /** Fuel with smoke + oil. */
  totalCost: number;
}

/**
 * Oil quantity in jerricans, from whatever was typed or imported:
 * `1`, `2.5`, `1,5` (= 1.5, never 15), `١٫٥`, `۱٫۵`, `1 جركن صغير`.
 * A comma between digits is a decimal comma here — a jerrican count is
 * never in the thousands. Unreadable or negative values are 0.
 */
export function parseOilQuantity(value: number | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : 0;
  }
  const text = normalizeDigits(String(value))
    .replace(/٫/g, '.')
    .replace(/(\d)[,،](\d)/g, '$1.$2')
    .trim();
  if (!text || text === '-' || text === '—' || text === '--') return 0;
  const match = /\d+(?:\.\d+)?|\.\d+/.exec(text);
  if (!match) return 0;
  const parsed = parseFloat(match[0]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function positiveOr(value: unknown, fallback: number): number {
  const n = toNumber(value);
  return n > 0 ? n : Math.max(0, toNumber(fallback));
}

function presentOr(value: unknown, fallback: number): number {
  if (value === null || value === undefined) return Math.max(0, toNumber(fallback));
  if (typeof value === 'string' && !value.trim()) return Math.max(0, toNumber(fallback));
  const n = typeof value === 'number' ? value : toNumber(value);
  if (!Number.isFinite(n)) return Math.max(0, toNumber(fallback));
  return Math.max(0, n);
}

export function isSmallOilCan(op: FuelOilOperationLike): boolean {
  return op.oil_size === 'small' || String(op.oil_liters ?? '').includes('صغير');
}

/** Price and cost of one operation's diesel, smoke and oil. */
export function operationFuelOil(
  op: FuelOilOperationLike,
  pricing: FuelOilPricing
): OperationFuelOil {
  const liters = Math.max(0, toNumber(op.fuel_liters));
  const baseFuelPrice = positiveOr(op.fuel_price_per_liter, pricing.fuelPricePerLiter);
  const smokePrice = presentOr(op.fuel_smoke_per_liter, pricing.smokePricePerLiter);
  const fullFuelPrice = baseFuelPrice + smokePrice;
  const fuelCost = liters * baseFuelPrice;
  const smokeCost = liters * smokePrice;
  const oilCans = parseOilQuantity(op.oil_liters);
  const oilUnitPrice = Math.max(
    0,
    toNumber(isSmallOilCan(op) ? pricing.oilPriceSmallCan : pricing.oilPriceLargeCan)
  );
  const oilCost = oilCans * oilUnitPrice;
  return {
    liters,
    baseFuelPrice,
    smokePrice,
    fullFuelPrice,
    fuelCost,
    smokeCost,
    fuelWithSmokeCost: fuelCost + smokeCost,
    oilCans,
    oilUnitPrice,
    oilCost,
    totalCost: fuelCost + smokeCost + oilCost,
  };
}

export interface FuelOilTotals {
  fuelLiters: number;
  fuelFillsCount: number;
  /** Diesel only, without smoke. */
  fuelCost: number;
  smokeCost: number;
  /** Diesel with smoke. */
  fuelWithSmokeCost: number;
  oilCans: number;
  oilCost: number;
  /** Fuel with smoke + oil. */
  totalCost: number;
}

/** Totals over a set of operations, using the same per-operation rule. */
export function fuelOilTotals(
  operations: readonly FuelOilOperationLike[],
  pricing: FuelOilPricing
): FuelOilTotals {
  const totals: FuelOilTotals = {
    fuelLiters: 0,
    fuelFillsCount: 0,
    fuelCost: 0,
    smokeCost: 0,
    fuelWithSmokeCost: 0,
    oilCans: 0,
    oilCost: 0,
    totalCost: 0,
  };
  for (const op of operations ?? []) {
    const calc = operationFuelOil(op, pricing);
    totals.fuelLiters += calc.liters;
    if (calc.liters > 0) totals.fuelFillsCount += 1;
    totals.fuelCost += calc.fuelCost;
    totals.smokeCost += calc.smokeCost;
    totals.fuelWithSmokeCost += calc.fuelWithSmokeCost;
    totals.oilCans += calc.oilCans;
    totals.oilCost += calc.oilCost;
    totals.totalCost += calc.totalCost;
  }
  return totals;
}

export interface ManualOilEntryLike {
  jerricans_count?: number | string | null;
  oil_size?: string | null;
  price_per_jerrican?: number | string | null;
  total_price?: number | string | null;
  notes?: string | null;
}

/**
 * Cost of a manual fuel-station oil entry: its recorded total when there is
 * one, otherwise jerricans × unit price (the entry's own price, else the
 * current can price). One rule for the summary, the daily matrix and print.
 */
export function manualOilEntryCost(
  entry: ManualOilEntryLike,
  pricing: Pick<FuelOilPricing, 'oilPriceLargeCan' | 'oilPriceSmallCan'>
): number {
  const recordedTotal = toNumber(entry.total_price);
  if (recordedTotal > 0) return recordedTotal;
  const cans = parseOilQuantity(entry.jerricans_count);
  const isSmall = entry.oil_size === 'small' || String(entry.notes ?? '').includes('صغير');
  const unitPrice = positiveOr(
    entry.price_per_jerrican,
    isSmall ? pricing.oilPriceSmallCan : pricing.oilPriceLargeCan
  );
  return cans * unitPrice;
}

// ---------------------------------------------------------------------------
// Fuel-station balance
// ---------------------------------------------------------------------------

export interface StationConsumptionEntry {
  date: string;
  /** Diesel with smoke, for this entry. */
  solarAmount?: number;
  smokeAmount?: number;
  solarLiters?: number;
  oilAmount?: number;
  oilJerricans?: number;
}

export interface StationPaymentEntry {
  date: string;
  amount?: number | string | null;
}

export interface FuelStationBalance {
  /** Balance carried into the selected period (opening + earlier movement). */
  carriedOpening: number;
  periodSolarLiters: number;
  /** Diesel with smoke consumed in the period. */
  periodSolarCost: number;
  periodSmokeCost: number;
  periodOilJerricans: number;
  periodOilCost: number;
  periodConsumption: number;
  periodPayments: number;
  periodPaymentCount: number;
  /** Still owed to the station at the end of the period. */
  remainingDue: number;
}

/**
 * Station balance over one consistent scope and period:
 *
 *   remaining = carried opening + period consumption − period payments
 *
 * The opening balance is the settled figure up to `openingBalanceDate`;
 * consumption and payments before that date belong to the settled account
 * and are excluded from both sides alike. When a period start is selected
 * (e.g. the current month), the carried opening first absorbs every
 * consumption and payment between the opening date and the period start, so
 * the period figures and the opening always describe the same account.
 *
 * Opening and payments are station-level — they carry no vehicle — so the
 * consumption fed in here must be the whole station's, never one vehicle's.
 * A vehicle filter narrows the breakdown tables only; it must not change
 * what is owed to the station.
 */
export function computeFuelStationBalance(input: {
  openingBalance: number;
  openingBalanceDate?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  consumption: readonly StationConsumptionEntry[];
  payments: readonly StationPaymentEntry[];
}): FuelStationBalance {
  const openingDate = input.openingBalanceDate || '';
  const startDate = input.startDate || '';
  const endDate = input.endDate || '';

  const inAccount = (date: string) => Boolean(date) && (!openingDate || date >= openingDate);
  const beforePeriod = (date: string) => inAccount(date) && Boolean(startDate) && date < startDate;
  const inPeriod = (date: string) =>
    inAccount(date) && (!startDate || date >= startDate) && (!endDate || date <= endDate);

  const consumptionAmount = (e: StationConsumptionEntry) =>
    toNumber(e.solarAmount) + toNumber(e.oilAmount);

  let carriedOpening = toNumber(input.openingBalance);
  for (const entry of input.consumption ?? []) {
    if (beforePeriod(entry.date)) carriedOpening += consumptionAmount(entry);
  }
  for (const payment of input.payments ?? []) {
    if (beforePeriod(payment.date)) carriedOpening -= toNumber(payment.amount);
  }

  const balance: FuelStationBalance = {
    carriedOpening,
    periodSolarLiters: 0,
    periodSolarCost: 0,
    periodSmokeCost: 0,
    periodOilJerricans: 0,
    periodOilCost: 0,
    periodConsumption: 0,
    periodPayments: 0,
    periodPaymentCount: 0,
    remainingDue: 0,
  };

  for (const entry of input.consumption ?? []) {
    if (!inPeriod(entry.date)) continue;
    balance.periodSolarLiters += toNumber(entry.solarLiters);
    balance.periodSolarCost += toNumber(entry.solarAmount);
    balance.periodSmokeCost += toNumber(entry.smokeAmount);
    balance.periodOilJerricans += toNumber(entry.oilJerricans);
    balance.periodOilCost += toNumber(entry.oilAmount);
    balance.periodConsumption += consumptionAmount(entry);
  }
  for (const payment of input.payments ?? []) {
    if (!inPeriod(payment.date)) continue;
    balance.periodPayments += toNumber(payment.amount);
    balance.periodPaymentCount += 1;
  }

  balance.remainingDue =
    balance.carriedOpening + balance.periodConsumption - balance.periodPayments;
  return balance;
}
