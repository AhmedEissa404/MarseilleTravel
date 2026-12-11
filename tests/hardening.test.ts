import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateImageFile,
  imageBytesLookValid,
  validateSpreadsheetFile,
  spreadsheetBytesLookValid,
  validateBackupJsonFile,
  assertSheetSize,
  sanitizeSpreadsheetCell,
  sanitizeSpreadsheetRows,
  sanitizeSpreadsheetRecords,
  MAX_SPREADSHEET_BYTES,
} from '../src/utils/fileGuards';
import { arabicUserError, arabicSaveError } from '../src/services/notify';
import { formatAuditValue } from '../src/utils/auditText';
import { ACCESS_CACHE_MAX_AGE_MS } from '../src/services/accessControl';

test('formula injection: dangerous text cells are neutralized, numbers untouched', () => {
  for (const bad of ['=SUM(A1:A9)', '+2+2', '-2+2', '@SUM(1)', '\t=cmd', '\r=cmd', '  =HYPERLINK("x")']) {
    const clean = sanitizeSpreadsheetCell(bad);
    assert.ok(clean.startsWith("'"), bad);
    assert.equal(clean.slice(1), bad);
  }
  assert.equal(sanitizeSpreadsheetCell('أحمد محمود'), 'أحمد محمود');
  assert.equal(sanitizeSpreadsheetCell('01001234567'), '01001234567');
  assert.equal(sanitizeSpreadsheetCell(-1500), -1500);
  assert.equal(sanitizeSpreadsheetCell(0), 0);
  assert.equal(sanitizeSpreadsheetCell(null), null);
  assert.deepEqual(
    sanitizeSpreadsheetRows([['=x', 5, 'اسم'], ['@y', -3, '']]),
    [["'=x", 5, 'اسم'], ["'@y", -3, '']]
  );
  assert.deepEqual(
    sanitizeSpreadsheetRecords([{ الاسم: '=cmd', المبلغ: -20 }]),
    [{ الاسم: "'=cmd", المبلغ: -20 }]
  );
});

test('upload guards refuse oversized and wrong-type files in Arabic', () => {
  assert.equal(validateImageFile({ name: 'r.jpg', size: 1000, type: 'image/jpeg' }), null);
  assert.match(validateImageFile({ name: 'r.jpg', size: 9_000_000, type: 'image/jpeg' })!, /كبيرة/);
  assert.match(validateImageFile({ name: 'r.svg', size: 1000, type: 'image/svg+xml' })!, /PNG/);
  assert.match(validateImageFile({ name: 'r.png', size: 1000, type: 'text/html' })!, /PNG/);
  assert.match(validateImageFile({ name: 'r.png', size: 0, type: 'image/png' })!, /فاضي/);

  assert.equal(validateSpreadsheetFile({ name: 'week.xlsx', size: 1000 }), null);
  assert.match(
    validateSpreadsheetFile({ name: 'week.xlsx', size: MAX_SPREADSHEET_BYTES + 1 })!,
    /كبير/
  );
  assert.match(validateSpreadsheetFile({ name: 'week.exe', size: 1000 })!, /xlsx/);

  assert.equal(validateBackupJsonFile({ name: 'backup.json', size: 1000 }), null);
  assert.match(validateBackupJsonFile({ name: 'backup.txt', size: 1000 })!, /JSON/);
  assert.match(validateBackupJsonFile({ name: 'backup.json', size: 60_000_000 })!, /كبير/);
});

test('magic bytes: renamed files do not pass as images or spreadsheets', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const html = new TextEncoder().encode('<html><script>alert(1)</script>');
  assert.equal(imageBytesLookValid(png), true);
  assert.equal(imageBytesLookValid(jpg), true);
  assert.equal(imageBytesLookValid(html), false);

  assert.equal(spreadsheetBytesLookValid('a.xlsx', new Uint8Array([0x50, 0x4b, 3, 4])), true);
  assert.equal(spreadsheetBytesLookValid('a.xlsx', html), false);
  assert.equal(
    spreadsheetBytesLookValid('a.xls', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])),
    true
  );
  assert.equal(spreadsheetBytesLookValid('a.csv', new TextEncoder().encode('a,b\n1,2')), true);
  assert.equal(spreadsheetBytesLookValid('a.csv', new Uint8Array([97, 0, 98])), false);
});

test('sheet size caps throw Arabic errors', () => {
  assert.throws(() => assertSheetSize(new Array(20_001).fill([])), /صفوف كتير/);
  assert.throws(() => assertSheetSize([new Array(101).fill('x')]), /أعمدة كتير/);
  assertSheetSize([['أ', 1], ['ب', 2]]);
});

test('error mapping never leaks raw provider text to the screen', () => {
  const cases: Array<[unknown, RegExp]> = [
    [{ code: '42501', message: 'new row violates row-level security policy for table "operations"' }, /مش مسموح/],
    [{ message: 'Invalid login credentials' }, /غير صحيحة/],
    [{ message: 'Email not confirmed' }, /مش متفعّل/],
    [{ message: 'User already registered' }, /متسجل قبل كده/],
    [{ message: 'Password should be at least 6 characters' }, /كلمة المرور/],
    [{ message: 'Email rate limit exceeded' }, /محاولات كتير/],
    [new Error('Failed to fetch'), /مفيش اتصال/],
    [{ code: '23505', message: 'duplicate key value violates unique constraint "vehicles_plate_key"' }, /متسجلة قبل كده/],
    [{ code: '23503', message: 'insert or update violates foreign key constraint' }, /مرتبطة/],
    [{ message: 'relation "public.operations" does not exist' }, /ملف إعداد/],
    [{ message: 'JWT expired' }, /الجلسة خلصت/],
    [new Error('some internal stack with sb_secret_abc123 and https://x.example'), /حصلت مشكلة/],
  ];
  for (const [err, expected] of cases) {
    const shown = arabicUserError(err);
    assert.match(shown, expected, String((err as any)?.message));
    assert.doesNotMatch(shown, /operations|constraint|sb_secret|https?:\/\//);
  }
  // Short Arabic messages written by the app pass through unchanged.
  assert.equal(arabicUserError(new Error('الملف فاضي. اختار ملف تاني.')), 'الملف فاضي. اختار ملف تاني.');
  assert.equal(arabicSaveError(new Error('Failed to fetch')), 'مفيش اتصال بالسحابة دلوقتي. اللي عملته محفوظ على الجهاز وهيتعاد لوحده.');
});

test('audit text hides stored files, data URLs and full phone numbers', () => {
  const ctx = { actorLabel: () => 'أنت', driverName: () => '', vehicleName: () => '' };
  assert.equal(formatAuditValue('receipt_url', 'data:image/png;base64,AAAA', ctx), 'قيمة محفوظة');
  assert.equal(formatAuditValue('notes', 'data:text/html;base64,AAAA', ctx), 'قيمة محفوظة');
  assert.equal(formatAuditValue('phone', '01001234567', ctx), '•••4567');
  assert.ok(formatAuditValue('notes', 'س'.repeat(200), ctx).length <= 81);
});

test('offline access cache is one week, not thirty days', () => {
  assert.equal(ACCESS_CACHE_MAX_AGE_MS, 7 * 24 * 60 * 60 * 1000);
});
