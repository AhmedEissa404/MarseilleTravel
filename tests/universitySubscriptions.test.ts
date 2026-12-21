import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUniversityDashboard,
  dedupeImport,
  parseUniversityWorkbook,
  termScope,
  DEFAULT_TERM_ID,
} from '../src/services/universitySubscriptions.ts';
import type { StudentSubscription } from '../src/types.ts';

function sub(partial: Partial<StudentSubscription>): StudentSubscription {
  return {
    id: Math.random().toString(36).slice(2),
    term_id: DEFAULT_TERM_ID,
    student_name: 'طالب تجريبي',
    phone: '01000000000',
    university: 'الدلتا',
    subscription_type: 'جامعي',
    amount: 8000,
    paid_amount: 8000,
    date: '2026-09-01',
    source_channel: 'بريد الدلتا',
    ...partial,
  };
}

test('term scope keeps old terms untouched and treats legacy rows as term one', () => {
  const rows = [
    { id: 'a', term_id: DEFAULT_TERM_ID },
    { id: 'b', term_id: null },
    { id: 'c', term_id: 'term-2' },
  ];
  assert.deepEqual(termScope(rows, DEFAULT_TERM_ID).map((r) => r.id), ['a', 'b']);
  assert.deepEqual(termScope(rows, 'term-2').map((r) => r.id), ['c']);
});

test('dashboard math mirrors the workbook definitions', () => {
  const dashboard = buildUniversityDashboard({
    subscriptions: [
      sub({ student_name: 'طالب أول', phone: '01000000001', paid_amount: 8000, later_paid_amount: 1000, id_card_delivered: true }),
      sub({ student_name: 'طالب ثانٍ', phone: '01000000002', university: 'حورس', subscription_type: 'سكن', amount: 5000, paid_amount: 3000, source_channel: 'هشام' }),
      sub({ student_name: 'طالب ثالث', phone: '01000000003', amount: 6000, paid_amount: 6000, source_channel: 'هشام | نقدي', registration_status: 'سحب اشتراك' }),
      // Same student, second registration: student count stays unique.
      sub({ student_name: 'طالب أول', phone: '01000000001', amount: 1000, paid_amount: 1000, source_channel: 'انستا ايمن' }),
    ],
    withdrawals: [{
      id: 'w1', term_id: DEFAULT_TERM_ID, student_name: 'طالب تجريبي', university: 'الدلتا',
      paid_amount: 6000, refunded_amount: 5000, source_channel: 'هشام | نقدي',
    }],
    expenses: [
      { id: 'e1', term_id: DEFAULT_TERM_ID, category: 'مصاريف الشركة', amount: 2000 },
      { id: 'e2', term_id: DEFAULT_TERM_ID, category: 'عربيات ثابتة', amount: 3000 },
      // A withdrawal recorded as an expense category must not double-count.
      { id: 'e3', term_id: DEFAULT_TERM_ID, category: 'سحب الاشتراك', amount: 5000 },
    ],
    externalDebts: [{ amount: 7000 }, { amount: 1000, is_settled: true }],
    formRegistrations: [{}, {}],
  });

  assert.equal(dashboard.totals.paid, 18000);
  assert.equal(dashboard.totals.expenses, 5000);
  assert.equal(dashboard.totals.refunded, 5000);
  assert.equal(dashboard.totals.net, 8000);
  assert.equal(dashboard.totals.remaining, 2000);
  assert.equal(dashboard.totals.students, 2);
  assert.equal(dashboard.totals.owingStudents, 1);
  assert.equal(dashboard.totals.idCardsDelivered, 1);
  assert.equal(dashboard.totals.externalDebts, 7000);
  assert.equal(dashboard.byChannelGroup.find((r) => r.name === 'بداية استلام احمد')?.withdrawn, 5000);
  assert.equal(dashboard.byUniversity.find((r) => r.name === 'حورس')?.remaining, 2000);
  assert.equal(dashboard.expensesByCategory.find((r) => r.name === 'سحب الاشتراك')?.amount, 5000);
});

