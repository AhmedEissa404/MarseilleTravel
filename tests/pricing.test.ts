import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PRICING,
  PRICING_STORAGE_KEYS,
  mergePricing,
  resolvePricing,
} from '../src/services/systemPricing';

const device = (entries: Record<string, string>) => (key: string) => entries[key] ?? null;

test('a device with nothing saved shows the factory prices', () => {
  assert.deepEqual(resolvePricing(device({})), DEFAULT_PRICING);
});

test('the four prices he typed are the four prices that come back', () => {
  const pricing = resolvePricing(
    device({
      [PRICING_STORAGE_KEYS.FUEL_PRICE]: '23.75',
      [PRICING_STORAGE_KEYS.SMOKE_PER_LITER]: '0.35',
      [PRICING_STORAGE_KEYS.OIL_CAN_PRICE]: '1800',
      [PRICING_STORAGE_KEYS.OIL_SMALL_PRICE]: '1200',
    })
  );

  assert.deepEqual(pricing, {
    fuelPricePerLiter: 23.75,
    smokePricePerLiter: 0.35,
    oilPriceLargeCan: 1800,
    oilPriceSmallCan: 1200,
  });
});

test('an empty field never turns a saved price into zero', () => {
  const pricing = resolvePricing(
    device({
      [PRICING_STORAGE_KEYS.FUEL_PRICE]: '',
      [PRICING_STORAGE_KEYS.OIL_CAN_PRICE]: '   ',
    })
  );

  assert.equal(pricing.fuelPricePerLiter, DEFAULT_PRICING.fuelPricePerLiter);
  assert.equal(pricing.oilPriceLargeCan, DEFAULT_PRICING.oilPriceLargeCan);
});

test('a price saved under the old small-can name is still read', () => {
  const pricing = resolvePricing(device({ [PRICING_STORAGE_KEYS.LEGACY_OIL_SMALL_PRICE]: '900' }));
  assert.equal(pricing.oilPriceSmallCan, 900);
});

test('the small can prefers the name the app writes now', () => {
  const pricing = resolvePricing(
    device({
      [PRICING_STORAGE_KEYS.OIL_SMALL_PRICE]: '1100',
      [PRICING_STORAGE_KEYS.LEGACY_OIL_SMALL_PRICE]: '900',
    })
  );
  assert.equal(pricing.oilPriceSmallCan, 1100);
});

test('saving one price leaves the other three exactly as they were', () => {
  const current = {
    fuelPricePerLiter: 22,
    smokePricePerLiter: 0.3,
    oilPriceLargeCan: 1700,
    oilPriceSmallCan: 1150,
  };

  assert.deepEqual(mergePricing(current, { oilPriceLargeCan: 2000 }), {
    ...current,
    oilPriceLargeCan: 2000,
  });
});

test('a blank or unreadable new value keeps the saved price instead of zeroing it', () => {
  const current = {
    fuelPricePerLiter: 22,
    smokePricePerLiter: 0.3,
    oilPriceLargeCan: 1700,
    oilPriceSmallCan: 1150,
  };

  // An empty input box reaches this function as Number(''), which is 0.
  assert.deepEqual(mergePricing(current, { fuelPricePerLiter: Number('') }), current);
  assert.deepEqual(mergePricing(current, { fuelPricePerLiter: NaN }), current);
  assert.deepEqual(mergePricing(current, {}), current);
  assert.deepEqual(mergePricing(current, { oilPriceLargeCan: 0 }), current);
});

test('an empty box never wipes a price on the way in', () => {
  const saved = resolvePricing(device({ [PRICING_STORAGE_KEYS.OIL_CAN_PRICE]: '1800' }));
  assert.equal(saved.oilPriceLargeCan, 1800);
  assert.equal(mergePricing(saved, { oilPriceLargeCan: Number('') }).oilPriceLargeCan, 1800);
});


import { parsePriceDraft, priceDraftCommit } from '../src/utils/priceDraft';
import { shouldAdoptRemoteFuelSettings } from '../src/utils/fuelSettingsSync';

test('after sign-out purge, cloud prices are adopted even with empty opening date', () => {
  // Clear-data kept fuel_station_settings, sign-out purged device prices.
  // The cloud row may have no opening-balance date; it must still win over
  // factory defaults, or diesel/oil prices look changed after sign-in.
  assert.equal(
    shouldAdoptRemoteFuelSettings({
      hasLocalSettings: false,
      localOpeningBalanceDate: '',
      remoteOpeningBalanceDate: '',
    }),
    true
  );
});

test('a device with its own saved prices is not overwritten by the cloud row', () => {
  assert.equal(
    shouldAdoptRemoteFuelSettings({
      hasLocalSettings: true,
      localOpeningBalanceDate: '2026-12-01',
      remoteOpeningBalanceDate: '2026-11-01',
    }),
    false
  );
  assert.equal(
    shouldAdoptRemoteFuelSettings({
      hasLocalSettings: true,
      localOpeningBalanceDate: '',
      remoteOpeningBalanceDate: '2026-11-01',
    }),
    true
  );
});

test('typing a price is a draft: partial text commits nothing', () => {
  // Intermediate states while he types must never reach the save path.
  assert.equal(parsePriceDraft(''), null);
  assert.equal(parsePriceDraft('   '), null);
  assert.equal(parsePriceDraft('0'), null);
  assert.equal(parsePriceDraft('abc'), null);
  assert.equal(priceDraftCommit('', 1500), null);
  assert.equal(priceDraftCommit('1500', 1500), null, 'unchanged price is not re-saved');
});

test('a finished price draft commits exactly once with the typed value', () => {
  assert.equal(priceDraftCommit('1800', 1500), 1800);
  assert.equal(priceDraftCommit('18.', 1500), 18);
  assert.equal(priceDraftCommit('23.75', 20.5), 23.75);
  assert.equal(priceDraftCommit('٢٣٫٧٥', 20.5), 23.75, 'Arabic digits and decimal mark');
  assert.equal(priceDraftCommit('1,200', 1000), 1200);
  assert.equal(priceDraftCommit('23,75', 20.5), 23.75);
});
