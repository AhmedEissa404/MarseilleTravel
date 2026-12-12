import {
  validateSpreadsheetFile,
  spreadsheetBytesLookValid,
  assertSheetSize,
  assertWorkbookSize,
  sanitizeSpreadsheetRows,
  MAX_SPREADSHEET_BYTES,
} from '../utils/fileGuards';
import { toNumber } from '../utils/numbers';
import { toLocalDateString } from '../utils/dates';
import {
  DayDefinition,
  DynamicExpenseItem,
  DynamicExpenseEntry,
  DynamicMeetingEntry,
  DynamicExternalWeeklyData,
} from '../types/externalWeeklySettlement';
import { DEFAULT_WEEK_DAYS } from './dynamicExternalWeeklyService';

/**
 * Normalizes Arabic text for flexible matching (removes diacritics, unifies alef/yaa/taa marbouta)
 */
function normalizeText(str: string): string {
  if (!str) return '';
  return String(str)
    .trim()
    .replace(/[\u064B-\u065F]/g, '') // remove tashkeel
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Extracts a numeric value from string or number, handling commas, spaces, and currency symbols
 */
function parseNumericAmount(val: any): number {
  if (val === undefined || val === null || val === '') return 0;
  if (typeof val === 'number') {
    return isNaN(val) ? 0 : Math.round(val * 100) / 100;
  }
  // Convert Eastern Arabic numbers (٠-٩) to Western (0-9)
  let clean = String(val)
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString())
    .replace(/[,،\sج\.مEGPegpLEle]/g, '')
    .trim();
  const num = parseFloat(clean);
  return isNaN(num) ? 0 : Math.round(num * 100) / 100;
}

/**
 * Extracts optional date label (e.g. "10/10" or "١٠/١٠") from a header cell text
 */
function extractDateLabel(headerText: string): string | null {
  if (!headerText) return null;
  // Look for patterns like 10/10, 10-10, 10/11, 2026/10/10, etc.
  const match = headerText.match(/(\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?)/);
  if (match) return match[1];
  
  // Also check Eastern Arabic digits
  const arabicMatch = headerText.match(/([٠-٩]{1,2}[\/\-][٠-٩]{1,2})/);
  if (arabicMatch) return arabicMatch[1];

  return null;
}

export interface ParsedWeeklyExpensesResult {
  days: DayDefinition[];
  matrixRows: DynamicExpenseItem[];
  expensesList: DynamicExpenseEntry[];
  meetingsList: DynamicMeetingEntry[];
  totalExpensesOnly: number;
  totalMeetingsOnly: number;
  grandTotal: number;
  detectedHeaders: {
    descriptionCol: string;
    dayCols: Record<string, string>;
    totalCol: string;
  };
  stats: {
    totalItemsCount: number;
    expensesCount: number;
    meetingsCount: number;
  };
}

/**
 * Parses an uploaded Excel or CSV file containing the weekly expenses & meetings table:
 * مصاريف | السبت وجنبه التاريخ | الأحد | ... | الخميس | الإجمالي
 */
