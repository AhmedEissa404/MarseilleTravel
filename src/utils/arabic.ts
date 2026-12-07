// Arabic Number & Date Utilities for Marsilia Travel

// Building an Intl formatter is expensive, and these helpers run for every cell of
// every table - thousands of times per screen. Build each formatter once and reuse
// it, and remember the formatted date for each day instead of re-formatting it.
const numberFormatter = new Intl.NumberFormat('ar-EG');
const dayNameFormatter = new Intl.DateTimeFormat('ar-EG', { weekday: 'long' });
const dateFormatterNoDay = new Intl.DateTimeFormat('ar-EG-u-nu-arab', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
});
const dateFormatterWithDay = new Intl.DateTimeFormat('ar-EG-u-nu-arab', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  weekday: 'long',
});

const dateCacheNoDay = new Map<string, string>();
const dateCacheWithDay = new Map<string, string>();
const dayNameCache = new Map<string, string>();

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

export function formatCurrency(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || isNaN(amount)) {
    return '0 ج.م';
  }
  return `${numberFormatter.format(amount)} ج.م`;
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || isNaN(value)) {
    return '0';
  }
  return numberFormatter.format(value);
}

export function toArabicDigits(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[0-9]/g, (d) => ARABIC_DIGITS[Number(d)] ?? d);
}

export function formatCurrencyArabic(amount: number | null | undefined): string {
  return toArabicDigits(formatCurrency(amount));
}

export function formatNumberArabic(value: number | null | undefined): string {
  return toArabicDigits(formatNumber(value));
}

/**
 * Formats a YYYY-MM-DD string into an Arabic readable date with Arabic digits and weekday.
 * Example: '2026-10-01' -> 'الخميس، ١ أكتوبر ٢٠٢٦' (with day) or '١ أكتوبر ٢٠٢٦' (without day)
 */
export function formatArabicDate(dateStr: string, includeDayOfWeek: boolean = false): string {
  if (!dateStr) return '';
  const key = String(dateStr);
  const cache = includeDayOfWeek ? dateCacheWithDay : dateCacheNoDay;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;

  let result: string;
  try {
    const formatter = includeDayOfWeek ? dateFormatterWithDay : dateFormatterNoDay;
    const cleanStr = key.trim().split('T')[0];
    const parts = cleanStr.includes('-') ? cleanStr.split('-') : cleanStr.split('/');
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      result = formatter.format(new Date(year, month, day));
    } else {
      result = formatter.format(new Date(key));
    }
  } catch {
    result = key;
  }

  if (cache.size > 5000) cache.clear();
  cache.set(key, result);
  return result;
}

export function formatVehicleName(vehicle?: { name?: string; plate_number?: string } | null): string {
  if (!vehicle) return '—';
  return vehicle.name || vehicle.plate_number || '—';
}

export const formatDateArabic = formatArabicDate;

/**
 * Returns the Arabic day name for a given date string (YYYY-MM-DD).
 */
export function getArabicDayName(dateStr: string): string {
  if (!dateStr) return '';
  const cached = dayNameCache.get(dateStr);
  if (cached !== undefined) return cached;

  let result: string;
  try {
    const parts = dateStr.split('-');
    const date = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    result = dayNameFormatter.format(date);
  } catch {
    result = '';
  }

  if (dayNameCache.size > 5000) dayNameCache.clear();
  dayNameCache.set(dateStr, result);
  return result;
}

/**
 * Returns the Saturday and Thursday dates of the current active settlement week.
 * In Egyptian transport work week: Saturday -> Thursday (Friday is day off or trip day).
 */
