import QRCode from 'qrcode';
import { sanitizeSpreadsheetRecords } from './fileGuards';
import { cardShortCode, cardVerificationUrl, type StudentCard } from './studentCard';

/**
 * Print-shop package for student ID cards.
 *
 * Marseille Travel does not print the cards itself: a print shop receives
 * each student's photo, name and university and makes the card. This export
 * gives the shop everything in one ZIP — an Excel manifest, one high
 * resolution QR PNG per student (encoding the public verification URL), and
 * the personal photos — with matching file names so nothing gets mixed up.
 */

export interface PrintShopStudent {
  card: StudentCard;
  studentName: string;
  photoUrl: string;
  university: string;
  subscriptionType: string;
  town: string;
  termLabel: string;
}

export interface PrintShopManifestRow {
  serial: number | '';
  shortCode: string;
  studentName: string;
  university: string;
  subscriptionType: string;
  town: string;
  termLabel: string;
  photoFileName: string;
  qrFileName: string;
  verifyUrl: string;
  note: string;
}

export interface PrintShopExportResult {
  blob: Blob;
  fileName: string;
  total: number;
  photosDownloaded: number;
  missingPhotos: string[];
}

export interface PrintShopStudentExportResult extends PrintShopExportResult {
  total: 1;
  photoDownloaded: boolean;
}

export interface PrintShopStudentPackageLayout {
  zipFileName: string;
  dataFileName: string;
  qrFileName: string;
  photoFileName: string;
  textFileName: string;
}

/** File-system-safe piece of a name: no separators, controls or trailing dots. */
export function sanitizeFileNamePart(value: string | null | undefined): string {
  const cleaned = String(value ?? '')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 80)
    .trim();
  return cleaned || 'طالب';
}

/** e.g. MT-0042-K7QX - أحمد محمد — unique because the short code leads. */
export function printShopBaseName(card: Pick<StudentCard, 'token' | 'serial'>, studentName: string): string {
  return `${cardShortCode(card)} - ${sanitizeFileNamePart(studentName)}`;
}

/**
 * One student's print-shop package. The QR and photo keep the same base
 * name in separate folders, so a PNG photo cannot overwrite the QR PNG.
 */
export function printShopStudentPackageLayout(
  student: PrintShopStudent,
  photoExtension = '',
): PrintShopStudentPackageLayout {
  const baseName = printShopBaseName(student.card, student.studentName);
  return {
    zipFileName: `${baseName}.zip`,
    dataFileName: 'بيانات الطالب.xlsx',
    qrFileName: `qr/${baseName}.png`,
    photoFileName: photoExtension ? `photos/${baseName}.${photoExtension}` : '',
    textFileName: 'بيانات الطالب.txt',
  };
}

const EXTENSION_BY_CONTENT_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/avif': 'avif',
  'image/heic': 'heic',
  'image/heif': 'heif',
};

export function photoExtensionForContentType(contentType: string | null | undefined): string {
  const type = String(contentType ?? '').split(';')[0].trim().toLowerCase();
  return EXTENSION_BY_CONTENT_TYPE[type] || '';
}

/** Extension from image magic bytes, for servers that mislabel the type. */
export function photoExtensionForBytes(bytes: Uint8Array): string {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
  ) return 'png';
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
  ) return 'webp';
  if (bytes.length >= 4 && String.fromCharCode(...bytes.slice(0, 4)) === 'GIF8') return 'gif';
  return '';
}

const DRIVE_FILE_ID = /^[A-Za-z0-9_-]+$/;

function driveFileId(url: URL): string {
  const host = url.hostname.toLowerCase();
  if (host !== 'drive.google.com' && host !== 'docs.google.com' && host !== 'drive.usercontent.google.com') {
    return '';
  }
  const pathMatch = url.pathname.match(/\/(?:file\/)?d\/([^/]+)/);
  const candidate = pathMatch?.[1] || url.searchParams.get('id') || '';
  let decoded = candidate;
  try {
    decoded = decodeURIComponent(candidate);
  } catch {
    // keep the raw candidate; the pattern check below decides
  }
  return DRIVE_FILE_ID.test(decoded) ? decoded : '';
}

