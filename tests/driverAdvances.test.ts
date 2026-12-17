import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  advancesDeductedInWeek,
  isAdvanceOutstanding,
  outstandingAdvancesTotal,
  sumAdvances,
} from '../src/utils/driverAdvances';
import type { DriverPayment } from '../src/types';

const pay = (partial: Partial<DriverPayment>): DriverPayment => ({
  id: 'p1',
  date: '2026-12-05',
  driver_id: 'd1',
  amount: 350,
  ...partial,
});

test('advance from an earlier week carries over and is deducted', () => {
  const rows = [pay({})];
  const deducted = advancesDeductedInWeek(rows, 'd1', '2026-12-17');
  assert.equal(deducted.length, 1);
  assert.equal(sumAdvances(deducted), 350);
});

test('repaid advance is not deducted again', () => {
  const rows = [pay({ is_repaid: true })];
  assert.equal(advancesDeductedInWeek(rows, 'd1', '2026-12-17').length, 0);
  assert.equal(outstandingAdvancesTotal(rows, 'd1'), 0);
});

test('advance settled in a week still shows when re-viewing that week only', () => {
  const rows = [pay({ is_repaid: true, deducted_settlement_id: 'settle_d1_a_b' })];
  assert.equal(
    advancesDeductedInWeek(rows, 'd1', '2026-12-17', 'settle_d1_a_b').length,
    1
  );
  assert.equal(advancesDeductedInWeek(rows, 'd1', '2026-12-24').length, 0);
  assert.equal(
    advancesDeductedInWeek(rows, 'd1', '2026-12-24', 'settle_d1_c_d').length,
    0
  );
});

test('future advance and other driver advance are excluded', () => {
  const rows = [
    pay({ id: 'a', date: '2026-12-20' }),
    pay({ id: 'b', driver_id: 'd2' }),
    pay({ id: 'c', date: '2026-12-10', amount: 210 }),
  ];
  const deducted = advancesDeductedInWeek(rows, 'd1', '2026-12-17');
  assert.deepEqual(deducted.map((p) => p.id), ['c']);
});

test('legacy row without flag counts as not repaid', () => {
  assert.equal(isAdvanceOutstanding(pay({})), true);
  assert.equal(outstandingAdvancesTotal([pay({}), pay({ id: 'x', amount: 50, is_repaid: true })], 'd1'), 350);
});
