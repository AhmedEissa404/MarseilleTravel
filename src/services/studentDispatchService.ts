import {
  validateSpreadsheetFile,
  spreadsheetBytesLookValid,
  assertSheetSize,
  MAX_SPREADSHEET_BYTES,
} from '../utils/fileGuards';
import { arabicUserError, logUserError } from './notify';
import {
  StudentRegistration,
  DispatchLine,
  StudentDispatchSettings,
  BusTripAssignment,
  TimeSlotConfig,
} from '../types/studentDispatch';
import type { FormRegistration, FormRegistrationInput, StudentSubscription, StudentSubscriptionInput } from '../types';
import {
  effectiveSubscriptionAmounts,
  subscriptionRemaining,
} from '../utils/subscriptionAmounts';
import { studentIdentityKey } from '../utils/studentCard';

export {
  effectiveSubscriptionAmounts,
  effectiveSubscriptionPrice,
  subscriptionRemaining,
  subscriptionStatus,
  SUBSCRIPTION_STATUS_LABEL,
} from '../utils/subscriptionAmounts';
export type { EffectiveSubscriptionAmounts, SubscriptionStatus } from '../utils/subscriptionAmounts';

export const STORAGE_DISPATCH_SETTINGS = 'marsilia_student_dispatch_settings';
export const STORAGE_DISPATCH_DATA_PREFIX = 'marsilia_student_dispatch_';
export const STORAGE_DISPATCH_BUSES_PREFIX = 'marsilia_student_buses_';

export const DEFAULT_DISPATCH_SETTINGS: StudentDispatchSettings = {
  googleSheetUrl: '',
  dispatchGoogleSheetUrl: '',
  subscriptionFormGoogleSheetUrl:
    'https://docs.google.com/spreadsheets/d/1Fx0bz0W6406C9sXy1YwIpT-bkzUI45LO_YV8rhrSEwg/edit',
  subscriptionFormSheetVersion: 1,
  universities: [
    'جامعة الدلتا للعلوم والتكنولوجيا',
    'جامعة حورس مصر',
    'جامعة المنصورة الأهلية',
    'جامعة المنصورة الجديدة',
    'جامعة المنصورة (العادية)',
  ],
  timeSlots: [
    { id: '1', time: '06:30 ص', label: '06:30 صباحاً', isActive: true },
    { id: '2', time: '07:15 ص', label: '07:15 صباحاً', isActive: true },
    { id: '3', time: '08:45 ص', label: '08:45 صباحاً', isActive: true },
  ],
  lines: [
    {
      id: 'line-mit-ghamr',
      name: 'خط ميت غمر',
      defaultDriverId: '',
      defaultVehicleId: '',
      stations: [
        { id: 'st-1', name: 'ميت غمر', order: 1 },
        { id: 'st-2', name: 'صهرجت الكبرى', order: 2 },
        { id: 'st-3', name: 'ميت ناجي', order: 3 },
        { id: 'st-4', name: 'ميت الفرماوي', order: 4 },
        { id: 'st-5', name: 'كفر شكر', order: 5 },
        { id: 'st-6', name: 'بنها', order: 6 },
      ],
    },
    {
      id: 'line-mit-elamel',
      name: 'خط ميت العامل',
      defaultDriverId: '',
      defaultVehicleId: '',
      stations: [
        { id: 'st-11', name: 'ميت العامل', order: 1 },
        { id: 'st-12', name: 'السنبلاوين', order: 2 },
        { id: 'st-13', name: 'شبرا قبالة', order: 3 },
        { id: 'st-14', name: 'أجا', order: 4 },
        { id: 'st-15', name: 'نوسا الغيط', order: 5 },
        { id: 'st-16', name: 'سندوب', order: 6 },
        { id: 'st-17', name: 'المنصورة', order: 7 },
      ],
    },
  ],
};

export function migrateDispatchSettings(parsed: any): StudentDispatchSettings {
  const base = parsed && typeof parsed === 'object' ? parsed : {};
  return {
    ...DEFAULT_DISPATCH_SETTINGS,
    ...base,
    // The one old link was the lines form (فورم الخطوط): it migrates there.
    // فورم الاشتراك is a different form and starts empty.
    dispatchGoogleSheetUrl: base.dispatchGoogleSheetUrl ?? base.googleSheetUrl ?? '',
    // New term (2026-12-29): settings saved before version 1 still point at
    // the previous term sheet, so move them once; later edits are kept.
    subscriptionFormGoogleSheetUrl:
      (base.subscriptionFormSheetVersion ?? 0) >= 1
        ? (base.subscriptionFormGoogleSheetUrl ?? '')
        : DEFAULT_DISPATCH_SETTINGS.subscriptionFormGoogleSheetUrl,
    subscriptionFormSheetVersion: 1,
    googleSheetUrl: base.dispatchGoogleSheetUrl ?? base.googleSheetUrl ?? '',
    lines: base.lines && base.lines.length > 0 ? base.lines : DEFAULT_DISPATCH_SETTINGS.lines,
    timeSlots: base.timeSlots && base.timeSlots.length > 0 ? base.timeSlots : DEFAULT_DISPATCH_SETTINGS.timeSlots,
    universities: base.universities && base.universities.length > 0 ? base.universities : DEFAULT_DISPATCH_SETTINGS.universities,
  };
}

export function getDispatchSettings(): StudentDispatchSettings {
  try {
    const raw = localStorage.getItem(STORAGE_DISPATCH_SETTINGS);
    if (!raw) return DEFAULT_DISPATCH_SETTINGS;
    return migrateDispatchSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_DISPATCH_SETTINGS;
  }
}

export function saveDispatchSettings(settings: StudentDispatchSettings): void {
  try {
    localStorage.setItem(STORAGE_DISPATCH_SETTINGS, JSON.stringify({
      ...settings,
      // Keep the legacy key pointing at the lines form for older builds.
      googleSheetUrl: settings.dispatchGoogleSheetUrl || '',
    }));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('marsilia-dispatch-settings-changed'));
    }
  } catch (e) {
    console.error('Failed to save dispatch settings:', e);
  }
}

export function getStoredDispatchData(date: string): StudentRegistration[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_DISPATCH_DATA_PREFIX}${date}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveStoredDispatchData(date: string, records: StudentRegistration[]): void {
  try {
    localStorage.setItem(`${STORAGE_DISPATCH_DATA_PREFIX}${date}`, JSON.stringify(records));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('marsilia-dispatch-data-changed', { detail: { date } }));
    }
  } catch (e) {
    console.error('Failed to save dispatch data:', e);
  }
}