/**
 * URLs to try when downloading the actual photo file for the print shop.
 * Drive sharing links are HTML pages, so they are converted to large image
 * endpoints first; the original link stays last for non-Drive photos.
 */
export function photoDownloadCandidates(value: string | null | undefined): string[] {
  const raw = String(value ?? '').trim();
  const urls = raw.match(/https?:\/\/[^\s,;]+/g) || (raw ? [raw] : []);
  const candidates: string[] = [];
  for (const url of urls) {
    if (/^(?:data:image\/|blob:)/i.test(url)) { candidates.push(url); continue; }
    try {
      const fileId = driveFileId(new URL(url));
      if (fileId) {
        const id = encodeURIComponent(fileId);
        candidates.push(
          `https://lh3.googleusercontent.com/d/${id}=w1600`,
          // Same-origin proxy (Cloudflare Pages Function): Drive often
          // refuses the browser fetch even for link-shared files.
          `/api/drive-photo?id=${id}`,
          `https://drive.google.com/thumbnail?id=${id}&sz=w1600`,
          `https://drive.usercontent.google.com/download?id=${id}&export=download`,
          `https://drive.google.com/uc?export=download&id=${id}`,
          `https://drive.google.com/uc?export=view&id=${id}`,
        );
        continue;
      }
    } catch { /* fall through to the raw URL */ }
    candidates.push(url);
  }
  return [...new Set(candidates)];
}

/** Text file in the ZIP: code, name, university and town only. */
export function printShopStudentText(student: PrintShopStudent): string {
  return [
    `كود الطالب: ${cardShortCode(student.card)}`,
    `اسم الطالب: ${student.studentName}`,
    `الجامعة: ${student.university}`,
    `البلد: ${student.town || ''}`,
  ].join('\n');
}

export function buildPrintShopManifestRows(
  students: PrintShopStudent[],
  origin: string,
  photoFileNames: Map<string, string>,
): PrintShopManifestRow[] {
  return students.map((student) => {
    const baseName = printShopBaseName(student.card, student.studentName);
    const photoFileName = photoFileNames.get(student.card.id) || '';
    return {
      serial: student.card.serial ?? '',
      shortCode: cardShortCode(student.card),
      studentName: student.studentName,
      university: student.university,
      subscriptionType: student.subscriptionType || '',
      town: student.town || '',
      termLabel: student.termLabel || '',
      photoFileName,
      qrFileName: `${baseName}.png`,
      verifyUrl: cardVerificationUrl(origin, student.card.token),
      note: photoFileName ? '' : 'الصورة الشخصية غير متاحة',
    };
  });
}

/**
 * Drive image endpoints often refuse fetch() (CORS) while the same URL
 * loads fine in an <img>. Drawing it to a canvas with crossOrigin
 * anonymous recovers the bytes so the form photo lands in the ZIP.
 */
async function photoViaImage(url: string, crossOrigin: 'anonymous' | 'use-credentials' = 'anonymous'): Promise<{ blob: Blob; extension: string } | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = crossOrigin;
    img.referrerPolicy = 'no-referrer';
    const timer = setTimeout(() => resolve(null), 15000);
    img.onload = () => {
      clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        if (!canvas.width || !canvas.height) return resolve(null);
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((blob) => {
          resolve(blob && blob.size > 0 ? { blob, extension: 'jpg' } : null);
        }, 'image/jpeg', 0.92);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.src = url;
  });
}

