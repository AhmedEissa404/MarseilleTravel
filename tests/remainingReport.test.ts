import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRemainingReport } from '../src/services/studentDispatchService';
import type { StudentRegistration } from '../src/types/studentDispatch';

function row(over: Partial<StudentRegistration>): StudentRegistration {
  return {
    id: over.id ?? 'r1',
    timestamp: '2026-12-06',
    date: '2026-12-06',
    studentName: 'طالب',
    phone: '01000000000',
    university: 'جامعة',
    station: 'أجا',
    lineId: 'line-mit-ghamr',
    timeSlot: '06:30 ص',
    price: 2000,
    paid: 0,
    collectedBy: 'هشام',
    ...over,
  } as StudentRegistration;
}

test('only what is still owed, up to the chosen day', () => {
  const report = buildRemainingReport(
    [
      row({ id: 'a', studentName: 'أحمد', price: 2000, paid: 500 }),
      row({ id: 'b', studentName: 'سمر', price: 4200, paid: 4200 }),
      row({ id: 'c', studentName: 'عمر', price: 8000, paid: 0, date: '2026-12-20' }),
    ],
    '2026-12-10'
  );

  assert.deepEqual(report.rows.map((item) => item.name), ['أحمد']);
  assert.equal(report.totals.count, 1);
  assert.equal(report.totals.remaining, 1500);
});

test('a fully paid subscription and an overpaid one are not باقي', () => {
  const report = buildRemainingReport(
    [
      row({ id: 'a', studentName: 'أحمد', price: 2000, paid: 2000 }),
      row({ id: 'b', studentName: 'سمر', price: 2000, paid: 2500 }),
    ],
    '2026-12-10'
  );
  assert.deepEqual(report.rows, []);
  assert.equal(report.totals.remaining, 0);
});

test('the collector filter narrows the list, but every collector is still listed', () => {
  const report = buildRemainingReport(
    [
      row({ id: 'a', studentName: 'أحمد', price: 2000, paid: 0, collectedBy: 'هشام' }),
      row({ id: 'b', studentName: 'سمر', price: 4000, paid: 1000, collectedBy: 'محمود' }),
      row({ id: 'c', studentName: 'عمر', price: 1000, paid: 0, collectedBy: '' }),
    ],
    '2026-12-10',
    'محمود'
  );

  assert.deepEqual(report.rows.map((item) => item.name), ['سمر']);
  assert.equal(report.totals.remaining, 3000);
  assert.deepEqual(
    report.collectors.map((item) => [item.name, item.count, item.remaining]),
    [
      ['محمود', 1, 3000],
      ['هشام', 1, 2000],
      ['غير محدد', 1, 1000],
    ]
  );
});

test('the rows are the largest debt first, and the totals equal the rows', () => {
  const report = buildRemainingReport(
    [
      row({ id: 'a', studentName: 'أحمد', price: 2000, paid: 500 }),
      row({ id: 'b', studentName: 'سمر', price: 8000, paid: 1000 }),
      row({ id: 'c', studentName: 'عمر', price: 1000, paid: 400 }),
    ],
    '2026-12-10'
  );

  assert.deepEqual(report.rows.map((item) => item.remaining), [7000, 1500, 600]);
  assert.equal(
    report.totals.remaining,
    report.rows.reduce((sum, item) => sum + item.remaining, 0)
  );
  assert.equal(report.totals.price, 11000);
  assert.equal(report.totals.paid, 1900);
});

test('later payments in another collector sheet reduce the same student balance', () => {
  const report = buildRemainingReport(
    [
      row({ id: 'a', studentName: 'طالب تجريبي', price: 8000, paid: 6000 }),
      row({ id: 'b', studentName: 'طالب تجريبي', price: 0, paid: 1500 }),
    ],
    '2026-12-10'
  );
  assert.equal(report.rows.length, 1);
  assert.equal(report.rows[0].remaining, 500);
  assert.equal(report.rows[0].paid, 7500);
});

test('4000/3000 plus a later 0/1000 is settled: no remaining anywhere', () => {
  const report = buildRemainingReport(
    [
      row({ id: 'a', studentName: 'طالب تجريبي', price: 4000, paid: 3000, collectedBy: 'هشام' }),
      row({ id: 'b', studentName: 'طالب تجريبي', price: 0, paid: 1000, collectedBy: 'بسنت' }),
    ],
    '2026-12-10'
  );
  assert.deepEqual(report.rows, []);
  assert.equal(report.totals.remaining, 0);
  assert.deepEqual(report.collectors, []);
});
