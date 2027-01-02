import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { whatsappNumber, studentCardWhatsappUrl, studentCardMessage, studentCardSharePayload } from '../src/utils/whatsapp.ts';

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

test('WhatsApp share payload is QR image + text, no link in the message', () => {
  const file = new File(['png'], 'MT000042.png', { type: 'image/png' });
  const payload = studentCardSharePayload({ studentName: 'طالب تجريبي', code: 'MT000042', file });
  assert.deepEqual(payload.files, [file]);
  assert.equal(payload.text, 'أهلًا طالب تجريبي، تم تسجيل اشتراكك في مارسيليا ترافيل. كود الطالب: MT000042');
  assert.equal(/https?:|wa\.me|verify/.test(payload.text), false);
  assert.equal(studentCardMessage('طالب تجريبي', 'MT000042'), payload.text);
  const url = studentCardWhatsappUrl({ phone: '01001234567', studentName: 'طالب تجريبي', code: 'MT000042' });
  assert.ok(url.startsWith('https://wa.me/201001234567?text='));
  assert.equal(decodeURIComponent(url.split('?text=')[1]), payload.text);
  assert.equal(studentCardWhatsappUrl({ phone: '123', studentName: 'x', code: 'MT000001' }), '');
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

test('QR image is the QR only: no company, student name or code drawn on it', () => {
  const src = readFileSync('src/utils/studentCardImage.ts', 'utf8');
  assert.equal(src.includes('fillText'), false);
  assert.equal(src.includes('canvas'), false);
  assert.equal(src.includes('مارسيليا ترافيل\''), false);
  assert.ok(src.includes('QRCode.toDataURL'));
});