export function getDefaultSettlementWeek(referenceDate: Date = new Date()): { startDate: string; endDate: string } {
  const day = referenceDate.getDay(); // 0: Sunday, 1: Mon, ... 5: Fri, 6: Sat
  
  // Calculate difference to the most recent Saturday
  // If today is Saturday (6), diff is 0.
  // If today is Sunday (0), diff is -1 day.
  // If today is Friday (5), diff is -6 days.
  const daysSinceSaturday = (day + 1) % 7;
  
  const saturday = new Date(referenceDate);
  saturday.setDate(referenceDate.getDate() - daysSinceSaturday);

  const thursday = new Date(saturday);
  thursday.setDate(saturday.getDate() + 5);

  const toYMD = (d: Date) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const dayOfMonth = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${dayOfMonth}`;
  };

  return {
    startDate: toYMD(saturday),
    endDate: toYMD(thursday),
  };
}

export function getCurrentWeekRange(referenceDate: Date = new Date()): { start: string; end: string } {
  const { startDate, endDate } = getDefaultSettlementWeek(referenceDate);
  return { start: startDate, end: endDate };
}

export function getTodayString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Determines if an operation day is a maintenance day.
 */
export function isMaintenanceDay(op: any): boolean {
  if (!op) return false;
  if (op.isMaintenance === true || op.is_maintenance === true) return true;
  if (op.operation_type === 'maintenance') return true;
  const desc = String(op.description || '').trim();
  const notes = String(op.notes || '').trim();
  return desc.includes('صيانة') || notes.includes('صيانة');
}

/**
 * Determines if a driver only fueled the vehicle on this day without an actual trip.
 * Rule: Has fuel liters / oil, but has NO operation price written (operation_amount == 0)
 * and NO driver pay / toll (driver_amount == 0 and toll_amount == 0).
 */
export function isFuelOnlyDay(op: any): boolean {
  if (!op) return false;
  if (isMaintenanceDay(op)) return false;

  const opAmt = Number(op.operation_amount) || 0;
  const drvAmt = Number(op.driver_amount) || 0;
  const tollAmt = Number(op.toll_amount) || 0;

  const hasFuelOrOil = (Number(op.fuel_liters) || 0) > 0 || Boolean(op.oil_liters && String(op.oil_liters).trim());
  const hasNoPayOrToll = opAmt === 0 && drvAmt === 0 && tollAmt === 0;

  return hasFuelOrOil && hasNoPayOrToll;
}

/**
 * Determines if an operation is a real, paying trip (not maintenance and not fuel-only)
 */
export function isActualOperation(op: any): boolean {
  if (!op) return false;
  if (isMaintenanceDay(op)) return false;
  if (isFuelOnlyDay(op)) return false;

  const desc = String(op.description || '').trim();
  if (/^[-—–\s_]+$/.test(desc) || desc === '-' || desc === '--') {
    return false;
  }

  const opAmt = Number(op.operation_amount) || 0;
  const drvAmt = Number(op.driver_amount) || 0;
  const tollAmt = Number(op.toll_amount) || 0;

  return opAmt > 0 || drvAmt > 0 || tollAmt > 0;
}

export function isDateThursday(dateStr: string): boolean {
  if (!dateStr) return false;
  try {
    const parts = dateStr.split('-');
    if (parts.length !== 3) return false;
    const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    return d.getDay() === 4;
  } catch {
    return false;
  }
}

export const ARABIC_MONTH_NAMES = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

export function getMonthNameArabic(month: number): string {
  const index = Math.max(0, Math.min(11, month - 1));
  return ARABIC_MONTH_NAMES[index] || '';
}

export function getMonthDateRange(year: number, month: number): { startDate: string; endDate: string } {
  const startMonthStr = String(month).padStart(2, '0');
  const startDate = `${year}-${startMonthStr}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const endDate = `${year}-${startMonthStr}-${String(lastDay).padStart(2, '0')}`;
  return { startDate, endDate };
}

export function getWeekThursdayDate(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    const day = d.getDay();
    let diffToThursday = 0;
    if (day === 4) {
      diffToThursday = 0;
    } else if (day === 5) {
      diffToThursday = -1;
    } else if (day === 6) {
      diffToThursday = 5;
    } else {
      diffToThursday = 4 - day;
    }
    const thu = new Date(d);
    thu.setDate(d.getDate() + diffToThursday);
    const year = thu.getFullYear();
    const month = String(thu.getMonth() + 1).padStart(2, '0');
    const dayOfMonth = String(thu.getDate()).padStart(2, '0');
    return `${year}-${month}-${dayOfMonth}`;
  } catch {
    return dateStr;
  }
}

