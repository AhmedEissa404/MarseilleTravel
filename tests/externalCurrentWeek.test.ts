import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { resolveDefaultExternalWeek, buildWeekDaysFromStartDate } = await import(
  '../src/services/dynamicExternalWeeklyService'
);

function weekData(startDate: string, id?: string) {
  return {
    id,
    title: 'كشف حساب سيارات الخارج الأسبوعي',
    period: '',
    startDate,
    days: buildWeekDaysFromStartDate(startDate),
    owners: [{ id: 'o1', ownerName: 'مقاول', ratePerDay: 1500, cars: [] }],
    expensesList: [],
    meetingsList: [],
    expenses: [],
  } as any;
}

function savedItem(id: string, startDate: string, savedAt: string) {
  return {
    id,
    title: '',
    period: '',
    startDate,
    savedAt,
    totalOwners: 1,
    totalCars: 0,
    totalDays: 0,
    grandTotal: 0,
    data: weekData(startDate, id),
  } as any;
}

// Tuesday 29 Dec 2026: current work week is Sat 26 to Thu 31 Dec.
const tuesday = new Date('2026-12-29T12:00:00');

test('past active week opens on the saved current Sat-Thu week', () => {
  const active = weekData('2026-12-19');
  const saved = [savedItem('week_current', '2026-12-26', '2026-12-28T10:00:00Z')];
  const resolution = resolveDefaultExternalWeek(active, saved, tuesday);
  assert.equal(resolution.kind, 'saved');
  assert.equal(resolution.kind === 'saved' && resolution.week.id, 'week_current');
  assert.equal(resolution.startDate, '2026-12-26');
});

test('past active week with no saved current week rolls over to Saturday', () => {
  const resolution = resolveDefaultExternalWeek(weekData('2026-12-19'), [], tuesday);
  assert.equal(resolution.kind, 'rollover');
  assert.equal(resolution.startDate, '2026-12-26');
});

test('current or future active week stays active', () => {
  assert.equal(resolveDefaultExternalWeek(weekData('2026-12-26'), [], tuesday).kind, 'active');
  assert.equal(resolveDefaultExternalWeek(weekData('2027-01-02'), [], tuesday).kind, 'active');
});

test('Friday still belongs to the week that ended Thursday', () => {
  const friday = new Date('2027-01-01T12:00:00');
  const resolution = resolveDefaultExternalWeek(weekData('2026-12-26'), [], friday);
  assert.equal(resolution.kind, 'active');
  assert.equal(resolution.startDate, '2026-12-26');
});

test('screen applies the default week and never overrides a manual pick', () => {
  const src = readFileSync('src/components/ExternalWeeklySettlementView.tsx', 'utf8');
  assert.match(src, /resolveDefaultExternalWeek\(getStoredDynamicExternalWeeklyData\(\), getSavedWeeksArchive\(\)\)/);
  assert.match(src, /weekTouchedRef\.current = true/);
  assert.match(src, /saveCurrentWeekToArchive\(active\)/);
});
