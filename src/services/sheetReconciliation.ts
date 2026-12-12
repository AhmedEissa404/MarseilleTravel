import {
  validateSpreadsheetFile,
  spreadsheetBytesLookValid,
  assertSheetSize,
  assertWorkbookSize,
  sanitizeSpreadsheetRows,
  MAX_SPREADSHEET_BYTES,
} from '../utils/fileGuards';
import { toLocalDateString } from '../utils/dates';

/**
 * Reads Hisham's weekly expenses workbook in the browser, and compares its
 * expense lines with what the app has for the same days.
 *
 * Nothing is uploaded and nothing is written back: the file is read in memory
 * from the File the person picked, and the result lives only on the screen.
 *
 * The workbook holds one sheet per week. Each week sheet has three blocks:
 * «الفلوس الخارجة» (what came in, including the subscription lines), «المصاريف
 * لكل يوم» (one row per day: amount and date), and «مصاريف جانبية». Only the
 * daily expense rows are compared; the subscription lines are reported so they
 * are not mistaken for differences.
 */

export interface SheetDayExpense {
  label: string;
  /** YYYY-MM-DD, or '' when the row has no readable date. */
  date: string;
  amount: number;
  note: string;
}

export interface SheetMoneyLine {
  label: string;
  amount: number;
}

export interface SheetWeek {
  sheetName: string;
  startDate: string;
  endDate: string;
  days: SheetDayExpense[];
  /** What the sheet itself adds up to, for checking the read against the sheet. */
  declaredExpenseTotal: number | null;
  /** Subscription lines: outside the comparison, reported so nobody counts them as a gap. */
  subscriptionLines: SheetMoneyLine[];
  sideExpenseLines: SheetMoneyLine[];
  settlement: number | null;
}

export interface ParsedWorkbook {
  weeks: SheetWeek[];
  /** Sheets that are not week sheets (the dashboard, the all-days list). */
  skipped: string[];
}

export interface AppExpenseRow {
  id: string;
  date: string;
  driverName: string;
  description: string;
  amount: number;
}

export type DayStatus = 'match' | 'differs' | 'sheet-only' | 'app-only';

export interface DayComparison {
  date: string;
  label: string;
  sheetAmount: number;
  appAmount: number;
  /** app minus sheet: positive means the app has more than the sheet. */
  difference: number;
  status: DayStatus;
  appRows: AppExpenseRow[];
}

export interface WeekComparison {
  days: DayComparison[];
  totalSheet: number;
  totalApp: number;
  totalDifference: number;
  sheetDayCount: number;
  appOnlyCount: number;
}

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .replace(/[\u064B-\u065F]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

function amountOf(value: unknown): number {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
  const cleaned = String(value)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[,،\sج.مEGPegpLEle]/g, '')
    .trim();
  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : 0;
}

function dateOf(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return toLocalDateString(value);
  if (typeof value === 'number' && value > 20000 && value < 80000) {
    // An Excel day serial that arrived without a date type.
    const ms = Math.round((value - 25569) * 86400 * 1000);
    const utc = new Date(ms);
    return toLocalDateString(new Date(utc.getTime() + utc.getTimezoneOffset() * 60000));
  }
  const text = String(value ?? '').trim();
  const match = text.match(/(\d{1,4})[\/\-.](\d{1,2})[\/\-.](\d{1,4})/);
  if (!match) return '';
  const [, a, b, c] = match;
  const pad = (n: string) => n.padStart(2, '0');
  if (a.length === 4) return `${a}-${pad(b)}-${pad(c)}`;
  const year = c.length <= 2 ? `20${c}` : c;
  return `${year}-${pad(b)}-${pad(a)}`;
}

function cellText(value: unknown): string {
  if (value instanceof Date) return toLocalDateString(value);
  return String(value ?? '').trim();
}

function findRow(rows: unknown[][], predicate: (first: string, all: string[]) => boolean, from = 0): number {
  for (let i = from; i < rows.length; i += 1) {
    const all = (rows[i] || []).map((cell) => normalizeText(cellText(cell)));
    if (predicate(all[0] || '', all)) return i;
  }
  return -1;
}

function firstDateInRow(row: unknown[]): string {
  for (const cell of row || []) {
    const value = dateOf(cell);
    if (value) return value;
  }
  return '';
}