/**
 * تنسيق المبالغ:
 * إذا كان المبلغ سالباً، يُعرض بإشارة سالب مفصولة بمسافتين وببيان (عليه) لمنع التباس السالب كصفر إضافي في الطباعة.
 * وإذا كان موجباً أو صفراً، يُعرض المبلغ كالمعتاد بدون أي كلمة مثل "له".
 */
export function formatOwedAmount(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || isNaN(amount)) {
    return '0 ج.م';
  }
  if (amount < 0) {
    return `-  ${formatCurrency(Math.abs(amount))} (عليه)`;
  }
  return formatCurrency(amount);
}

/**
 * تنسيق مبالغ السلف والمبالغ المستحقة على السائق بالسالب:
 * يضع مسافتين كاملتين بعد إشارة السالب (-  ...) لتجنب التباس السالب كصفر إضافي عند الطباعة
 */
export function formatNegativeAdvance(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || isNaN(amount) || amount <= 0) {
    return '0 ج.م';
  }
  return `-  ${formatCurrency(amount)}`;
}

/**
 * استخراج عدد جراكن الزيت من أي نص أو رقم يدخله المستخدم
 * يدعم: "1", "2.5", "1 چركن", "1 جركن", الأرقام العربية (١، ٢، ...)
 */
export function parseOilJerricans(val?: string | number | null): number {
  if (val === undefined || val === null || val === '') return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  const str = String(val).trim();
  if (str === '-' || str === '—' || str === '0' || str === '--') return 0;
  // تحويل الأرقام العربية المشرقية (١، ٢، ٣) إلى أرقام قياسية
  const normalized = str.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const match = normalized.match(/(\d+(?:\.\d+)?)/);
  if (match) {
    const num = parseFloat(match[1]);
    return isNaN(num) ? 0 : num;
  }
  return 0;
}


/**
 * Normalizes Arabic text for deduplication matching:
 * - strips leading/trailing whitespace and collapses multiple spaces
 * - removes Arabic tashkeel / diacritics (ً ٌ ٍ َ ُ ِ ّ ْ)
 * - removes tatweel (ـ)
 * - unifies [أإآٱ] to ا
 * - unifies ة to ه
 * - unifies ى to ي
 */
export function normalizeArabicText(text?: string | null): string {
  if (!text) return '';
  return String(text)
    .trim()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/\u0640/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}





















// // Arabic Number & Date Utilities for Marsilia Travel

// export function formatCurrency(amount: number | null | undefined): string {
//   if (amount === null || amount === undefined || isNaN(amount)) {
//     return '0 ج.م';
//   }
//   return `${new Intl.NumberFormat('ar-EG').format(amount)} ج.م`;
// }

// export function formatNumber(value: number | null | undefined): string {
//   if (value === null || value === undefined || isNaN(value)) {
//     return '0';
//   }
//   return new Intl.NumberFormat('ar-EG').format(value);
// }

// export function toArabicDigits(value: string | number | null | undefined): string {
//   if (value === null || value === undefined) return '';
//   const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
//   return String(value).replace(/[0-9]/g, (d) => arabicDigits[Number(d)] ?? d);
// }

// export function formatCurrencyArabic(amount: number | null | undefined): string {
//   return toArabicDigits(formatCurrency(amount));
// }

// export function formatNumberArabic(value: number | null | undefined): string {
//   return toArabicDigits(formatNumber(value));
// }

// /**
//  * Formats a YYYY-MM-DD string into an Arabic readable date with Arabic digits and weekday.
//  * Example: '2026-10-01' -> 'الخميس، ١ أكتوبر ٢٠٢٦' (with day) or '١ أكتوبر ٢٠٢٦' (without day)
//  */
// export function formatArabicDate(dateStr: string, includeDayOfWeek: boolean = false): string {
//   if (!dateStr) return '';
//   try {
//     const cleanStr = String(dateStr).trim().split('T')[0];
//     const parts = cleanStr.includes('-') ? cleanStr.split('-') : cleanStr.split('/');
//     if (parts.length === 3) {
//       const year = parseInt(parts[0], 10);
//       const month = parseInt(parts[1], 10) - 1;
//       const day = parseInt(parts[2], 10);
//       const date = new Date(year, month, day);

