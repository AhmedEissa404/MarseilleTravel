import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHishamStatementNumbers,
  buildHishamStatementOptions,
  moneyText,
} from '../src/services/hishamStatement';
import type { StudentSubscription } from '../src/types';
import type { StatementExpenseDay } from '../src/services/statementData';

/**
 * The numbers here are the ones on the statement he already sends, so the test
 * checks the app against his own paper, not against a number I invented.
 */
function subscription(name: string, date: string, amount: number): StudentSubscription {
  return { id: `${name}-${date}`, student_name: name, date, amount };
}

const SUBSCRIPTIONS: StudentSubscription[] = [
  subscription('احمد وحيد رشاد', '2026-12-03', 2000),
  subscription('محمد وحيد رشاد', '2026-12-03', 2000),
  subscription('عبدالرحمن السيد فوزي', '2026-12-03', 2500),
  subscription('سمر عادل عبدالرحمن', '2026-12-05', 4200),
  subscription('شروق إسلام عبدالكريم', '2026-12-06', 1000),
  subscription('عمر ابراهيم بدوي', '2026-12-06', 8000),
  subscription('احمد محمد فاروق', '2026-12-07', 2500),
  subscription('ريم محمد فاروق', '2026-12-07', 2500),
  subscription('كريم السيد علي', '2026-12-08', 2700),
];

const EXPENSES: StatementExpenseDay[] = [
  { date: '2026-12-05', dayName: 'السبت', amount: 1800, rowsCount: 3 },
  { date: '2026-12-06', dayName: 'الأحد', amount: 10600, rowsCount: 5 },
  { date: '2026-12-07', dayName: 'الاثنين', amount: 8700, rowsCount: 4 },
];

test('the statement reproduces the numbers on his own PDF', () => {
  const numbers = buildHishamStatementNumbers({
    startDate: '2026-12-03',
    endDate: '2026-12-08',
    subscriptions: SUBSCRIPTIONS,
    expenseDays: EXPENSES,
  });

  assert.equal(numbers.subscriptionsTotal, 27400, 'إجمالي الاشتراكات');
  assert.equal(numbers.expensesTotal, 21100, 'إجمالي المصاريف');
  assert.equal(numbers.remainingWithHisham, 6300, 'الباقي مع هشام');
  assert.equal(numbers.subscriptionLines.length, 9);
  assert.equal(numbers.expenseLines.length, 3);
});

test('dates are written the way the statement writes them, and lines keep their order', () => {
  const numbers = buildHishamStatementNumbers({
    startDate: '2026-12-03',
    endDate: '2026-12-08',
    subscriptions: SUBSCRIPTIONS,
    expenseDays: EXPENSES,
  });

  assert.equal(numbers.subscriptionLines[0].date, '03/12/2026');
  assert.equal(numbers.expenseLines[0].date, '05/12/2026');
  assert.equal(numbers.subscriptionLines[0].index, 1);
  assert.equal(numbers.subscriptionLines[8].index, 9);
  assert.deepEqual(
    numbers.expenseLines.map((line) => line.dayName),
    ['السبت', 'الأحد', 'الاثنين']
  );
});

test('subscriptions outside the period stay out, and a shorter period totals less', () => {
  const numbers = buildHishamStatementNumbers({
    startDate: '2026-12-06',
    endDate: '2026-12-06',
    subscriptions: SUBSCRIPTIONS,
    expenseDays: [],
  });

  assert.equal(numbers.subscriptionLines.length, 2, 'only the two on 6 December');
  assert.equal(numbers.subscriptionsTotal, 9000);
  assert.equal(numbers.expensesTotal, 0);
  assert.equal(numbers.remainingWithHisham, 9000, 'with no expenses, everything is still with him');
});

test('amounts print with thousands separators and the currency his statement uses', () => {
  assert.equal(moneyText(27400), '27,400 ج.م');
  assert.equal(moneyText(6300), '6,300 ج.م');
  assert.equal(moneyText(0), '0 ج.م');
});

test('the printed document has his title, his three sections and his footer', () => {
  const options = buildHishamStatementOptions({
    startDate: '2026-12-03',
    endDate: '2026-12-08',
    subscriptions: SUBSCRIPTIONS,
    expenseDays: EXPENSES,
  });

  assert.equal(options.title, 'كشف حساب هشام (03/12/2026 - 08/12/2026)');
  assert.equal(options.tables.length, 3);
  assert.deepEqual(
    options.tables.map((table) => table.title),
    ['الاشتراكات', 'المصاريف', 'الملخص']
  );
  const summary = options.tables[2].rows as { label: string; value: string }[];
  assert.deepEqual(
    summary.map((row) => row.label),
    ['الاشتراكات', 'المصاريف', 'الباقي مع هشام']
  );
  assert.equal(summary[2].value, '6,300 ج.م');
  assert.equal(options.hideMetaBar, true, 'no period/meta bar above the tables');
  assert.ok(
    options.customCss?.includes('.signatures-section'),
    'the prepared-by and management signatures are hidden, as they are absent from his own page'
  );
});
