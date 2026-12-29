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
  parseSubscriptionFormRows,
  subscriptionFromFormRegistration,
  mergeDispatchRegistrations,
  migrateDispatchSettings,
  normalizeTimeSlot,
  canonicalizeDispatchRiders,
  dispatchVisibilityTarget,
  DEFAULT_DISPATCH_SETTINGS,
} from '../src/services/studentDispatchService';
import { stripComputedSubscriptionFields } from '../src/services/database';
import { buildOfficialPrintHtml } from '../src/utils/printReport';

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

test('فورم الخطوط exact shape: اختيار الخط first, then name/phone/university/station/الموعد', () => {
  const parsed = parseStudentRows(
    [
      ['الطابع الزمني', 'اختيار الخط', 'الاسم رباعي', 'رقم الموبايل', 'الجامعة', 'الموقف / مكان الركوب', 'الموعد'],
      ['2026-12-15 06:00', 'ميت غمر', 'طالب صناعي أول', '01000000001', 'جامعة الدلتا للعلوم والتكنولوجيا', 'بنها', '06:30 صباحاً'],
      ['2026-12-15 06:01', 'خط ميت العامل', 'طالب صناعي ثاني', '01000000002', 'جامعة حورس مصر', 'أجا', '07:15 صباحاً'],
    ],
    DEFAULT_DISPATCH_SETTINGS
  );

  assert.equal(parsed.headerRowIndex, 0);
  assert.equal(parsed.registrations.length, 2);
  const [first, second] = parsed.registrations;
  assert.equal(first.lineId, 'line-mit-ghamr');
  assert.equal(first.studentName, 'طالب صناعي أول');
  assert.equal(first.phone, '01000000001');
  assert.equal(first.university, 'جامعة الدلتا للعلوم والتكنولوجيا');
  assert.equal(first.station, 'بنها');
  assert.equal(first.timeSlot, '06:30 ص');
  assert.equal(second.lineId, 'line-mit-elamel', 'خط prefix tolerated');
  assert.equal(second.station, 'أجا');
  assert.equal(second.timeSlot, '07:15 ص');
});

test('اختيار الخط wins over the station on mismatch, station kept as written', () => {
  const parsed = parseStudentRows(
    [
      ['الطابع الزمني', 'اختيار الخط', 'الاسم رباعي', 'رقم الموبايل', 'الجامعة', 'الموقف / مكان الركوب', 'الموعد'],
      // Chose Mit Ghamr line but a Mit El Amel station (أجا): the choice wins.
      ['2026-12-15 06:00', 'ميت غمر', 'طالب صناعي', '01000000003', 'جامعة حورس مصر', 'أجا', '08:45 صباحاً'],
      // Invalid choice falls back to station matching.
      ['2026-12-15 06:02', 'مش عارف', 'طالب صناعي آخر', '01000000004', 'جامعة حورس مصر', 'السنبلاوين', '08:45 صباحاً'],
    ],
    DEFAULT_DISPATCH_SETTINGS
  );

  assert.equal(parsed.registrations[0].lineId, 'line-mit-ghamr');
  assert.equal(parsed.registrations[0].station, 'أجا');
  assert.equal(parsed.registrations[1].lineId, 'line-mit-elamel', 'fallback to station');
});

test('the remainder is price minus paid, and it never comes from the sheet', () => {
  assert.equal(subscriptionRemaining(4000, 2500), 1500);
  assert.equal(subscriptionRemaining(4000, 4000), 0);
  assert.equal(subscriptionRemaining(4000, 4500), 0, 'no remaining: price becomes the paid amount, never negative');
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
      photo_url: 'https://example.com/photo.jpg',
      id_photo_url: 'https://example.com/id.jpg',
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
  // A subscription has no line and no ride time, even if an old row held one.
  assert.equal(registration.lineId, '');
  assert.equal(registration.timeSlot, '');
  assert.equal(registration.photoUrl, 'https://example.com/photo.jpg');
  assert.equal(registration.idPhotoUrl, 'https://example.com/id.jpg');
  assert.equal(registration.station, 'ميت غمر');

  const back = registrationToSubscription(registration);
  assert.equal(back.amount, 4000);
  assert.equal(back.paid_amount, 2500);
  assert.equal(back.collected_by, 'هشام');
  assert.equal(back.id_card_delivered, true);
  assert.equal(back.date, '2026-12-03');
  assert.equal(back.time_slot, '', 'saving a subscription never writes a ride time');
  assert.equal(back.photo_url, 'https://example.com/photo.jpg');
  assert.equal(back.id_photo_url, 'https://example.com/id.jpg');
});