export function clearStoredDispatchData(date: string): void {
  try {
    localStorage.removeItem(`${STORAGE_DISPATCH_DATA_PREFIX}${date}`);
    localStorage.removeItem(`${STORAGE_DISPATCH_BUSES_PREFIX}${date}`);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('marsilia-dispatch-data-changed', { detail: { date } }));
    }
  } catch (e) {
    console.error('Failed to clear dispatch data:', e);
  }
}

export function getStoredBusTrips(date: string): BusTripAssignment[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_DISPATCH_BUSES_PREFIX}${date}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveStoredBusTrips(date: string, trips: BusTripAssignment[]): void {
  try {
    localStorage.setItem(`${STORAGE_DISPATCH_BUSES_PREFIX}${date}`, JSON.stringify(trips));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('marsilia-dispatch-buses-changed', { detail: { date } }));
    }
  } catch (e) {
    console.error('Failed to save bus trips:', e);
  }
}

/**
 * Extracts Google Sheet ID from any standard Google Sheet URL.
 */
export function extractGoogleSheetId(url: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) {
    return match[1];
  }
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function getGoogleSheetCsvExportUrl(url: string): string | null {
  const sheetId = extractGoogleSheetId(url);
  if (!sheetId) return null;
  return `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv`;
}

export function cleanPhoneNumber(rawPhone: string): string {
  if (!rawPhone) return '';
  const digits = String(rawPhone).replace(/\D/g, '');
  if (digits.startsWith('20') && digits.length === 12) {
    return '0' + digits.slice(2);
  }
  return digits;
}

export function normalizeText(text: string): string {
  if (!text) return '';
  return text
    .trim()
    .replace(/[أإآ]/g, 'ا')
    .replace(/[ة]/g, 'ه')
    .replace(/[ى]/g, 'ي')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Matches a station string specifically to either 'line-mit-ghamr' or 'line-mit-elamel'
 */
export function findMatchingLine(stationName: string, lines: DispatchLine[]): DispatchLine | null {
  const normStation = normalizeText(stationName);
  // An empty/unknown station must not default to some line: every station
  // name "includes" the empty string, which used to pick a wrong line.
  if (normStation.length < 2) return null;

  // Check Mit Ghamr line stations
  const mitGhamrLine = lines.find((l) => l.id === 'line-mit-ghamr') || lines[0];
  const mitElAmelLine = lines.find((l) => l.id === 'line-mit-elamel') || lines[1];

  if (mitElAmelLine) {
    for (const st of mitElAmelLine.stations) {
      const normSt = normalizeText(st.name);
      if (normStation.includes(normSt) || normSt.includes(normStation)) {
        return mitElAmelLine;
      }
    }
  }

  if (mitGhamrLine) {
    for (const st of mitGhamrLine.stations) {
      const normSt = normalizeText(st.name);
      if (normStation.includes(normSt) || normSt.includes(normStation)) {
        return mitGhamrLine;
      }
    }
  }

  // Common keywords check
  if (normStation.includes('عامل') || normStation.includes('سنبلاوين') || normStation.includes('اجا') || normStation.includes('منصور')) {
    return mitElAmelLine || null;
  }

  return null;
}

/**
 * فورم الخطوط asks اختيار الخط first (ميت غمر / ميت العامل). When the student
 * answered it, that choice is the line — even if the station they picked sits
 * on the other line, the station is kept as written. Returns null when the
 * answer is absent or unrecognized so old sheets fall back to station matching.
 */
export function findChosenLine(rawChoice: string, lines: DispatchLine[]): DispatchLine | null {
  const norm = normalizeText(rawChoice).replace(/^خط\s+/, '');
  if (!norm) return null;

  const byId = (id: string) => lines.find((l) => l.id === id) || null;
  if (norm.includes('ميت العامل')) return byId('line-mit-elamel');
  if (norm.includes('ميت غمر')) return byId('line-mit-ghamr');

  // A renamed line in settings still matches by its own name, with or without خط.
  for (const line of lines) {
    const lineName = normalizeText(line.name).replace(/^خط\s+/, '');
    if (lineName && (norm === lineName || norm.includes(lineName))) return line;
  }
  return null;
}

const westernDigits = (value: string) => value
  .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
  .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));

/**
 * Minutes since midnight for an Excel/Sheets time fraction, or null.
 * Sheets can export a time-only cell as its fraction of a day instead of
 * text: 08:45 arrives as 0.36458333333333326, not «08:45 صباحاً».
 */
function fractionSlotMinutes(rawSlot: string | number): number | null {
  let fraction: number | null = null;
  if (typeof rawSlot === 'number') {
    fraction = rawSlot;
  } else {
    const text = westernDigits(String(rawSlot || '')).trim().replace(/[٫,]/g, '.');
    if (/^(?:0(?:\.\d+)?|\.\d+)$/.test(text)) fraction = Number(text);
  }
  if (fraction === null || !Number.isFinite(fraction) || fraction < 0 || fraction >= 1) {
    return null;
  }
  return Math.round(fraction * 24 * 60) % (24 * 60);
}

/** Minutes since midnight for any written slot shape, or null. */
function slotMinutes(rawSlot: string | number): number | null {
  const fractionMinutes = fractionSlotMinutes(rawSlot);
  if (fractionMinutes !== null) return fractionMinutes;
  const text = westernDigits(String(rawSlot || ''));
  const match = text
    .replace(/[٫.]/g, ':')
    .match(/(\d{1,2})\s*:\s*(\d{2})/);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  // «08:45 م» is the evening, never the morning slot: the ص/م (or AM/PM)
  // suffix decides, so an evening rider cannot land on the morning tab.
  if (hours <= 12) {
    if (/(^|\s)(م|مساءً?|pm)(\s|$)/i.test(text)) hours = hours === 12 ? 12 : hours + 12;
    else if (/(^|\s)(ص|صباحاً?|am)(\s|$)/i.test(text)) hours = hours % 12;
  }
  return hours * 60 + minutes;
}

function formatSlotMinutes(minutes: number): string {
  const hours24 = Math.floor(minutes / 60);
  const mins = minutes % 60;
  const suffix = hours24 < 12 ? 'ص' : 'م';
  const hours12 = hours24 % 12 || 12;
  return `${String(hours12).padStart(2, '0')}:${String(mins).padStart(2, '0')} ${suffix}`;
}

/**
 * One canonical slot string whatever the form wrote: «06:30 صباحاً»,
 * «6:30», «٦:٣٠ ص», «6.30 AM» and the Sheets day fraction 0.2708333 all
 * land on the settings slot «06:30 ص», so the rider matches the time tab
 * the screen filters by.
 */
