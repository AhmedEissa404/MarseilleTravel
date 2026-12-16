import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isDriverExpenseDue,
  isDriverExpenseRejected,
  isDriverExpenseSettled,
  sumDueDriverExpenses,
} from '../src/utils/driverExpenseStatus';
import {
  computeFuelStationBalance,
  fuelOilTotals,
  manualOilEntryCost,
  operationFuelOil,
  parseOilQuantity,
  type FuelOilPricing,
} from '../src/utils/fuelOilCalc';
import { isCreditWalletTx, walletTotals, walletTxDirection } from '../src/services/walletLedger';

// --- 9. Driver expense status ------------------------------------------------

test('paid and approved expenses are settled, never due again', () => {
  for (const e of [
    { status: 'paid' },
    { status: 'approved' },
    { status: 'pending', is_paid: true },
    { status: 'unpaid', is_paid: true },
    { is_paid: true },
    { status: ' Paid ' },
    { status: 'APPROVED' },
  ]) {
    assert.equal(isDriverExpenseSettled(e), true, JSON.stringify(e));
    assert.equal(isDriverExpenseDue(e), false, JSON.stringify(e));
  }
});

test('pending, unpaid and legacy rows without a status are due', () => {
  for (const e of [
    { status: 'pending' },
    { status: 'unpaid' },
    { status: null, is_paid: false },
    { status: '' },
    {},
  ]) {
    assert.equal(isDriverExpenseDue(e), true, JSON.stringify(e));
    assert.equal(isDriverExpenseSettled(e), false, JSON.stringify(e));
  }
});

test('a rejected expense counts nowhere, even with a stale is_paid flag', () => {
  const e = { status: 'rejected', is_paid: true };
  assert.equal(isDriverExpenseRejected(e), true);
  assert.equal(isDriverExpenseDue(e), false);
  assert.equal(isDriverExpenseSettled(e), false);
});

test('weekly settlement due total excludes paid, approved and rejected', () => {
  const expenses = [
    { amount: 100, status: 'pending' },
    { amount: 50, status: 'unpaid' },
    { amount: 999, status: 'paid' },
    { amount: 999, status: 'approved' },
    { amount: 999, status: 'rejected' },
    { amount: 999, is_paid: true },
  ];
  assert.equal(sumDueDriverExpenses(expenses), 150);
});

// --- 14. Wallet direction ----------------------------------------------------

test('every legacy credit label reads as money in', () => {
  for (const type of [
    'in',
    ' IN ',
    'إضافة',
    'اضافة',
    'استلام',
    'إستلام',
    'إيداع',
    'ايداع',
    'قبض',
  ]) {
    assert.equal(walletTxDirection({ type }), 'in', type);
    assert.equal(isCreditWalletTx({ type }), true, type);
  }
});

test('debit and unknown labels read as money out', () => {
  for (const type of ['out', 'سحب', 'خصم', 'تحويل', '', null, undefined]) {
    assert.equal(walletTxDirection({ type }), 'out', String(type));
  }
});

test('editing a legacy credit row preserves its direction', () => {
  // The edit form seeds its in/out toggle from walletTxDirection and saves
  // that label back, so the saved row must still be a credit.
  for (const type of ['استلام', 'إيداع', 'قبض', 'اضافة']) {
    const savedType = walletTxDirection({ type });
    assert.equal(isCreditWalletTx({ type: savedType }), true, type);
  }
});

test('reports wallet totals include legacy credit types', () => {
  const totals = walletTotals([
    { type: 'استلام', amount: 1000, service_fee: 10 },
    { type: 'قبض', amount: 500 },
    { type: 'اضافة', amount: 200 },
    { type: 'خصم', amount: 300, service_fee: 5 },
    { type: 'out', amount: 100 },
  ]);
  assert.equal(totals.totalIn, 1690);
  assert.equal(totals.totalOut, 405);
  assert.equal(totals.totalFees, 15);
});

// --- 15. Oil quantity + diesel/smoke/oil calculation -------------------------

test('oil quantity: decimal comma and Arabic digits', () => {
  assert.equal(parseOilQuantity('1,5'), 1.5);
  assert.equal(parseOilQuantity('١٫٥'), 1.5);
  assert.equal(parseOilQuantity('۱٫۵'), 1.5);
  assert.equal(parseOilQuantity('١،٥'), 1.5);
  assert.equal(parseOilQuantity('2 جركن'), 2);
  assert.equal(parseOilQuantity('1 جركن صغير'), 1);
  assert.equal(parseOilQuantity(2.5), 2.5);
  assert.equal(parseOilQuantity(''), 0);
  assert.equal(parseOilQuantity(null), 0);
  assert.equal(parseOilQuantity(undefined), 0);
  assert.equal(parseOilQuantity('-'), 0);
  assert.equal(parseOilQuantity('abc'), 0);
  assert.equal(parseOilQuantity(-1), 0);
});

const pricing: FuelOilPricing = {
  fuelPricePerLiter: 20,
  smokePricePerLiter: 0.5,
  oilPriceLargeCan: 1500,
  oilPriceSmallCan: 1000,
};