test('فورم الاشتراك is not فورم الخطوط: responses carry receipt and ID photo, no slot', () => {
  const parsed = parseSubscriptionFormRows([
    ['طابع زمني', 'نوع الاشتراك', 'اسم الطالب رباعي', 'البلد', 'رقم الهاتف', 'الجامعة',
      'تاريخ دفع ايصال البريد', 'صورة ايصال الدفع', 'الصورة الشخصية', 'صورة بطاقة الهوية / البطاقة الجامعية', 'الاقرار والتعهد'],
    ['2026-08-06 10:00:00', 'جامعي', 'طالب فورم صناعي', 'بلد تجريبية', '01000000008', 'الدلتا',
      '2026-08-05', 'https://example.com/receipt.jpg', 'https://example.com/photo.jpg', 'https://example.com/id.jpg', 'أقر'],
    ['2026-08-06 10:00:00', 'جامعي', 'طالب فورم صناعي', 'بلد تجريبية', '01000000008', 'الدلتا',
      '2026-08-05', 'https://example.com/receipt.jpg', 'https://example.com/photo.jpg', 'https://example.com/id.jpg', 'أقر'],
  ], 'term-1-2026-2027');

  assert.equal(parsed.registrations.length, 1);
  assert.equal(parsed.duplicateCount, 1);
  const form = parsed.registrations[0];
  assert.equal(form.receipt_url, 'https://example.com/receipt.jpg');
  assert.equal(form.photo_url, 'https://example.com/photo.jpg');
  assert.equal(form.id_photo_url, 'https://example.com/id.jpg');

  const subscription = subscriptionFromFormRegistration(
    { id: 'form-1', ...form } as any,
    'term-1-2026-2027'
  );
  assert.equal(subscription.student_name, 'طالب فورم صناعي');
  assert.equal(subscription.source_channel, 'فورم الاشتراك');
  assert.equal(subscription.photo_url, 'https://example.com/photo.jpg');
  assert.equal(subscription.receipt_url, 'https://example.com/receipt.jpg');
  assert.equal(subscription.id_photo_url, 'https://example.com/id.jpg');
  assert.equal(subscription.time_slot, '', 'no ride time on a subscription');
  assert.equal(subscription.amount, 0);
});

test('فورم الخطوط merge is dispatch-only and the old link migrates to it', () => {
  const rider = {
    id: 'r1', timestamp: '', studentName: 'راكب صناعي', phone: '01000000007',
    university: 'الدلتا', station: 'ميت غمر', lineId: 'line-mit-ghamr', timeSlot: '06:30 ص',
  } as any;
  const merged = mergeDispatchRegistrations([rider], [rider, { ...rider, id: 'r2', phone: '01000000006' }]);
  assert.equal(merged.added, 1);
  assert.equal(merged.duplicates, 1);
  assert.equal(merged.merged.length, 2);
  // Dispatch riders carry line/slot and no money fields are invented here.
  assert.equal(merged.merged[0].timeSlot, '06:30 ص');

  const migrated = migrateDispatchSettings({ googleSheetUrl: 'https://example.com/lines' });
  assert.equal(migrated.dispatchGoogleSheetUrl, 'https://example.com/lines');
  assert.match(migrated.subscriptionFormGoogleSheetUrl, /1Fx0bz0W6406C9sXy1YwIpT-bkzUI45LO_YV8rhrSEwg/, 'new term sheet is the default');
  const both = migrateDispatchSettings({
    googleSheetUrl: 'https://example.com/old',
    dispatchGoogleSheetUrl: 'https://example.com/lines',
    subscriptionFormGoogleSheetUrl: 'https://example.com/subscribe',
    subscriptionFormSheetVersion: 1,
  });
  assert.equal(both.dispatchGoogleSheetUrl, 'https://example.com/lines');
  assert.equal(both.subscriptionFormGoogleSheetUrl, 'https://example.com/subscribe');
});

test('every written slot shape lands on the settings slot the tabs filter by', () => {
  const slots = DEFAULT_DISPATCH_SETTINGS.timeSlots;
  for (const raw of ['06:30 صباحاً', '06:30 ص', '6:30', '٦:٣٠ ص', '6.30 AM', '06 : 30']) {
    assert.equal(normalizeTimeSlot(raw, slots), '06:30 ص', raw);
  }
  assert.equal(normalizeTimeSlot('7:15 صباحا', slots), '07:15 ص');
  assert.equal(normalizeTimeSlot('٨:٤٥', slots), '08:45 ص');
});