export function normalizeTimeSlot(
  rawSlot: string | number,
  availableSlots: TimeSlotConfig[]
): string {
  if (rawSlot === '' || rawSlot === null || rawSlot === undefined || String(rawSlot).trim() === '') {
    // No slot written means no slot: never invent the first morning slot.
    return '';
  }
  const minutes = slotMinutes(rawSlot);
  if (minutes !== null) {
    const match = availableSlots.find(
      (slot) => slotMinutes(slot.time) === minutes || slotMinutes(slot.label) === minutes
    );
    if (match) return match.time;
    return formatSlotMinutes(minutes);
  }
  const norm = normalizeText(westernDigits(String(rawSlot)));
  for (const slot of availableSlots) {
    if (norm.includes(normalizeText(slot.time)) || norm.includes(normalizeText(slot.label))) {
      return slot.time;
    }
  }
  return '';
}

/** Stored riders from older syncs may carry a non-canonical slot; fix on read. */
export function canonicalizeDispatchRiders(
  riders: StudentRegistration[],
  settings: StudentDispatchSettings
): StudentRegistration[] {
  return riders.map((rider) => ({
    ...rider,
    timeSlot: normalizeTimeSlot(rider.timeSlot ?? '', settings.timeSlots),
  }));
}

/**
 * Where the dispatch screen should look after a sync so the synced names are
 * actually on screen: keep the current line/time when it has riders, else
 * jump to the first synced rider's line/time. Null when there are no riders.
 */
export function dispatchVisibilityTarget(
  riders: StudentRegistration[],
  selectedLineId: string,
  selectedSlot: string,
  settings: StudentDispatchSettings
): { lineId: string; timeSlot: string } | null {
  const canonical = canonicalizeDispatchRiders(riders, settings)
    .filter((rider) => rider.lineId && rider.timeSlot);
  if (canonical.length === 0) return null;
  const wantedSlot = normalizeTimeSlot(selectedSlot, settings.timeSlots);
  const visible = canonical.some(
    (rider) => rider.lineId === selectedLineId && rider.timeSlot === wantedSlot
  );
  if (visible) return { lineId: selectedLineId, timeSlot: wantedSlot };
  const first = canonical.find((rider) => rider.lineId) || canonical[0];
  return { lineId: first.lineId || selectedLineId, timeSlot: first.timeSlot };
}

/**
 * His collector sheets carry the header on row 4, with a count strip above it,
 * and a Google Forms export carries it on row 1. Read the first dozen rows and
 * take the one that looks most like a header instead of assuming the first.
 */
export function findHeaderRowIndex(rows: any[][]): number {
  const hints = ['اسم', 'طالب', 'موبايل', 'جامع', 'سعر', 'مدفوع', 'بلد', 'اشتراك', 'تاريخ'];
  let bestIndex = 0;
  let bestScore = 0;
  const limit = Math.min(rows.length, 12);

  for (let i = 0; i < limit; i += 1) {
    const cells = (rows[i] || []).map((cell) => normalizeText(String(cell ?? '')));
    if (cells.length === 0) continue;
    const score = hints.filter((hint) => cells.some((cell) => cell.includes(hint))).length;
    if (score > bestScore) {
      bestScore = score;
      bestIndex = i;
    }
  }

  return bestScore >= 2 ? bestIndex : 0;
}

/** "4,000" / "4000.00" / "٤٠٠٠" / "4000 ج.م" -> 4000 */
export function parseMoney(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? Math.round(raw * 100) / 100 : 0;
  const text = String(raw ?? '').trim();
  if (!text) return 0;
  const western = text.replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
  const cleaned = western.replace(/[^\d.-]/g, '');
  const value = Number(cleaned);
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
}

/** A cell from his sheet, as YYYY-MM-DD. Empty when it is not a date we know. */
/** Day-first d/m/Y (his sheets); swaps only when month-first is the only
 * reading that can be a real date, and rejects impossible dates outright
 * so an invalid value never reaches a date column. */
function sheetDayMonthYear(a: number, b: number, year: number): [number, number, number] | null {
  let day = a; let month = b;
  if (month > 12 && day <= 12) { day = b; month = a; }
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) return null;
  return [year, month, day];
}

export function parseSheetDate(raw: unknown): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return `${raw.getFullYear()}-${String(raw.getMonth() + 1).padStart(2, '0')}-${String(raw.getDate()).padStart(2, '0')}`;
  }
  const text = String(raw ?? '').trim();
  if (!text) return '';
  const western = westernDigits(text);
  const iso = western.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    const parts = sheetDayMonthYear(Number(iso[3]), Number(iso[2]), Number(iso[1]));
    if (!parts) return '';
    return `${parts[0]}-${String(parts[1]).padStart(2, '0')}-${String(parts[2]).padStart(2, '0')}`;
  }
  const dmy = western.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (dmy) {
    const parts = sheetDayMonthYear(Number(dmy[1]), Number(dmy[2]), Number(dmy[3]));
    if (!parts) return '';
    return `${parts[0]}-${String(parts[1]).padStart(2, '0')}-${String(parts[2]).padStart(2, '0')}`;
  }
  return '';
}

/**
 * A Google Form timestamp as stored in submitted_at (timestamptz).
 * The sheet CSV writes it in the sheet locale — day-first d/m/Y H:M:S for
 * Ahmed's form — which Postgres reads month-first and rejects whenever
 * the day is past the 12th («في قيمة مش مقبولة»). Normalize to ISO here;
 * an unreadable timestamp becomes null, never a rejected row.
 */
export function parseSheetTimestamp(raw: unknown): string | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) return raw.toISOString();
  const text = westernDigits(String(raw ?? '').trim());
  if (!text) return null;
  const time = text.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(ص|م|AM|PM)?/i);
  let hour = time ? Number(time[1]) : 0;
  const minute = time ? Number(time[2]) : 0;
  const second = time?.[3] ? Number(time[3]) : 0;
  const meridiem = time?.[4] || '';
  if (/م|PM/i.test(meridiem) && hour < 12) hour += 12;
  if (/ص|AM/i.test(meridiem) && hour === 12) hour = 0;
  if (hour > 23 || minute > 59 || second > 59) return null;
  const date = parseSheetDate(text);
  if (!date) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  // Sheet wall-clock is Cairo time; keep the instant honest for ordering.
  return `${date}T${pad(hour)}:${pad(minute)}:${pad(second)}+02:00`;
}

function findColumn(header: string[], hints: string[], notHints: string[] = []): number {
  const wanted = hints.map(normalizeText);
  const unwanted = notHints.map(normalizeText);
  for (let i = 0; i < header.length; i += 1) {
    const cell = header[i];
    if (!cell) continue;
    if (unwanted.some((bad) => cell.includes(bad))) continue;
    if (wanted.some((hint) => cell.includes(hint))) return i;
  }
  return -1;
}