test('recorded operation prices win; missing prices fall back', () => {
  const recorded = operationFuelOil(
    { fuel_liters: 100, fuel_price_per_liter: 18, fuel_smoke_per_liter: 0.25 },
    pricing
  );
  assert.equal(recorded.fuelCost, 1800);
  assert.equal(recorded.smokeCost, 25);
  assert.equal(recorded.fuelWithSmokeCost, 1825);

  const missing = operationFuelOil(
    { fuel_liters: 100, fuel_price_per_liter: null, fuel_smoke_per_liter: null },
    pricing
  );
  assert.equal(missing.fuelCost, 2000);
  assert.equal(missing.smokeCost, 50);
});

test('an explicit zero smoke price means no smoke charge, not the fallback', () => {
  const calc = operationFuelOil(
    { fuel_liters: 100, fuel_price_per_liter: 20, fuel_smoke_per_liter: 0 },
    pricing
  );
  assert.equal(calc.smokePrice, 0);
  assert.equal(calc.smokeCost, 0);
  // A recorded base price of 0 means "not recorded" and falls back.
  const zeroBase = operationFuelOil({ fuel_liters: 10, fuel_price_per_liter: 0 }, pricing);
  assert.equal(zeroBase.baseFuelPrice, 20);
});

test('vehicle-tab and summary totals are the same calculation', () => {
  const ops = [
    { fuel_liters: 100, fuel_price_per_liter: 18, fuel_smoke_per_liter: 0.25, oil_liters: '1,5' },
    { fuel_liters: 50, oil_liters: '١ جركن صغير' },
    { fuel_liters: null, oil_liters: null },
    { fuel_liters: 10, fuel_smoke_per_liter: 0 },
  ];
  const totals = fuelOilTotals(ops, pricing);
  // Vehicle tab: fuelCost + smokeCost; summary: fuelWithSmokeCost. Same money.
  assert.equal(totals.fuelCost + totals.smokeCost, totals.fuelWithSmokeCost);
  assert.equal(totals.fuelLiters, 160);
  assert.equal(totals.fuelCost, 1800 + 1000 + 200);
  assert.equal(totals.smokeCost, 25 + 25 + 0);
  assert.equal(totals.oilCans, 2.5);
  assert.equal(totals.oilCost, 1.5 * 1500 + 1000);
  assert.equal(totals.totalCost, totals.fuelWithSmokeCost + totals.oilCost);
});

test('manual oil entry cost: recorded total, else cans × unit price', () => {
  assert.equal(
    manualOilEntryCost({ jerricans_count: 2, price_per_jerrican: 1500, total_price: 2900 }, pricing),
    2900
  );
  assert.equal(
    manualOilEntryCost({ jerricans_count: 2, price_per_jerrican: 1500, total_price: 0 }, pricing),
    3000
  );
  assert.equal(
    manualOilEntryCost({ jerricans_count: '1,5', oil_size: 'small', total_price: null }, pricing),
    1500
  );
});

// --- 13. Fuel-station balance scope/period -----------------------------------

const consumption = [
  // Before the opening-balance date: settled account, excluded both sides.
  { date: '2026-11-20', solarAmount: 9999, oilAmount: 9999 },
  { date: '2026-12-01', solarLiters: 100, solarAmount: 2050, smokeAmount: 50, oilJerricans: 1, oilAmount: 1500 },
  { date: '2027-01-05', solarLiters: 50, solarAmount: 1025, smokeAmount: 25, oilJerricans: 0, oilAmount: 0 },
];
const payments = [
  { date: '2026-11-25', amount: 8888 },
  { date: '2026-12-10', amount: 3000 },
  { date: '2027-01-10', amount: 500 },
];

test('station balance without a period filter', () => {
  const b = computeFuelStationBalance({
    openingBalance: 1000,
    openingBalanceDate: '2026-12-01',
    consumption,
    payments,
  });
  assert.equal(b.carriedOpening, 1000);
  assert.equal(b.periodConsumption, 2050 + 1500 + 1025);
  assert.equal(b.periodPayments, 3500);
  assert.equal(b.remainingDue, 1000 + 4575 - 3500);
});

test('current-month filter carries earlier movement into the opening', () => {
  const january = computeFuelStationBalance({
    openingBalance: 1000,
    openingBalanceDate: '2026-12-01',
    startDate: '2027-01-01',
    endDate: '2027-01-31',
    consumption,
    payments,
  });
  // Opening at 1 Jan = 1000 + December consumption − December payment.
  assert.equal(january.carriedOpening, 1000 + 3550 - 3000);
  assert.equal(january.periodConsumption, 1025);
  assert.equal(january.periodPayments, 500);
  assert.equal(january.periodPaymentCount, 1);
  // And it lands on the same remaining due as the unfiltered account.
  assert.equal(january.remainingDue, 1000 + 4575 - 3500);
});

test('a period ending mid-account stops at its end date on both sides', () => {
  const december = computeFuelStationBalance({
    openingBalance: 1000,
    openingBalanceDate: '2026-12-01',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    consumption,
    payments,
  });
  assert.equal(december.carriedOpening, 1000);
  assert.equal(december.remainingDue, 1000 + 3550 - 3000);
});
