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
