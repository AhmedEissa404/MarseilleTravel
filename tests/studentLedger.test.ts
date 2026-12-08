import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findHeaderRowIndex,
  parseMoney,
  parseSheetDate,
  parseStudentRows,
  registrationToSubscription,
  subscriptionRemaining,
  subscriptionStatus,
  subscriptionToRegistration,
  summarizeByCollector,
  DEFAULT_DISPATCH_SETTINGS,
} from '../src/services/studentDispatchService';
import { stripComputedSubscriptionFields } from '../src/services/database';

/** His collector sheet: two count lines, the header on row 4, then the rows. */
const HIS_SHEET: any[][] = [
  ['كشف تحصيل - بريد الدلتا', '', '', '', '', '', '', '', '', '', '', ''],
  ['عليهم باقي: 54', '', 'خالصين: 73', '', 'إجمالي المتبقي: 131,700', '', '', '', '', '', ''],
  [],
  [
    'م',
    'التاريخ',
    'اسم الطالب',
    'رقم الطالب',
    'الجامعة',
    'نوع الاشتراك',
    'البلد',
    'سعر الاشتراك',
    'طريقة الدفع',
    'المستلم',
    'المبلغ المدفوع',
    'الباقي',
    'ID',
  ],
  [1, '2026-12-03', 'أحمد محمد علي', '12345', 'الدلتا', 'جامعي', 'ميت غمر', 4000, 'فودافون كاش', 'هشام', 2500, 1500, 'card-1'],
  [2, '2026-12-03', 'سارة إبراهيم', '12346', 'حورس', 'سكن', 'أجا', '3,500', 'نقدي', 'بسنت', 3500, 0, 'card-2'],
];

test('the header is found on row 4 of his sheet, not assumed to be the first line', () => {
  assert.equal(findHeaderRowIndex(HIS_SHEET), 3);

  const parsed = parseStudentRows(HIS_SHEET, DEFAULT_DISPATCH_SETTINGS);
  assert.equal(parsed.headerRowIndex, 3);
  assert.equal(parsed.totalRawRows, 2);
  assert.equal(parsed.registrations.length, 2);
});

test('the money columns of his sheet land in the right fields', () => {
  const parsed = parseStudentRows(HIS_SHEET, DEFAULT_DISPATCH_SETTINGS);
  const ahmed = parsed.registrations.find((row) => row.studentName.includes('أحمد'));
  assert.ok(ahmed, 'the first student was read');

  assert.equal(ahmed.studentNumber, '12345');
  assert.equal(ahmed.university, 'الدلتا');
  assert.equal(ahmed.subscriptionType, 'جامعي');
  assert.equal(ahmed.station, 'ميت غمر');
  assert.equal(ahmed.price, 4000);
  assert.equal(ahmed.paid, 2500);
  assert.equal(ahmed.remaining, 1500);
  assert.equal(ahmed.paymentMethod, 'فودافون كاش');
  assert.equal(ahmed.collectedBy, 'هشام');
  assert.equal(ahmed.date, '2026-12-03');
});

test('a form export with the header on row 1 still reads', () => {
  const parsed = parseStudentRows(
    [
      ['الطابع الزمني', 'اسم الطالب', 'رقم الموبايل', 'الجامعة', 'مكان الركوب', 'الميعاد'],
      ['2026-12-04 08:11', 'منى سعيد', '01001234567', 'جامعة الدلتا', 'بنها', '07:15 ص'],
    ],
    DEFAULT_DISPATCH_SETTINGS
  );

  assert.equal(parsed.headerRowIndex, 0);
  assert.equal(parsed.registrations.length, 1);
  assert.equal(parsed.registrations[0].studentName, 'منى سعيد');
  assert.equal(parsed.registrations[0].phone, '01001234567');
  assert.equal(parsed.registrations[0].timeSlot, '07:15 ص');
});

test('the remainder is price minus paid, and it never comes from the sheet', () => {
  assert.equal(subscriptionRemaining(4000, 2500), 1500);
  assert.equal(subscriptionRemaining(4000, 4000), 0);
  assert.equal(subscriptionRemaining(4000, 4500), -500, 'an overpayment shows as a negative balance');
  assert.equal(subscriptionRemaining('4000', '0.25'), 3999.75);

  // The sheet's own الباقي column is ignored: the number is computed, so a wrong
  // cell in the sheet cannot disagree with the price and the paid amount.
  const parsed = parseStudentRows(HIS_SHEET, DEFAULT_DISPATCH_SETTINGS);
  const sara = parsed.registrations.find((row) => row.studentName.includes('سارة'));
  assert.ok(sara);
  assert.equal(sara.price, 3500, '"3,500" reads as a number');
  assert.equal(sara.remaining, 0);
});

