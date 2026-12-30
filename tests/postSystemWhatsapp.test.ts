import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { whatsappNumber, studentCardWhatsappUrl } from '../src/utils/whatsapp.ts';

test('Egyptian mobiles normalize to wa.me/20 numbers', () => {
  assert.equal(whatsappNumber('01001234567'), '201001234567');
  assert.equal(whatsappNumber('+20 100 123 4567'), '201001234567');
  assert.equal(whatsappNumber('00201112345678'), '201112345678');
  assert.equal(whatsappNumber('٠١٢١٢٣٤٥٦٧٨'), '201212345678');
  assert.equal(whatsappNumber('01512345678'), '201512345678');
  assert.equal(whatsappNumber('12345'), '');
  assert.equal(whatsappNumber(''), '');
  assert.equal(whatsappNumber('01312345678'), '');
});

test('WhatsApp message carries the numeric code and the verify link', () => {
  const url = studentCardWhatsappUrl({
    phone: '01001234567',
    studentName: 'طالب تجريبي',
    code: 'MT000042',
    verifyUrl: 'https://marseilletravel.pages.dev/verify/token-1',
  });
  assert.ok(url.startsWith('https://wa.me/201001234567?text='));
  const text = decodeURIComponent(url.split('?text=')[1]);
  assert.ok(text.includes('MT000042'));
  assert.equal(text.includes('لينك الكارنيه'), false);
  assert.ok(text.includes('سكرين شوت'));
  assert.ok(text.includes('https://marseilletravel.pages.dev/verify/token-1'));
  assert.equal(studentCardWhatsappUrl({ phone: '123', studentName: 'x', code: 'MT000001', verifyUrl: 'y' }), '');
});

test('post-only system: no receiver/source/collector names in university surfaces', () => {
  const files = [
    'src/components/StudentDispatchView.tsx',
    'src/components/UniversityPanels.tsx',
    'src/components/ManagerReportsView.tsx',
    'src/components/UniversitySummaryReport.tsx',
    'src/services/universitySubscriptions.ts',
  ];
  for (const file of files) {
    const src = readFileSync(file, 'utf8');
    for (const gone of ['هشام', 'بسنت', 'رضا شلبي', 'محمد ممدوح', 'قبض مارسيليا', 'بداية استلام', 'المصدر', 'المستلم', 'المحصّل']) {
      assert.equal(src.includes(gone), false, `${file}: ${gone}`);
    }
  }
  const view = readFileSync('src/components/StudentDispatchView.tsx', 'utf8');
  assert.ok(view.includes("'post_account', 'حساب البريد'"));
  assert.ok(view.includes('إرسال واتساب'));
  const verify = readFileSync('src/components/VerifyCardView.tsx', 'utf8');
  assert.ok(verify.includes('QRCode.toDataURL'));
  assert.ok(verify.includes('h-64 w-64'));
  const panels = readFileSync('src/components/UniversityPanels.tsx', 'utf8');
  for (const kept of ['إضافة بند', 'يومي', 'أسبوعي', 'رقم الشيك', 'سبب السحب', 'مين سحبه', 'حساب البريد']) {
    assert.ok(panels.includes(kept), kept);
  }
});
