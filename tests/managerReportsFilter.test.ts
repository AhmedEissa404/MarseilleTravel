import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getCurrentWeekRange, getMonthDateRange } from '../src/utils/arabic.ts';

test('manager week preset is the Saturday-Thursday settlement week', () => {
  // Saturday 2026-12-19
  assert.deepEqual(getCurrentWeekRange(new Date(2026, 11, 19)), { start: '2026-12-19', end: '2026-12-24' });
  // Friday belongs to the week that started the previous Saturday
  assert.deepEqual(getCurrentWeekRange(new Date(2026, 11, 25)), { start: '2026-12-19', end: '2026-12-24' });
});

test('manager month preset is the calendar month', () => {
  assert.deepEqual(getMonthDateRange(2026, 12), { startDate: '2026-12-01', endDate: '2026-12-31' });
});

test('manager reports has current week/month preset buttons, manual dates clear preset', () => {
  const source = readFileSync(new URL('../src/components/ManagerReportsView.tsx', import.meta.url), 'utf8');
  assert.match(source, /الأسبوع الحالي/);
  assert.match(source, /الشهر الحالي/);
  assert.match(source, /applyPreset\('week'\)/);
  assert.match(source, /applyPreset\('month'\)/);
  assert.match(source, /preset === 'week' \? 'bg-brand-900 text-white'/);
  assert.match(source, /setPreset\(null\)/);
});
