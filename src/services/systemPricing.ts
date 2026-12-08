import { getFuelStationSettings, saveFuelStationSettings } from './database';

export interface SystemPricing {
  fuelPricePerLiter: number;
  smokePricePerLiter: number;
  oilPriceLargeCan: number;
  oilPriceSmallCan: number;
}

export const PRICING_STORAGE_KEYS = {
  FUEL_PRICE: 'marsilia_fuel_price',
  SMOKE_PER_LITER: 'marsilia_smoke_per_liter',
  OIL_CAN_PRICE: 'marsilia_oil_can_price',
  OIL_SMALL_PRICE: 'marsilia_oil_small_price',
  OIL_SMALL_CAN_PRICE: 'marsilia_oil_small_can_price',
  /** An older screen wrote the small can under this name. Read last, never written,
   *  so a price he typed there once is not lost. */
  LEGACY_OIL_SMALL_PRICE: 'marsilia_oil_can_price_small',
};

export const DEFAULT_PRICING: SystemPricing = {
  fuelPricePerLiter: 20.5,
  smokePricePerLiter: 0.2,
  oilPriceLargeCan: 1500,
  oilPriceSmallCan: 1000,
};

type ReadKey = (key: string) => string | null;

/** A price counts only when it is a real number. Blank or half-typed falls back to
 *  the saved one, so a field left empty can never turn a price into zero. */
function priceOr(raw: string | null | undefined, fallback: number): number {
  if (raw === null || raw === undefined) return fallback;
  const text = String(raw).trim();
  if (text === '') return fallback;
  const value = Number(text);
  return Number.isFinite(value) ? value : fallback;
}

/** The four prices, read from whichever keys hold them. Pure, so the tests can feed
 *  it a fake device. */
export function resolvePricing(read: ReadKey): SystemPricing {
  const smallOil =
    read(PRICING_STORAGE_KEYS.OIL_SMALL_PRICE) ??
    read(PRICING_STORAGE_KEYS.OIL_SMALL_CAN_PRICE) ??
    read(PRICING_STORAGE_KEYS.LEGACY_OIL_SMALL_PRICE);
  return {
    fuelPricePerLiter: priceOr(read(PRICING_STORAGE_KEYS.FUEL_PRICE), DEFAULT_PRICING.fuelPricePerLiter),
    smokePricePerLiter: priceOr(read(PRICING_STORAGE_KEYS.SMOKE_PER_LITER), DEFAULT_PRICING.smokePricePerLiter),
    oilPriceLargeCan: priceOr(read(PRICING_STORAGE_KEYS.OIL_CAN_PRICE), DEFAULT_PRICING.oilPriceLargeCan),
    oilPriceSmallCan: priceOr(smallOil, DEFAULT_PRICING.oilPriceSmallCan),
  };
}

const readDeviceKey: ReadKey = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

/**
 * Reads the unified system fuel and oil prices from localStorage.
 */
export function getSystemPricing(): SystemPricing {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_PRICING };
  }
  return resolvePricing(readDeviceKey);
}

/** True when this device has at least one price saved. A sign-in only pulls the
 *  prices back from the cloud when the device has none of its own. */
export function hasSavedPricing(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  return Object.values(PRICING_STORAGE_KEYS).some((key) => readDeviceKey(key) !== null);
}

/**
 * A missing field means "leave this price alone". So does zero: an empty input box
 * reads as 0, and every screen in the app already treats 0 as "no price set", so
 * writing it would wipe a real price and let the defaults show through.
 */
export function mergePricing(current: SystemPricing, updates: Partial<SystemPricing>): SystemPricing {
  const pick = (value: number | undefined | null, fallback: number) => {
    if (value === undefined || value === null) return fallback;
    const numeric = Number(value);
    return Number.isFinite(numeric) && numeric > 0 ? numeric : fallback;
  };
  return {
    fuelPricePerLiter: pick(updates.fuelPricePerLiter, current.fuelPricePerLiter),
    smokePricePerLiter: pick(updates.smokePricePerLiter, current.smokePricePerLiter),
    oilPriceLargeCan: pick(updates.oilPriceLargeCan, current.oilPriceLargeCan),
    oilPriceSmallCan: pick(updates.oilPriceSmallCan, current.oilPriceSmallCan),
  };
}

