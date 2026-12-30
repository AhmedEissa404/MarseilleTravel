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
    source_channel: '',
    ...partial,
  };
}

test('term scope: legacy rows with no term never show in the second term', () => {
  const rows = [
    { id: 'a', term_id: DEFAULT_TERM_ID },
    { id: 'b', term_id: null },
    { id: 'c', term_id: 'term-1-2026-2027' },
  ];
  assert.deepEqual(termScope(rows, DEFAULT_TERM_ID).map((r) => r.id), ['a']);
});

test('dashboard math mirrors the workbook definitions', () => {
  const dashboard = buildUniversityDashboard({
    subscriptions: [
      sub({ student_name: 'طالب أول', phone: '01000000001', paid_amount: 8000, later_paid_amount: 1000, id_card_delivered: true }),
      sub({ student_name: 'طالب ثانٍ', phone: '01000000002', university: 'حورس', subscription_type: 'سكن', amount: 5000, paid_amount: 3000, source_channel: '' }),
      sub({ student_name: 'طالب ثالث', phone: '01000000003', amount: 6000, paid_amount: 6000, source_channel: '', registration_status: 'سحب اشتراك' }),
      // Same student, second registration: student count stays unique.
      sub({ student_name: 'طالب أول', phone: '01000000001', amount: 1000, paid_amount: 1000, source_channel: '' }),
    ],
    withdrawals: [{
      id: 'w1', term_id: DEFAULT_TERM_ID, student_name: 'طالب تجريبي', university: 'الدلتا',
      paid_amount: 6000, refunded_amount: 5000, source_channel: '',
    }],
    expenses: [
      { id: 'e1', term_id: DEFAULT_TERM_ID, category: 'مصاريف الشركة', amount: 2000 },
      { id: 'e2', term_id: DEFAULT_TERM_ID, category: 'عربيات ثابتة', amount: 3000 },
      // A withdrawal recorded as an expense category must not double-count.
      { id: 'e3', term_id: DEFAULT_TERM_ID, category: 'سحب الاشتراك', amount: 5000 },
    ],
    externalDebts: [{ amount: 7000 }, { amount: 1000, is_settled: true }],
    formRegistrations: [{}, {}],
    chequeWithdrawals: [{ amount: 3000 }, { amount: 500 }],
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
  assert.equal(dashboard.totals.chequeWithdrawn, 3500);
  assert.equal(dashboard.totals.postBalance, 14500, 'post balance = paid - cheques, expenses not deducted');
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
      ['كارنيهات', 1500, '', 'مصروف خارجي', 2500],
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
  assert.equal(parsed.subscriptions[0].source_channel, '');
  assert.equal(parsed.subscriptions[0].payment_method, 'بريد');
  assert.equal(parsed.subscriptions[0].collected_by, '');
  assert.equal(parsed.subscriptions[0].paid_amount, 7000);
  assert.equal(parsed.subscriptions[0].later_paid_amount, 1000);
  assert.equal(parsed.subscriptions[0].phone, '01000000009');
  assert.equal(parsed.subscriptions[0].id_card_delivered, true);
  assert.equal(parsed.withdrawals[0].refunded_amount, 5000);
  assert.equal(parsed.expenses.length, 2);
  assert.equal(parsed.expenses.reduce((s, e) => s + e.amount, 0), 4000);
  assert.equal(parsed.externalDebts[0].amount, 4000);
  assert.equal(parsed.formRegistrations[0].receipt_url, 'https://example.com/receipt');
  assert.equal(parsed.formRegistrations[0].photo_url, 'https://example.com/photo');
  assert.equal(parsed.formRegistrations[0].id_photo_url, 'https://example.com/id');
  assert.equal(parsed.subscriptions[0].time_slot, '', 'ledger subscriptions carry no ride time');

  const again = dedupeImport(parsed.subscriptions, parsed.subscriptions);
  assert.equal(again.fresh.length, 0);
  assert.equal(again.duplicates, 1);
});

test('per-student totals agree: table and dashboard', async () => {
  const { summarizeLedgerTotals, subscriptionToRegistration, DEFAULT_DISPATCH_SETTINGS } =
    await import('../src/services/studentDispatchService.ts');
  const subs = [
    sub({ id: 'a', student_name: 'طالب تجريبي', amount: 4000, paid_amount: 3000, collected_by: '', source_channel: '' }),
    sub({ id: 'b', student_name: 'طالب تجريبي', amount: 0, paid_amount: 1000, collected_by: '', source_channel: '' }),
    sub({ id: 'c', student_name: 'طالب آخر', amount: 5000, paid_amount: 2000, collected_by: '', source_channel: '' }),
  ];
  const dashboard = buildUniversityDashboard({ subscriptions: subs, withdrawals: [], expenses: [] });
  const registrations = subs.map((row) => subscriptionToRegistration(row, DEFAULT_DISPATCH_SETTINGS));
  const totals = summarizeLedgerTotals(registrations);

  // Settled student: effective price = paid (4000), remaining 0 everywhere.
  assert.equal(dashboard.totals.price, 9000);
  assert.equal(dashboard.totals.remaining, 3000);
  assert.equal(dashboard.totals.owingStudents, 1);
  assert.deepEqual(totals, { price: 9000, paid: 6000, remaining: 3000, owing: 1 });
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

test('no fixed expense categories: items are added by Ahmed himself', () => {
  assert.deepEqual([...EXPENSE_CATEGORIES], []);
  const rows = separatedExpenseRows([
    { id: '1', category: 'بند أسبوعي', description: 'x', amount: 100 },
    { id: '2', category: 'بند يومي', description: 'y', amount: 30 },
  ] as never);
  const dash = buildUniversityDashboard({ subscriptions: [], withdrawals: [], expenses: rows as never });
  const byName = Object.fromEntries(dash.expensesByCategory.map((e) => [e.name, e.amount]));
  assert.equal(byName['بند أسبوعي'], 100);
  assert.equal(byName['بند يومي'], 30);
});

import { expenseWeekRange } from '../src/services/universitySubscriptions.ts';

test('expense week runs Saturday to Thursday', () => {
  // 2026-12-19 is a Saturday
  assert.deepEqual(expenseWeekRange(new Date(2026, 11, 19)), { start: '2026-12-19', end: '2026-12-24' });
  assert.deepEqual(expenseWeekRange(new Date(2026, 11, 23), -1), { start: '2026-12-12', end: '2026-12-17' });
});
