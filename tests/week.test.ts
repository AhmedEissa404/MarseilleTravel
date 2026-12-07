import test from 'node:test';
import assert from 'node:assert/strict';
import { getDefaultSettlementWeek } from '../src/utils/arabic';

test('the week runs Saturday to Thursday', () => {
  // Saturday 5 December 2026 starts the week; Thursday 10 December closes it.
  const week = getDefaultSettlementWeek(new Date('2026-12-07T12:00:00'));
  assert.equal(week.startDate, '2026-12-05');
  assert.equal(week.endDate, '2026-12-10');
});

test('Friday belongs to the week that just closed', () => {
  const week = getDefaultSettlementWeek(new Date('2026-12-11T12:00:00'));
  assert.equal(week.startDate, '2026-12-05');
  assert.equal(week.endDate, '2026-12-10');
});

test('a Saturday opens a new week', () => {
  const week = getDefaultSettlementWeek(new Date('2026-12-12T12:00:00'));
  assert.equal(week.startDate, '2026-12-12');
  assert.equal(week.endDate, '2026-12-17');
});