test('Sheets day-fraction slots land on the configured morning slots', () => {
  const slots = DEFAULT_DISPATCH_SETTINGS.timeSlots;
  assert.equal(normalizeTimeSlot(0.2708333333333333, slots), '06:30 ص');
  assert.equal(normalizeTimeSlot('0.2708333333333333', slots), '06:30 ص');
  assert.equal(normalizeTimeSlot(0.3020833333333333, slots), '07:15 ص');
  assert.equal(normalizeTimeSlot('0.3020833333333333', slots), '07:15 ص');
  assert.equal(normalizeTimeSlot(0.36458333333333326, slots), '08:45 ص');
  assert.equal(normalizeTimeSlot('0.36458333333333326', slots), '08:45 ص');
  assert.equal(normalizeTimeSlot('٠٫٣٦٤٥٨٣٣٣٣٣٣٣٣٣٣٣', slots), '08:45 ص');

  const parsed = parseStudentRows([
    ['طابع زمني', 'اختيار الخط', 'الاسم رباعي', 'رقم الموبايل', 'الجامعة', 'الموقف / مكان الركوب', 'الموعد'],
    ['2026-12-15', 'ميت غمر', 'طالب تجريبي', '01000000008', 'جامعة حورس مصر', 'ميت غمر', 0.36458333333333326],
  ], DEFAULT_DISPATCH_SETTINGS);
  assert.equal(parsed.registrations[0].timeSlot, '08:45 ص');

  // A rider already stored with the decimal slot is repaired on load/merge,
  // so choosing 08:45 manually no longer hides his name.
  const legacy = { ...parsed.registrations[0], timeSlot: '0.36458333333333326' } as any;
  assert.equal(canonicalizeDispatchRiders([legacy], DEFAULT_DISPATCH_SETTINGS)[0].timeSlot, '08:45 ص');
  const merged = mergeDispatchRegistrations([legacy], [parsed.registrations[0]]);
  assert.equal(merged.added, 0);
  assert.equal(merged.duplicates, 1);
  assert.equal(merged.merged[0].timeSlot, '08:45 ص');
  assert.deepEqual(
    dispatchVisibilityTarget([legacy], 'line-mit-ghamr', '08:45 ص', DEFAULT_DISPATCH_SETTINGS),
    { lineId: 'line-mit-ghamr', timeSlot: '08:45 ص' }
  );
});

test('a synced rider under another line/time becomes the visible target', () => {
  const rider = {
    id: 'r9', timestamp: '', studentName: 'راكب صناعي', phone: '01000000009',
    university: 'حورس', station: 'أجا', lineId: 'line-mit-elamel', timeSlot: '07:15 صباحاً',
  } as any;
  // Screen sits on ميت غمر 06:30: target jumps to the rider's line/time.
  assert.deepEqual(
    dispatchVisibilityTarget([rider], 'line-mit-ghamr', '06:30 ص', DEFAULT_DISPATCH_SETTINGS),
    { lineId: 'line-mit-elamel', timeSlot: '07:15 ص' }
  );
  // Already looking at his line/time (written long form): stay put.
  assert.deepEqual(
    dispatchVisibilityTarget([rider], 'line-mit-elamel', '07:15 صباحاً', DEFAULT_DISPATCH_SETTINGS),
    { lineId: 'line-mit-elamel', timeSlot: '07:15 ص' }
  );
  assert.equal(dispatchVisibilityTarget([], 'line-mit-ghamr', '06:30 ص', DEFAULT_DISPATCH_SETTINGS), null);
  // Stored long-form slot canonicalizes, and merge sees it as the same rider.
  assert.equal(canonicalizeDispatchRiders([rider], DEFAULT_DISPATCH_SETTINGS)[0].timeSlot, '07:15 ص');
  const merged = mergeDispatchRegistrations([rider], [{ ...rider, id: 'r10', timeSlot: '07:15 ص' }]);
  assert.equal(merged.added, 0);
  assert.equal(merged.duplicates, 1);
  assert.equal(merged.merged[0].timeSlot, '07:15 ص');
});