// Not called anywhere. No screen imports this today. It is the parser a future
// spreadsheet reconciliation would use (sheet to app, read-only) if that work
// takes the weekly expenses sheet first; until then it is kept only because
// nothing in the repo is deleted, and reading it as live code would be a mistake.
export async function parseWeeklyExpensesExcelFile(
  file: File | ArrayBuffer
): Promise<ParsedWeeklyExpensesResult> {
  let arrayBuffer: ArrayBuffer;
  if (file instanceof File) {
    const refusal = validateSpreadsheetFile(file);
    if (refusal) throw new Error(refusal);
    arrayBuffer = await file.arrayBuffer();
    if (!spreadsheetBytesLookValid(file.name, new Uint8Array(arrayBuffer.slice(0, 8192)))) {
      throw new Error('الملف ده مش ملف إكسيل حقيقي. اختار ملف xlsx أو xls أو csv سليم.');
    }
  } else {
    if (file.byteLength > MAX_SPREADSHEET_BYTES) {
      throw new Error('الملف كبير أوي ومش هيتقرا. قسّمه أو اختار ملف أصغر.');
    }
    arrayBuffer = file;
  }

  const { read, utils } = await import('xlsx');
  const workbook = read(arrayBuffer, { type: 'array' });
  assertWorkbookSize(workbook.SheetNames || []);
  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('ملف الإكسيل فارغ أو لا يحتوي على أوراق عمل.');
  }

  // Find the most suitable sheet: first check for sheet with 'مصاريف' in its name, otherwise use first sheet
  let targetSheetName = workbook.SheetNames[0];
  for (const name of workbook.SheetNames) {
    const norm = normalizeText(name);
    if (norm.includes('مصاريف') || norm.includes('مصروف') || norm.includes('مقابل')) {
      targetSheetName = name;
      break;
    }
  }

  const sheet = workbook.Sheets[targetSheetName];
  if (!sheet) {
    throw new Error('تعذر قراءة ورقة العمل من ملف الإكسيل.');
  }

  const rawRows: any[][] = utils.sheet_to_json(sheet, { header: 1 });
  assertSheetSize(rawRows, 'الشيت');
  if (!rawRows || rawRows.length < 2) {
    throw new Error('شيت الإكسيل لا يحتوي على صفوف بيانات كافية.');
  }

  // Days detection mapping
  const DAY_KEYWORDS: { key: string; name: string; aliases: string[] }[] = [
    { key: 'sat', name: 'السبت', aliases: ['السبت', 'سبت', 'sat'] },
    { key: 'sun', name: 'الأحد', aliases: ['الاحد', 'الأحد', 'احد', 'أحد', 'sun'] },
    { key: 'mon', name: 'الإثنين', aliases: ['الاثنين', 'الإثنين', 'اثنين', 'إثنين', 'mon'] },
    { key: 'tue', name: 'الثلاثاء', aliases: ['الثلاثاء', 'تلات', 'ثلاثاء', 'tue'] },
    { key: 'wed', name: 'الأربعاء', aliases: ['الاربعاء', 'الأربعاء', 'اربع', 'أربعاء', 'wed'] },
    { key: 'thu', name: 'الخميس', aliases: ['الخميس', 'خميس', 'thu'] },
  ];

  // Search for the header row
  let headerRowIndex = -1;
  let descColIndex = -1;
  let totalColIndex = -1;
  const dayColIndices: Record<string, number> = {};
  const dayDateLabels: Record<string, string> = {};
  const detectedHeaders = {
    descriptionCol: '',
    dayCols: {} as Record<string, string>,
    totalCol: '',
  };

  for (let r = 0; r < Math.min(rawRows.length, 10); r++) {
    const row = rawRows[r];
    if (!Array.isArray(row) || row.length < 3) continue;

    let matchedDays = 0;
    const currentDayCols: Record<string, number> = {};
    const currentDayDates: Record<string, string> = {};

    row.forEach((cell, colIdx) => {
      const cellText = String(cell || '').trim();
      const normCell = normalizeText(cellText);

      // Check day matching
      for (const d of DAY_KEYWORDS) {
        if (currentDayCols[d.key] === undefined && d.aliases.some((alias) => normCell.includes(alias))) {
          currentDayCols[d.key] = colIdx;
          matchedDays++;
          const dateLabel = extractDateLabel(cellText);
          if (dateLabel) {
            currentDayDates[d.key] = dateLabel;
          }
          break;
        }
      }
    });

    // If at least 2 days are found in this row, we found our header row!
    if (matchedDays >= 2) {
      headerRowIndex = r;
      Object.assign(dayColIndices, currentDayCols);
      Object.assign(dayDateLabels, currentDayDates);

      // Find description column and total column
      row.forEach((cell, colIdx) => {
        const cellText = String(cell || '').trim();
        const normCell = normalizeText(cellText);

        if (
          descColIndex === -1 &&
          (normCell.includes('مصاريف') ||
            normCell.includes('مصروف') ||
            normCell.includes('بيان') ||
            normCell.includes('بند') ||
            normCell.includes('وصف') ||
            normCell.includes('مقابل') ||
            normCell === 'م')
        ) {
          descColIndex = colIdx;
          detectedHeaders.descriptionCol = cellText;
        }

        if (
          totalColIndex === -1 &&
          (normCell.includes('اجمالي') ||
            normCell.includes('مجموع') ||
            normCell.includes('total') ||
            normCell.includes('المبلغ'))
        ) {
          totalColIndex = colIdx;
          detectedHeaders.totalCol = cellText;
        }
      });

      // Fallback for descColIndex: first column that isn't a day or total
      if (descColIndex === -1) {
        const firstDayCol = Math.min(...Object.values(dayColIndices));
        descColIndex = firstDayCol > 0 ? firstDayCol - 1 : 0;
        detectedHeaders.descriptionCol = String(row[descColIndex] || 'مصاريف');
      }

      break;
    }
  }

  if (headerRowIndex === -1 || Object.keys(dayColIndices).length === 0) {
    throw new Error(
      'لم يتم العثور على أعمدة أيام الأسبوع (السبت، الأحد، الإثنين، ...) في ملف الإكسيل. يرجى مراجعة عناوين الأعمدة.'
    );
  }

  // Build the day definitions with updated dates if extracted from headers
  const days: DayDefinition[] = DEFAULT_WEEK_DAYS.map((defaultDay) => {
    const extractedDate = dayDateLabels[defaultDay.key];
    if (extractedDate) {
      return {
        ...defaultDay,
        dateLabel: extractedDate,
        fullDate: `${defaultDay.dayName} ${extractedDate}`,
      };
    }
    return defaultDay;
  });

  const matrixRows: DynamicExpenseItem[] = [];
  const expensesList: DynamicExpenseEntry[] = [];
  const meetingsList: DynamicMeetingEntry[] = [];

  // Parse Data Rows
  for (let r = headerRowIndex + 1; r < rawRows.length; r++) {
    const row = rawRows[r];
    if (!Array.isArray(row) || row.length === 0) continue;

    // Row description
    const rawDesc = String(row[descColIndex] || '').trim();
    if (!rawDesc || rawDesc.length < 2) continue;

    const normDesc = normalizeText(rawDesc);

    // Skip summary / footer rows like "الإجمالي" or "المجموع"
    if (
      normDesc.includes('اجمالي') ||
      normDesc.includes('مجموع') ||
      normDesc.includes('total')
    ) {
      continue;
    }

    // Skip secondary header rows
    if (normDesc.includes('السبت') && normDesc.includes('الاحد')) {
      continue;
    }

    // Check if row is a meeting (مقابلة / مقابلات)
    const isMeeting =
      normDesc.includes('مقابل') ||
      normDesc.includes('مقابله') ||
      normDesc.includes('مقابلات');

    // Extract amounts for each day
    const dailyAmounts: Record<string, number> = {};
    let calculatedRowTotal = 0;

    days.forEach((d) => {
      const colIdx = dayColIndices[d.key];
      const amount = colIdx !== undefined ? parseNumericAmount(row[colIdx]) : 0;
      dailyAmounts[d.key] = amount;
      calculatedRowTotal += amount;

      // If amount > 0, generate discrete entry for syncing
      if (amount > 0) {
        const discreteEntry = {
          id: `entry_${Date.now()}_${d.key}_${Math.random().toString(36).substr(2, 6)}`,
          dayName: d.dayName,
          date: d.dateLabel,
          description: rawDesc,
          amount,
        };

        if (isMeeting) {
          meetingsList.push(discreteEntry);
        } else {
          expensesList.push(discreteEntry);
        }
      }
    });

    // Check explicit total from total column if available
    let rowTotal = calculatedRowTotal;
    if (totalColIndex !== -1 && row[totalColIndex] !== undefined) {
      const explicitTotal = parseNumericAmount(row[totalColIndex]);
      if (explicitTotal > 0) {
        rowTotal = explicitTotal;
      }
    }

    // Add to matrix rows if there is any monetary value or if explicitly recorded
    if (calculatedRowTotal > 0 || rowTotal > 0) {
      matrixRows.push({
        id: `exp_row_${Date.now()}_${matrixRows.length}_${Math.random().toString(36).substr(2, 6)}`,
        description: rawDesc,
        dailyAmounts,
        totalAmount: rowTotal,
        isMeeting,
      });
    }
  }

  if (matrixRows.length === 0) {
    throw new Error('لم يتم العثور على بنود مصاريف أو مبالغ صالحة في الجدول. يرجى التأكد من كتابة المبالغ أمام الأيام.');
  }

  const totalExpensesOnly = expensesList.reduce((sum, e) => sum + toNumber(e.amount), 0);
  const totalMeetingsOnly = meetingsList.reduce((sum, m) => sum + toNumber(m.amount), 0);
  const grandTotal = totalExpensesOnly + totalMeetingsOnly;

  const expensesCount = matrixRows.filter((r) => !r.isMeeting).length;
  const meetingsCount = matrixRows.filter((r) => r.isMeeting).length;

  return {
    days,
    matrixRows,
    expensesList,
    meetingsList,
    totalExpensesOnly,
    totalMeetingsOnly,
    grandTotal,
    detectedHeaders,
    stats: {
      totalItemsCount: matrixRows.length,
      expensesCount,
      meetingsCount,
    },
  };
}

