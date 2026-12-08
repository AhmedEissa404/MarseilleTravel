import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  buildComparisonRows,
  compareWeekToApp,
  parseHishamWorkbook,
} from '../src/services/sheetReconciliation';

/**
 * A synthetic week sheet in the same shape as Hisham's: money in at the top
 * (including the subscription lines), one row per day in the middle, and the
 * side expenses at the bottom. No real names or amounts from his workbook.
 */
function buildWeekWorkbook(): ArrayBuffer {
  const rows: unknown[][] = [];
  const put = (index: number, row: unknown[]) => {
    while (rows.length < index) rows.push([]);
    rows[index] = row;
  };
  put(0, ['تصفية الحساب من 5 ديسمبر الى 10 ديسمبر']);
  put(1, ['بداية الأسبوع', new Date(2026, 11, 5), 'نهاية الأسبوع (بعد 6 أيام)', new Date(2026, 11, 10)]);
  put(2, ['الفلوس الخارجة']);
  put(3, ['البند', 'المبلغ', 'المصدر', 'التوضيح']);
  put(4, ['رصيد من الأسبوع السابق', 6500, 'الباقي مع هشام من الأسبوع اللي فات']);
  put(5, ['اشتراكات اليوم الأول', 4200, 'اشتراكات موجودة مع هشام', 'اشتراك 5/12/2026']);
  put(6, ['اشتراكات اليوم الثاني', 9000, 'اشتراكات موجودة مع هشام', 'اشتراك 6/12/2026']);
  put(7, ['فلوس اليوم الثالث', 5000, 'اشتراكات موجودة مع هشام', 'اشتراك 7/12/2026']);
  put(13, ['تسديد هشام', null, 'تصفية حساب هشام']);
  put(14, ['الإجمالي', 24700]);
  put(17, ['المصاريف لكل يوم']);
  put(18, ['اليوم', 'المبلغ', 'التاريخ', 'ملاحظات', 'الباقي لـ هشام بعد اليوم']);
  put(19, ['اليوم الأول', 1800, new Date(2026, 11, 5), 'مصاريف السبت 5/12/2026']);
  put(20, ['اليوم الثاني', 10600, new Date(2026, 11, 6), 'مصاريف الأحد 6/12/2026']);
  put(21, ['اليوم الثالث', 8700, new Date(2026, 11, 7), 'مصاريف الاثنين 7/12/2026']);
  put(22, ['اليوم الرابع', null, new Date(2026, 11, 8)]);
  put(25, ['إجمالي المصاريف', 21100]);
  put(27, ['الملخص']);
  put(34, ['مصاريف جانبية']);
  put(35, ['المصاريف', 'المبلغ', 'اليوم', 'ملاحظات']);
  put(36, ['قطع غيار', 800, 'اليوم الثالث', 'اتخصمت من الاشتراكات']);
  put(46, ['إجمالي المصاريف الجانبية', 800]);

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), '5 ديسمبر الى 10 ديسمبر');
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([['لوحة التحكم | المصاريف والخزنة'], [], ['مدفوعات أيمن', '', 'الاشتراكات']]),
    'لوحة التحكم'
  );
  const out = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return out;
}

test('a week sheet is read: days, dates, the sheet total, subscriptions and side expenses', async () => {
  const parsed = await parseHishamWorkbook(buildWeekWorkbook());

  assert.equal(parsed.weeks.length, 1, 'one week sheet was found');
  assert.deepEqual(parsed.skipped, ['لوحة التحكم'], 'the dashboard sheet is not a week');

  const week = parsed.weeks[0];
  assert.equal(week.startDate, '2026-12-05');
  assert.equal(week.endDate, '2026-12-10');
  assert.equal(week.days.length, 4, 'four day rows, including the empty fourth day');
  assert.deepEqual(
    week.days.map((day) => [day.date, day.amount]),
    [
      ['2026-12-05', 1800],
      ['2026-12-06', 10600],
      ['2026-12-07', 8700],
      ['2026-12-08', 0],
    ]
  );
  assert.equal(week.declaredExpenseTotal, 21100, 'the sheet’s own total was read, not recomputed');
  assert.deepEqual(
    week.subscriptionLines.map((line) => line.amount),
    [4200, 9000],
    'only the two subscription lines; the money-in line that is not a subscription stays out'
  );
  assert.deepEqual(week.sideExpenseLines.map((line) => line.amount), [800]);
});

