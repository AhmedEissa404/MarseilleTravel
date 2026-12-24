import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { convertDynamicToExternalWeeklyData } from '../src/services/dynamicExternalWeeklyService';
import { buildConsolidatedMonthlyReportHtml, formatExternalWeekPeriod } from '../src/utils/printExternalWeekly';

// Ahmed, 2026-12-21: meetings print as entered, each meeting its own row, with
// totals row only for the final total column (Ahmed, later 2026-12-21).
test('meetings sharing a name stay separate rows as entered, not a day total', () => {
  const data = convertDynamicToExternalWeeklyData({
    owners: [],
    expenses: [
      { id: 'm1', description: 'مقابلة', dailyAmounts: { sat: 100 }, totalAmount: 100, isMeeting: true },
      { id: 'm2', description: 'مقابلة', dailyAmounts: { sat: 200, sun: 50 }, totalAmount: 250, isMeeting: true },
      { id: 'm3', description: 'مقابلة', dailyAmounts: {}, totalAmount: 0, isMeeting: true },
      { id: 'e1', description: 'كارتة', dailyAmounts: { sat: 30 }, totalAmount: 30, isMeeting: false },
    ],
    // Synced discrete lists carry the same meetings; they must not merge rows.
    meetingsList: [
      { id: 'a', dayName: 'السبت', date: '', description: 'مقابلة', amount: 100 },
      { id: 'b', dayName: 'السبت', date: '', description: 'مقابلة', amount: 200 },
      { id: 'c', dayName: 'الأحد', date: '', description: 'مقابلة', amount: 50 },
    ],
    expensesList: [
      { id: 'd', dayName: 'السبت', date: '', description: 'كارتة', amount: 30 },
    ],
  } as any);

  const meetings = data.expenseRows.filter((r) => r.isMeeting);
  assert.equal(meetings.length, 2);
  assert.deepEqual(meetings.map((r) => r.dailyAmounts.sat), [100, 200]);
  assert.deepEqual(meetings.map((r) => r.totalAmount), [100, 250]);
  assert.equal(data.stats.totalMeetingsOnly, 350);
  assert.equal(data.expenseRows.filter((r) => !r.isMeeting).length, 1);
});

test('meetings totals row only for the final total column in weekly and monthly print', () => {
  const source = readFileSync(new URL('../src/utils/printExternalWeekly.ts', import.meta.url), 'utf8');
  assert.match(source, /colSpan: 2 \+ days\.length, content: 'إجمالي المقابلات'/);
  assert.match(source, /colSpan: 2 \+ weeksList\.length, content: 'إجمالي المقابلات'/);

  const weeksList = [{ id: 'w1', period: 'أسبوع ١' }];
  const html = buildConsolidatedMonthlyReportHtml({
    periodTitle: 'ديسمبر 2026', weeksCount: 1, weeksList,
    contractors: [],
    expenses: [
      { description: 'مقابلة', isMeeting: true, totalAmount: 300, weeklyAmounts: { w1: 300 } },
    ],
    stats: { totalExternalCars: 0, totalExternalAmount: 0, totalMarsiliaCars: 0, totalMarsiliaAmount: 0,
      totalExpenses: 300, totalExpensesOnly: 0, totalMeetingsOnly: 300 },
  } as any);
  assert.match(html, /المقابلات المجمعة للفترة/);
  assert.match(html, /إجمالي المقابلات/);
  assert.match(html, /colspan="3"[\s\S]*?إجمالي المقابلات/);
});

test('weekly print top box puts السيارات الخارجية/المصاريف/المقابلات three side by side', () => {
  const source = readFileSync(new URL('../src/utils/printExternalWeekly.ts', import.meta.url), 'utf8');
  const weekly = source.slice(
    source.indexOf('printExternalMasterReport'),
    source.indexOf('printMarsiliaMatrixReport')
  );
  // Six meta items at 30% each wrap as two rows of three, so the second row is
  // السيارات الخارجية, المصاريف, المقابلات together (Ahmed, 2026-12-21).
  assert.match(weekly, /\.meta-bar-item \{[^}]*flex: 1 1 30% !important;/s);
  const labels = [...weekly.matchAll(/\{ label: '([^']+)', value:/g)].map((m) => m[1]);
  assert.deepEqual(labels.slice(0, 4), ['تشغيل مارسيليا', 'السيارات الخارجية', 'المصاريف', 'المقابلات']);
});

test('top period reads الأسبوع من .. إلى ..', () => {
  assert.equal(
    formatExternalWeekPeriod('من 31/10/2026 إلى 5/11/2026'),
    'الأسبوع من 31/10/2026 إلى 5/11/2026'
  );
  assert.equal(
    formatExternalWeekPeriod('الميعاد: الأسبوع: من 31/10/2026 الي 5/11/2026'),
    'الأسبوع من 31/10/2026 إلى 5/11/2026'
  );
  assert.equal(
    formatExternalWeekPeriod('', [
      { dayName: 'السبت', dateLabel: '31/10' },
      { dayName: 'الخميس', dateLabel: '5/11' },
    ]),
    'الأسبوع من السبت ٣١/١٠ إلى الخميس ٥/١١'
  );
});