async function downloadPhoto(photoUrl: string): Promise<{ blob: Blob; extension: string } | null> {
  for (const candidate of photoDownloadCandidates(photoUrl)) {
    try {
      const response = await fetch(candidate, { referrerPolicy: 'no-referrer' });
      if (!response.ok) continue;
      const blob = await response.blob();
      if (blob.size === 0) continue;
      const header = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
      const extension =
        photoExtensionForBytes(header) || photoExtensionForContentType(blob.type);
      // An HTML login/error page is not a photo, whatever its status was.
      if (!extension) continue;
      return { blob, extension };
    } catch {
      // CORS, network or a dead link: try the next candidate.
    }
  }
  // Signed-in owner session: form uploads are private to the form owner
  // unless the Drive folder is link-shared, so also try with credentials.
  for (const candidate of photoDownloadCandidates(photoUrl)) {
    if (candidate.startsWith('/')) continue;
    try {
      const response = await fetch(candidate, { credentials: 'include', referrerPolicy: 'no-referrer' });
      if (!response.ok) continue;
      const blob = await response.blob();
      if (blob.size === 0) continue;
      const header = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
      const extension = photoExtensionForBytes(header) || photoExtensionForContentType(blob.type);
      if (!extension) continue;
      return { blob, extension };
    } catch { /* try next */ }
  }
  for (const candidate of photoDownloadCandidates(photoUrl)) {
    if (candidate.startsWith('/')) continue;
    const viaImage = await photoViaImage(candidate) || await photoViaImage(candidate, 'use-credentials');
    if (viaImage) return viaImage;
  }
  return null;
}

/**
 * Decode a base64 data URL locally. Fetching the data URL is blocked by the
 * site's Content-Security-Policy (connect-src has no data:), which made
 * every student print-shop download fail with a network error.
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',');
  const header = comma >= 0 ? dataUrl.slice(0, comma) : '';
  const payload = comma >= 0 ? dataUrl.slice(comma + 1) : '';
  const type = /data:([^;]+)/.exec(header)?.[1] || 'application/octet-stream';
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type });
}

async function qrPngBlob(verifyUrl: string): Promise<Blob> {
  const dataUrl = await QRCode.toDataURL(verifyUrl, {
    width: 1024,
    margin: 2,
    errorCorrectionLevel: 'M',
  });
  return dataUrlToBlob(dataUrl);
}

function manifestWorkbookBytes(
  xlsx: typeof import('xlsx'),
  rows: PrintShopManifestRow[],
  sheetName: string,
): ArrayBuffer {
  const sheetRows = sanitizeSpreadsheetRecords(
    rows.map((row) => ({
      'الرقم التسلسلي': row.serial,
      'الكود القصير': row.shortCode,
      'اسم الطالب': row.studentName,
      'الجامعة': row.university,
      'النوع': row.subscriptionType,
      'البلد': row.town,
      'الترم': row.termLabel,
      'اسم ملف الصورة الشخصية': row.photoFileName,
      'اسم ملف QR': row.qrFileName,
      'رابط التحقق': row.verifyUrl,
      'ملاحظات': row.note,
    })),
  );
  const sheet = xlsx.utils.json_to_sheet(sheetRows);
  sheet['!cols'] = [
    { wch: 14 }, { wch: 18 }, { wch: 32 }, { wch: 20 }, { wch: 12 },
    { wch: 16 }, { wch: 22 }, { wch: 38 }, { wch: 38 }, { wch: 52 }, { wch: 26 },
  ];
  const workbook = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(workbook, sheet, sheetName);
  return xlsx.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
}

const PHOTO_CONCURRENCY = 4;

/**
 * Builds the ZIP: بيانات الكارنيهات.xlsx + qr/ + photos/ + بيانات الطلاب.txt
 * (code, name, university, town only — no instructions file).
 */