test('the comparison names each day that disagrees, in both directions', async () => {
  const parsed = await parseHishamWorkbook(buildWeekWorkbook());
  const week = parsed.weeks[0];

  const comparison = compareWeekToApp(week, [
    { id: 'a', date: '2026-12-05', driverName: 'سائق', description: 'جاز', amount: 1800 },
    { id: 'b', date: '2026-12-06', driverName: 'سائق', description: 'صيانة', amount: 10000 },
    { id: 'c', date: '2026-12-06', driverName: 'سائق', description: 'غسيل', amount: 600 },
    { id: 'd', date: '2026-12-07', driverName: 'سائق', description: 'زيت', amount: 8000 },
    { id: 'e', date: '2026-12-09', driverName: 'سائق', description: 'يوم مش في الشيت', amount: 500 },
  ]);

  const byDate = new Map(comparison.days.map((day) => [day.date, day]));
  assert.equal(byDate.get('2026-12-05')?.status, 'match', 'two rows that add up to the sheet match');
  assert.equal(byDate.get('2026-12-06')?.status, 'match');
  assert.equal(byDate.get('2026-12-07')?.status, 'differs');
  assert.equal(byDate.get('2026-12-07')?.difference, -700, 'app minus sheet');
  assert.equal(byDate.get('2026-12-08')?.status, 'match', 'an empty day on both sides is not a difference');
  assert.equal(byDate.get('2026-12-09')?.status, 'app-only', 'spending recorded on a day the sheet does not carry');
  assert.equal(byDate.get('2026-12-09')?.appRows.length, 1, 'the app rows behind a difference travel with it');

  assert.equal(comparison.totalSheet, 21100);
  assert.equal(comparison.totalApp, 20900);
  assert.equal(comparison.totalDifference, -200);
});

test('a file that is not one of his week sheets is refused with a sentence, not a crash', async () => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['أي كلام'], ['مفيش جداول']]), 'ورقة');
  const buffer = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  await assert.rejects(() => parseHishamWorkbook(buffer), /مفيش في الملف ورقة/);
});

test('the exported result carries every day, the totals, and the subscription note', async () => {
  const parsed = await parseHishamWorkbook(buildWeekWorkbook());
  const week = parsed.weeks[0];
  const comparison = compareWeekToApp(week, [
    { id: 'a', date: '2026-12-05', driverName: 'سائق', description: 'جاز', amount: 1800 },
    { id: 'd', date: '2026-12-07', driverName: 'سائق', description: 'زيت', amount: 8000 },
  ]);

  const rows = buildComparisonRows(week, comparison);
  const lines = rows.map((row) => row.join(' | '));

  assert.ok(lines[0].includes('مطابقة شيت هشام مع البرنامج'), 'the file says what it is');
  assert.ok(lines.some((line) => line.includes('05/12/2026') && line.includes('زي بعض')));
  assert.ok(lines.some((line) => line.includes('07/12/2026') && line.includes('مختلف') && line.includes('-700')));
  assert.ok(lines.some((line) => line.includes('الإجمالي') && line.includes('21100') && line.includes('9800') && line.includes('-11300')));
  assert.ok(
    lines.includes('سطور الاشتراكات في الشيت (مش داخلة المقارنة)'),
    'the subscription lines are labelled as outside the comparison'
  );

  // And the rows turn into a real workbook the browser can hand over.
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'المطابقة');
  const buffer = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  assert.ok(buffer.byteLength > 2000, 'the workbook was written');
});