//       const options: Intl.DateTimeFormatOptions = {
//         year: 'numeric',
//         month: 'long',
//         day: 'numeric',
//         ...(includeDayOfWeek ? { weekday: 'long' } : {}),
//       };

//       return new Intl.DateTimeFormat('ar-EG-u-nu-arab', options).format(date);
//     }
//     const date = new Date(dateStr);
//     return new Intl.DateTimeFormat('ar-EG-u-nu-arab', {
//       year: 'numeric',
//       month: 'long',
//       day: 'numeric',
//       ...(includeDayOfWeek ? { weekday: 'long' } : {}),
//     }).format(date);
//   } catch {
//     return dateStr;
//   }
// }

// export function formatVehicleName(vehicle?: { name?: string; plate_number?: string } | null): string {
//   if (!vehicle) return '—';
//   return vehicle.name || vehicle.plate_number || '—';
// }

// export const formatDateArabic = formatArabicDate;

// /**
//  * Returns the Arabic day name for a given date string (YYYY-MM-DD).
//  */
// export function getArabicDayName(dateStr: string): string {
//   if (!dateStr) return '';
//   try {
//     const parts = dateStr.split('-');
//     const date = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
//     return new Intl.DateTimeFormat('ar-EG', { weekday: 'long' }).format(date);
//   } catch {
//     return '';
//   }
// }

// /**
//  * Returns the Saturday and Thursday dates of the current active settlement week.
//  * In Egyptian transport work week: Saturday -> Thursday (Friday is day off or trip day).
//  */
// export function getDefaultSettlementWeek(referenceDate: Date = new Date()): { startDate: string; endDate: string } {
//   const day = referenceDate.getDay(); // 0: Sunday, 1: Mon, ... 5: Fri, 6: Sat
  
//   // Calculate difference to the most recent Saturday
//   // If today is Saturday (6), diff is 0.
//   // If today is Sunday (0), diff is -1 day.
//   // If today is Friday (5), diff is -6 days.
//   const daysSinceSaturday = (day + 1) % 7;
  
//   const saturday = new Date(referenceDate);
//   saturday.setDate(referenceDate.getDate() - daysSinceSaturday);

//   const thursday = new Date(saturday);
//   thursday.setDate(saturday.getDate() + 5);

//   const toYMD = (d: Date) => {
//     const year = d.getFullYear();
//     const month = String(d.getMonth() + 1).padStart(2, '0');
//     const dayOfMonth = String(d.getDate()).padStart(2, '0');
//     return `${year}-${month}-${dayOfMonth}`;
//   };

//   return {
//     startDate: toYMD(saturday),
//     endDate: toYMD(thursday),
//   };
// }

// export function getCurrentWeekRange(referenceDate: Date = new Date()): { start: string; end: string } {
//   const { startDate, endDate } = getDefaultSettlementWeek(referenceDate);
//   return { start: startDate, end: endDate };
// }

// export function getTodayString(): string {
//   const now = new Date();
//   const year = now.getFullYear();
//   const month = String(now.getMonth() + 1).padStart(2, '0');
//   const day = String(now.getDate()).padStart(2, '0');
//   return `${year}-${month}-${day}`;
// }

// export function isDateThursday(dateStr: string): boolean {
//   if (!dateStr) return false;
//   try {
//     const parts = dateStr.split('-');
//     if (parts.length !== 3) return false;
//     const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
//     return d.getDay() === 4;
//   } catch {
//     return false;
//   }
// }

// export const ARABIC_MONTH_NAMES = [
//   'يناير',
//   'فبراير',
//   'مارس',
//   'أبريل',
//   'مايو',
//   'يونيو',
//   'يوليو',
//   'أغسطس',
//   'سبتمبر',
//   'أكتوبر',
//   'نوفمبر',
//   'ديسمبر',
// ];

// export function getMonthNameArabic(month: number): string {
//   const index = Math.max(0, Math.min(11, month - 1));
//   return ARABIC_MONTH_NAMES[index] || '';
// }