function readWeekSheet(sheetName: string, rows: unknown[][]): SheetWeek | null {
  const moneyInIndex = findRow(rows, (first) => first.includes('الفلوس الخارجه'));
  const dailyIndex = findRow(rows, (first) => first.includes('المصاريف لكل يوم'));
  if (moneyInIndex < 0 || dailyIndex < 0) return null;

  const totalIndex = findRow(rows, (first) => first.includes('اجمالي المصاريف'), dailyIndex + 1);
  const settlementIndex = findRow(rows, (first) => first.includes('تسديد هشام'), moneyInIndex);
  const sideIndex = findRow(rows, (first) => first.includes('مصاريف جانبيه'), dailyIndex);
  const sideTotalIndex =
    sideIndex >= 0 ? findRow(rows, (first) => first.includes('اجمالي المصاريف الجانبيه'), sideIndex + 1) : -1;

  const days: SheetDayExpense[] = [];
  const lastDayRow = totalIndex > dailyIndex ? totalIndex : rows.length;
  for (let i = dailyIndex + 1; i < lastDayRow; i += 1) {
    const row = rows[i] || [];
    const label = cellText(row[0]);
    const amount = amountOf(row[1]);
    const date = dateOf(row[2]) || firstDateInRow(row.slice(2));
    if (!label && !amount && !date) continue;
    if (normalizeText(label) === 'اليوم') continue;
    if (!amount && !date) continue;
    days.push({ label, date, amount, note: cellText(row[3]) });
  }

  const subscriptionLines: SheetMoneyLine[] = [];
  const moneyEnd = settlementIndex > moneyInIndex ? settlementIndex : rows.length;
  for (let i = moneyInIndex + 1; i < moneyEnd; i += 1) {
    const row = rows[i] || [];
    const label = cellText(row[0]);
    const amount = amountOf(row[1]);
    if (amount > 0 && normalizeText(label).includes('اشتراكات')) {
      subscriptionLines.push({ label, amount });
    }
  }

  const sideExpenseLines: SheetMoneyLine[] = [];
  const sideEnd = sideTotalIndex > sideIndex ? sideTotalIndex : rows.length;
  for (let i = sideIndex + 1; i < sideEnd; i += 1) {
    const row = rows[i] || [];
    const label = cellText(row[0]);
    const amount = amountOf(row[1]);
    if (label && amount > 0) sideExpenseLines.push({ label, amount });
  }

  let startDate = '';
  let endDate = '';
  for (const row of rows) {
    const cells = (row || []).map((cell) => normalizeText(cellText(cell)));
    const startAt = cells.findIndex((cell) => cell.includes('بدايه الاسبوع'));
    if (startAt >= 0 && !startDate) startDate = firstDateInRow((row || []).slice(startAt + 1));
    const endAt = cells.findIndex((cell) => cell.includes('نهايه الاسبوع'));
    if (endAt >= 0 && !endDate) endDate = firstDateInRow((row || []).slice(endAt + 1));
  }
  const dated = days.filter((day) => day.date).map((day) => day.date).sort();
  if (!startDate && dated.length) startDate = dated[0];
  if (!endDate && dated.length) endDate = dated[dated.length - 1];

  return {
    sheetName,
    startDate,
    endDate,
    days,
    declaredExpenseTotal: totalIndex >= 0 ? amountOf((rows[totalIndex] || [])[1]) : null,
    subscriptionLines,
    sideExpenseLines,
    settlement: settlementIndex >= 0 ? amountOf((rows[settlementIndex] || [])[1]) : null,
  };
}

/** Reads every week sheet in the workbook. Never uploads, never writes. */
export async function parseHishamWorkbook(file: File | ArrayBuffer): Promise<ParsedWorkbook> {
  if (file instanceof File) {
    const refusal = validateSpreadsheetFile(file);
    if (refusal) throw new Error(refusal);
  } else if (file.byteLength > MAX_SPREADSHEET_BYTES) {
    throw new Error('الملف كبير أوي ومش هيتقرا. قسّمه أو اختار ملف أصغر.');
  }
  const buffer = file instanceof File ? await file.arrayBuffer() : file;
  if (file instanceof File && !spreadsheetBytesLookValid(file.name, new Uint8Array(buffer.slice(0, 8192)))) {
    throw new Error('الملف ده مش ملف إكسيل حقيقي. اختار ملف xlsx أو xls أو csv سليم.');
  }
  const { read, utils } = await import('xlsx');
  const workbook = read(buffer, { type: 'array', cellDates: true });
  assertWorkbookSize(workbook.SheetNames || []);
  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('الملف فاضي أو مفيش فيه ولا ورقة.');
  }

  const weeks: SheetWeek[] = [];
  const skipped: string[] = [];
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet) continue;
    const rows = utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null });
    assertSheetSize(rows, `ورقة «${name}»`);
    const week = readWeekSheet(name, rows);
    if (week) weeks.push(week);
    else skipped.push(name);
  }

  if (weeks.length === 0) {
    throw new Error('مفيش في الملف ورقة فيها «المصاريف لكل يوم» و«الفلوس الخارجة». ده مش شكل شيت هشام.');
  }
  return { weeks, skipped };
}