test('workbook import maps ledger, withdrawals, expenses, debts and form sheets', () => {
  const header = ['م', 'التاريخ', 'اسم الطالب', 'رقم الطالب', 'الجامعة', 'نوع الاشتراك', 'البلد',
    'سعر الاشتراك', 'طريقة الدفع', 'المستلم', 'المبلغ المدفوع', '(مخفي)', 'الباقي', 'ID',
    'سحب اشتراك', 'المبلغ المسترد', 'الباقي بعد سحب الاشتراك', 'حالة التسجيل', 'ملاحظات', 'تنبيه'];
  const ledgerRow = [1, '2026-09-01', 'طالب صناعي', '01000000009', 'جامعة الدلتا', 'جامعي', 'بلد تجريبية',
    8000, 'نقدي', 'هشام', 6000, 1000, '', '✓', '', '', '', '', '', ''];
  const parsed = parseUniversityWorkbook({
    'بريد الدلتا': [[], [], [], header, ledgerRow],
    'سحب الاشتراك': [
      [], [], [],
      ['م', 'التاريخ', 'اسم الطالب', 'الجامعة', 'المبلغ المدفوع', 'المبلغ المسترد', 'المتبقي معانا', 'ملاحظات', 'المصدر / الشيت'],
      [1, '2026-10-01', 'طالب صناعي آخر', 'حورس', 6000, 5000, 1000, '', 'هشام'],
    ],
    'المصاريف': [
      [], [], [], [],
      ['المصاريف', 'المبلغ'],
      ['كارنيهات', 1500, '', 'مصروف خارجي', 2500, '', 'أسبوع تجريبي', 'قبض مارسيليا', 9000],
    ],
    'ديون خارجية': [
      [], [], [],
      ['م', 'الديون', 'المبلغ', 'التاريخ', 'ملاحظات'],
      [1, 'دين تجريبي', 4000, '2026-09-15', ''],
    ],
    'اشتراكات الفورم': [
      [], [], [],
      ['طابع زمني', 'نوع الاشتراك', 'اسم الطالب رباعي', 'البلد', 'رقم الهاتف', 'الجامعة', 'تاريخ دفع ايصال البريد', 'صورة ايصال الدفع', 'الصورة الشخصية', 'صورة بطاقة الهوية'],
      ['2026-08-06 10:00:00', 'جامعي', 'طالب فورم صناعي', 'بلد', '01000000008', 'الدلتا', '2026-08-05', 'https://example.com/receipt', 'https://example.com/photo', 'https://example.com/id'],
    ],
  }, DEFAULT_TERM_ID);

  assert.equal(parsed.subscriptions.length, 1);
  assert.equal(parsed.subscriptions[0].source_channel, 'بريد الدلتا');
  assert.equal(parsed.subscriptions[0].paid_amount, 7000);
  assert.equal(parsed.subscriptions[0].later_paid_amount, 1000);
  assert.equal(parsed.subscriptions[0].phone, '01000000009');
  assert.equal(parsed.subscriptions[0].id_card_delivered, true);
  assert.equal(parsed.withdrawals[0].refunded_amount, 5000);
  assert.equal(parsed.expenses.length, 3);
  assert.equal(parsed.expenses.reduce((s, e) => s + e.amount, 0), 13000);
  assert.equal(parsed.externalDebts[0].amount, 4000);
  assert.equal(parsed.formRegistrations[0].receipt_url, 'https://example.com/receipt');
  assert.equal(parsed.formRegistrations[0].photo_url, 'https://example.com/photo');
  assert.equal(parsed.formRegistrations[0].id_photo_url, 'https://example.com/id');
  assert.equal(parsed.subscriptions[0].time_slot, '', 'ledger subscriptions carry no ride time');

  const again = dedupeImport(parsed.subscriptions, parsed.subscriptions);
  assert.equal(again.fresh.length, 0);
  assert.equal(again.duplicates, 1);
});