// export function getMonthDateRange(year: number, month: number): { startDate: string; endDate: string } {
//   const startMonthStr = String(month).padStart(2, '0');
//   const startDate = `${year}-${startMonthStr}-01`;
//   const lastDay = new Date(year, month, 0).getDate();
//   const endDate = `${year}-${startMonthStr}-${String(lastDay).padStart(2, '0')}`;
//   return { startDate, endDate };
// }

// export function getWeekThursdayDate(dateStr: string): string {
//   if (!dateStr) return '';
//   try {
//     const parts = dateStr.split('-');
//     if (parts.length !== 3) return dateStr;
//     const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
//     const day = d.getDay();
//     let diffToThursday = 0;
//     if (day === 4) {
//       diffToThursday = 0;
//     } else if (day === 5) {
//       diffToThursday = -1;
//     } else if (day === 6) {
//       diffToThursday = 5;
//     } else {
//       diffToThursday = 4 - day;
//     }
//     const thu = new Date(d);
//     thu.setDate(d.getDate() + diffToThursday);
//     const year = thu.getFullYear();
//     const month = String(thu.getMonth() + 1).padStart(2, '0');
//     const dayOfMonth = String(thu.getDate()).padStart(2, '0');
//     return `${year}-${month}-${dayOfMonth}`;
//   } catch {
//     return dateStr;
//   }
// }

// /**
//  * تنسيق المبالغ:
//  * إذا كان المبلغ سالباً، يُعرض بإشارة سالب مفصولة بمسافتين وببيان (عليه) لمنع التباس السالب كصفر إضافي في الطباعة.
//  * وإذا كان موجباً أو صفراً، يُعرض المبلغ كالمعتاد بدون أي كلمة مثل "له".
//  */
// export function formatOwedAmount(amount: number | null | undefined): string {
//   if (amount === null || amount === undefined || isNaN(amount)) {
//     return '0 ج.م';
//   }
//   if (amount < 0) {
//     return `-  ${formatCurrency(Math.abs(amount))} (عليه)`;
//   }
//   return formatCurrency(amount);
// }

// /**
//  * تنسيق مبالغ السلف والمبالغ المستحقة على السائق بالسالب:
//  * يضع مسافتين كاملتين بعد إشارة السالب (-  ...) لتجنب التباس السالب كصفر إضافي عند الطباعة
//  */
// export function formatNegativeAdvance(amount: number | null | undefined): string {
//   if (amount === null || amount === undefined || isNaN(amount) || amount <= 0) {
//     return '0 ج.م';
//   }
//   return `-  ${formatCurrency(amount)}`;
// }

// /**
//  * استخراج عدد جراكن الزيت من أي نص أو رقم يدخله المستخدم
//  * يدعم: "1", "2.5", "1 چركن", "1 جركن", الأرقام العربية (١، ٢، ...)
//  */
// export function parseOilJerricans(val?: string | number | null): number {
//   if (val === undefined || val === null || val === '') return 0;
//   if (typeof val === 'number') return isNaN(val) ? 0 : val;
//   const str = String(val).trim();
//   if (str === '-' || str === '—' || str === '0' || str === '--') return 0;
//   // تحويل الأرقام العربية المشرقية (١، ٢، ٣) إلى أرقام قياسية
//   const normalized = str.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
//   const match = normalized.match(/(\d+(?:\.\d+)?)/);
//   if (match) {
//     const num = parseFloat(match[1]);
//     return isNaN(num) ? 0 : num;
//   }
//   return 0;
// }

// /**
//  * التحقق مما إذا كانت العملية تشغيلة/مشوار فعلي (وليست مجرد تفويل أو شرطة مكان فارغ أو بدون أجر)
//  */
// export function isActualOperation(op: {
//   description?: string;
//   driver_amount?: number;
//   toll_amount?: number;
//   operation_amount?: number;
// }): boolean {
//   if (!op) return false;
//   const desc = (op.description || '').trim();
//   if (!desc || /^[-—–\s_]+$/.test(desc) || desc === '-' || desc === '--') {
//     return false;
//   }
//   const drv = Number(op.driver_amount) || 0;
//   const toll = Number(op.toll_amount) || 0;
//   if (drv <= 0 && toll <= 0) {
//     return false;
//   }
//   return true;
// }