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
import type { StudentSubscription, StudentSubscriptionInput } from '../types';

export const STORAGE_DISPATCH_SETTINGS = 'marsilia_student_dispatch_settings';
export const STORAGE_DISPATCH_DATA_PREFIX = 'marsilia_student_dispatch_';
export const STORAGE_DISPATCH_BUSES_PREFIX = 'marsilia_student_buses_';

export const DEFAULT_DISPATCH_SETTINGS: StudentDispatchSettings = {
  googleSheetUrl: '',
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

export function getDispatchSettings(): StudentDispatchSettings {
  try {
    const raw = localStorage.getItem(STORAGE_DISPATCH_SETTINGS);
    if (!raw) return DEFAULT_DISPATCH_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_DISPATCH_SETTINGS,
      ...parsed,
      lines: parsed.lines && parsed.lines.length > 0 ? parsed.lines : DEFAULT_DISPATCH_SETTINGS.lines,
      timeSlots: parsed.timeSlots && parsed.timeSlots.length > 0 ? parsed.timeSlots : DEFAULT_DISPATCH_SETTINGS.timeSlots,
      universities: parsed.universities && parsed.universities.length > 0 ? parsed.universities : DEFAULT_DISPATCH_SETTINGS.universities,
    };
  } catch {
    return DEFAULT_DISPATCH_SETTINGS;
  }
}

