import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { monthDateRange, toLocalMonthString } from '../src/utils/dates.ts';

test('monthDateRange covers the whole month, leap years included', () => {
  assert.deepEqual(monthDateRange('2026-12'), { startDate: '2026-12-01', endDate: '2026-12-31' });
  assert.deepEqual(monthDateRange('2028-02'), { startDate: '2028-02-01', endDate: '2028-02-29' });
  assert.deepEqual(monthDateRange('2026-02'), { startDate: '2026-02-01', endDate: '2026-02-28' });
  assert.equal(monthDateRange(''), null);
  assert.equal(monthDateRange('2026-13'), null);
  assert.equal(monthDateRange('2026-12-01'), null);
});

test('toLocalMonthString is the local YYYY-MM', () => {
  assert.equal(toLocalMonthString(new Date(2026, 11, 16)), '2026-12');
  assert.equal(toLocalMonthString(new Date(2027, 0, 1)), '2027-01');
});

test('تشغيل مارسيليا defaults to the current month with a month picker and no search', () => {
  const source = readFileSync(new URL('../src/components/UniversitiesView.tsx', import.meta.url), 'utf8');
  assert.match(source, /useState\(currentMonth\)/);
  assert.match(source, /type="month"/);
  assert.match(source, /applyMonth\(currentMonth\)/);
  assert.doesNotMatch(source, /آخر 30 يوم|last_30_days|searchTerm|الأسبوع الحالي|الشهر الحالي|activeDatePreset|applyCurrentWeek/);
});
