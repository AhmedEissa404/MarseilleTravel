import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDashboardAlerts,
  isPendingDriverExpense,
  overdueSubscriptionBalances,
  pendingDriverExpenses,
  recentHighCostMaintenance,
  unsettledOperationsThisWeek,
} from '../src/utils/dashboardAlerts';

// Friday 11 December 2026: the settlement week is Sat 5 – Thu 10 December.
const REFERENCE = new Date('2026-12-11T12:00:00');

test('pending means undecided and unpaid; decided or paid rows are closed', () => {
  assert.equal(isPendingDriverExpense({ status: 'pending' }), true);
  assert.equal(isPendingDriverExpense({ status: 'unpaid' }), true);
  assert.equal(isPendingDriverExpense({}), true);
  assert.equal(isPendingDriverExpense({ status: null, is_paid: false }), true);
  assert.equal(isPendingDriverExpense({ status: 'approved' }), false);
  assert.equal(isPendingDriverExpense({ status: 'rejected' }), false);
  assert.equal(isPendingDriverExpense({ status: 'paid' }), false);
  assert.equal(isPendingDriverExpense({ status: 'pending', is_paid: true }), false);
});

test('pending expenses carry a count and a total', () => {
  const result = pendingDriverExpenses([
    { amount: 100, status: 'pending' },
    { amount: 250.5 },
    { amount: 999, status: 'approved' },
    { amount: 999, status: 'rejected' },
    { amount: 999, is_paid: true },
  ]);
  assert.deepEqual(result, { count: 2, total: 350.5 });
});

test('unsettled operations are this Sat–Thu week, real and not settled', () => {
  const result = unsettledOperationsThisWeek(
    [
      // In week, real, unsettled.
      { date: '2026-12-05', operation_amount: 1000, description: 'جامعة' },
      { date: '2026-12-10', operation_amount: 500, driver_amount: 200, description: 'رحلة' },
      // In week but settled.
      { date: '2026-12-07', operation_amount: 700, is_settled: true, description: 'جامعة' },
      // Friday after the week, and the Saturday before it.
      { date: '2026-12-11', operation_amount: 700, description: 'رحلة جمعة' },
      { date: '2026-12-04', operation_amount: 700, description: 'جامعة' },
      // In week but not a real operation (no money moved / placeholder).
      { date: '2026-12-08', operation_amount: 0, driver_amount: 0, toll_amount: 0, description: '-' },
    ],
    REFERENCE
  );
  assert.equal(result.startDate, '2026-12-05');
  assert.equal(result.endDate, '2026-12-10');
  assert.equal(result.count, 2);
  assert.equal(result.total, 1500);
});

test('high-cost maintenance is the last 30 days at or above the threshold', () => {
  const result = recentHighCostMaintenance(
    [
      { date: '2026-12-11', amount: 10000 }, // today, exactly at threshold
      { date: '2026-11-12', amount: 20000 }, // 30th day back, still inside
      { date: '2026-11-11', amount: 50000 }, // one day too old
      { date: '2026-12-12', amount: 50000 }, // future-dated
      { date: '2026-12-01', amount: 9999 }, // below threshold
      { date: '2026-12-01', amount: 15000.25 },
    ],
    REFERENCE
  );
  assert.deepEqual(result, { count: 3, total: 45000.25 });
});

test('subscription balances are owner-only, however much is owed', () => {
  const subscriptions = [
    { amount: 1000, paid_amount: 400 },
    { amount: 500, paid_amount: 500 },
    { amount: 800, paid_amount: 900 },
    { remaining_amount: 125.5 },
  ];
  assert.equal(overdueSubscriptionBalances(subscriptions, false), null);
  assert.deepEqual(overdueSubscriptionBalances(subscriptions, true), {
    count: 2,
    total: 725.5,
  });
});

test('buildDashboardAlerts omits zeroes and gates subscriptions by owner', () => {
  const input = {
    expenses: [{ amount: 100, status: 'pending' }],
    operations: [],
    maintenance: [{ date: '2026-12-01', amount: 10 }],
    subscriptions: [{ amount: 1000, paid_amount: 0 }],
    referenceDate: REFERENCE,
  };

  const adminAlerts = buildDashboardAlerts({ ...input, isOwner: false });
  assert.deepEqual(
    adminAlerts.map((a) => a.id),
    ['pending_expenses']
  );
  assert.equal(adminAlerts[0].section, 'driver_expenses');

  const ownerAlerts = buildDashboardAlerts({ ...input, isOwner: true });
  assert.deepEqual(
    ownerAlerts.map((a) => a.id),
    ['pending_expenses', 'subscription_balances']
  );
  assert.equal(ownerAlerts[1].section, 'student_dispatch');
});

test('a quiet day produces no alerts at all', () => {
  assert.deepEqual(
    buildDashboardAlerts({
      expenses: [{ amount: 100, status: 'paid', is_paid: true }],
      operations: [
        { date: '2026-12-07', operation_amount: 1000, is_settled: true, description: 'جامعة' },
      ],
      maintenance: [],
      subscriptions: [{ amount: 100, paid_amount: 100 }],
      isOwner: true,
      referenceDate: REFERENCE,
    }),
    []
  );
});