/**
 * Parses raw rows from Google Sheet or Excel with deduplication.
 *
 * Reads the money columns his collector sheets carry, so a pasted sheet brings
 * the price, what was paid and who collected it, not only the name and phone.
 */
export function parseStudentRows(
  rows: any[][],
  settings: StudentDispatchSettings
): {
  registrations: StudentRegistration[];
  totalRawRows: number;
  duplicateCount: number;
  /** Rows with a الموعد column but no readable slot: skipped, never defaulted. */
  skippedCount: number;
  headerRowIndex: number;
} {
  if (!rows || rows.length < 2) {
    return { registrations: [], totalRawRows: 0, duplicateCount: 0, skippedCount: 0, headerRowIndex: 0 };
  }

  const headerRowIndex = findHeaderRowIndex(rows);
  const header = (rows[headerRowIndex] || []).map((cell) => normalizeText(String(cell ?? '')));

  const timestampCol = findColumn(header, ['تاريخ', 'طابع', 'وقت', 'timestamp']);
  const studentNumberCol = findColumn(header, ['رقم الطالب', 'رقم الكارنيه', 'كود الطالب', 'student number', 'id number']);
  const priceCol = findColumn(header, ['سعر', 'price'], ['مدفوع']);
  const paidCol = findColumn(header, ['المدفوع', 'مدفوع', 'paid'], ['سعر', 'بعد', 'مسترد', 'باقي']);
  const paymentMethodCol = findColumn(header, ['طريقه الدفع', 'طريقة الدفع', 'payment method']);
  const collectedByCol = findColumn(header, ['المستلم', 'استلم', 'receiver', 'collected']);
  const typeCol = findColumn(header, ['نوع الاشتراك', 'نوع', 'subscription type']);
  const idCardCol = findColumn(header, ['كارنيه', 'كارت', 'id card']);
  const notesCol = findColumn(header, ['ملاحظات', 'notes']);
  const nameCol = findColumn(header, ['اسم', 'طالب', 'name'], ['جامع', 'محط', 'رقم', 'كود']);
  const phoneCol = findColumn(header, ['موبايل', 'هاتف', 'تليفون', 'phone', 'mobile']);
  const universityCol = findColumn(header, ['جامع', 'university', 'كليه']);
  const stationCol = findColumn(header, ['بلد', 'محط', 'مكان', 'ركوب', 'نزول', 'station', 'pickup', 'town']);
  const timeSlotCol = findColumn(header, ['ميعاد', 'موعد', 'فتره', 'slot']);
  // فورم الخطوط first question. 'اختيار' alone is enough; a bare 'خط' would
  // also match unrelated headers, so it is not a hint.
  const lineChoiceCol = findColumn(header, ['اختيار الخط', 'اختيار', 'line choice', 'choose line']);

  const nameIdx = nameCol === -1 ? 1 : nameCol;
  const phoneIdx = phoneCol === -1 ? 2 : phoneCol;
  const universityIdx = universityCol === -1 ? 3 : universityCol;
  const stationIdx = stationCol === -1 ? 4 : stationCol;
  const slotIdx = timeSlotCol === -1 ? 5 : timeSlotCol;

  const dataRows = rows.slice(headerRowIndex + 1);
  let duplicateCount = 0;
  let skippedCount = 0;
  const riderMap = new Map<string, StudentRegistration>();

  dataRows.forEach((row, idx) => {
    const studentName = String(row[nameIdx] || '').trim();
    const rawPhone = String(row[phoneIdx] || '').trim();
    if (!studentName && !rawPhone) return;

    const cleanPhone = cleanPhoneNumber(rawPhone);
    const stationText = String(row[stationIdx] || '').trim();
    const rawStation = stationText || 'غير محدد';
    const rawUni = String(row[universityIdx] || '').trim() || 'جامعة غير محددة';
    const rawSlot = timeSlotCol !== -1 ? (row[slotIdx] ?? '') : '';
    const normalizedSlot = normalizeTimeSlot(rawSlot, settings.timeSlots);
    // فورم الخطوط has a الموعد column: a row with no readable slot is
    // skipped and counted, never parked on the 06:30 tab. Ledger sheets
    // without a slot column are unaffected (a subscription has no slot).
    if (timeSlotCol !== -1 && !normalizedSlot) { skippedCount += 1; return; }
    // اختيار الخط wins when answered; station matching is the fallback for
    // sheets without that question. An empty/unknown station matches no
    // line instead of defaulting to a wrong one.
    const chosenLine = lineChoiceCol !== -1
      ? findChosenLine(String(row[lineChoiceCol] || ''), settings.lines)
      : null;
    const matchedLine = chosenLine || findMatchingLine(stationText, settings.lines);
    const rawDate = timestampCol !== -1 ? row[timestampCol] : '';

    const record: StudentRegistration = {
      id: `reg-${idx + 1}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: String(rawDate || '').trim() || new Date().toLocaleTimeString('ar-EG'),
      date: parseSheetDate(rawDate),
      studentName: studentName || 'طالب',
      studentNumber: studentNumberCol !== -1 ? String(row[studentNumberCol] || '').trim() : '',
      phone: cleanPhone || rawPhone,
      university: rawUni,
      station: rawStation,
      lineId: matchedLine?.id || '',
      timeSlot: normalizedSlot,
      subscriptionType: typeCol !== -1 ? String(row[typeCol] || '').trim() : '',
      price: priceCol !== -1 ? parseMoney(row[priceCol]) : 0,
      paid: paidCol !== -1 ? parseMoney(row[paidCol]) : 0,
      paymentMethod: paymentMethodCol !== -1 ? String(row[paymentMethodCol] || '').trim() : '',
      collectedBy: collectedByCol !== -1 ? String(row[collectedByCol] || '').trim() : '',
      idCardDelivered: idCardCol !== -1 ? Boolean(String(row[idCardCol] || '').trim()) : false,
      notes: notesCol !== -1 ? String(row[notesCol] || '').trim() : '',
    };
    record.remaining = subscriptionRemaining(record.price, record.paid);

    // Rider identity is name + mobile + slot: two riders sharing one mobile
    // (siblings on a parent's number) at the same slot are two riders, and
    // a repeated row for the same rider updates him instead of duplicating.
    const dedupeKey = `${normalizeText(studentName).replace(/\s/g, '')}|${cleanPhone}|${normalizedSlot}`;
    if (riderMap.has(dedupeKey)) {
      duplicateCount++;
    }
    riderMap.set(dedupeKey, record);
  });

  return {
    registrations: Array.from(riderMap.values()),
    totalRawRows: dataRows.length,
    duplicateCount,
    skippedCount,
    headerRowIndex,
  };
}

export interface CollectorSummary {
  name: string;
  count: number;
  price: number;
  paid: number;
  remaining: number;
}

export interface RemainingRow {
  id: string;
  name: string;
  number: string;
  phone: string;
  town: string;
  university: string;
  date: string;
  price: number;
  paid: number;
  remaining: number;
  collectedBy: string;
}

export interface RemainingReport {
  rows: RemainingRow[];
  totals: { count: number; price: number; paid: number; remaining: number };
  /** Every collector with money still on him, before any collector filter. */
  collectors: CollectorSummary[];
}

/**
 * One student across his ledger rows, the way the dashboard groups him:
 * price is recorded once (the largest priced row is the primary), later
 * payments may sit in other collector sheets, and remaining/status are
 * judged on the student's totals — settled means effective price = paid,
 * remaining 0, never دفع زيادة. Table totals, collector summary, remaining
 * report and dashboard all group this way so they cannot disagree
 * (4000/3000 + 0/1000 is settled everywhere, not 1000 still owed).
 */
export interface StudentLedgerGroup {
  key: string;
  rows: StudentRegistration[];
  primary: StudentRegistration;
  price: number;
  paid: number;
  remaining: number;
  effectivePrice: number;
  hasActive: boolean;
}

export function groupStudentRegistrations(rows: StudentRegistration[]): StudentLedgerGroup[] {
  const map = new Map<string, StudentLedgerGroup>();
  for (const row of rows) {
    const key = studentIdentityKey(row);
    let group = map.get(key);
    if (!group) {
      group = { key, rows: [], primary: row, price: 0, paid: 0, remaining: 0, effectivePrice: 0, hasActive: false };
      map.set(key, group);
    }
    group.rows.push(row);
    group.paid += Number(row.paid) || 0;
    if (!String(row.registrationStatus || '').includes('سحب')) group.hasActive = true;
    if ((Number(row.price) || 0) > group.price) {
      group.price = Number(row.price) || 0;
      group.primary = row;
    }
  }
  for (const group of map.values()) {
    const amounts = effectiveSubscriptionAmounts(group.price, group.paid);
    group.effectivePrice = amounts.price;
    group.paid = amounts.paid;
    group.remaining = amounts.remaining;
  }
  return [...map.values()];
}

/** Table totals, grouped per student exactly like the dashboard. */
export function summarizeLedgerTotals(rows: StudentRegistration[]): {
  price: number; paid: number; remaining: number; owing: number;
} {
  const groups = groupStudentRegistrations(rows).filter((g) => g.hasActive);
  const round2 = (n: number) => Math.round(n * 100) / 100;
  return {
    price: round2(groups.reduce((sum, g) => sum + g.effectivePrice, 0)),
    // Paid is every pound collected, withdrawn rows included, as on the dashboard.
    paid: round2(rows.reduce((sum, r) => sum + (Number(r.paid) || 0), 0)),
    remaining: round2(groups.reduce((sum, g) => sum + g.remaining, 0)),
    owing: groups.filter((g) => g.remaining > 0).length,
  };
}

/** Short Arabic refusal for a remaining-balance payment, or '' when valid. */
export function remainingPaymentError(amount: unknown, remaining: unknown): string {
  const value = Number(amount);
  const owed = Number(remaining);
  if (!Number.isFinite(owed) || owed <= 0) return 'مفيش باقي على الطالب ده.';
  if (!Number.isFinite(value) || value <= 0) return 'اكتب مبلغ دفعة أكبر من صفر.';
  if (value > owed + 0.005) return 'الدفعة أكبر من الباقي.';
  return '';
}

/**
 * Editing a student must not wipe fields the edit form does not carry:
 * later_paid_amount (paid after registration) and import_key (workbook
 * dedupe) survive an edit, as does the alert note.
 */
export function mergeEditedRegistration(
  next: StudentRegistration,
  existing: StudentRegistration | undefined
): StudentRegistration {
  if (!existing) return next;
  return {
    ...next,
    laterPaid: next.laterPaid ?? existing.laterPaid,
    lastPaymentDate: next.lastPaymentDate ?? existing.lastPaymentDate,
    importKey: next.importKey ?? existing.importKey,
    alertNote: next.alertNote ?? existing.alertNote,
  };
}

/**
 * What is still owed as of a day: one line per subscription that has money left
 * on it. A subscription dated after that day is not in it yet, and one that is
 * fully paid (or overpaid) is not owed anything, so it is not a باقي.
 */
export function buildRemainingReport(
  rows: StudentRegistration[],
  asOfDate: string,
  collector?: string
): RemainingReport {
  const wanted = String(collector ?? '').trim();
  const owing: RemainingRow[] = [];

  // Price is recorded once per student and later payments may sit in other
  // collector sheets, so remaining is judged per student across rows.
  const groups = new Map<string, { primary: StudentRegistration; price: number; paid: number; hasActive: boolean }>();
  for (const row of rows) {
    const date = String(row.date ?? '').slice(0, 10);
    if (asOfDate && date && date > asOfDate) continue;
    const key = studentIdentityKey(row);
    let group = groups.get(key);
    if (!group) {
      group = { primary: row, price: 0, paid: 0, hasActive: false };
      groups.set(key, group);
    }
    group.paid += Number(row.paid) || 0;
    if (!String(row.registrationStatus || '').includes('سحب')) group.hasActive = true;
    if ((Number(row.price) || 0) > group.price) {
      group.price = Number(row.price) || 0;
      group.primary = row;
    }
  }
  for (const group of groups.values()) {
    if (!group.hasActive) continue;
    const remaining = subscriptionRemaining(group.price, group.paid);
    if (!(remaining > 0)) continue;
    const row = group.primary;
    owing.push({
      id: row.id,
      name: String(row.studentName ?? '').trim(),
      number: String(row.studentNumber ?? '').trim(),
      phone: String(row.phone ?? '').trim(),
      town: String(row.station ?? '').trim(),
      university: String(row.university ?? '').trim(),
      date: String(row.date ?? '').slice(0, 10),
      price: group.price,
      paid: Math.round(group.paid * 100) / 100,
      remaining: Math.round(remaining * 100) / 100,
      collectedBy: String(row.collectedBy ?? '').trim() || 'غير محدد',
    });
  }

  const byCollector = new Map<string, CollectorSummary>();
  for (const row of owing) {
    const item = byCollector.get(row.collectedBy) || { name: row.collectedBy, count: 0, price: 0, paid: 0, remaining: 0 };
    item.count += 1;
    item.price += row.price;
    item.paid += row.paid;
    item.remaining += row.remaining;
    byCollector.set(row.collectedBy, item);
  }
  const collectors = Array.from(byCollector.values())
    .map((item) => ({
      ...item,
      price: Math.round(item.price * 100) / 100,
      paid: Math.round(item.paid * 100) / 100,
      remaining: Math.round(item.remaining * 100) / 100,
    }))
    .sort((a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name));

  const rows2 = wanted ? owing.filter((row) => row.collectedBy === wanted) : owing;
  rows2.sort((a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name));

  return {
    rows: rows2,
    totals: {
      count: rows2.length,
      price: Math.round(rows2.reduce((sum, row) => sum + row.price, 0) * 100) / 100,
      paid: Math.round(rows2.reduce((sum, row) => sum + row.paid, 0) * 100) / 100,
      remaining: Math.round(rows2.reduce((sum, row) => sum + row.remaining, 0) * 100) / 100,
    },
    collectors,
  };
}

/** One line per collector, the way each of his sheets has its own header strip. */
export function summarizeByCollector(rows: StudentRegistration[]): CollectorSummary[] {
  const map = new Map<string, CollectorSummary>();
  const get = (rawName: unknown) => {
    const name = String(rawName || '').trim() || 'غير محدد';
    let item = map.get(name);
    if (!item) {
      item = { name, count: 0, price: 0, paid: 0, remaining: 0 };
      map.set(name, item);
    }
    return item;
  };

  // Paid and row count sit on the collector who took each payment, exactly
  // like the dashboard breakdown; price and remaining are judged per
  // student across rows and sit on the primary (priced) row's collector,
  // so a later payment in another sheet settles the student everywhere
  // (4000/3000 + 0/1000 leaves remaining 0 on every line) and the lines
  // reconcile with the table totals and the dashboard.
  for (const row of rows) {
    const item = get(row.collectedBy);
    item.count += 1;
    item.paid += Number(row.paid) || 0;
  }
  for (const group of groupStudentRegistrations(rows)) {
    if (!group.hasActive) continue;
    const item = get(group.primary.collectedBy);
    item.price += group.effectivePrice;
    item.remaining += group.remaining;
  }

  return Array.from(map.values())
    .map((item) => ({
      ...item,
      price: Math.round(item.price * 100) / 100,
      paid: Math.round(item.paid * 100) / 100,
      remaining: Math.round(item.remaining * 100) / 100,
    }))
    .sort((a, b) => b.paid - a.paid || a.name.localeCompare(b.name));
}

/** A ledger row as the dispatch screen reads it. */
export function subscriptionToRegistration(
  row: StudentSubscription,
  settings: StudentDispatchSettings
): StudentRegistration {
  const town = String(row.town || '').trim();
  void settings;

  return {
    id: row.id,
    timestamp: row.date,
    date: row.date,
    studentName: row.student_name,
    studentNumber: row.student_number || '',
    phone: row.phone || '',
    university: row.university || 'جامعة غير محددة',
    station: town || 'غير محدد',
    // A subscription is a financial registration only: no line, no ride time.
    // Line + slot belong to فورم الخطوط dispatch registrations alone.
    lineId: '',
    timeSlot: '',
    subscriptionType: row.subscription_type || '',
    price: Number(row.amount) || 0,
    paid: Number(row.paid_amount) || 0,
    remaining: subscriptionRemaining(row.amount, row.paid_amount),
    paymentMethod: row.payment_method || '',
    collectedBy: row.collected_by || '',
    termId: row.term_id || undefined,
    sourceChannel: row.source_channel || '',
    receiptUrl: row.receipt_url || '',
    photoUrl: row.photo_url || '',
    idPhotoUrl: row.id_photo_url || '',
    registrationStatus: row.registration_status || '',
    alertNote: row.alert_note || '',
    laterPaid: Number(row.later_paid_amount) || 0,
    lastPaymentDate: row.last_payment_date || '',
    importKey: row.import_key || '',
    idCardDelivered: Boolean(row.id_card_delivered),
    notes: row.notes || '',
  };
}

/** What the screen writes back into the ledger. */
export function registrationToSubscription(reg: StudentRegistration): StudentSubscriptionInput {
  return {
    student_name: String(reg.studentName || '').trim(),
    student_number: reg.studentNumber || '',
    phone: reg.phone || '',
    university: reg.university || '',
    subscription_type: reg.subscriptionType || '',
    town: reg.station || '',
    // Never write a ride time onto a subscription, whatever the caller held.
    time_slot: '',
    amount: Number(reg.price) || 0,
    paid_amount: Number(reg.paid) || 0,
    payment_method: reg.paymentMethod || '',
    collected_by: reg.collectedBy || '',
    term_id: reg.termId || null,
    source_channel: reg.sourceChannel || '',
    receipt_url: reg.receiptUrl || '',
    photo_url: reg.photoUrl || '',
    id_photo_url: reg.idPhotoUrl || '',
    registration_status: reg.registrationStatus || '',
    alert_note: reg.alertNote || '',
    later_paid_amount: Number(reg.laterPaid) || 0,
    last_payment_date: reg.lastPaymentDate || (Number(reg.paid) > 0 ? reg.date || null : null),
    import_key: reg.importKey || '',
    id_card_delivered: Boolean(reg.idCardDelivered),
    date: reg.date || new Date().toISOString().slice(0, 10),
    notes: reg.notes || '',
  };
}

/* =========================================================================
   فورم الاشتراك vs فورم الخطوط — two different forms, never mixed.
   - فورم الاشتراك: the student subscribes: their data, payment receipt,
     personal photo (for the ID card) and ID/university-card photo.
     Responses live in form_registrations; creating a subscription from one
     carries name/phone/university/type/town/receipt/photo — no line, no slot.
   - فورم الخطوط: who rides which line at which time. Dispatch only;
     syncing it must never create a financial subscription.
   ========================================================================= */

const cellText = (value: unknown) => String(value ?? '').trim();
const httpUrl = (value: unknown) => (/^https?:\/\//i.test(cellText(value)) ? cellText(value) : '');

/** Parses فورم الاشتراك responses (his اشتراكات الفورم sheet shape). */
export function parseSubscriptionFormRows(
  rows: any[][],
  termId: string
): { registrations: FormRegistrationInput[]; duplicateCount: number; headerRowIndex: number } {
  if (!rows || rows.length < 2) return { registrations: [], duplicateCount: 0, headerRowIndex: 0 };
  const headerRowIndex = findHeaderRowIndex(rows);
  const header = (rows[headerRowIndex] || []).map((cell) => normalizeText(String(cell ?? '')));
  const col = (hints: string[], fallback: number, notHints: string[] = []) => {
    const found = findColumn(header, hints, notHints);
    return found === -1 ? fallback : found;
  };
  const submittedCol = col(['طابع', 'timestamp'], 0);
  const typeCol = col(['نوع الاشتراك', 'نوع'], 1);
  const nameCol = col(['اسم الطالب', 'اسم'], 2, ['جامع']);
  const townCol = col(['بلد', 'مكان'], 3);
  const phoneCol = col(['هاتف', 'موبايل', 'تليفون', 'phone'], 4);
  const universityCol = col(['جامع', 'university'], 5);
  const receiptDateCol = col(['تاريخ دفع', 'تاريخ الايصال', 'تاريخ الإيصال'], 6);
  const receiptCol = col(['ايصال الدفع', 'إيصال الدفع', 'صوره ايصال', 'صورة ايصال'], 7);
  const photoCol = col(['الصوره الشخصيه', 'الصورة الشخصية', 'صوره شخصيه', 'صورة شخصية'], 8);
  const idPhotoCol = col(['بطاقه الهويه', 'بطاقة الهوية', 'البطاقه الجامعيه', 'البطاقة الجامعية'], 9);
  const declarationCol = col(['اقرار', 'إقرار', 'تعهد'], 10);

  const seen = new Set<string>();
  const registrations: FormRegistrationInput[] = [];
  let duplicateCount = 0;
  for (let i = headerRowIndex + 1; i < rows.length; i += 1) {
    const r = rows[i] || [];
    const name = cellText(r[nameCol]);
    if (!name || name.startsWith('=')) continue;
    const submitted = parseSheetTimestamp(r[submittedCol]);
    const phone = cleanPhoneNumber(cellText(r[phoneCol]));
    // Same key shape the workbook import writes, so a response already
    // seeded from his Excel is a duplicate here, not a fresh row.
    const importKey = ['form', submitted || '', normalizeText(name), phone]
      .filter(Boolean).join('|').slice(0, 500);
    if (seen.has(importKey)) { duplicateCount += 1; continue; }
    seen.add(importKey);
    registrations.push({
      term_id: termId,
      submitted_at: submitted,
      subscription_type: cellText(r[typeCol]),
      student_name: name,
      town: cellText(r[townCol]),
      phone,
      university: cellText(r[universityCol]),
      receipt_date: parseSheetDate(r[receiptDateCol]) || null,
      receipt_url: httpUrl(r[receiptCol]),
      photo_url: httpUrl(r[photoCol]),
      id_photo_url: httpUrl(r[idPhotoCol]),
      declaration: cellText(r[declarationCol]),
      status: 'جديد',
      import_key: importKey,
    });
  }
  return { registrations, duplicateCount, headerRowIndex };
}

/**
 * A subscription created from a فورم الاشتراك response. Money fields start at
 * zero for the owner to fill from the receipt/collector sheet; the personal
 * photo rides along for the ID card. No line, no ride time — ever.
 */
export function subscriptionFromFormRegistration(
  form: FormRegistration,
  termId: string
): StudentSubscriptionInput {
  const submittedDate = form.submitted_at ? String(form.submitted_at).slice(0, 10) : '';
  return {
    term_id: termId,
    student_name: String(form.student_name || '').trim(),
    student_number: '',
    phone: form.phone || '',
    university: form.university || '',
    subscription_type: form.subscription_type || 'جامعي',
    town: form.town || '',
    time_slot: '',
    amount: 0,
    paid_amount: 0,
    later_paid_amount: 0,
    payment_method: '',
    collected_by: '',
    source_channel: 'فورم الاشتراك',
    receipt_url: form.receipt_url || '',
    photo_url: form.photo_url || '',
    id_photo_url: form.id_photo_url || '',
    registration_status: '',
    alert_note: '',
    import_key: '',
    id_card_delivered: false,
    date: form.receipt_date || submittedDate || new Date().toISOString().slice(0, 10),
    notes: '',
  };
}

export interface DispatchSyncResult {
  merged: StudentRegistration[];
  added: number;
  updated: number;
  removed: number;
  duplicates: number;
}

/** Rider identity: name + mobile + slot. Station/line are attributes. */
function dispatchRiderKey(row: StudentRegistration): string {
  return `${normalizeText(row.studentName || '').replace(/\s/g, '')}|${cleanPhoneNumber(row.phone || '')}|${row.timeSlot || ''}`;
}

/**
 * Syncs فورم الخطوط riders into the day's dispatch list. Dispatch only.
 *
 * The sheet is the source of truth for form-sourced riders, so a sync
 * replaces them: a rider whose station/line changed is updated in place
 * (same id, so bus assignments survive), a rider deleted from the sheet
 * disappears from the day, and two riders sharing one mobile at the same
 * slot both stay. Riders explicitly sourced elsewhere are kept untouched.
 */
export function syncDispatchRegistrations(
  existing: StudentRegistration[],
  incoming: StudentRegistration[]
): DispatchSyncResult {
  // Canonicalize slots first: a rider stored as «06:30 صباحاً» and the same
  // rider synced again as «06:30 ص» are one rider, visible under one tab.
  const canonical = (rows: StudentRegistration[]) => rows.map((row) => ({
    ...row,
    timeSlot: normalizeTimeSlot(row.timeSlot ?? '', DEFAULT_DISPATCH_SETTINGS.timeSlots),
  }));
  const kept = canonical(existing).filter(
    (row) => row.sourceChannel && row.sourceChannel !== 'فورم الخطوط'
  );
  const previousByKey = new Map(
    canonical(existing)
      .filter((row) => !row.sourceChannel || row.sourceChannel === 'فورم الخطوط')
      .map((row) => [dispatchRiderKey(row), row])
  );
  const merged = [...kept];
  const seen = new Set<string>();
  let added = 0;
  let updated = 0;
  let duplicates = 0;
  for (const row of canonical(incoming)) {
    const key = dispatchRiderKey(row);
    if (seen.has(key)) { duplicates += 1; continue; }
    seen.add(key);
    const previous = previousByKey.get(key);
    if (!previous) {
      merged.push(row);
      added += 1;
      continue;
    }
    duplicates += 1;
    if (
      previous.station !== row.station ||
      previous.lineId !== row.lineId ||
      previous.university !== row.university ||
      previous.studentName !== row.studentName ||
      previous.phone !== row.phone
    ) updated += 1;
    // Same rider, fresh attributes, stable id.
    merged.push({ ...row, id: previous.id });
  }
  const removed = [...previousByKey.keys()].filter((key) => !seen.has(key)).length;
  return { merged, added, updated, removed, duplicates };
}

/** Back-compat name: a sync replaces form-sourced riders, as above. */
export function mergeDispatchRegistrations(
  existing: StudentRegistration[],
  incoming: StudentRegistration[]
): DispatchSyncResult {
  return syncDispatchRegistrations(existing, incoming);
}

async function fetchGoogleSheetRows(sheetUrl: string): Promise<any[][]> {
  const csvUrl = getGoogleSheetCsvExportUrl(sheetUrl);
  if (!csvUrl) throw new Error('الرجاء إدخال رابط Google Sheet صحيح يحتوي على معرف الشيت.');
  const response = await fetch(csvUrl, { method: 'GET', headers: { Accept: 'text/csv, text/plain, */*' } });
  if (!response.ok) throw new Error('تعذر جلب الشيت. تأكد أن مشاركة الشيت Anyone with the link can view.');
  const declared = Number(response.headers.get('content-length') || '0');
  if (declared > MAX_SPREADSHEET_BYTES) throw new Error('الشيت كبير أوي ومش هيتقرا. قسّمه وحاول تاني.');
  const csvText = await response.text();
  if (csvText.length > MAX_SPREADSHEET_BYTES) throw new Error('الشيت كبير أوي ومش هيتقرا. قسّمه وحاول تاني.');
  if (!csvText.trim()) return [];
  const { read, utils } = await import('xlsx');
  const workbook = read(csvText, { type: 'string' });
  const worksheet = workbook.Sheets[workbook.SheetNames[0]];
  const rawRows = utils.sheet_to_json(worksheet, { header: 1, defval: '' }) as any[][];
  assertSheetSize(rawRows, 'الشيت');
  return rawRows;
}

/** Syncs فورم الاشتراك responses into form_registrations shape. */
export async function fetchSubscriptionFormRegistrations(
  sheetUrl: string,
  termId: string
): Promise<{ success: boolean; registrations: FormRegistrationInput[]; duplicateCount: number; message: string }> {
  try {
    const rawRows = await fetchGoogleSheetRows(sheetUrl);
    if (rawRows.length === 0) {
      return { success: true, registrations: [], duplicateCount: 0, message: 'الشيت لا يحتوي على أي بيانات بعد.' };
    }
    const parsed = parseSubscriptionFormRows(rawRows, termId);
    return {
      success: true,
      registrations: parsed.registrations,
      duplicateCount: parsed.duplicateCount,
      message: `تم قراءة (${parsed.registrations.length}) رد من فورم الاشتراك.`,
    };
  } catch (err: any) {
    return {
      success: false,
      registrations: [],
      duplicateCount: 0,
      message: arabicUserError(err, 'فشل الاتصال بشيت فورم الاشتراك. اتأكد من الرابط والنت وحاول تاني.'),
    };
  }
}

/** Syncs فورم الخطوط riders (line + ride time). Dispatch registrations only. */
export async function fetchGoogleSheetRegistrations(
  sheetUrl: string,
  settings: StudentDispatchSettings
): Promise<{
  success: boolean;
  registrations: StudentRegistration[];
  duplicateCount: number;
  skippedCount: number;
  message: string;
}> {
  const csvUrl = getGoogleSheetCsvExportUrl(sheetUrl);
  if (!csvUrl) {
    return {
      success: false,
      registrations: [],
      duplicateCount: 0,
      skippedCount: 0,
      message: 'الرجاء إدخال رابط Google Sheet صحيح يحتوي على معرف الشيت.',
    };
  }

  try {
    const response = await fetch(csvUrl, {
      method: 'GET',
      headers: { Accept: 'text/csv, text/plain, */*' },
    });

    if (!response.ok) {
      throw new Error('تعذر جلب الشيت. تأكد أن مشاركة الشيت Anyone with the link can view.');
    }
    const declared = Number(response.headers.get('content-length') || '0');
    if (declared > MAX_SPREADSHEET_BYTES) {
      throw new Error('الشيت كبير أوي ومش هيتقرا. قسّمه وحاول تاني.');
    }
    const csvText = await response.text();
    if (csvText.length > MAX_SPREADSHEET_BYTES) {
      throw new Error('الشيت كبير أوي ومش هيتقرا. قسّمه وحاول تاني.');
    }
    if (!csvText || csvText.trim().length === 0) {
      return {
        success: false,
        registrations: [],
        duplicateCount: 0,
        skippedCount: 0,
        message: 'الشيت لا يحتوي على أي بيانات بعد.',
      };
    }

    const { read, utils } = await import('xlsx');
    const workbook = read(csvText, { type: 'string' });
    const firstSheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[firstSheetName];
    const rawRows = utils.sheet_to_json(worksheet, { header: 1, defval: '' }) as any[][];
    assertSheetSize(rawRows, 'الشيت');

    const parsed = parseStudentRows(rawRows, settings);
    return {
      success: true,
      // Marked form-sourced so the next sync can replace exactly these.
      registrations: parsed.registrations.map((row) => ({ ...row, sourceChannel: 'فورم الخطوط' })),
      duplicateCount: parsed.duplicateCount,
      skippedCount: parsed.skippedCount,
      message: `تم جلب (${parsed.registrations.length}) طالب بنجاح. استبعاد (${parsed.duplicateCount}) تكرار.`,
    };
  } catch (err: any) {
    return {
      success: false,
      registrations: [],
      duplicateCount: 0,
      skippedCount: 0,
      message: arabicUserError(err, 'فشل الاتصال بـ Google Sheet. اتأكد من الرابط والنت وحاول تاني.'),
    };
  }
}

export async function parseUploadedFile(
  file: File,
  settings: StudentDispatchSettings
): Promise<{
  success: boolean;
  registrations: StudentRegistration[];
  duplicateCount: number;
  message: string;
}> {
  try {
    const refusal = validateSpreadsheetFile(file);
    if (refusal) throw new Error(refusal);
    const buffer = await file.arrayBuffer();
    if (!spreadsheetBytesLookValid(file.name, new Uint8Array(buffer.slice(0, 8192)))) {
      throw new Error('الملف ده مش ملف إكسيل حقيقي. اختار ملف xlsx أو xls أو csv سليم.');
    }
    const { read, utils } = await import('xlsx');
    const workbook = read(buffer, { type: 'array' });
    const firstSheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[firstSheetName];
    const rawRows = utils.sheet_to_json(worksheet, { header: 1, defval: '' }) as any[][];
    assertSheetSize(rawRows, 'الملف');

    const parsed = parseStudentRows(rawRows, settings);
    return {
      success: true,
      registrations: parsed.registrations,
      duplicateCount: parsed.duplicateCount,
      message: `تم استيراد (${parsed.registrations.length}) طالب بنجاح.` +
        (parsed.skippedCount > 0 ? ` و${parsed.skippedCount} من غير موعد اتسابوا.` : ''),
    };
  } catch (err: any) {
    return {
      success: false,
      registrations: [],
      duplicateCount: 0,
      message: arabicUserError(err, 'تعذر قراءة ملف Excel. اتأكد إنه شيت طلاب سليم وحاول تاني.'),
    };
  }
}