test('per-student totals agree: table, dashboard and collector summary', async () => {
  const { summarizeLedgerTotals, summarizeByCollector, subscriptionToRegistration, DEFAULT_DISPATCH_SETTINGS } =
    await import('../src/services/studentDispatchService.ts');
  const subs = [
    sub({ id: 'a', student_name: 'طالب تجريبي', amount: 4000, paid_amount: 3000, collected_by: 'هشام', source_channel: 'هشام' }),
    sub({ id: 'b', student_name: 'طالب تجريبي', amount: 0, paid_amount: 1000, collected_by: 'بسنت', source_channel: 'بسنت' }),
    sub({ id: 'c', student_name: 'طالب آخر', amount: 5000, paid_amount: 2000, collected_by: 'هشام', source_channel: 'هشام' }),
  ];
  const dashboard = buildUniversityDashboard({ subscriptions: subs, withdrawals: [], expenses: [] });
  const registrations = subs.map((row) => subscriptionToRegistration(row, DEFAULT_DISPATCH_SETTINGS));
  const totals = summarizeLedgerTotals(registrations);
  const collectors = summarizeByCollector(registrations);

  // Settled student: effective price = paid (4000), remaining 0 everywhere.
  assert.equal(dashboard.totals.price, 9000);
  assert.equal(dashboard.totals.remaining, 3000);
  assert.equal(dashboard.totals.owingStudents, 1);
  assert.deepEqual(totals, { price: 9000, paid: 6000, remaining: 3000, owing: 1 });
  assert.equal(collectors.reduce((sum, row) => sum + row.price, 0), totals.price);
  assert.equal(collectors.reduce((sum, row) => sum + row.paid, 0), totals.paid);
  assert.equal(collectors.reduce((sum, row) => sum + row.remaining, 0), totals.remaining);
  assert.equal(collectors.find((row) => row.name === 'بسنت')?.remaining, 0);
});

test('dashboard ID counts read active cards, not the mirrored flag', () => {
  const subs = [
    // Flag says delivered, but no active card: not counted.
    sub({ id: 'a', student_name: 'طالب أول', id_card_delivered: true }),
    // Active card on the duplicate row, flag stale: counted once.
    sub({ id: 'b', student_name: 'طالب ثانٍ', id_card_delivered: false }),
    sub({ id: 'c', student_name: 'طالب ثانٍ', amount: 0, paid_amount: 0, id_card_delivered: false }),
  ];
  const withCards = buildUniversityDashboard({
    subscriptions: subs, withdrawals: [], expenses: [], activeCardSubscriptionIds: ['c'],
  });
  assert.equal(withCards.totals.idCardsDelivered, 1);
  assert.equal(withCards.totals.idCardsPending, 1);
  // Without card data the flag remains the fallback.
  const fallback = buildUniversityDashboard({ subscriptions: subs, withdrawals: [], expenses: [] });
  assert.equal(fallback.totals.idCardsDelivered, 1);
});

import { separatedExpenseRows, EXPENSE_CATEGORIES } from '../src/services/universitySubscriptions.ts';

test('Marseille and Mohamed Mamdouh are separate expense items, no split', () => {
  assert.equal((EXPENSE_CATEGORIES as readonly string[]).includes('مارسيليا'), true);
  assert.equal((EXPENSE_CATEGORIES as readonly string[]).includes('محمد ممدوح'), true);
  assert.equal((EXPENSE_CATEGORIES as readonly string[]).includes('مارسيليا | محمد ممدوح'), false);
  const rows = separatedExpenseRows([
    { id: '1', category: 'مارسيليا | محمد ممدوح', description: 'قبض مارسيليا', amount: 100 },
    { id: '2', category: 'مارسيليا | محمد ممدوح', description: 'محمد ممدوح', amount: 30 },
    { id: '3', category: 'مارسيليا | محمد ممدوح', description: 'أسبوع', amount: 4000.5, marseille_amount: 1500, mohamed_amount: 2500.5 },
    { id: '4', category: 'مصاريف الشركة', description: 'x', amount: 5 },
  ] as never);
  assert.deepEqual(rows.map((r) => [r.category, r.amount]), [
    ['مارسيليا', 100], ['محمد ممدوح', 30], ['مارسيليا', 1500], ['محمد ممدوح', 2500.5], ['مصاريف الشركة', 5],
  ]);
  // Dashboard expenses-by-item shows each one alone too.
  const dash = buildUniversityDashboard({ subscriptions: [], withdrawals: [], expenses: rows as never });
  const byName = Object.fromEntries(dash.expensesByCategory.map((e) => [e.name, e.amount]));
  assert.equal(byName['مارسيليا'], 1600);
  assert.equal(byName['محمد ممدوح'], 2530.5);
  assert.equal(byName['مارسيليا | محمد ممدوح'], undefined);
});

import { expenseWeekRange } from '../src/services/universitySubscriptions.ts';

test('expense week runs Saturday to Thursday', () => {
  // 2026-12-19 is a Saturday
  assert.deepEqual(expenseWeekRange(new Date(2026, 11, 19)), { start: '2026-12-19', end: '2026-12-24' });
  assert.deepEqual(expenseWeekRange(new Date(2026, 11, 23), -1), { start: '2026-12-12', end: '2026-12-17' });
});
