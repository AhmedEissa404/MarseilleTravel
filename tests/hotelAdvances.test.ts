import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateHotelAdvances,
  hotelAdvanceKey,
  type HotelAdvancePeriodInput,
} from '../src/utils/hotelAdvances.ts';

const period = (over: Partial<HotelAdvancePeriodInput>): HotelAdvancePeriodInput => ({
  id: 'p1',
  worker_name: 'سائق',
  hotel_name: 'بورتو غالب',
  start_date: '2026-01-01',
  effectiveEndDate: '2026-01-31',
  status: 'pending',
  grossTotal: 10000,
  ...over,
});
const advance = (date: string, amount: number, over = {}) => ({
  worker_name: 'سائق',
  hotel_name: 'بورتو غالب',
  date,
  amount,
  ...over,
});

test('an advance is deducted once, not from every later period', () => {
  const { byPeriodId, unallocatedByWorker } = allocateHotelAdvances(
    [
      period({ id: 'p1', status: 'paid', advances_amount: 3000 }),
      period({
        id: 'p2',
        start_date: '2026-02-01',
        effectiveEndDate: '2026-02-28',
      }),
      period({
        id: 'p3',
        start_date: '2026-03-01',
        effectiveEndDate: '2026-03-31',
      }),
    ],
    [advance('2026-01-10', 3000)]
  );
  assert.equal(byPeriodId.get('p1')?.allocated, 3000);
  assert.equal(byPeriodId.get('p2')?.allocated, 0);
  assert.equal(byPeriodId.get('p3')?.allocated, 0);
  assert.equal(byPeriodId.get('p2')?.net, 10000);
  assert.equal(unallocatedByWorker.get(hotelAdvanceKey('سائق', 'بورتو غالب')), 0);
});

test('legacy paid rows storing all historical advances cannot double-consume', () => {
  // Old payout path stored the full 3000 on both paid periods.
  const { byPeriodId } = allocateHotelAdvances(
    [
      period({ id: 'p1', status: 'paid', advances_amount: 3000 }),
      period({
        id: 'p2',
        start_date: '2026-02-01',
        effectiveEndDate: '2026-02-28',
        status: 'paid',
        advances_amount: 3000,
      }),
    ],
    [advance('2026-01-10', 3000)]
  );
  assert.equal(byPeriodId.get('p1')?.allocated, 3000);
  assert.equal(byPeriodId.get('p2')?.allocated, 0);
  assert.equal(byPeriodId.get('p2')?.net, 10000);
});

test('excess advance over a period gross carries to the next period', () => {
  const { byPeriodId, unallocatedByWorker } = allocateHotelAdvances(
    [
      period({ id: 'p1', grossTotal: 4000 }),
      period({
        id: 'p2',
        start_date: '2026-02-01',
        effectiveEndDate: '2026-02-28',
        grossTotal: 10000,
      }),
    ],
    [advance('2026-01-10', 9000)]
  );
  assert.equal(byPeriodId.get('p1')?.allocated, 4000);
  assert.equal(byPeriodId.get('p1')?.net, 0);
  assert.equal(byPeriodId.get('p2')?.allocated, 5000);
  assert.equal(byPeriodId.get('p2')?.net, 5000);
  assert.equal(unallocatedByWorker.get(hotelAdvanceKey('سائق', 'بورتو غالب')), 0);
});

test('paid in full with no deduction (checkbox/vacation legacy) carries advances forward', () => {
  const { byPeriodId } = allocateHotelAdvances(
    [
      period({ id: 'p1', status: 'paid', advances_amount: undefined }),
      period({
        id: 'p2',
        start_date: '2026-02-01',
        effectiveEndDate: '2026-02-28',
      }),
    ],
    [advance('2026-01-10', 3000)]
  );
  assert.equal(byPeriodId.get('p1')?.allocated, 0);
  assert.equal(byPeriodId.get('p1')?.net, 10000);
  assert.equal(byPeriodId.get('p2')?.allocated, 3000);
});

test('an advance dated in a later period is not deducted from an earlier one', () => {
  const { byPeriodId } = allocateHotelAdvances(
    [
      period({ id: 'p1' }),
      period({
        id: 'p2',
        start_date: '2026-02-01',
        effectiveEndDate: '2026-02-28',
      }),
    ],
    [advance('2026-02-10', 3000)]
  );
  assert.equal(byPeriodId.get('p1')?.allocated, 0);
  assert.equal(byPeriodId.get('p2')?.allocated, 3000);
});

test('earliest unpaid period consumes first; remainder stays unallocated', () => {
  const { byPeriodId, unallocatedByWorker } = allocateHotelAdvances(
    [
      period({ id: 'p2', start_date: '2026-02-01', effectiveEndDate: '2026-02-28', grossTotal: 2000 }),
      period({ id: 'p1', grossTotal: 2000 }),
    ],
    [advance('2026-01-05', 1000), advance('2026-01-20', 4000)]
  );
  assert.equal(byPeriodId.get('p1')?.allocated, 2000);
  assert.equal(byPeriodId.get('p2')?.allocated, 2000);
  assert.equal(unallocatedByWorker.get(hotelAdvanceKey('سائق', 'بورتو غالب')), 1000);
});

test('advances are pooled per worker and per hotel, not across them', () => {
  const { byPeriodId } = allocateHotelAdvances(
    [
      period({ id: 'p1' }),
      period({ id: 'p2', hotel_name: 'بورتو فينو' }),
      period({ id: 'p3', worker_name: 'سائق آخر' }),
    ],
    [advance('2026-01-10', 3000)]
  );
  assert.equal(byPeriodId.get('p1')?.allocated, 3000);
  assert.equal(byPeriodId.get('p2')?.allocated, 0);
  assert.equal(byPeriodId.get('p3')?.allocated, 0);
});

test('re-paying a paid period frees its locked consumption instead of stacking', () => {
  const periods = [
    period({ id: 'p1', status: 'paid', advances_amount: 3000 }),
    period({ id: 'p2', start_date: '2026-02-01', effectiveEndDate: '2026-02-28' }),
  ];
  const advances = [advance('2026-01-10', 3000)];
  // Pay-path override for p1: pending with its (possibly new) gross.
  const repriced = periods.map((p) =>
    p.id === 'p1' ? { ...p, status: 'pending', advances_amount: 0, grossTotal: 2000 } : p
  );
  const { byPeriodId } = allocateHotelAdvances(repriced, advances);
  assert.equal(byPeriodId.get('p1')?.allocated, 2000);
  assert.equal(byPeriodId.get('p1')?.net, 0);
  assert.equal(byPeriodId.get('p2')?.allocated, 1000);
});

test('a repaid hotel advance drops out of his account entirely', () => {
  const { byPeriodId, unallocatedByWorker } = allocateHotelAdvances(
    [period({})],
    [advance('2026-01-10', 3000, { is_repaid: true }), advance('2026-01-12', 500)]
  );
  assert.equal(byPeriodId.get('p1')?.allocated, 500);
  assert.equal(byPeriodId.get('p1')?.net, 9500);
  assert.equal(unallocatedByWorker.get(hotelAdvanceKey('سائق', 'بورتو غالب')) || 0, 0);
});
