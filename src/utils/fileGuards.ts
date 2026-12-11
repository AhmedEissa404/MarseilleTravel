/**
 * Upload guards and spreadsheet-export sanitization.
 *
 * Every file the app reads (receipt image, watermark, Excel/CSV import,
 * backup JSON, Google Sheets CSV) passes through here first, so a huge or
 * wrong-type file is refused with one clear Arabic sentence before any
 * parser touches it. Every spreadsheet the app writes passes through the
 * sanitizer, so a name or note that starts with a formula character can
 * never become a live formula when the file is opened.
 */

export const MAX_RECEIPT_IMAGE_BYTES = 5_000_000;
export const MAX_WATERMARK_IMAGE_BYTES = 2_000_000;
export const MAX_SPREADSHEET_BYTES = 10_000_000;
export const MAX_BACKUP_JSON_BYTES = 50_000_000;
export const MAX_SHEET_ROWS = 20_000;
export const MAX_SHEET_COLUMNS = 100;
export const MAX_WORKBOOK_SHEETS = 100;

export interface FileLike {
  name: string;
  size: number;
  type?: string;
}

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'];
const SPREADSHEET_EXTENSIONS = ['.xlsx', '.xls', '.csv'];

function extensionOf(name: string): string {
  const dot = (name || '').toLowerCase().lastIndexOf('.');
  return dot >= 0 ? name.toLowerCase().slice(dot) : '';
}

function mb(bytes: number): string {
  return `${Math.round(bytes / 1_000_000)} ميجا`;
}

/** Returns an Arabic refusal sentence, or null when the image may be read. */
export function validateImageFile(
  file: FileLike,
  maxBytes = MAX_RECEIPT_IMAGE_BYTES
): string | null {
  if (!file || !file.size) return 'الملف فاضي. اختار صورة تانية.';
  if (file.size > maxBytes) {
    return `الصورة كبيرة أوي (أكتر من ${mb(maxBytes)}). صغّرها أو اختار صورة أصغر.`;
  }
  const typeOk = !!file.type && IMAGE_TYPES.has(file.type.toLowerCase());
  const extOk = IMAGE_EXTENSIONS.includes(extensionOf(file.name));
  if (!typeOk && !extOk) {
    return 'اختار صورة PNG أو JPG أو WebP بس.';
  }
  // A renamed file must not pass on extension alone when the browser
  // reports a clearly different type (e.g. an SVG or HTML file).
  if (file.type && !typeOk && file.type !== 'application/octet-stream') {
    return 'اختار صورة PNG أو JPG أو WebP بس.';
  }
  return null;
}

/** Magic-byte check for images: PNG, JPEG and WebP signatures only. */
export function imageBytesLookValid(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (png.every((b, i) => bytes[i] === b)) return true;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return true;
  const riff = String.fromCharCode(...bytes.slice(0, 4));
  const webp = String.fromCharCode(...bytes.slice(8, 12));
  return riff === 'RIFF' && webp === 'WEBP';
}

/** Returns an Arabic refusal sentence, or null when the sheet may be read. */
export function validateSpreadsheetFile(file: FileLike): string | null {
  if (!file || !file.size) return 'الملف فاضي. اختار ملف إكسيل تاني.';
  if (file.size > MAX_SPREADSHEET_BYTES) {
    return `الملف كبير أوي (أكتر من ${mb(MAX_SPREADSHEET_BYTES)}). قسّمه أو اختار ملف أصغر.`;
  }
  if (!SPREADSHEET_EXTENSIONS.includes(extensionOf(file.name))) {
    return 'اختار ملف إكسيل بصيغة xlsx أو xls أو csv بس.';
  }
  return null;
}

/**
 * Content check before the spreadsheet parser runs: .xlsx is a zip (PK),
 * legacy .xls is an OLE container, and .csv must be plain text with no NUL
 * bytes. Anything else is refused instead of being handed to the parser.
 */
export function spreadsheetBytesLookValid(name: string, bytes: Uint8Array): boolean {
  if (bytes.length === 0) return false;
  const ext = extensionOf(name);
  if (ext === '.xlsx') return bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (ext === '.xls') {
    return bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  }
  if (ext === '.csv') return !bytes.slice(0, 8192).includes(0);
  return false;
}

/** Returns an Arabic refusal sentence, or null when the backup may be read. */
export function validateBackupJsonFile(file: FileLike): string | null {
  if (!file || !file.size) return 'الملف فاضي. اختار ملف النسخة الاحتياطية تاني.';
  if (file.size > MAX_BACKUP_JSON_BYTES) {
    return `ملف النسخة كبير أوي (أكتر من ${mb(MAX_BACKUP_JSON_BYTES)}) ومش هيتقرا.`;
  }
  if (extensionOf(file.name) !== '.json') {
    return 'يرجى اختيار ملف بصيغة JSON فقط.';
  }
  return null;
}

/** Throws an Arabic error when a parsed sheet is unreasonably large. */
export function assertSheetSize(rows: unknown[][], label = 'الشيت'): void {
  if (rows.length > MAX_SHEET_ROWS) {
    throw new Error(`${label} فيه صفوف كتير أوي (أكتر من ${MAX_SHEET_ROWS} صف). قسّمه وحاول تاني.`);
  }
  for (const row of rows) {
    if (Array.isArray(row) && row.length > MAX_SHEET_COLUMNS) {
      throw new Error(`${label} فيه أعمدة كتير أوي (أكتر من ${MAX_SHEET_COLUMNS} عمود).`);
    }
  }
}

export function assertWorkbookSize(sheetNames: string[]): void {
  if (sheetNames.length > MAX_WORKBOOK_SHEETS) {
    throw new Error(`الملف فيه ورق كتير أوي (أكتر من ${MAX_WORKBOOK_SHEETS} ورقة).`);
  }
}

/**
 * Formula-injection guard for exported cells. A text value whose first
 * meaningful character is =, +, -, @, tab or carriage return is prefixed
 * with an apostrophe, which Excel/Sheets show as plain text. Real numbers
 * (including negative amounts) are untouched.
 */
export function sanitizeSpreadsheetCell<T>(value: T): T {
  if (typeof value !== 'string') return value;
  const trimmed = value.replace(/^[\s\u00a0]+/, '');
  if (/^[=+\-@\t\r]/.test(trimmed) || /^[\t\r]/.test(value)) {
    return (`'${value}` as unknown) as T;
  }
  return value;
}

export function sanitizeSpreadsheetRows<T extends unknown[][]>(rows: T): T {
  return rows.map((row) =>
    Array.isArray(row) ? row.map((cell) => sanitizeSpreadsheetCell(cell)) : row
  ) as T;
}

export function sanitizeSpreadsheetRecords<T extends Record<string, unknown>>(records: T[]): T[] {
  return records.map((record) => {
    const clean: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(record)) {
      clean[key] = sanitizeSpreadsheetCell(value);
    }
    return clean as T;
  });
}
