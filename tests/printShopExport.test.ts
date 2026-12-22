import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPrintShopManifestRows,
  photoDownloadCandidates,
  photoExtensionForBytes,
  photoExtensionForContentType,
  printShopBaseName,
  printShopStudentPackageLayout,
  sanitizeFileNamePart,
  type PrintShopStudent,
} from '../src/utils/printShopExport.ts';

const student = (overrides: Partial<PrintShopStudent> = {}): PrintShopStudent => ({
  card: {
    id: 'card-1',
    subscription_id: 'sub-1',
    token: 'k7qxAbcdefghijklmnopqrstuvwxyz0123456789_-AB',
    serial: 42,
    status: 'active',
  },
  studentName: 'أحمد محمد',
  photoUrl: 'https://drive.google.com/file/d/FILEID123/view?usp=sharing',
  university: 'الدلتا',
  subscriptionType: 'جامعي',
  town: 'ميت غمر',
  termLabel: 'الترم الأول 2026/2027',
  ...overrides,
});

test('print-shop file names are safe and unique by short code', () => {
  assert.equal(sanitizeFileNamePart('أحمد / محمد: علي؟'), 'أحمد محمد علي؟');
  assert.equal(sanitizeFileNamePart('  اسم...  '), 'اسم');
  assert.equal(sanitizeFileNamePart(''), 'طالب');
  assert.equal(
    printShopBaseName(student().card, 'أحمد محمد'),
    'MT-0042-K7QX - أحمد محمد'
  );
});

test('manifest rows carry shop data, matching file names and verify URL', () => {
  const withPhoto = student();
  const withoutPhoto = student({
    card: { ...student().card, id: 'card-2', serial: 43, token: 'zzzzAbcdefghijklmnopqrstuvwxyz0123456789_-AB' },
    studentName: 'سارة علي',
    photoUrl: '',
  });
  const rows = buildPrintShopManifestRows(
    [withPhoto, withoutPhoto],
    'https://example.com/',
    new Map([['card-1', 'MT-0042-K7QX - أحمد محمد.jpg']])
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].serial, 42);
  assert.equal(rows[0].shortCode, 'MT-0042-K7QX');
  assert.equal(rows[0].studentName, 'أحمد محمد');
  assert.equal(rows[0].university, 'الدلتا');
  assert.equal(rows[0].photoFileName, 'MT-0042-K7QX - أحمد محمد.jpg');
  assert.equal(rows[0].qrFileName, 'MT-0042-K7QX - أحمد محمد.png');
  assert.equal(rows[0].verifyUrl, `https://example.com/verify/${withPhoto.card.token}`);
  assert.equal(rows[0].note, '');
  assert.equal(rows[1].photoFileName, '');
  assert.equal(rows[1].qrFileName, 'MT-0043-ZZZZ - سارة علي.png');
  assert.equal(rows[1].note, 'الصورة الشخصية غير متاحة');
});

test('photo download candidates convert Drive sharing links to large images', () => {
  const candidates = photoDownloadCandidates(
    'https://drive.google.com/file/d/FILEID123/view?usp=sharing'
  );
  assert.equal(candidates[0], 'https://lh3.googleusercontent.com/d/FILEID123=w1600');
  assert.ok(candidates.some((url) => url.includes('lh3.googleusercontent.com/d/FILEID123=w1600')));
  assert.ok(candidates.some((url) => url.includes('uc?export=download&id=FILEID123')));
  assert.deepEqual(photoDownloadCandidates('https://example.com/p.jpg'), ['https://example.com/p.jpg']);
  assert.deepEqual(photoDownloadCandidates(''), []);
});

test('photo extension comes from content type or magic bytes, never HTML', () => {
  assert.equal(photoExtensionForContentType('image/jpeg; charset=binary'), 'jpg');
  assert.equal(photoExtensionForContentType('image/png'), 'png');
  assert.equal(photoExtensionForContentType('text/html'), '');
  assert.equal(photoExtensionForBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'jpg');
  assert.equal(
    photoExtensionForBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    'png'
  );
  assert.equal(
    photoExtensionForBytes(new TextEncoder().encode('<!DOCTYPE html>')),
    ''
  );
});

test('single-student package is named by short code and student name', () => {
  assert.deepEqual(printShopStudentPackageLayout(student(), 'jpg'), {
    zipFileName: 'MT-0042-K7QX - أحمد محمد.zip',
    dataFileName: 'بيانات الطالب.xlsx',
    qrFileName: 'qr/MT-0042-K7QX - أحمد محمد.png',
    photoFileName: 'photos/MT-0042-K7QX - أحمد محمد.jpg',
    textFileName: 'بيانات الطالب.txt',
  });
  // A PNG photo keeps the same base name without replacing the QR PNG.
  assert.equal(
    printShopStudentPackageLayout(student(), 'png').photoFileName,
    'photos/MT-0042-K7QX - أحمد محمد.png'
  );
  assert.equal(printShopStudentPackageLayout(student()).photoFileName, '');
});

test('QR png blob is decoded locally, never fetch(data:) which CSP blocks', async () => {
  const { dataUrlToBlob } = await import('../src/utils/printShopExport.ts');
  const blob = dataUrlToBlob('data:image/png;base64,iVBORw0KGgo=');
  assert.equal(blob.type, 'image/png');
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../src/utils/printShopExport.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /fetch\(dataUrl\)/);
  for (const file of ['public/_headers', 'netlify.toml', 'vercel.json']) {
    const headers = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.match(headers, /connect-src 'self' data: blob: https: wss:/, file);
  }
});


test('form photo link with several URLs tries each in order (Ahmed, 2026-12-22)', () => {
  const candidates = photoDownloadCandidates(
    'https://drive.google.com/file/d/ABC123_-x/view, https://drive.google.com/file/d/OTHER/view',
  );
  assert.ok(candidates[0].includes('ABC123_-x'));
  assert.ok(candidates.some((url) => url === '/api/drive-photo?id=ABC123_-x'));
  assert.ok(candidates.join(' ').includes('OTHER'));
});

test('ZIP text file is code, name, university and town only (Ahmed, 2026-12-22)', async () => {
  const { printShopStudentText } = await import('../src/utils/printShopExport.ts');
  assert.equal(printShopStudentText(student()), [
    'كود الطالب: MT-0042-K7QX',
    'اسم الطالب: أحمد محمد',
    'الجامعة: الدلتا',
    'البلد: ميت غمر',
  ].join('\n'));
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../src/utils/printShopExport.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /ملاحظات\.txt/);
  assert.doesNotMatch(source, /محتويات الملف/);
});