/** The sheet's days against the app's recorded expenses, day by day. */
export function compareWeekToApp(week: SheetWeek, appRows: AppExpenseRow[]): WeekComparison {
  const byDate = new Map<string, AppExpenseRow[]>();
  for (const row of appRows) {
    const key = (row.date || '').slice(0, 10);
    if (!key) continue;
    const list = byDate.get(key) || [];
    list.push(row);
    byDate.set(key, list);
  }

  const days: DayComparison[] = [];
  const seen = new Set<string>();

  for (const day of week.days) {
    if (!day.date) continue;
    const rows = byDate.get(day.date) || [];
    const appAmount = Math.round(rows.reduce((sum, row) => sum + (row.amount || 0), 0) * 100) / 100;
    const sheetAmount = Math.round(day.amount * 100) / 100;
    const difference = Math.round((appAmount - sheetAmount) * 100) / 100;
    let status: DayStatus;
    if (sheetAmount === 0 && appAmount === 0) status = 'match';
    else if (appAmount === 0) status = 'sheet-only';
    else if (sheetAmount === 0) status = 'app-only';
    else status = Math.abs(difference) < 0.5 ? 'match' : 'differs';
    days.push({ date: day.date, label: day.label, sheetAmount, appAmount, difference, status, appRows: rows });
    seen.add(day.date);
  }

  const appOnly: DayComparison[] = [];
  const start = week.startDate;
  const end = week.endDate;
  if (start && end) {
    for (const [date, rows] of byDate) {
      if (seen.has(date) || date < start || date > end) continue;
      const appAmount = Math.round(rows.reduce((sum, row) => sum + (row.amount || 0), 0) * 100) / 100;
      if (appAmount === 0) continue;
      appOnly.push({
        date,
        label: '',
        sheetAmount: 0,
        appAmount,
        difference: appAmount,
        status: 'app-only',
        appRows: rows,
      });
    }
  }

  const allDays = days.concat(appOnly).sort((a, b) => a.date.localeCompare(b.date));
  const totalSheet = Math.round(allDays.reduce((sum, day) => sum + day.sheetAmount, 0) * 100) / 100;
  const totalApp = Math.round(allDays.reduce((sum, day) => sum + day.appAmount, 0) * 100) / 100;

  return {
    days: allDays,
    totalSheet,
    totalApp,
    totalDifference: Math.round((totalApp - totalSheet) * 100) / 100,
    sheetDayCount: days.filter((day) => day.sheetAmount > 0).length,
    appOnlyCount: appOnly.length,
  };
}

export const STATUS_LABELS: Record<DayStatus, string> = {
  match: 'زي بعض',
  differs: 'مختلف',
  'sheet-only': 'البرنامج مافيهوش حاجة',
  'app-only': 'مش في الشيت',
};

function dayTitle(day: DayComparison): string {
  const [y, m, d] = day.date.split('-');
  return d && m && y ? `${d}/${m}/${y}` : day.date;
}

/** The rows that go into the exported file, kept separate so they can be checked. */
export function buildComparisonRows(week: SheetWeek, comparison: WeekComparison): (string | number)[][] {
  const rows: (string | number)[][] = [];
  rows.push(['مطابقة شيت هشام مع البرنامج']);
  rows.push([`الورقة: ${week.sheetName}`]);
  rows.push([`من ${week.startDate} إلى ${week.endDate}`]);
  rows.push([]);
  rows.push(['التاريخ', 'اليوم في الشيت', 'الشيت', 'البرنامج', 'الفرق', 'الحالة']);
  for (const day of comparison.days) {
    rows.push([
      dayTitle(day),
      day.label,
      day.sheetAmount,
      day.appAmount,
      day.difference,
      STATUS_LABELS[day.status],
    ]);
  }
  rows.push(['الإجمالي', '', comparison.totalSheet, comparison.totalApp, comparison.totalDifference, '']);
  rows.push([]);
  rows.push(['سطور البرنامج تحت كل يوم مختلف']);
  for (const day of comparison.days) {
    if (day.status === 'match' || day.appRows.length === 0) continue;
    for (const row of day.appRows) {
      rows.push([dayTitle(day), row.driverName, row.description, row.amount]);
    }
  }
  if (week.subscriptionLines.length > 0) {
    rows.push([]);
    rows.push(['سطور الاشتراكات في الشيت (مش داخلة المقارنة)']);
    for (const line of week.subscriptionLines) rows.push([line.label, line.amount]);
  }
  if (week.sideExpenseLines.length > 0) {
    rows.push([]);
    rows.push(['مصاريف جانبية في الشيت (مش داخلة المقارنة)']);
    for (const line of week.sideExpenseLines) rows.push([line.label, line.amount]);
  }
  return rows;
}

/** Writes the comparison to an Excel file on the person's device. */
export async function exportComparisonToExcel(week: SheetWeek, comparison: WeekComparison, fileName: string): Promise<void> {
  const { utils, writeFile } = await import('xlsx');
  const sheet = utils.aoa_to_sheet(sanitizeSpreadsheetRows(buildComparisonRows(week, comparison)));
  sheet['!cols'] = [{ wch: 14 }, { wch: 18 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 22 }];
  sheet['!views'] = [{ RTL: true }];
  const workbook = utils.book_new();
  utils.book_append_sheet(workbook, sheet, 'المطابقة');
  writeFile(workbook, fileName);
}