/**
 * Synchronizes matrix rows (table) with discrete entries for backward compatibility with reports and cards
 */
export function syncMatrixToDiscreteEntries(
  matrixRows: DynamicExpenseItem[],
  days: DayDefinition[]
): {
  expensesList: DynamicExpenseEntry[];
  meetingsList: DynamicMeetingEntry[];
} {
  const expensesList: DynamicExpenseEntry[] = [];
  const meetingsList: DynamicMeetingEntry[] = [];

  matrixRows.forEach((row, rIdx) => {
    const isMeeting =
      row.isMeeting ??
      (row.description.includes('مقابل') || row.description.includes('مقابله'));

    days.forEach((d) => {
      const amount = Number(row.dailyAmounts?.[d.key]) || 0;
      if (amount > 0) {
        const entry = {
          id: `entry_${rIdx}_${d.key}_${Date.now()}`,
          dayName: d.dayName,
          date: d.dateLabel,
          description: row.description,
          amount,
        };

        if (isMeeting) {
          meetingsList.push(entry);
        } else {
          expensesList.push(entry);
        }
      }
    });
  });

  return { expensesList, meetingsList };
}

/**
 * Exports the current weekly expenses & meetings table to an Excel file with proper formatting
 */
// Not called anywhere. The screen does not export through this routine. Kept
// because nothing in the repo is deleted; reading it as live code would be a mistake.
export async function exportWeeklyExpensesToExcel(data: DynamicExternalWeeklyData): Promise<void> {
  const days = data.days || DEFAULT_WEEK_DAYS;
  const matrix = data.expenses && data.expenses.length > 0
    ? data.expenses
    : convertDiscreteEntriesToMatrix(data.expensesList || [], data.meetingsList || [], days);

  
  const headers = [
    'م',
    'نوع البند',
    'المصاريف والمقابلات',
    ...days.map((d) => `${d.dayName} ${d.dateLabel || ''}`.trim()),
    'الإجمالي',
  ];

  const rows: any[][] = [];

  matrix.forEach((item, idx) => {
    const isMeeting = item.isMeeting || item.description.includes('مقابل') || item.description.includes('مقابله');
    const dayValues = days.map((d) => item.dailyAmounts?.[d.key] || 0);
    const rowTotal = item.totalAmount || dayValues.reduce((a, b) => a + b, 0);

    rows.push([
      idx + 1,
      isMeeting ? 'مقابلة' : 'مصاريف',
      item.description,
      ...dayValues,
      rowTotal,
    ]);
  });

  // Calculate day totals for summary row
  const dayTotals = days.map((d) =>
    matrix.reduce((sum, item) => sum + (Number(item.dailyAmounts?.[d.key]) || 0), 0)
  );
  const grandTotal = dayTotals.reduce((a, b) => a + b, 0);

  // Add Summary row
  rows.push([]);
  rows.push([
    '',
    'المجموع',
    'إجمالي المصاريف والمقابلات للأسبوع',
    ...dayTotals,
    grandTotal,
  ]);

  const { utils, writeFile } = await import('xlsx');
  const worksheet = utils.aoa_to_sheet(sanitizeSpreadsheetRows([headers, ...rows]));
  worksheet['!views'] = [{ rightToLeft: true }];

  // Set column widths
  worksheet['!cols'] = [
    { wch: 6 },  // م
    { wch: 12 }, // نوع البند
    { wch: 35 }, // البيان
    ...days.map(() => ({ wch: 15 })), // الأيام
    { wch: 18 }, // الإجمالي
  ];

  const workbook = utils.book_new();
  utils.book_append_sheet(workbook, worksheet, 'جدول المصاريف والمقابلات');

  const fileName = `مصاريف_ومقابلات_سيارات_الخارج_${toLocalDateString()}.xlsx`;
  writeFile(workbook, fileName);
}