export function saveDispatchSettings(settings: StudentDispatchSettings): void {
  try {
    localStorage.setItem(STORAGE_DISPATCH_SETTINGS, JSON.stringify(settings));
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
export function findMatchingLine(stationName: string, lines: DispatchLine[]): DispatchLine {
  const normStation = normalizeText(stationName);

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
    return mitElAmelLine || mitGhamrLine;
  }

  return mitGhamrLine;
}

export function normalizeTimeSlot(rawSlot: string, availableSlots: TimeSlotConfig[]): string {
  if (!rawSlot) return availableSlots[0]?.time || '06:30 ص';
  const norm = normalizeText(rawSlot);

  for (const slot of availableSlots) {
    const slotNorm = normalizeText(slot.time);
    if (norm.includes(slotNorm) || norm.includes(slot.time.replace(/[^0-9:]/g, ''))) {
      return slot.time;
    }
  }

  if (norm.includes('6:30') || norm.includes('٠٦:٣٠') || norm.includes('6.30')) return '06:30 ص';
  if (norm.includes('7:15') || norm.includes('٠٧:١٥') || norm.includes('7.15')) return '07:15 ص';
  if (norm.includes('8:45') || norm.includes('٠٨:٤٥') || norm.includes('8.45')) return '08:45 ص';

  return rawSlot.trim();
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

/** سعر الاشتراك - المدفوع, the same sum the database does in remaining_amount. */
export function subscriptionRemaining(price: unknown, paid: unknown): number {
  const a = Number(price);
  const b = Number(paid);
  return Math.round(((Number.isFinite(a) ? a : 0) - (Number.isFinite(b) ? b : 0)) * 100) / 100;
}

/** Where a subscription stands, in the words his لوحة التحكم uses. */
export type SubscriptionStatus = 'paid' | 'partial' | 'unpaid' | 'over';

export function subscriptionStatus(price: unknown, paid: unknown): SubscriptionStatus {
  const left = subscriptionRemaining(price, paid);
  if (left < 0) return 'over';
  if (left === 0) return 'paid';
  return Number(paid) > 0 ? 'partial' : 'unpaid';
}

export const SUBSCRIPTION_STATUS_LABEL: Record<SubscriptionStatus, string> = {
  paid: 'سدد بالكامل',
  partial: 'عليه باقي',
  unpaid: 'ما دفعش',
  over: 'دفع زيادة',
};

/** A cell from his sheet, as YYYY-MM-DD. Empty when it is not a date we know. */
export function parseSheetDate(raw: unknown): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return `${raw.getFullYear()}-${String(raw.getMonth() + 1).padStart(2, '0')}-${String(raw.getDate()).padStart(2, '0')}`;
  }
  const text = String(raw ?? '').trim();
  if (!text) return '';
  const western = text.replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
  const iso = western.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const dmy = western.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (dmy) {
    // His sheets are written day first.
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return '';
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
  headerRowIndex: number;
} {
  if (!rows || rows.length < 2) {
    return { registrations: [], totalRawRows: 0, duplicateCount: 0, headerRowIndex: 0 };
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

  const nameIdx = nameCol === -1 ? 1 : nameCol;
  const phoneIdx = phoneCol === -1 ? 2 : phoneCol;
  const universityIdx = universityCol === -1 ? 3 : universityCol;
  const stationIdx = stationCol === -1 ? 4 : stationCol;
  const slotIdx = timeSlotCol === -1 ? 5 : timeSlotCol;

  const dataRows = rows.slice(headerRowIndex + 1);
  let duplicateCount = 0;
  const phoneMap = new Map<string, StudentRegistration>();

  dataRows.forEach((row, idx) => {
    const studentName = String(row[nameIdx] || '').trim();
    const rawPhone = String(row[phoneIdx] || '').trim();
    if (!studentName && !rawPhone) return;

    const cleanPhone = cleanPhoneNumber(rawPhone);
    const rawStation = String(row[stationIdx] || '').trim() || 'غير محدد';
    const rawUni = String(row[universityIdx] || '').trim() || 'جامعة غير محددة';
    const rawSlot = String(row[slotIdx] || '').trim();
    const normalizedSlot = normalizeTimeSlot(rawSlot, settings.timeSlots);
    const matchedLine = findMatchingLine(rawStation, settings.lines);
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
      lineId: matchedLine.id,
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

    const dedupeKey = `${cleanPhone || studentName}_${normalizedSlot}`;
    if (phoneMap.has(dedupeKey)) {
      duplicateCount++;
    }
    phoneMap.set(dedupeKey, record);
  });

  return {
    registrations: Array.from(phoneMap.values()),
    totalRawRows: dataRows.length,
    duplicateCount,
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
    const key = normalizeText(String(row.studentName ?? '')).replace(/\s/g, '')
      || cleanPhoneNumber(row.phone || '') || row.id;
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

  for (const row of rows) {
    const name = String(row.collectedBy || '').trim() || 'غير محدد';
    const item =
      map.get(name) || { name, count: 0, price: 0, paid: 0, remaining: 0 };
    item.count += 1;
    item.price += Number(row.price) || 0;
    item.paid += Number(row.paid) || 0;
    item.remaining += row.remaining ?? subscriptionRemaining(row.price, row.paid);
    map.set(name, item);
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
  const matchedLine = findMatchingLine(town || 'غير محدد', settings.lines);

  return {
    id: row.id,
    timestamp: row.date,
    date: row.date,
    studentName: row.student_name,
    studentNumber: row.student_number || '',
    phone: row.phone || '',
    university: row.university || 'جامعة غير محددة',
    station: town || 'غير محدد',
    lineId: matchedLine.id,
    timeSlot: normalizeTimeSlot(row.time_slot || '', settings.timeSlots),
    subscriptionType: row.subscription_type || '',
    price: Number(row.amount) || 0,
    paid: Number(row.paid_amount) || 0,
    remaining: subscriptionRemaining(row.amount, row.paid_amount),
    paymentMethod: row.payment_method || '',
    collectedBy: row.collected_by || '',
    termId: row.term_id || undefined,
    sourceChannel: row.source_channel || '',
    receiptUrl: row.receipt_url || '',
    registrationStatus: row.registration_status || '',
    alertNote: row.alert_note || '',
    laterPaid: Number(row.later_paid_amount) || 0,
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
    time_slot: reg.timeSlot || '',
    amount: Number(reg.price) || 0,
    paid_amount: Number(reg.paid) || 0,
    payment_method: reg.paymentMethod || '',
    collected_by: reg.collectedBy || '',
    term_id: reg.termId || null,
    source_channel: reg.sourceChannel || '',
    receipt_url: reg.receiptUrl || '',
    registration_status: reg.registrationStatus || '',
    alert_note: reg.alertNote || '',
    later_paid_amount: Number(reg.laterPaid) || 0,
    import_key: reg.importKey || '',
    id_card_delivered: Boolean(reg.idCardDelivered),
    date: reg.date || new Date().toISOString().slice(0, 10),
    notes: reg.notes || '',
  };
}

export async function fetchGoogleSheetRegistrations(
  sheetUrl: string,
  settings: StudentDispatchSettings
): Promise<{
  success: boolean;
  registrations: StudentRegistration[];
  duplicateCount: number;
  message: string;
}> {
  const csvUrl = getGoogleSheetCsvExportUrl(sheetUrl);
  if (!csvUrl) {
    return {
      success: false,
      registrations: [],
      duplicateCount: 0,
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
      registrations: parsed.registrations,
      duplicateCount: parsed.duplicateCount,
      message: `تم جلب (${parsed.registrations.length}) طالب بنجاح. استبعاد (${parsed.duplicateCount}) تكرار.`,
    };
  } catch (err: any) {
    return {
      success: false,
      registrations: [],
      duplicateCount: 0,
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
      message: `تم استيراد (${parsed.registrations.length}) طالب بنجاح.`,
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
