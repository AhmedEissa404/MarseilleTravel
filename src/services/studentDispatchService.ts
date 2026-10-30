import * as XLSX from 'xlsx';
import {
  StudentRegistration,
  DispatchLine,
  StudentDispatchSettings,
  BusTripAssignment,
  TimeSlotConfig,
} from '../types/studentDispatch';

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
 * Parses raw rows from Google Sheet or Excel with deduplication.
 */
export function parseStudentRows(
  rows: any[][],
  settings: StudentDispatchSettings
): {
  registrations: StudentRegistration[];
  totalRawRows: number;
  duplicateCount: number;
} {
  if (!rows || rows.length < 2) {
    return { registrations: [], totalRawRows: 0, duplicateCount: 0 };
  }

  const headerRow = rows[0].map((c) => String(c || '').trim());
  let timestampCol = -1;
  let nameCol = -1;
  let phoneCol = -1;
  let universityCol = -1;
  let stationCol = -1;
  let timeSlotCol = -1;

  headerRow.forEach((colName, idx) => {
    const norm = normalizeText(colName);
    if (norm.includes('طابع') || norm.includes('وقت') || norm.includes('timestamp') || norm.includes('تاريخ')) {
      if (timestampCol === -1) timestampCol = idx;
    }
    if (
      (norm.includes('اسم') || norm.includes('طالب') || norm.includes('name')) &&
      !norm.includes('جامعه') &&
      !norm.includes('محطه')
    ) {
      if (nameCol === -1) nameCol = idx;
    }
    if (norm.includes('موبايل') || norm.includes('هاتف') || norm.includes('تليفون') || norm.includes('phone') || norm.includes('mobile')) {
      if (phoneCol === -1) phoneCol = idx;
    }
    if (norm.includes('جامع') || norm.includes('university') || norm.includes('كليه')) {
      if (universityCol === -1) universityCol = idx;
    }
    if (
      norm.includes('محط') ||
      norm.includes('مكان') ||
      norm.includes('بلد') ||
      norm.includes('ركوب') ||
      norm.includes('نزول') ||
      norm.includes('station') ||
      norm.includes('pickup')
    ) {
      if (stationCol === -1) stationCol = idx;
    }
    if (norm.includes('ميعاد') || norm.includes('موعد') || norm.includes('فتره') || norm.includes('slot') || norm.includes('time')) {
      if (timeSlotCol === -1) timeSlotCol = idx;
    }
  });

  if (nameCol === -1) nameCol = 1;
  if (phoneCol === -1) phoneCol = 2;
  if (universityCol === -1) universityCol = 3;
  if (stationCol === -1) stationCol = 4;
  if (timeSlotCol === -1) timeSlotCol = 5;

  const dataRows = rows.slice(1);
  let duplicateCount = 0;
  const phoneMap = new Map<string, StudentRegistration>();

  dataRows.forEach((row, idx) => {
    const studentName = String(row[nameCol] || '').trim();
    const rawPhone = String(row[phoneCol] || '').trim();
    if (!studentName && !rawPhone) return;

    const cleanPhone = cleanPhoneNumber(rawPhone);
    const rawStation = String(row[stationCol] || '').trim() || 'غير محدد';
    const rawUni = String(row[universityCol] || '').trim() || 'جامعة غير محددة';
    const rawSlot = String(row[timeSlotCol] || '').trim();
    const normalizedSlot = normalizeTimeSlot(rawSlot, settings.timeSlots);
    const matchedLine = findMatchingLine(rawStation, settings.lines);

    const record: StudentRegistration = {
      id: `reg-${idx + 1}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: timestampCol !== -1 ? String(row[timestampCol] || '').trim() : new Date().toLocaleTimeString('ar-EG'),
      studentName: studentName || 'طالب',
      phone: cleanPhone || rawPhone,
      university: rawUni,
      station: rawStation,
      lineId: matchedLine.id,
      timeSlot: normalizedSlot,
    };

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
      throw new Error(`تعذر جلب الشيت (كود ${response.status}). تأكد أن مشاركة الشيت Anyone with the link can view`);
    }

    const csvText = await response.text();
    if (!csvText || csvText.trim().length === 0) {
      return {
        success: false,
        registrations: [],
        duplicateCount: 0,
        message: 'الشيت لا يحتوي على أي بيانات بعد.',
      };
    }

    const workbook = XLSX.read(csvText, { type: 'string' });
    const firstSheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[firstSheetName];
    const rawRows = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' }) as any[][];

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
      message: err?.message || 'فشل الاتصال بـ Google Sheet.',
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
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    const firstSheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[firstSheetName];
    const rawRows = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' }) as any[][];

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
      message: 'تعذر قراءة ملف Excel.',
    };
  }
}
