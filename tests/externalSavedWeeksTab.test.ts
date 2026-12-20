import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync('src/components/ExternalWeeklySettlementView.tsx', 'utf8');

test('saved weeks and monthly aggregation are their own tabs', () => {
  assert.match(src, /'saved_weeks'/);
  assert.match(src, /'monthly_list'/);
  assert.match(src, /الأسابيع المحفوظة/);
  assert.match(src, /تجميع شهر كامل/);
  assert.match(src, /handleOpenSavedWeek/);
  assert.match(src, /handlePrintSavedWeek/);
  assert.match(src, /handleOpenMonth/);
  assert.match(src, /handlePrintMonth/);
  // separate item totals, no net in the lists
  assert.match(src, /weekItemTotals/);
  assert.doesNotMatch(src, /one chip per week/);
});