export async function buildPrintShopZip(
  students: PrintShopStudent[],
  onProgress?: (message: string) => void,
): Promise<PrintShopExportResult> {
  if (students.length === 0) {
    throw new Error('مفيش اشتراكات ظاهرة لتصديرها للمطبعة.');
  }
  const origin = window.location.origin;
  const [{ default: JSZip }, xlsx] = await Promise.all([import('jszip'), import('xlsx')]);
  const zip = new JSZip();
  const qrFolder = zip.folder('qr');
  const photosFolder = zip.folder('photos');
  if (!qrFolder || !photosFolder) throw new Error('مش قادر أجهز ملف التصدير.');

  const photoFileNames = new Map<string, string>();
  const missingPhotos: string[] = [];
  let done = 0;
  const queue = [...students];
  const workers = Array.from({ length: Math.min(PHOTO_CONCURRENCY, queue.length) }, async () => {
    for (;;) {
      const student = queue.shift();
      if (!student) return;
      const baseName = printShopBaseName(student.card, student.studentName);
      const verifyUrl = cardVerificationUrl(origin, student.card.token);
      qrFolder.file(`${baseName}.png`, await qrPngBlob(verifyUrl));
      const photo = student.photoUrl ? await downloadPhoto(student.photoUrl) : null;
      if (photo) {
        const fileName = `${baseName}.${photo.extension}`;
        photosFolder.file(fileName, photo.blob);
        photoFileNames.set(student.card.id, fileName);
      } else {
        missingPhotos.push(`${cardShortCode(student.card)} - ${student.studentName}`);
      }
      done += 1;
      onProgress?.(`جاري تجهيز ملف المطبعة: ${done} من ${students.length}`);
    }
  });
  await Promise.all(workers);

  const rows = buildPrintShopManifestRows(students, origin, photoFileNames);
  zip.file('بيانات الكارنيهات.xlsx', manifestWorkbookBytes(xlsx, rows, 'بيانات الكارنيهات'));

  zip.file('بيانات الطلاب.txt', students.map(printShopStudentText).join('\n\n'));

  onProgress?.('جاري ضغط ملف المطبعة...');
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const termPart = sanitizeFileNamePart(students[0]?.termLabel || '');
  return {
    blob,
    fileName: `كارنيهات-المطبعة${termPart && termPart !== 'طالب' ? `-${termPart}` : ''}.zip`,
    total: students.length,
    photosDownloaded: photoFileNames.size,
    missingPhotos,
  };
}

/**
 * Builds one student's print-shop ZIP, named by short code and student
 * name: بيانات الطالب.xlsx + بيانات الطالب.txt (code, name, university,
 * town only) + qr/<base>.png + photos/<base>.<ext>. No instructions file.
 */
export async function buildPrintShopStudentZip(
  student: PrintShopStudent,
  onProgress?: (message: string) => void,
): Promise<PrintShopStudentExportResult> {
  const origin = window.location.origin;
  const [{ default: JSZip }, xlsx] = await Promise.all([import('jszip'), import('xlsx')]);
  const zip = new JSZip();

  onProgress?.(`جاري تجهيز QR وصورة ${student.studentName} للمطبعة...`);
  const verifyUrl = cardVerificationUrl(origin, student.card.token);
  const [qrBlob, photo] = await Promise.all([
    qrPngBlob(verifyUrl),
    student.photoUrl ? downloadPhoto(student.photoUrl) : Promise.resolve(null),
  ]);
  const layout = printShopStudentPackageLayout(student, photo?.extension || '');
  zip.file(layout.qrFileName, qrBlob);
  if (photo) zip.file(layout.photoFileName, photo.blob);

  const photoFileNames = new Map<string, string>();
  if (photo) photoFileNames.set(student.card.id, layout.photoFileName);
  const [row] = buildPrintShopManifestRows([student], origin, photoFileNames);
  row.qrFileName = layout.qrFileName;
  zip.file(layout.dataFileName, manifestWorkbookBytes(xlsx, [row], 'بيانات الطالب'));

  const missingPhotos = photo
    ? []
    : [`${cardShortCode(student.card)} - ${student.studentName}`];
  zip.file(layout.textFileName, printShopStudentText(student));

  onProgress?.(`جاري ضغط ملف ${student.studentName} للمطبعة...`);
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  return {
    blob,
    fileName: layout.zipFileName,
    total: 1,
    photosDownloaded: photo ? 1 : 0,
    missingPhotos,
    photoDownloaded: Boolean(photo),
  };
}
