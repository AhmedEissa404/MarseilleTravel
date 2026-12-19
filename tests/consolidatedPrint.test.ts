import test from 'node:test';
import assert from 'node:assert/strict';
import { buildConsolidatedMonthlyReportHtml } from '../src/utils/printExternalWeekly';

test('monthly combined statement prints landscape A4 without browser margins', () => {
  const weeksList = Array.from({ length: 5 }, (_, i) => ({ id: `w${i + 1}`, period: `أسبوع ${i + 1}` }));
  const html = buildConsolidatedMonthlyReportHtml({
    periodTitle: 'ديسمبر 2026', weeksCount: 5, weeksList,
    contractors: [{ ownerName: 'مقاول', vehicles: ['سيارة'], ratePerDay: 1000, totalCars: 10, totalAmount: 10000,
      weeklyBreakdown: weeksList.map((w) => ({ weekId: w.id, carsCount: 2, amount: 2000 })) }],
    expenses: [
      { description: 'مصروف', isMeeting: false, totalAmount: 500, weeklyAmounts: { w1: 500 } },
      { description: 'مقابلة', isMeeting: true, totalAmount: 300, weeklyAmounts: { w1: 300 } },
    ],
    stats: { totalExternalCars: 10, totalExternalAmount: 10000, totalMarsiliaCars: 4, totalMarsiliaAmount: 4000,
      totalExpenses: 800, totalExpensesOnly: 500, totalMeetingsOnly: 300 },
  } as any);
  assert.match(html, /size: A4 landscape; margin: 0/);
  assert.match(html, /table-layout: fixed/);
  assert.match(html, /background-color: #0f2a4a/);
  assert.match(html, /تشغيل مارسيليا/);
  assert.doesNotMatch(html, /الصافي الإجمالي/);
});