/**
 * Downloads a pre-formatted empty / sample Excel template for weekly expenses & meetings
 */
// Not called anywhere. No screen offers this template download today. Kept
// because nothing in the repo is deleted; reading it as live code would be a mistake.
export async function downloadWeeklyExpensesTemplate(days?: DayDefinition[]): Promise<void> {
  const activeDays = days || DEFAULT_WEEK_DAYS;

  // Header matching user's exact specification:
  // مصاريف | السبت وجنبه التاريخ | الاحد وهكذا لغاية الخميس | الإجمالي
  const headers = [
    'مصاريف',
    ...activeDays.map((d) => `${d.dayName} ${d.dateLabel || ''}`.trim()),
    'الإجمالي',
  ];

  // Realistic sample rows showing both regular expenses and meetings in the same table
  const sampleRows: any[][] = [
    ['ميكروباص السعيد', 1600, 1600, 0, 0, 0, 0, 3200],
    ['ميكروباص المرغني', 1600, 0, 0, 0, 0, 0, 1600],
    ['ميكروباص محمد الديب', 1600, 1600, 0, 0, 0, 0, 3200],
    ['باص متسوبيشي', 6000, 0, 0, 0, 0, 0, 6000],
    ['مقابلات', 600, 0, 0, 0, 0, 0, 600],
    ['رشوة / إكرامية', 200, 0, 0, 0, 0, 0, 200],
    ['ميكروباص شريف', 0, 1600, 0, 0, 0, 0, 1600],
    ['هاي اس طه مروان', 0, 1700, 0, 0, 0, 0, 1700],
    ['هاي اس عمرو شلبي', 0, 1700, 0, 0, 0, 0, 1700],
    ['مقابلة من أبو داود إلى ميت العامل', 0, 400, 0, 0, 0, 0, 400],
    ['مقابلة من المفارق إلى حورس', 0, 200, 0, 0, 0, 0, 200],
  ];

  const { utils, writeFile } = await import('xlsx');
  const worksheet = utils.aoa_to_sheet(sanitizeSpreadsheetRows([headers, ...sampleRows]));
  worksheet['!views'] = [{ rightToLeft: true }];

  worksheet['!cols'] = [
    { wch: 38 }, // مصاريف
    ...activeDays.map(() => ({ wch: 16 })), // أيام الأسبوع مع التواريخ
    { wch: 18 }, // الإجمالي
  ];

  const workbook = utils.book_new();
  utils.book_append_sheet(workbook, worksheet, 'شيت المصاريف والمقابلات');

  writeFile(workbook, 'نموذج_إكسيل_مصاريف_ومقابلات_الأسبوع.xlsx');
}