test('money and dates survive the shapes a sheet actually has', () => {
  assert.equal(parseMoney(4000), 4000);
  assert.equal(parseMoney('4,000.50'), 4000.5);
  assert.equal(parseMoney('٤٠٠٠'), 4000);
  assert.equal(parseMoney('4000 ج.م'), 4000);
  assert.equal(parseMoney(''), 0);
  assert.equal(parseMoney('مش رقم'), 0);

  assert.equal(parseSheetDate('2026-12-03'), '2026-12-03');
  assert.equal(parseSheetDate('3/12/2026'), '2026-12-03', 'day first, the way his sheets are written');
  assert.equal(parseSheetDate(new Date(2026, 11, 5)), '2026-12-05');
  assert.equal(parseSheetDate(''), '');
});

test('a ledger row and a dispatch row round-trip without losing the money', () => {
  const registration = subscriptionToRegistration(
    {
      id: 'row-1',
      student_name: 'أحمد محمد علي',
      student_number: '12345',
      phone: '01000000000',
      university: 'الدلتا',
      subscription_type: 'جامعي',
      town: 'ميت غمر',
      time_slot: '06:30 ص',
      amount: 4000,
      paid_amount: 2500,
      remaining_amount: 1500,
      payment_method: 'فودافون كاش',
      collected_by: 'هشام',
      id_card_delivered: true,
      date: '2026-12-03',
    },
    DEFAULT_DISPATCH_SETTINGS
  );

  assert.equal(registration.remaining, 1500);
  assert.equal(registration.lineId, 'line-mit-ghamr', 'ميت غمر is on the Mit Ghamr line');
  assert.equal(registration.station, 'ميت غمر');

  const back = registrationToSubscription(registration);
  assert.equal(back.amount, 4000);
  assert.equal(back.paid_amount, 2500);
  assert.equal(back.collected_by, 'هشام');
  assert.equal(back.id_card_delivered, true);
  assert.equal(back.date, '2026-12-03');
});

test('the write payload never carries the computed remainder', () => {
  const payload = stripComputedSubscriptionFields({
    student_name: 'أحمد',
    amount: 4000,
    paid_amount: 2500,
    remaining_amount: 1500,
    date: '2026-12-03',
    created_at: '2026-12-03T10:00:00.000Z',
  });

  assert.equal(payload.remaining_amount, undefined, 'the database computes this column');
  assert.equal(payload.created_at, undefined, 'the database stamps this one');
  assert.equal(payload.amount, 4000);
  assert.equal(payload.paid_amount, 2500);
});

test('the status follows the money, and says it in his words', () => {
  assert.equal(subscriptionStatus(4000, 4000), 'paid');
  assert.equal(subscriptionStatus(4000, 2500), 'partial');
  assert.equal(subscriptionStatus(4000, 0), 'unpaid');
  assert.equal(subscriptionStatus(4000, 4500), 'over');
  assert.equal(subscriptionStatus(4000, undefined), 'unpaid');
  assert.equal(subscriptionStatus(0, 0), 'paid', 'a free place is settled, not owing');
});

test('the collector lines add up to the same money as the rows', () => {
  const rows = [
    { id: '1', timestamp: '', studentName: 'أ', phone: '', university: '', station: '', lineId: 'line-mit-ghamr', timeSlot: '06:30 ص', price: 4000, paid: 2500, collectedBy: 'هشام' },
    { id: '2', timestamp: '', studentName: 'ب', phone: '', university: '', station: '', lineId: 'line-mit-ghamr', timeSlot: '06:30 ص', price: 3500, paid: 3500, collectedBy: 'هشام' },
    { id: '3', timestamp: '', studentName: 'ج', phone: '', university: '', station: '', lineId: 'line-mit-ghamr', timeSlot: '06:30 ص', price: 3000, paid: 0, collectedBy: 'بسنت' },
    { id: '4', timestamp: '', studentName: 'د', phone: '', university: '', station: '', lineId: 'line-mit-ghamr', timeSlot: '06:30 ص', price: 2000, paid: 1000 },
  ];

  const lines = summarizeByCollector(rows as any);
  const hisham = lines.find((line) => line.name === 'هشام');
  const bassant = lines.find((line) => line.name === 'بسنت');
  const unknown = lines.find((line) => line.name === 'غير محدد');

  assert.ok(hisham && bassant && unknown);
  assert.equal(hisham.count, 2);
  assert.equal(hisham.price, 7500);
  assert.equal(hisham.paid, 6000);
  assert.equal(hisham.remaining, 1500);
  assert.equal(bassant.paid, 0);
  assert.equal(unknown.count, 1, 'a row with nobody named still gets a line');

  // The lines are the same money as the rows, to the pound.
  assert.equal(
    lines.reduce((sum, line) => sum + line.price, 0),
    rows.reduce((sum, row) => sum + (row.price || 0), 0)
  );
  assert.equal(
    lines.reduce((sum, line) => sum + line.paid, 0),
    rows.reduce((sum, row) => sum + (row.paid || 0), 0)
  );
});
