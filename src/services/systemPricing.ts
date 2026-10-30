import { saveFuelStationSettings } from './database';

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
};

const DEFAULT_PRICING: SystemPricing = {
  fuelPricePerLiter: 20.5,
  smokePricePerLiter: 0.20,
  oilPriceLargeCan: 1500,
  oilPriceSmallCan: 1000,
};

/**
 * Reads the unified system fuel and oil prices from localStorage.
 */
export function getSystemPricing(): SystemPricing {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_PRICING };
  }

  const fuelRaw = localStorage.getItem(PRICING_STORAGE_KEYS.FUEL_PRICE);
  const smokeRaw = localStorage.getItem(PRICING_STORAGE_KEYS.SMOKE_PER_LITER);
  const oilLargeRaw = localStorage.getItem(PRICING_STORAGE_KEYS.OIL_CAN_PRICE);
  const oilSmallRaw =
    localStorage.getItem(PRICING_STORAGE_KEYS.OIL_SMALL_PRICE) ||
    localStorage.getItem(PRICING_STORAGE_KEYS.OIL_SMALL_CAN_PRICE);

  return {
    fuelPricePerLiter: fuelRaw !== null && !isNaN(Number(fuelRaw)) ? Number(fuelRaw) : DEFAULT_PRICING.fuelPricePerLiter,
    smokePricePerLiter: smokeRaw !== null && !isNaN(Number(smokeRaw)) ? Number(smokeRaw) : DEFAULT_PRICING.smokePricePerLiter,
    oilPriceLargeCan: oilLargeRaw !== null && !isNaN(Number(oilLargeRaw)) ? Number(oilLargeRaw) : DEFAULT_PRICING.oilPriceLargeCan,
    oilPriceSmallCan: oilSmallRaw !== null && !isNaN(Number(oilSmallRaw)) ? Number(oilSmallRaw) : DEFAULT_PRICING.oilPriceSmallCan,
  };
}

/**
 * Saves updated system fuel and oil prices to localStorage and syncs with fuel station settings.
 * Dispatches events so all active views update in real time.
 */
export async function saveSystemPricing(updates: Partial<SystemPricing>): Promise<SystemPricing> {
  const current = getSystemPricing();
  const next: SystemPricing = {
    fuelPricePerLiter: updates.fuelPricePerLiter !== undefined ? Number(updates.fuelPricePerLiter) || 0 : current.fuelPricePerLiter,
    smokePricePerLiter: updates.smokePricePerLiter !== undefined ? Number(updates.smokePricePerLiter) || 0 : current.smokePricePerLiter,
    oilPriceLargeCan: updates.oilPriceLargeCan !== undefined ? Number(updates.oilPriceLargeCan) || 0 : current.oilPriceLargeCan,
    oilPriceSmallCan: updates.oilPriceSmallCan !== undefined ? Number(updates.oilPriceSmallCan) || 0 : current.oilPriceSmallCan,
  };

  if (typeof window !== 'undefined' && window.localStorage) {
    localStorage.setItem(PRICING_STORAGE_KEYS.FUEL_PRICE, String(next.fuelPricePerLiter));
    localStorage.setItem(PRICING_STORAGE_KEYS.SMOKE_PER_LITER, String(next.smokePricePerLiter));
    localStorage.setItem(PRICING_STORAGE_KEYS.OIL_CAN_PRICE, String(next.oilPriceLargeCan));
    localStorage.setItem(PRICING_STORAGE_KEYS.OIL_SMALL_PRICE, String(next.oilPriceSmallCan));
    localStorage.setItem(PRICING_STORAGE_KEYS.OIL_SMALL_CAN_PRICE, String(next.oilPriceSmallCan));
  }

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

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('marsilia-prices-updated', { detail: next }));
    window.dispatchEvent(new CustomEvent('marsilia_data_changed'));
  }

  return next;
}