function writePricing(pricing: SystemPricing): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    localStorage.setItem(PRICING_STORAGE_KEYS.FUEL_PRICE, String(pricing.fuelPricePerLiter));
    localStorage.setItem(PRICING_STORAGE_KEYS.SMOKE_PER_LITER, String(pricing.smokePricePerLiter));
    localStorage.setItem(PRICING_STORAGE_KEYS.OIL_CAN_PRICE, String(pricing.oilPriceLargeCan));
    localStorage.setItem(PRICING_STORAGE_KEYS.OIL_SMALL_PRICE, String(pricing.oilPriceSmallCan));
    localStorage.setItem(PRICING_STORAGE_KEYS.OIL_SMALL_CAN_PRICE, String(pricing.oilPriceSmallCan));
  } catch (err) {
    console.warn('Could not save the prices on this device:', err);
  }
}

function announcePricing(pricing: SystemPricing): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('marsilia-prices-updated', { detail: pricing }));
  window.dispatchEvent(new CustomEvent('marsilia-fuel-station-changed'));
  window.dispatchEvent(new CustomEvent('marsilia_data_changed'));
}

/**
 * Saves updated system fuel and oil prices to localStorage and syncs with fuel station settings.
 * Dispatches events so all active views update in real time.
 */
export async function saveSystemPricing(updates: Partial<SystemPricing>): Promise<SystemPricing> {
  const next = mergePricing(getSystemPricing(), updates);

  writePricing(next);

  // Sync to database fuel station settings
  try {
    await saveFuelStationSettings({
      fuel_price_per_liter: next.fuelPricePerLiter,
      smoke_price_per_liter: next.smokePricePerLiter,
      oil_price_per_jerrican: next.oilPriceLargeCan,
      oil_price_small_jerrican: next.oilPriceSmallCan,
    });
  } catch (err) {
    console.warn('Error syncing fuel station settings with unified pricing:', err);
  }

  announcePricing(next);

  return next;
}

/**
 * After a sign-in on a device that has no prices of its own, take them back from the
 * cloud row, so a fresh browser shows the numbers he set instead of the defaults.
 * A device that already has prices is never touched.
 */
export async function loadSystemPricingFromCloud(): Promise<SystemPricing> {
  const local = getSystemPricing();
  if (hasSavedPricing()) return local;

  try {
    const remote = await getFuelStationSettings();
    const adopt = (value: number | undefined, fallback: number) => {
      const numeric = Number(value);
      return Number.isFinite(numeric) && numeric > 0 ? numeric : fallback;
    };
    const remotePricing: SystemPricing = {
      fuelPricePerLiter: adopt(remote.fuel_price_per_liter, local.fuelPricePerLiter),
      smokePricePerLiter: adopt(remote.smoke_price_per_liter, local.smokePricePerLiter),
      oilPriceLargeCan: adopt(remote.oil_price_per_jerrican, local.oilPriceLargeCan),
      oilPriceSmallCan: adopt(remote.oil_price_small_jerrican, local.oilPriceSmallCan),
    };
    const adoptedSomething =
      remotePricing.fuelPricePerLiter !== local.fuelPricePerLiter ||
      remotePricing.smokePricePerLiter !== local.smokePricePerLiter ||
      remotePricing.oilPriceLargeCan !== local.oilPriceLargeCan ||
      remotePricing.oilPriceSmallCan !== local.oilPriceSmallCan;
    if (!adoptedSomething) return local;

    writePricing(remotePricing);
    announcePricing(remotePricing);
    return remotePricing;
  } catch {
    return local;
  }
}