/**
 * Helper to convert discrete entries back into matrix items
 */
export function convertDiscreteEntriesToMatrix(
  expensesList: DynamicExpenseEntry[],
  meetingsList: DynamicMeetingEntry[],
  days: DayDefinition[]
): DynamicExpenseItem[] {
  const combined = [
    ...expensesList.map((e) => ({ ...e, isMeeting: false })),
    ...meetingsList.map((m) => ({ ...m, isMeeting: true })),
  ];

  if (combined.length === 0) return [];

  const grouped = new Map<string, { isMeeting: boolean; dailyAmounts: Record<string, number> }>();

  combined.forEach((entry) => {
    const desc = entry.description.trim();
    if (!grouped.has(desc)) {
      const dailyAmounts: Record<string, number> = {};
      days.forEach((d) => (dailyAmounts[d.key] = 0));
      // Explicit type wins. The description check only applies to old records that
      // were saved before the type was stored.
      const explicitMeeting =
        entry.isMeeting !== undefined
          ? entry.isMeeting
          : desc.includes('مقابل') || desc.includes('مقابله');
      grouped.set(desc, {
        isMeeting: explicitMeeting,
        dailyAmounts,
      });
    }

    const dayObj = days.find((d) => d.dayName === entry.dayName);
    const dayKey = dayObj ? dayObj.key : 'sat';
    const rec = grouped.get(desc)!;
    rec.dailyAmounts[dayKey] = (rec.dailyAmounts[dayKey] || 0) + (Number(entry.amount) || 0);
  });

  const result: DynamicExpenseItem[] = [];
  grouped.forEach((val, desc) => {
    const total = Object.values(val.dailyAmounts).reduce((a, b) => a + b, 0);
    result.push({
      id: `exp_${Date.now()}_${result.length}_${Math.random().toString(36).substr(2, 6)}`,
      description: desc,
      dailyAmounts: val.dailyAmounts,
      totalAmount: total,
      isMeeting: val.isMeeting,
    });
  });

  return result;
}