test('official names sheet prints without the signature block', () => {
  const html = buildOfficialPrintHtml({
    title: 'تقسيم الخطوط',
    hideSignatures: true,
    metaItems: [{ label: 'الخط', value: 'خط ميت غمر' }],
    tables: [{
      columns: [{ header: 'الاسم رباعي', key: 'studentName' }],
      rows: [{ studentName: 'راكب صناعي' }],
      preserveOrder: true,
    }],
  });
  assert.ok(html.includes('راكب صناعي'));
  assert.ok(!html.includes('<div class="signatures-section">'));
  assert.ok(!html.includes('الإدارة'));
  const signed = buildOfficialPrintHtml({ title: 'تقسيم الخطوط', tables: [] });
  assert.ok(signed.includes('<div class="signatures-section">'), 'other reports keep signatures');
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
  assert.equal(subscriptionStatus(4000, 4500), 'paid', 'overpaid is settled, never دفع زيادة');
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

test('remaining payment refuses zero, negative and more than the balance', async () => {
  const { remainingPaymentError } = await import('../src/services/studentDispatchService');
  assert.equal(remainingPaymentError(0, 1000), 'اكتب مبلغ دفعة أكبر من صفر.');
  assert.equal(remainingPaymentError(-500, 1000), 'اكتب مبلغ دفعة أكبر من صفر.');
  assert.equal(remainingPaymentError(1001, 1000), 'الدفعة أكبر من الباقي.');
  assert.equal(remainingPaymentError(1000, 1000), '', 'paying the whole balance settles him');
  assert.equal(remainingPaymentError(1, 0), 'مفيش باقي على الطالب ده.');
});

test('editing a student preserves later_paid_amount and import_key', async () => {
  const { mergeEditedRegistration } = await import('../src/services/studentDispatchService');
  const existing = {
    id: 'row-9', studentName: 'طالب', laterPaid: 1500, importKey: 'sheet|9|طالب', alertNote: 'تنبيه',
  } as any;
  const edited = { id: 'row-9', studentName: 'طالب معدل', price: 4000, paid: 4000 } as any;
  const merged = mergeEditedRegistration(edited, existing);
  assert.equal(merged.laterPaid, 1500);
  assert.equal(merged.importKey, 'sheet|9|طالب');
  const payload = registrationToSubscription(merged);
  assert.equal(payload.later_paid_amount, 1500);
  assert.equal(payload.import_key, 'sheet|9|طالب');
});

const LINES_HEADER = ['الطابع الزمني', 'اختيار الخط', 'الاسم رباعي', 'رقم الموبايل', 'الجامعة', 'الموقف / مكان الركوب', 'الموعد'];

test('فورم الخطوط: same mobile and slot, different names, both riders stay', () => {
  const parsed = parseStudentRows([
    LINES_HEADER,
    ['2026-12-15', 'ميت غمر', 'طالب أول', '01000000001', 'الدلتا', 'بنها', '06:30 صباحاً'],
    ['2026-12-15', 'ميت غمر', 'طالب ثانٍ', '01000000001', 'الدلتا', 'بنها', '06:30 صباحاً'],
  ], DEFAULT_DISPATCH_SETTINGS);
  assert.equal(parsed.registrations.length, 2);
  assert.equal(parsed.duplicateCount, 0);
});

test('فورم الخطوط: empty slot is skipped, never parked on 06:30; PM is not AM', () => {
  const parsed = parseStudentRows([
    LINES_HEADER,
    ['2026-12-15', 'ميت غمر', 'طالب بلا موعد', '01000000002', 'الدلتا', 'بنها', ''],
    ['2026-12-15', 'ميت غمر', 'طالب مسائي', '01000000003', 'الدلتا', 'بنها', '08:45 م'],
    ['2026-12-15', 'ميت غمر', 'طالب صباحي', '01000000004', 'الدلتا', 'بنها', '08:45 ص'],
  ], DEFAULT_DISPATCH_SETTINGS);
  assert.equal(parsed.skippedCount, 1);
  assert.equal(parsed.registrations.length, 2);
  assert.equal(parsed.registrations[0].timeSlot, '08:45 م');
  assert.equal(parsed.registrations[1].timeSlot, '08:45 ص');
  assert.equal(normalizeTimeSlot('', DEFAULT_DISPATCH_SETTINGS.timeSlots), '');
  assert.equal(normalizeTimeSlot('08:45 مساءً', DEFAULT_DISPATCH_SETTINGS.timeSlots), '08:45 م');
  assert.equal(normalizeTimeSlot('12:30 م', DEFAULT_DISPATCH_SETTINGS.timeSlots), '12:30 م');
});

test('فورم الخطوط: empty station defaults to no line unless اختيار الخط was answered', () => {
  const parsed = parseStudentRows([
    LINES_HEADER,
    ['2026-12-15', '', 'طالب بلا موقف', '01000000005', 'الدلتا', '', '07:15 صباحاً'],
    ['2026-12-15', 'ميت العامل', 'طالب اختار خطه', '01000000006', 'الدلتا', '', '07:15 صباحاً'],
  ], DEFAULT_DISPATCH_SETTINGS);
  assert.equal(parsed.registrations[0].lineId, '', 'no wrong line invented');
  assert.equal(parsed.registrations[0].station, 'غير محدد');
  assert.equal(parsed.registrations[1].lineId, 'line-mit-elamel', 'اختيار الخط still wins');
});

test('فورم الخطوط sync: station change updates, sheet deletion removes, ids stay', async () => {
  const { syncDispatchRegistrations } = await import('../src/services/studentDispatchService');
  const rider = (over: any) => ({
    id: 'r1', timestamp: '', studentName: 'راكب صناعي', phone: '01000000007',
    university: 'الدلتا', station: 'بنها', lineId: 'line-mit-ghamr', timeSlot: '06:30 ص',
    sourceChannel: 'فورم الخطوط', ...over,
  });
  const other = rider({ id: 'r2', studentName: 'راكب آخر', phone: '01000000008' });

  const moved = syncDispatchRegistrations([rider({}), other], [rider({ id: 'new-id', station: 'ميت غمر' })]);
  assert.equal(moved.merged.length, 1, 'the deleted rider leaves the day');
  assert.equal(moved.removed, 1);
  assert.equal(moved.updated, 1, 'station change is an update, not a duplicate');
  assert.equal(moved.added, 0);
  assert.equal(moved.merged[0].station, 'ميت غمر');
  assert.equal(moved.merged[0].id, 'r1', 'stable id for bus assignments');
});

test('form sync: day-first sheet timestamps normalize, seeded responses are duplicates', async () => {
  const { parseSheetTimestamp } = await import('../src/services/studentDispatchService');
  const { dedupeFormRegistrations } = await import('../src/services/universitySubscriptions');
  // Google CSV in his locale: 14/9 would be rejected by Postgres month-first.
  assert.equal(parseSheetTimestamp('14/9/2026 18:23:45'), '2026-09-14T18:23:45+02:00');
  assert.equal(parseSheetTimestamp('2026-09-14 18:23:45'), '2026-09-14T18:23:45+02:00');
  assert.equal(parseSheetTimestamp('مش تاريخ'), null);
  assert.equal(parseSheetDate('9/14/2026'), '2026-09-14');
  assert.equal(parseSheetDate('31/2/2026'), '');

  const parsed = parseSubscriptionFormRows([
    ['طابع زمني', 'نوع الاشتراك', 'اسم الطالب رباعي', 'البلد', 'رقم الهاتف', 'الجامعة',
      'تاريخ دفع ايصال البريد', 'صورة ايصال الدفع', 'الصورة الشخصية', 'صورة بطاقة الهوية', 'الاقرار'],
    ['14/9/2026 18:23:45', 'جامعي', 'طالب فورم صناعي', 'بلد', '01000000008', 'الدلتا',
      '13/9/2026', 'https://example.com/receipt.jpg', 'https://example.com/photo.jpg', '', 'أقر'],
    ['20/12/2026 10:00:00', 'جامعي', 'طالب فورم صناعي', 'بلد', '01000000008', 'الدلتا',
      '19/12/2026', 'https://example.com/receipt2.jpg', 'https://example.com/photo2.jpg', '', 'أقر'],
  ], 'term-1-2026-2027');
  assert.equal(parsed.registrations[0].submitted_at, '2026-09-14T18:23:45+02:00');
  assert.equal(parsed.registrations[0].receipt_date, '2026-09-13');

  // The seeded row carries the old workbook import_key shape and an ISO
  // submitted_at; the same response from the sheet is still a duplicate,
  // while his genuinely new December response comes in.
  const seeded = [{
    import_key: 'form|2026-09-14t15:23:45.000z|طالب فورم صناعي|01000000008',
    student_name: 'طالب فورم صناعي', phone: '01000000008',
    submitted_at: '2026-09-14T15:23:45.000Z',
    photo_url: 'https://example.com/photo.jpg', receipt_url: 'https://example.com/receipt.jpg',
  }];
  const result = dedupeFormRegistrations(parsed.registrations, seeded);
  assert.equal(result.duplicates, 1);
  assert.equal(result.fresh.length, 1);
  assert.equal(result.fresh[0].photo_url, 'https://example.com/photo2.jpg');
});
