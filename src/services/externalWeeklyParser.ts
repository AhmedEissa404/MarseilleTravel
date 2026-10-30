import * as XLSX from 'xlsx';
import {
  ExternalWeeklyData,
  DayDefinition,
  CarCountRow,
  WeeklyCalculationRow,
  FinalDailySettlementRow,
  ExpenseRow,
  LineCarCountRow,
  DailyBreakdown,
  CarRateItem,
  ExternalOwnerSummary,
} from '../types/externalWeeklySettlement';

const DEFAULT_DAYS: DayDefinition[] = [
  { key: 'sat', dayName: 'السبت', dateLabel: '١٠/١٠', fullDate: 'السبت ١٠ أكتوبر ٢٠٢٦' },
  { key: 'sun', dayName: 'الأحد', dateLabel: '١٠/١١', fullDate: 'الأحد ١١ أكتوبر ٢٠٢٦' },
  { key: 'mon', dayName: 'الإثنين', dateLabel: '١٠/١٢', fullDate: 'الإثنين ١٢ أكتوبر ٢٠٢٦' },
  { key: 'tue', dayName: 'الثلاثاء', dateLabel: '١٠/١٣', fullDate: 'الثلاثاء ١٣ أكتوبر ٢٠٢٦' },
  { key: 'wed', dayName: 'الأربعاء', dateLabel: '١٠/١٤', fullDate: 'الأربعاء ١٤ أكتوبر ٢٠٢٦' },
  { key: 'thu', dayName: 'الخميس', dateLabel: '١٠/١٥', fullDate: 'الخميس ١٥ أكتوبر ٢٠٢٦' },
];

/**
 * Normalizes Arabic text for flexible matching (removes diacritics, unifies alef/yaa/taa marbouta)
 */
export function normalizeArabic(str: string): string {
  if (!str) return '';
  return str
    .trim()
    .replace(/[\u064B-\u065F]/g, '') // remove tashkeel
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Sample dataset exactly mirroring the user's 17-page PDF file:
 * السبت ١٠ أكتوبر ٢٠٢٦ إلى الخميس ١٥ أكتوبر ٢٠٢٦
 */
export function getSampleExternalWeeklyData(): ExternalWeeklyData {
  const days: DayDefinition[] = [
    { key: 'sat', dayName: 'السبت', dateLabel: '١٠/١٠', fullDate: 'السبت ١٠ أكتوبر ٢٠٢٦' },
    { key: 'sun', dayName: 'الأحد', dateLabel: '١٠/١١', fullDate: 'الأحد ١١ أكتوبر ٢٠٢٦' },
    { key: 'mon', dayName: 'الإثنين', dateLabel: '١٠/١٢', fullDate: 'الإثنين ١٢ أكتوبر ٢٠٢٦' },
    { key: 'tue', dayName: 'الثلاثاء', dateLabel: '١٠/١٣', fullDate: 'الثلاثاء ١٣ أكتوبر ٢٠٢٦' },
    { key: 'wed', dayName: 'الأربعاء', dateLabel: '١٠/١٤', fullDate: 'الأربعاء ١٤ أكتوبر ٢٠٢٦' },
    { key: 'thu', dayName: 'الخميس', dateLabel: '١٠/١٥', fullDate: 'الخميس ١٥ أكتوبر ٢٠٢٦' },
  ];

  // Table 1: عدد العربيات في اليوم
  const carsCountRows: CarCountRow[] = [
    { ownerName: 'مارسيليا', isMarsilia: true, counts: { sat: 9, sun: 9, mon: 0, tue: 0, wed: 0, thu: 0 }, total: 18 },
    { ownerName: 'سامح الروماني', counts: { sat: 1, sun: 1, mon: 0, tue: 0, wed: 0, thu: 0 }, total: 2 },
    { ownerName: 'أنطونيو', counts: { sat: 1, sun: 1, mon: 0, tue: 0, wed: 0, thu: 0 }, total: 2 },
    { ownerName: 'أبو العطا', counts: { sat: 5, sun: 5, mon: 0, tue: 0, wed: 0, thu: 0 }, total: 10 },
    { ownerName: 'محمد ممدوح', counts: { sat: 1, sun: 1, mon: 0, tue: 0, wed: 0, thu: 0 }, total: 2 },
    { ownerName: 'ثابت', counts: { sat: 1, sun: 1, mon: 0, tue: 0, wed: 0, thu: 0 }, total: 2 },
    { ownerName: 'رضا شلبي', counts: { sat: 1, sun: 0, mon: 0, tue: 0, wed: 0, thu: 0 }, total: 1 },
    { ownerName: 'فريد', counts: { sat: 1, sun: 1, mon: 0, tue: 0, wed: 0, thu: 0 }, total: 2 },
    { ownerName: 'رضا المسيحي', counts: { sat: 0, sun: 1, mon: 0, tue: 0, wed: 0, thu: 0 }, total: 1 },
  ];

  const carsCountTotals = {
    counts: { sat: 20, sun: 20, mon: 0, tue: 0, wed: 0, thu: 0 },
    grandTotal: 40,
  };

  // Table 2: الحساب في خلال الأسبوع
  const calculationRows: WeeklyCalculationRow[] = [
    { ownerName: 'مارسيليا', isMarsilia: true, carsCount: 18, ratePerDay: 0, totalAmount: 0 },
    { ownerName: 'سامح الروماني', carsCount: 2, ratePerDay: 5500, totalAmount: 11000 },
    { ownerName: 'أنطونيو', carsCount: 2, ratePerDay: 3500, totalAmount: 7000 },
    { ownerName: 'أبو العطا', carsCount: 10, ratePerDay: 3500, totalAmount: 35000 },
    { ownerName: 'محمد ممدوح', carsCount: 2, ratePerDay: 0, totalAmount: 0 },
    { ownerName: 'ثابت', carsCount: 2, ratePerDay: 3500, totalAmount: 7000 },
    { ownerName: 'رضا شلبي', carsCount: 1, ratePerDay: 2000, totalAmount: 2000 },
    { ownerName: 'فريد', carsCount: 2, ratePerDay: 1500, totalAmount: 3000 },
    { ownerName: 'رضا المسيحي', carsCount: 1, ratePerDay: 0, totalAmount: 0 },
  ];

  const calculationTotals = {
    totalCars: 40,
    totalAmount: 65000,
  };

  // Table 3: حساب العربيات النهائي
  const finalDailyRows: FinalDailySettlementRow[] = [
    { ownerName: 'سامح الروماني', dailyAmounts: { sat: 5500, sun: 5500, mon: 0, tue: 0, wed: 0, thu: 0 }, totalAmount: 11000 },
    { ownerName: 'أنطونيو', dailyAmounts: { sat: 3500, sun: 3500, mon: 0, tue: 0, wed: 0, thu: 0 }, totalAmount: 7000 },
    { ownerName: 'أبو العطا', dailyAmounts: { sat: 17500, sun: 17500, mon: 0, tue: 0, wed: 0, thu: 0 }, totalAmount: 35000 },
    { ownerName: 'محمد ممدوح', dailyAmounts: { sat: 0, sun: 0, mon: 0, tue: 0, wed: 0, thu: 0 }, totalAmount: 0 },
    { ownerName: 'ثابت', dailyAmounts: { sat: 3500, sun: 3500, mon: 0, tue: 0, wed: 0, thu: 0 }, totalAmount: 7000 },
    { ownerName: 'رضا شلبي', dailyAmounts: { sat: 2000, sun: 0, mon: 0, tue: 0, wed: 0, thu: 0 }, totalAmount: 2000 },
    { ownerName: 'فريد', dailyAmounts: { sat: 1500, sun: 1500, mon: 0, tue: 0, wed: 0, thu: 0 }, totalAmount: 3000 },
    { ownerName: 'رضا المسيحي', dailyAmounts: { sat: 0, sun: 0, mon: 0, tue: 0, wed: 0, thu: 0 }, totalAmount: 0 },
  ];

  const finalDailyTotals = {
    dailyAmounts: { sat: 33500, sun: 31500, mon: 0, tue: 0, wed: 0, thu: 0 },
    grandTotal: 65000,
  };

  // Table 4: المصاريف
  const expenseRows: ExpenseRow[] = [
    { description: 'ميكروباص السعيد', dailyAmounts: { sat: 1600, sun: 1600, mon: 0, tue: 0, wed: 0, thu: 0 }, totalAmount: 3200 },
    { description: 'ميكروباص المرغني', dailyAmounts: { sat: 1600, sun: 0, mon: 0, tue: 0, wed: 0, thu: 0 }, totalAmount: 1600 },
    { description: 'ميكروباص محمد الديب', dailyAmounts: { sat: 1600, sun: 1600, mon: 0, tue: 0, wed: 0, thu: 0 }, totalAmount: 3200 },
    { description: 'باص متسوبيشي', dailyAmounts: { sat: 6000, sun: 0, mon: 0, tue: 0, wed: 0, thu: 0 }, totalAmount: 6000 },
    { description: 'مقابلات', dailyAmounts: { sat: 600, sun: 0, mon: 0, tue: 0, wed: 0, thu: 0 }, totalAmount: 600 },
    { description: 'رشوة', dailyAmounts: { sat: 200, sun: 0, mon: 0, tue: 0, wed: 0, thu: 0 }, totalAmount: 200 },
    { description: 'ميكروباص شريف', dailyAmounts: { sat: 0, sun: 1600, mon: 0, tue: 0, wed: 0, thu: 0 }, totalAmount: 1600 },
    { description: 'هاي اس طه مروان', dailyAmounts: { sat: 0, sun: 1700, mon: 0, tue: 0, wed: 0, thu: 0 }, totalAmount: 1700 },
    { description: 'هاي اس عمرو شلبي', dailyAmounts: { sat: 0, sun: 1700, mon: 0, tue: 0, wed: 0, thu: 0 }, totalAmount: 1700 },
    { description: 'مقابلة من أبو داود إلى ميت العامل', dailyAmounts: { sat: 0, sun: 400, mon: 0, tue: 0, wed: 0, thu: 0 }, totalAmount: 400 },
    { description: 'مقابلة من المفارق إلى حورس', dailyAmounts: { sat: 0, sun: 200, mon: 0, tue: 0, wed: 0, thu: 0 }, totalAmount: 200 },
    { description: 'مقابله من المفارق إلى حورس', dailyAmounts: { sat: 0, sun: 200, mon: 0, tue: 0, wed: 0, thu: 0 }, totalAmount: 200 },
  ];

  const expenseTotals = {
    dailyAmounts: { sat: 11600, sun: 9000, mon: 0, tue: 0, wed: 0, thu: 0 },
    grandTotal: 20600,
  };

  // Table 5: عدد العربيات في كل خط
  const lineCountRows: LineCarCountRow[] = [
    { lineName: 'ميت غمر', counts: { sat: 8, sun: 9, mon: 0, tue: 0, wed: 0, thu: 0 }, total: 17 },
    { lineName: 'ميت العامل', counts: { sat: 12, sun: 11, mon: 0, tue: 0, wed: 0, thu: 0 }, total: 23 },
  ];

  const lineCountTotals = {
    counts: { sat: 20, sun: 20, mon: 0, tue: 0, wed: 0, thu: 0 },
    grandTotal: 40,
  };

  // Daily Detail Sheets (Pages 5-16 in PDF)
  const satCars = [
    { id: 1, lineName: 'ميت غمر', ownerName: 'سامح الروماني', carName: 'سامح الروماني باص 500' },
    { id: 2, lineName: 'ميت غمر', ownerName: 'أنطونيو', carName: 'أنطونيو' },
    { id: 3, lineName: 'ميت غمر', ownerName: 'مارسيليا', carName: 'عبر المحيطات 1846 (ابو عزة)' },
    { id: 4, lineName: 'ميت غمر', ownerName: 'مارسيليا', carName: 'بارادايس 683 (علي)' },
    { id: 5, lineName: 'ميت غمر', ownerName: 'مارسيليا', carName: 'الجيوشي 1 أسامة (4768)' },
    { id: 6, lineName: 'ميت غمر', ownerName: 'مارسيليا', carName: 'الجيوشي 2 رضا الصعيدي (4765)' },
    { id: 7, lineName: 'ميت غمر', ownerName: 'أبو العطا', carName: 'MCV' },
    { id: 8, lineName: 'ميت غمر', ownerName: 'أبو العطا', carName: 'MCV ٢' },
    { id: 9, lineName: 'ميت العامل', ownerName: 'مارسيليا', carName: 'السوداني 561 (عباس)' },
    { id: 10, lineName: 'ميت العامل', ownerName: 'مارسيليا', carName: 'كايرو ٥٠٠ (محمد ممدوح)' },
    { id: 11, lineName: 'ميت العامل', ownerName: 'مارسيليا', carName: 'مارسيليا 5612 (ابراهيم)' },
    { id: 12, lineName: 'ميت العامل', ownerName: 'مارسيليا', carName: 'مارسيليا الموف 354 (العناني)' },
    { id: 13, lineName: 'ميت العامل', ownerName: 'مارسيليا', carName: 'MCV 3572 (طارق)' },
    { id: 14, lineName: 'ميت العامل', ownerName: 'محمد ممدوح', carName: 'السيد ٥٠٠ الزرقا' },
    { id: 15, lineName: 'ميت العامل', ownerName: 'أبو العطا', carName: 'MCV' },
    { id: 16, lineName: 'ميت العامل', ownerName: 'أبو العطا', carName: 'MCV' },
    { id: 17, lineName: 'ميت العامل', ownerName: 'أبو العطا', carName: 'MCV29' },
    { id: 18, lineName: 'ميت العامل', ownerName: 'ثابت', carName: 'MCV' },
    { id: 19, lineName: 'ميت العامل', ownerName: 'رضا شلبي', carName: 'ميكروباص' },
    { id: 20, lineName: 'ميت العامل', ownerName: 'فريد', carName: 'ميكروباص' },
  ];

  const satExpenses = [
    { id: 1, description: 'ميكروباص السعيد', amount: 1600 },
    { id: 2, description: 'ميكروباص المرغني', amount: 1600 },
    { id: 3, description: 'ميكروباص محمد الديب', amount: 1600 },
    { id: 4, description: 'باص متسوبيشي', amount: 3000 },
    { id: 5, description: 'باص متسوبيشي', amount: 3000 },
    { id: 6, description: 'مقابلات', amount: 200 },
    { id: 7, description: 'رشوة', amount: 200 },
    { id: 8, description: 'مقابلات', amount: 400 },
  ];

  const sunCars = [
    { id: 1, lineName: 'ميت غمر', ownerName: 'سامح الروماني', carName: 'سامح الروماني باص 500' },
    { id: 2, lineName: 'ميت غمر', ownerName: 'مارسيليا', carName: 'عبر المحيطات 1846 (ابو عزة)' },
    { id: 3, lineName: 'ميت غمر', ownerName: 'مارسيليا', carName: 'كاير 500 (اسامة)' },
    { id: 4, lineName: 'ميت غمر', ownerName: 'رضا المسيحي', carName: 'باص مرسيدس' },
    { id: 5, lineName: 'ميت غمر', ownerName: 'أنطونيو', carName: 'باص MCV' },
    { id: 6, lineName: 'ميت غمر', ownerName: 'أبو العطا', carName: 'MCV' },
    { id: 7, lineName: 'ميت غمر', ownerName: 'أبو العطا', carName: 'MCV ٢' },
    { id: 8, lineName: 'ميت غمر', ownerName: 'مارسيليا', carName: 'الجيوشي 2 رضا الصعيدي (4765)' },
    { id: 9, lineName: 'ميت غمر', ownerName: 'مارسيليا', carName: 'الجيوشي 1 حمادة (4768)' },
    { id: 10, lineName: 'ميت العامل', ownerName: 'مارسيليا', carName: 'السوداني 561 (عباس)' },
    { id: 11, lineName: 'ميت العامل', ownerName: 'مارسيليا', carName: 'مارسيليا 5612 (ابراهيم)' },
    { id: 12, lineName: 'ميت العامل', ownerName: 'مارسيليا', carName: 'بارادايس 683 (علي)' },
    { id: 13, lineName: 'ميت العامل', ownerName: 'مارسيليا', carName: 'مارسيليا الموف 354 (العناني)' },
    { id: 14, lineName: 'ميت العامل', ownerName: 'مارسيليا', carName: 'MCV 3572 (طارق)' },
    { id: 15, lineName: 'ميت العامل', ownerName: 'محمد ممدوح', carName: 'السيد ٥٠٠ الزرقا' },
    { id: 16, lineName: 'ميت العامل', ownerName: 'أبو العطا', carName: 'MCV' },
    { id: 17, lineName: 'ميت العامل', ownerName: 'أبو العطا', carName: 'MCV' },
    { id: 18, lineName: 'ميت العامل', ownerName: 'أبو العطا', carName: 'MCV29' },
    { id: 19, lineName: 'ميت العامل', ownerName: 'ثابت', carName: 'MCV' },
    { id: 20, lineName: 'ميت العامل', ownerName: 'فريد', carName: 'ميكروباص' },
  ];

  const sunExpenses = [
    { id: 1, description: 'ميكروباص محمد الديب', amount: 1600 },
    { id: 2, description: 'ميكروباص السعيد', amount: 1600 },
    { id: 3, description: 'ميكروباص شريف', amount: 1600 },
    { id: 4, description: 'هاي اس طه مروان', amount: 1700 },
    { id: 5, description: 'هاي اس عمرو شلبي', amount: 1700 },
    { id: 6, description: 'مقابلة من أبو داود إلى ميت العامل', amount: 400 },
    { id: 7, description: 'مقابلة من المفارق إلى حورس', amount: 200 },
    { id: 8, description: 'مقابله من المفارق إلى حورس', amount: 200 },
  ];

  const dailyBreakdowns: DailyBreakdown[] = [
    {
      dayKey: 'sat',
      dayName: 'السبت',
      dateLabel: '١٠/١٠',
      fullDate: 'السبت ١٠ أكتوبر ٢٠٢٦',
      cars: satCars,
      expenses: satExpenses,
      totalExpenses: 11600,
      carsCount: 20,
    },
    {
      dayKey: 'sun',
      dayName: 'الأحد',
      dateLabel: '١٠/١١',
      fullDate: 'الأحد ١١ أكتوبر ٢٠٢٦',
      cars: sunCars,
      expenses: sunExpenses,
      totalExpenses: 9000,
      carsCount: 20,
    },
    {
      dayKey: 'mon',
      dayName: 'الإثنين',
      dateLabel: '١٠/١٢',
      fullDate: 'الإثنين ١٢ أكتوبر ٢٠٢٦',
      cars: [],
      expenses: [],
      totalExpenses: 0,
      carsCount: 0,
    },
    {
      dayKey: 'tue',
      dayName: 'الثلاثاء',
      dateLabel: '١٠/١٣',
      fullDate: 'الثلاثاء ١٣ أكتوبر ٢٠٢٦',
      cars: [],
      expenses: [],
      totalExpenses: 0,
      carsCount: 0,
    },
    {
      dayKey: 'wed',
      dayName: 'الأربعاء',
      dateLabel: '١٠/١٤',
      fullDate: 'الأربعاء ١٤ أكتوبر ٢٠٢٦',
      cars: [],
      expenses: [],
      totalExpenses: 0,
      carsCount: 0,
    },
    {
      dayKey: 'thu',
      dayName: 'الخميس',
      dateLabel: '١٠/١٥',
      fullDate: 'الخميس ١٥ أكتوبر ٢٠٢٦',
      cars: [],
      expenses: [],
      totalExpenses: 0,
      carsCount: 0,
    },
  ];

  // أسعار العربيات
  const carRates: CarRateItem[] = [
    { ownerName: 'مارسيليا', ratePerDay: 0, notes: 'عربيات الشركة' },
    { ownerName: 'سامح الروماني', ratePerDay: 5500, notes: '' },
    { ownerName: 'أنطونيو', ratePerDay: 3500, notes: '' },
    { ownerName: 'أبو العطا', ratePerDay: 3500, notes: '' },
    { ownerName: 'محمد ممدوح', ratePerDay: 0, notes: '' },
    { ownerName: 'ثابت', ratePerDay: 3500, notes: '' },
    { ownerName: 'رضا شلبي', ratePerDay: 2000, notes: '' },
    { ownerName: 'فريد', ratePerDay: 1500, notes: '' },
    { ownerName: 'رضا المسيحي', ratePerDay: 0, notes: '' },
  ];

  const baseData = {
    title: 'شغل الأسبوع - حسابات سيارات الخارج وأصحاب السيارات',
    period: 'السبت ١٠ أكتوبر ٢٠٢٦ إلى الخميس ١٥ أكتوبر ٢٠٢٦',
    days,
    externalOwners: [],
    stats: {
      totalExternalAmount: 65000,
      totalExternalCars: 22,
      totalMarsiliaCars: 18,
      totalAllCars: 40,
      totalExpenses: 20600,
      grandTotalWithExpenses: 85600,
      externalOwnersCount: 8,
    },
    carsCountRows,
    carsCountTotals,
    calculationRows,
    calculationTotals,
    finalDailyRows,
    finalDailyTotals,
    expenseRows,
    expenseTotals,
    lineCountRows,
    lineCountTotals,
    dailyBreakdowns,
    carRates,
  };

  return recalculateExternalWeeklyData(baseData as unknown as ExternalWeeklyData);
}

/**
 * Recalculates all dependent totals when user changes a rate, count, or expense
 */
export function recalculateExternalWeeklyData(data: ExternalWeeklyData): ExternalWeeklyData {
  const cloned: ExternalWeeklyData = JSON.parse(JSON.stringify(data));
  const dayKeys = cloned.days.map((d) => d.key);

  // 1. Recalculate carsCountRows totals
  const dayCarsTotals: Record<string, number> = {};
  dayKeys.forEach((k) => (dayCarsTotals[k] = 0));
  let grandCarsCount = 0;

  cloned.carsCountRows.forEach((row) => {
    let rowTotal = 0;
    dayKeys.forEach((k) => {
      const val = Number(row.counts[k]) || 0;
      rowTotal += val;
      dayCarsTotals[k] += val;
    });
    row.total = rowTotal;
    grandCarsCount += rowTotal;
  });

  cloned.carsCountTotals = {
    counts: dayCarsTotals,
    grandTotal: grandCarsCount,
  };

  // 2. Map rates by owner name
  const ratesMap: Record<string, number> = {};
  cloned.carRates.forEach((r) => {
    ratesMap[normalizeArabic(r.ownerName)] = Number(r.ratePerDay) || 0;
  });

  // 3. Recalculate WeeklyCalculationRows
  let totalCalcAmount = 0;
  let totalCalcCars = 0;

  cloned.calculationRows.forEach((row) => {
    // Match car count from carsCountRows if exists
    const matchingCountRow = cloned.carsCountRows.find(
      (c) => normalizeArabic(c.ownerName) === normalizeArabic(row.ownerName)
    );
    if (matchingCountRow) {
      row.carsCount = matchingCountRow.total;
    }
    // Update rate if present in ratesMap
    const matchedRate = ratesMap[normalizeArabic(row.ownerName)];
    if (matchedRate !== undefined && matchedRate > 0) {
      row.ratePerDay = matchedRate;
    }
    row.totalAmount = (Number(row.carsCount) || 0) * (Number(row.ratePerDay) || 0);
    totalCalcCars += Number(row.carsCount) || 0;
    totalCalcAmount += row.totalAmount;
  });

  cloned.calculationTotals = {
    totalCars: totalCalcCars,
    totalAmount: totalCalcAmount,
  };

  // 4. Recalculate finalDailyRows
  const dayAmountTotals: Record<string, number> = {};
  dayKeys.forEach((k) => (dayAmountTotals[k] = 0));
  let grandFinalDailyTotal = 0;

  cloned.finalDailyRows.forEach((row) => {
    const matchedCalcRow = cloned.calculationRows.find(
      (c) => normalizeArabic(c.ownerName) === normalizeArabic(row.ownerName)
    );
    const rate = matchedCalcRow?.ratePerDay || ratesMap[normalizeArabic(row.ownerName)] || 0;
    const countRow = cloned.carsCountRows.find(
      (c) => normalizeArabic(c.ownerName) === normalizeArabic(row.ownerName)
    );

    let rowTotal = 0;
    dayKeys.forEach((k) => {
      const dayCount = countRow ? Number(countRow.counts[k]) || 0 : 0;
      const dayCost = dayCount * rate;
      row.dailyAmounts[k] = dayCost;
      rowTotal += dayCost;
      dayAmountTotals[k] += dayCost;
    });
    row.totalAmount = rowTotal;
    grandFinalDailyTotal += rowTotal;
  });

  cloned.finalDailyTotals = {
    dailyAmounts: dayAmountTotals,
    grandTotal: grandFinalDailyTotal,
  };

  // 5. Recalculate expenseRows
  const dayExpenseTotals: Record<string, number> = {};
  dayKeys.forEach((k) => (dayExpenseTotals[k] = 0));
  let grandExpenseTotal = 0;

  cloned.expenseRows.forEach((row) => {
    let rowTotal = 0;
    dayKeys.forEach((k) => {
      const val = Number(row.dailyAmounts[k]) || 0;
      rowTotal += val;
      dayExpenseTotals[k] += val;
    });
    row.totalAmount = rowTotal;
    grandExpenseTotal += rowTotal;
  });

  cloned.expenseTotals = {
    dailyAmounts: dayExpenseTotals,
    grandTotal: grandExpenseTotal,
  };

  // 6. Recalculate lineCountRows
  const dayLineTotals: Record<string, number> = {};
  dayKeys.forEach((k) => (dayLineTotals[k] = 0));
  let grandLineCars = 0;

  cloned.lineCountRows.forEach((row) => {
    let rowTotal = 0;
    dayKeys.forEach((k) => {
      const val = Number(row.counts[k]) || 0;
      rowTotal += val;
      dayLineTotals[k] += val;
    });
    row.total = rowTotal;
    grandLineCars += rowTotal;
  });

  cloned.lineCountTotals = {
    counts: dayLineTotals,
    grandTotal: grandLineCars,
  };

  // 7. Separate External Contractors vs Company Fleet (Marsilia)
  const allSummaries: ExternalOwnerSummary[] = cloned.calculationRows.map((row) => {
    const isMarsilia =
      Boolean(row.isMarsilia) ||
      normalizeArabic(row.ownerName).includes('مارسيليا') ||
      normalizeArabic(row.ownerName).includes('مرسيليا');

    // Find daily counts
    const countRow = cloned.carsCountRows.find((c) => normalizeArabic(c.ownerName) === normalizeArabic(row.ownerName));
    const dailyCounts: Record<string, number> = {};
    dayKeys.forEach((k) => {
      dailyCounts[k] = countRow ? Number(countRow.counts[k]) || 0 : 0;
    });

    // Find daily amounts
    const finalRow = cloned.finalDailyRows.find((f) => normalizeArabic(f.ownerName) === normalizeArabic(row.ownerName));
    const dailyAmounts: Record<string, number> = {};
    dayKeys.forEach((k) => {
      dailyAmounts[k] = finalRow ? Number(finalRow.dailyAmounts[k]) || 0 : 0;
    });

    // Collect lines and vehicles used by this owner across all daily breakdowns
    const linesSet = new Set<string>();
    const vehiclesSet = new Set<string>();
    cloned.dailyBreakdowns.forEach((bd) => {
      bd.cars.forEach((c) => {
        if (normalizeArabic(c.ownerName) === normalizeArabic(row.ownerName)) {
          if (c.lineName) linesSet.add(c.lineName.trim());
          if (c.carName) vehiclesSet.add(c.carName.trim());
        }
      });
    });

    return {
      ownerName: row.ownerName,
      isMarsilia,
      totalCars: Number(row.carsCount) || 0,
      ratePerDay: isMarsilia ? 0 : Number(row.ratePerDay) || 0,
      totalAmount: isMarsilia ? 0 : Number(row.totalAmount) || 0,
      dailyCounts,
      dailyAmounts,
      lines: Array.from(linesSet),
      vehicles: Array.from(vehiclesSet),
      notes: row.notes || (isMarsilia ? 'أسطول داخلي للشركة' : ''),
    };
  });

  const externalOwners = allSummaries.filter((s) => !s.isMarsilia);
  const marsiliaOwner = allSummaries.find((s) => s.isMarsilia);

  // Calculate executive summary stats for cards
  const totalExternalAmount = externalOwners.reduce((sum, o) => sum + o.totalAmount, 0);
  const totalExternalCars = externalOwners.reduce((sum, o) => sum + o.totalCars, 0);
  const totalMarsiliaCars = marsiliaOwner ? marsiliaOwner.totalCars : grandCarsCount - totalExternalCars;
  const totalExpenses = grandExpenseTotal;
  const grandTotalWithExpenses = totalExternalAmount + totalExpenses;

  cloned.externalOwners = externalOwners;
  cloned.marsiliaOwner = marsiliaOwner;
  cloned.stats = {
    totalExternalAmount,
    totalExternalCars,
    totalMarsiliaCars,
    totalAllCars: grandCarsCount,
    totalExpenses,
    grandTotalWithExpenses,
    externalOwnersCount: externalOwners.length,
  };

  return cloned;
}

/**
 * Helper to parse any cell into a clean number.
 * Supports Arabic digits (٠١٢٣٤٥٦٧٨٩), currency symbols, commas, decimals.
 */
export function parseNumberCell(val: any): number {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  const str = String(val)
    .trim()
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString())
    .replace(/[^\d.-]/g, '');
  const num = parseFloat(str);
  return isNaN(num) ? 0 : num;
}

/**
 * Intelligent parser that converts an uploaded Excel workbook (.xlsx / .xls)
 * into ExternalWeeklyData without storing anything in database.
 * Handles both consolidated weekly tables and day-by-day sheets seamlessly.
 */
export async function parseExternalWeeklyExcel(fileOrBuffer: File | ArrayBuffer): Promise<ExternalWeeklyData> {
  const buffer = fileOrBuffer instanceof File ? await fileOrBuffer.arrayBuffer() : fileOrBuffer;
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true, raw: false });

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('ملف الإكسيل فارغ ولا يحتوي على أي صفحات.');
  }

  // Base fallback structure
  const result: ExternalWeeklyData = getSampleExternalWeeklyData();
  const sheetNames = workbook.SheetNames;

  // Comprehensive list of Arabic weekday names with all Egyptian / Arabic variations
  const DAY_ALIASES: { key: string; dayName: string; defaultDate: string; patterns: string[] }[] = [
    { key: 'sat', dayName: 'السبت', defaultDate: 'السبت', patterns: ['سبت', 'sat', 'saturday'] },
    { key: 'sun', dayName: 'الأحد', defaultDate: 'الأحد', patterns: ['احد', 'أحد', 'حد', 'الحد', 'sun', 'sunday'] },
    { key: 'mon', dayName: 'الإثنين', defaultDate: 'الإثنين', patterns: ['اثنين', 'إثنين', 'الاثنين', 'الإثنين', 'اتنين', 'الاتنين', 'تنين', 'mon', 'monday'] },
    { key: 'tue', dayName: 'الثلاثاء', defaultDate: 'الثلاثاء', patterns: ['ثلاثاء', 'الثلاثاء', 'ثلاثا', 'الثلاثا', 'ثلاث', 'الثلاث', 'تلاتاء', 'تلاتا', 'تلات', 'tue', 'tuesday'] },
    { key: 'wed', dayName: 'الأربعاء', defaultDate: 'الأربعاء', patterns: ['اربعاء', 'أربعاء', 'الاربعاء', 'الأربعاء', 'اربعا', 'أربعا', 'الاربعا', 'الأربعا', 'اربع', 'أربع', 'wed', 'wednesday'] },
    { key: 'thu', dayName: 'الخميس', defaultDate: 'الخميس', patterns: ['خميس', 'الخميس', 'thu', 'thursday'] },
  ];

  // Map day keys to matched day sheet names (ignoring summary/rates sheets)
  const daySheetMap: Record<string, string> = {};
  sheetNames.forEach((sheetName) => {
    const norm = normalizeArabic(sheetName);
    if (norm.includes('اسعار') || norm.includes('تعريفه') || norm.includes('تسعير') || norm.includes('سعر')) return;
    for (const d of DAY_ALIASES) {
      if (!daySheetMap[d.key] && d.patterns.some((p) => norm.includes(p))) {
        daySheetMap[d.key] = sheetName;
        break;
      }
    }
  });

  const hasDaySheets = Object.keys(daySheetMap).length > 0;

  // 1. Check for Rates sheet
  const ratesSheetName = sheetNames.find((s) => {
    const norm = normalizeArabic(s);
    return norm.includes('سعر') || norm.includes('اسعار') || norm.includes('تعريفه') || norm.includes('تسعير');
  });

  if (ratesSheetName && workbook.Sheets[ratesSheetName]) {
    try {
      const rawRows: any[] = XLSX.utils.sheet_to_json(workbook.Sheets[ratesSheetName], { header: 1 });
      const parsedRates: CarRateItem[] = [];
      for (const row of rawRows) {
        if (!Array.isArray(row) || row.length < 2) continue;
        const nameCandidate = String(row[0] || row[1] || '').trim();
        const priceCandidate = parseNumberCell(row[1]) || parseNumberCell(row[2]) || 0;
        if (nameCandidate && priceCandidate > 0 && !nameCandidate.includes('الاسم') && !nameCandidate.includes('سعر')) {
          parsedRates.push({
            ownerName: nameCandidate,
            ratePerDay: priceCandidate,
            notes: String(row[2] || row[3] || '').trim(),
          });
        }
      }
      if (parsedRates.length > 0) {
        result.carRates = parsedRates;
      }
    } catch (e) {
      console.warn('Error reading rates sheet:', e);
    }
  }

  // 2. Scan ALL sheets for a Consolidated Weekly Expenses Table (Table 4: المصاريف / مصاريف التشغيل الأسبوعية)
  let foundConsolidatedExpenses: ExpenseRow[] = [];

  for (const sheetName of sheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rawRows: any[] = XLSX.utils.sheet_to_json(sheet, { header: 1 });
    if (!rawRows || rawRows.length === 0) continue;

    for (let rowIndex = 0; rowIndex < rawRows.length; rowIndex++) {
      const row = rawRows[rowIndex];
      if (!Array.isArray(row) || row.length < 3) continue;

      const rowStrings = row.map((c) => normalizeArabic(String(c || '')));
      const dayColIndices: Record<string, number> = {};
      let matchedDaysCount = 0;

      rowStrings.forEach((cellStr, colIdx) => {
        for (const d of DAY_ALIASES) {
          if (dayColIndices[d.key] === undefined && d.patterns.some((p) => cellStr.includes(p))) {
            dayColIndices[d.key] = colIdx;
            matchedDaysCount++;
            break;
          }
        }
      });

      // If at least 2 weekday columns exist in this header row:
      if (matchedDaysCount >= 2) {
        let descColIdx = -1;
        rowStrings.forEach((cellStr, colIdx) => {
          if (cellStr.includes('بند') || cellStr.includes('مصروف') || cellStr.includes('بيان') || cellStr.includes('اسم')) {
            descColIdx = colIdx;
          }
        });

        const prevRowStr = rowIndex > 0 && Array.isArray(rawRows[rowIndex - 1])
          ? normalizeArabic(rawRows[rowIndex - 1].join(' '))
          : '';
        const isExpenseSection =
          prevRowStr.includes('مصاريف') ||
          prevRowStr.includes('كارتات') ||
          prevRowStr.includes('المصروف') ||
          rowStrings.some((s) => s.includes('مصاريف') || s.includes('بند') || s.includes('كارت'));

        if (descColIdx === -1) {
          const firstDayCol = Math.min(...Object.values(dayColIndices));
          descColIdx = firstDayCol > 1 ? 1 : (firstDayCol > 0 ? 0 : 0);
        }

        if (isExpenseSection || normalizeArabic(sheetName).includes('مصاريف') || !hasDaySheets || foundConsolidatedExpenses.length === 0) {
          const extractedExpenses: ExpenseRow[] = [];

          for (let r = rowIndex + 1; r < rawRows.length; r++) {
            const dataRow = rawRows[r];
            if (!Array.isArray(dataRow) || dataRow.length === 0) continue;

            const lineCombined = normalizeArabic(dataRow.join(' '));
            if (
              lineCombined.includes('اجمالي') ||
              lineCombined.includes('المجموع') ||
              lineCombined.includes('جدول') ||
              lineCombined.includes('العربيات الي') ||
              lineCombined.includes('توزيع الخطوط')
            ) {
              break;
            }

            const desc = String(dataRow[descColIdx] || dataRow[0] || '').trim();
            if (!desc || desc.length < 2) continue;
            const normDesc = normalizeArabic(desc);
            if (normDesc.includes('البند') || normDesc.includes('البيان') || normDesc.includes('الاسم') || normDesc.includes('اجمالي')) continue;

            const dayAmounts: Record<string, number> = {};
            let rowTot = 0;
            let hasAnyDay = false;

            DEFAULT_DAYS.forEach((d) => {
              const col = dayColIndices[d.key];
              const val = col !== undefined ? parseNumberCell(dataRow[col]) : 0;
              dayAmounts[d.key] = val;
              rowTot += val;
              if (val > 0) hasAnyDay = true;
            });

            if (hasAnyDay) {
              extractedExpenses.push({
                description: desc,
                dailyAmounts: dayAmounts,
                totalAmount: rowTot,
              });
            }
          }

          if (extractedExpenses.length > 0) {
            foundConsolidatedExpenses = extractedExpenses;
            break;
          }
        }
      }
    }
    if (foundConsolidatedExpenses.length > 0) break;
  }

  // 3. Scan for Consolidated Car Counts Table (Table 1: شغل الأسبوع - عدد العربيات في اليوم)
  let foundConsolidatedCars: CarCountRow[] = [];
  for (const sheetName of sheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rawRows: any[] = XLSX.utils.sheet_to_json(sheet, { header: 1 });
    if (!rawRows || rawRows.length === 0) continue;

    for (let rowIndex = 0; rowIndex < rawRows.length; rowIndex++) {
      const row = rawRows[rowIndex];
      if (!Array.isArray(row) || row.length < 3) continue;

      const rowStrings = row.map((c) => normalizeArabic(String(c || '')));
      const dayColIndices: Record<string, number> = {};
      let matchedDaysCount = 0;

      rowStrings.forEach((cellStr, colIdx) => {
        for (const d of DAY_ALIASES) {
          if (dayColIndices[d.key] === undefined && d.patterns.some((p) => cellStr.includes(p))) {
            dayColIndices[d.key] = colIdx;
            matchedDaysCount++;
            break;
          }
        }
      });

      if (matchedDaysCount >= 2) {
        const prevRowStr = rowIndex > 0 && Array.isArray(rawRows[rowIndex - 1])
          ? normalizeArabic(rawRows[rowIndex - 1].join(' '))
          : '';
        const isCarsSection =
          prevRowStr.includes('عربيات') ||
          prevRowStr.includes('سيارات') ||
          prevRowStr.includes('شغل الاسبوع') ||
          rowStrings.some((s) => s.includes('صاحب') || s.includes('الاسم') || s.includes('المقاول'));

        if (isCarsSection) {
          let nameColIdx = 0;
          rowStrings.forEach((s, idx) => {
            if (s.includes('اسم') || s.includes('صاحب') || s.includes('مقاول')) nameColIdx = idx;
          });

          const extractedCars: CarCountRow[] = [];
          for (let r = rowIndex + 1; r < rawRows.length; r++) {
            const dataRow = rawRows[r];
            if (!Array.isArray(dataRow) || dataRow.length === 0) continue;
            const lineCombined = normalizeArabic(dataRow.join(' '));
            if (lineCombined.includes('اجمالي') || lineCombined.includes('المجموع') || lineCombined.includes('الحساب في خلال')) break;

            const name = String(dataRow[nameColIdx] || dataRow[0] || '').trim();
            if (!name || name.length < 2) continue;
            const normName = normalizeArabic(name);
            if (normName.includes('الاسم') || normName.includes('صاحب') || normName.includes('اجمالي')) continue;

            const counts: Record<string, number> = {};
            let total = 0;
            DEFAULT_DAYS.forEach((d) => {
              const col = dayColIndices[d.key];
              const val = col !== undefined ? parseNumberCell(dataRow[col]) : 0;
              counts[d.key] = val;
              total += val;
            });

            if (total > 0 || normName.includes('مارسيليا') || normName.includes('مرسيليا')) {
              extractedCars.push({
                ownerName: name,
                isMarsilia: normName.includes('مارسيليا') || normName.includes('مرسيليا'),
                counts,
                total,
              });
            }
          }

          if (extractedCars.length > 0) {
            foundConsolidatedCars = extractedCars;
            break;
          }
        }
      }
    }
    if (foundConsolidatedCars.length > 0) break;
  }

  // 4. If daily sheets exist, extract daily cars and daily expenses across ALL days
  const updatedDailyBreakdowns: DailyBreakdown[] = [];
  const collectedOwners = new Set<string>();
  const collectedLines = new Set<string>();
  const collectedExpenses = new Map<string, Record<string, number>>();

  if (hasDaySheets) {
    DEFAULT_DAYS.forEach((def) => {
      const matchedSheetName = daySheetMap[def.key];
      const carsList: any[] = [];
      const expList: any[] = [];
      let totalExp = 0;
      let detectedDateLabel = def.dateLabel;
      let detectedFullDate = def.fullDate || def.dayName;

      if (matchedSheetName && workbook.Sheets[matchedSheetName]) {
        const rawRows: any[] = XLSX.utils.sheet_to_json(workbook.Sheets[matchedSheetName], { header: 1 });
        let mode: 'none' | 'cars' | 'expenses' = 'none';
        let expenseAmountColIdx = -1;
        let expenseDescColIdx = -1;

        for (let r = 0; r < rawRows.length; r++) {
          const row = rawRows[r];
          if (!Array.isArray(row) || row.length === 0) continue;
          const lineStr = row.map((cell) => String(cell || '')).join(' ');
          const normLine = normalizeArabic(lineStr);

          // Detect title / date row if present
          if (normLine.includes('٢٠٢') || normLine.includes('202') || normLine.includes('/')) {
            const dateMatch = lineStr.match(/\d{1,2}\/\d{1,2}/);
            if (dateMatch) {
              detectedDateLabel = dateMatch[0];
            }
          }

          if (normLine.includes('العربيات') || normLine.includes('طالعه') || normLine.includes('طالعة')) {
            mode = 'cars';
            continue;
          }
          if (
            normLine.includes('المصاريف') ||
            normLine.includes('مصاريف') ||
            normLine.includes('كارتات') ||
            normLine.includes('المصروفات')
          ) {
            mode = 'expenses';
            expenseAmountColIdx = -1;
            expenseDescColIdx = -1;
            continue;
          }

          if (mode === 'cars') {
            if (row.length >= 3 && !normLine.includes('الخط') && !normLine.includes('صاحب') && !normLine.includes('اجمالي')) {
              const lineName = String(row[1] || '').trim();
              const ownerName = String(row[2] || '').trim();
              const carName = String(row[3] || row[2] || '').trim();
              if (lineName && ownerName && !ownerName.includes('اجمالي')) {
                carsList.push({
                  id: carsList.length + 1,
                  lineName,
                  ownerName,
                  carName,
                });
                collectedOwners.add(ownerName);
                collectedLines.add(lineName);
              }
            }
          } else if (mode === 'expenses') {
            if (normLine.includes('اجمالي') || normLine.includes('المجموع')) {
              mode = 'none';
              continue;
            }

            // Check if this row is the header for expenses table
            if (normLine.includes('البند') || normLine.includes('المبلغ') || normLine.includes('البيان') || normLine.includes('القيمة')) {
              row.forEach((cell, idx) => {
                const cNorm = normalizeArabic(String(cell || ''));
                if (cNorm.includes('بند') || cNorm.includes('بيان') || cNorm.includes('اسم')) {
                  expenseDescColIdx = idx;
                }
                if (cNorm.includes('مبلغ') || cNorm.includes('قيمة') || cNorm.includes('سعر') || cNorm.includes('اجمالي')) {
                  expenseAmountColIdx = idx;
                }
              });
              continue;
            }

            // Extract description:
            let desc = '';
            if (expenseDescColIdx >= 0 && row[expenseDescColIdx]) {
              desc = String(row[expenseDescColIdx]).trim();
            } else {
              // Find first cell with Arabic text that is not a number
              for (const cell of row) {
                const s = String(cell || '').trim();
                if (s && isNaN(Number(s)) && !/^\d+$/.test(s) && s.length > 1) {
                  desc = s;
                  break;
                }
              }
            }

            // Extract financial amount:
            let amt = 0;
            if (expenseAmountColIdx >= 0 && row[expenseAmountColIdx] !== undefined) {
              amt = parseNumberCell(row[expenseAmountColIdx]);
            } else {
              // Robust numeric extraction:
              // Separate count/serial (1, 2) from monetary amount (1600, 3200, etc.)
              const numbersInRow: { idx: number; val: number }[] = [];
              row.forEach((cell, idx) => {
                const v = parseNumberCell(cell);
                if (v > 0) numbersInRow.push({ idx, val: v });
              });

              if (numbersInRow.length === 1) {
                amt = numbersInRow[0].val;
              } else if (numbersInRow.length > 1) {
                // If there's a number >= 50, that's the financial amount in EGP (vs count which is 1 or 2)
                const largeNum = [...numbersInRow].reverse().find((n) => n.val >= 50);
                if (largeNum) {
                  amt = largeNum.val;
                } else {
                  // Fallback: take the rightmost number
                  amt = numbersInRow[numbersInRow.length - 1].val;
                }
              }
            }

            if (desc && amt > 0 && !normalizeArabic(desc).includes('اجمالي')) {
              expList.push({
                id: expList.length + 1,
                description: desc,
                amount: amt,
              });
              totalExp += amt;

              if (!collectedExpenses.has(desc)) {
                collectedExpenses.set(desc, {});
              }
              const expMap = collectedExpenses.get(desc)!;
              expMap[def.key] = (expMap[def.key] || 0) + amt;
            }
          }
        }
      }

      updatedDailyBreakdowns.push({
        dayKey: def.key,
        dayName: def.dayName,
        dateLabel: detectedDateLabel,
        fullDate: detectedFullDate,
        cars: carsList,
        expenses: expList,
        totalExpenses: totalExp,
        carsCount: carsList.length,
      });
    });

    if (updatedDailyBreakdowns.some((d) => d.cars.length > 0 || d.expenses.length > 0)) {
      result.dailyBreakdowns = updatedDailyBreakdowns;
    }
  }

  // 5. Finalize Cars Count Rows
  if (collectedOwners.size > 0 && updatedDailyBreakdowns.length > 0) {
    const ownersList = Array.from(collectedOwners);
    result.carsCountRows = ownersList.map((owner) => {
      const counts: Record<string, number> = {};
      let total = 0;
      updatedDailyBreakdowns.forEach((bd) => {
        const countForDay = bd.cars.filter((c) => normalizeArabic(c.ownerName) === normalizeArabic(owner)).length;
        counts[bd.dayKey] = countForDay;
        total += countForDay;
      });
      return {
        ownerName: owner,
        isMarsilia: normalizeArabic(owner).includes('مارسيليا') || normalizeArabic(owner).includes('مرسيليا'),
        counts,
        total,
      };
    });

    // Build lineCountRows from daily breakdowns
    const linesList = Array.from(collectedLines);
    result.lineCountRows = linesList.map((line) => {
      const counts: Record<string, number> = {};
      let total = 0;
      updatedDailyBreakdowns.forEach((bd) => {
        const countForDay = bd.cars.filter((c) => normalizeArabic(c.lineName) === normalizeArabic(line)).length;
        counts[bd.dayKey] = countForDay;
        total += countForDay;
      });
      return {
        lineName: line,
        counts,
        total,
      };
    });
  } else if (foundConsolidatedCars.length > 0) {
    result.carsCountRows = foundConsolidatedCars;
  }

  // 6. Build Calculation Rows & Final Daily Rows
  const currentOwners = result.carsCountRows.map((r) => r.ownerName);
  result.calculationRows = currentOwners.map((owner) => {
    const isMarsilia = normalizeArabic(owner).includes('مارسيليا') || normalizeArabic(owner).includes('مرسيليا');
    const matchedRate = result.carRates.find((r) => normalizeArabic(r.ownerName) === normalizeArabic(owner));
    const rate = isMarsilia ? 0 : matchedRate?.ratePerDay || 0;
    const carsCount = result.carsCountRows.find((c) => normalizeArabic(c.ownerName) === normalizeArabic(owner))?.total || 0;
    return {
      ownerName: owner,
      isMarsilia,
      carsCount,
      ratePerDay: rate,
      totalAmount: carsCount * rate,
    };
  });

  result.finalDailyRows = currentOwners.map((owner) => {
    const calc = result.calculationRows.find((c) => normalizeArabic(c.ownerName) === normalizeArabic(owner));
    const rate = calc?.ratePerDay || 0;
    const countRow = result.carsCountRows.find((c) => normalizeArabic(c.ownerName) === normalizeArabic(owner));
    const dailyAmounts: Record<string, number> = {};
    let totalAmount = 0;
    DEFAULT_DAYS.forEach((d) => {
      const count = countRow?.counts[d.key] || 0;
      const cost = count * rate;
      dailyAmounts[d.key] = cost;
      totalAmount += cost;
    });
    return {
      ownerName: owner,
      dailyAmounts,
      totalAmount,
    };
  });

  // 7. Finalize Expense Rows
  // Priority: If the Excel file contains the complete consolidated weekly operating expenses table, use it!
  if (foundConsolidatedExpenses.length > 0) {
    result.expenseRows = foundConsolidatedExpenses;

    // Sync into daily breakdowns
    if (result.dailyBreakdowns) {
      result.dailyBreakdowns.forEach((bd) => {
        const dayExp = foundConsolidatedExpenses
          .filter((e) => (e.dailyAmounts[bd.dayKey] || 0) > 0)
          .map((e, idx) => ({
            id: idx + 1,
            description: e.description,
            amount: e.dailyAmounts[bd.dayKey] || 0,
          }));
        if (dayExp.length > 0) {
          bd.expenses = dayExp;
          bd.totalExpenses = dayExp.reduce((s, x) => s + x.amount, 0);
        }
      });
    }
  } else if (collectedExpenses.size > 0) {
    const expRows: ExpenseRow[] = [];
    collectedExpenses.forEach((dailyMap, desc) => {
      let rowTot = 0;
      const dayAmounts: Record<string, number> = {};
      DEFAULT_DAYS.forEach((d) => {
        const val = dailyMap[d.key] || 0;
        dayAmounts[d.key] = val;
        rowTot += val;
      });
      expRows.push({
        description: desc,
        dailyAmounts: dayAmounts,
        totalAmount: rowTot,
      });
    });
    result.expenseRows = expRows;
  }

  // 8. Run mathematical recalculation across all tables, footers, cards, and summaries
  return recalculateExternalWeeklyData(result);
}

/**
 * Downloads a pre-formatted Excel workbook template matching the exact PDF structure
 */
export function downloadExternalWeeklyTemplate() {
  const sample = getSampleExternalWeeklyData();
  const wb = XLSX.utils.book_new();

  // 1. Sheet: "شغل الأسبوع" (Summary)
  const summaryHeaders = ['الاسم', 'السبت ١٠/١٠', 'الأحد ١٠/١١', 'الإثنين ١٠/١٢', 'الثلاثاء ١٠/١٣', 'الأربعاء ١٠/١٤', 'الخميس ١٠/١٥', 'الإجمالي'];
  const summaryData = sample.carsCountRows.map((r) => [
    r.ownerName,
    r.counts.sat || 0,
    r.counts.sun || 0,
    r.counts.mon || 0,
    r.counts.tue || 0,
    r.counts.wed || 0,
    r.counts.thu || 0,
    r.total,
  ]);
  summaryData.push([
    'الإجمالي',
    sample.carsCountTotals.counts.sat || 0,
    sample.carsCountTotals.counts.sun || 0,
    sample.carsCountTotals.counts.mon || 0,
    sample.carsCountTotals.counts.tue || 0,
    sample.carsCountTotals.counts.wed || 0,
    sample.carsCountTotals.counts.thu || 0,
    sample.carsCountTotals.grandTotal,
  ]);

  const summarySheet = XLSX.utils.aoa_to_sheet([
    ['شغل الأسبوع - عدد العربيات في اليوم'],
    summaryHeaders,
    ...summaryData,
  ]);
  summarySheet['!views'] = [{ rightToLeft: true }];
  XLSX.utils.book_append_sheet(wb, summarySheet, 'شغل الأسبوع');

  // 2. Day Sheets (السبت, الأحد, ...)
  sample.dailyBreakdowns.forEach((bd) => {
    const carsHeader = ['م', 'الخط', 'صاحب العربية', 'اسم العربية'];
    const carsRows = bd.cars.map((c, idx) => [idx + 1, c.lineName, c.ownerName, c.carName]);
    const expHeader = ['م', 'مصاريف / البند', 'المبلغ'];
    const expRows = bd.expenses.map((e, idx) => [idx + 1, e.description, e.amount]);

    const aoa: any[][] = [
      [`العربيات الي طالعة - ${bd.fullDate}`],
      carsHeader,
      ...carsRows,
      [],
      [`المصاريف - ${bd.fullDate}`],
      expHeader,
      ...expRows,
      ['', 'إجمالي المصاريف', bd.totalExpenses],
    ];

    const daySheet = XLSX.utils.aoa_to_sheet(aoa);
    daySheet['!views'] = [{ rightToLeft: true }];
    XLSX.utils.book_append_sheet(wb, daySheet, bd.dayName);
  });

  // 3. Rates Sheet
  const ratesAoa = [
    ['أسعار العربيات في اليوم'],
    ['الاسم', 'سعر العربية في اليوم', 'ملاحظات'],
    ...sample.carRates.map((r) => [r.ownerName, r.ratePerDay, r.notes || '']),
  ];
  const ratesSheet = XLSX.utils.aoa_to_sheet(ratesAoa);
  ratesSheet['!views'] = [{ rightToLeft: true }];
  XLSX.utils.book_append_sheet(wb, ratesSheet, 'أسعار العربيات');

  XLSX.writeFile(wb, 'نموذج_شغل_الاسبوع_العربيات_الخارجية_Marsilia.xlsx');
}

/**
 * Merges multiple ExternalWeeklyData datasets (e.g. 4 weeks of a full month)
 * into a single unified monthly settlement without any calculation discrepancies.
 */
export function mergeExternalWeeklyDatasets(datasets: ExternalWeeklyData[]): ExternalWeeklyData {
  if (!datasets || datasets.length === 0) {
    return getSampleExternalWeeklyData();
  }
  if (datasets.length === 1) {
    return datasets[0];
  }

  const base = JSON.parse(JSON.stringify(datasets[0])) as ExternalWeeklyData;
  const dayKeys = base.days.map((d) => d.key);

  // 1. Periods & Title
  const periodParts = datasets.map((d, i) => d.period || `الأسبوع ${i + 1}`).filter(Boolean);
  const combinedPeriod = `كشف حساب شهري مجمع (${datasets.length} أسابيع: ${periodParts.join(' • ')})`;
  base.title = `كشف حساب شهري مجمع - العربيات الخارجية (${datasets.length} أسابيع)`;
  base.period = combinedPeriod;

  // 2. Aggregate Car Counts by Owner
  const ownerCountsMap = new Map<
    string,
    { ownerName: string; isMarsilia?: boolean; counts: Record<string, number>; total: number }
  >();

  // 3. Aggregate Rates
  const ownerRatesMap = new Map<string, { rate: number; notes?: string }>();

  // 4. Aggregate Expenses by Description
  const expensesMap = new Map<string, { description: string; dailyAmounts: Record<string, number>; totalAmount: number }>();

  // 5. Aggregate Lines by Line Name
  const linesMap = new Map<string, { lineName: string; counts: Record<string, number>; total: number }>();

  // Loop through all uploaded weekly files
  datasets.forEach((ds) => {
    // Rates
    (ds.carRates || []).forEach((r) => {
      const norm = normalizeArabic(r.ownerName);
      if (r.ratePerDay && r.ratePerDay > 0) {
        ownerRatesMap.set(norm, { rate: r.ratePerDay, notes: r.notes });
      }
    });

    (ds.calculationRows || []).forEach((c) => {
      const norm = normalizeArabic(c.ownerName);
      if (c.ratePerDay && c.ratePerDay > 0 && !ownerRatesMap.has(norm)) {
        ownerRatesMap.set(norm, { rate: c.ratePerDay, notes: c.notes });
      }
    });

    // Cars Count Rows
    (ds.carsCountRows || []).forEach((row) => {
      const norm = normalizeArabic(row.ownerName);
      if (!ownerCountsMap.has(norm)) {
        const countsInit: Record<string, number> = {};
        dayKeys.forEach((k) => (countsInit[k] = 0));
        ownerCountsMap.set(norm, {
          ownerName: row.ownerName,
          isMarsilia: row.isMarsilia,
          counts: countsInit,
          total: 0,
        });
      }
      const target = ownerCountsMap.get(norm)!;
      dayKeys.forEach((k) => {
        const val = Number(row.counts[k]) || 0;
        target.counts[k] = (target.counts[k] || 0) + val;
        target.total += val;
      });
    });

    // Expenses Rows
    (ds.expenseRows || []).forEach((exp: ExpenseRow) => {
      const norm = normalizeArabic(exp.description);
      if (!expensesMap.has(norm)) {
        const dailyInit: Record<string, number> = {};
        dayKeys.forEach((k) => (dailyInit[k] = 0));
        expensesMap.set(norm, {
          description: exp.description,
          dailyAmounts: dailyInit,
          totalAmount: 0,
        });
      }
      const target = expensesMap.get(norm)!;
      dayKeys.forEach((k) => {
        const val = Number(exp.dailyAmounts[k]) || 0;
        target.dailyAmounts[k] = (target.dailyAmounts[k] || 0) + val;
      });
      target.totalAmount += Number(exp.totalAmount) || 0;
    });

    // Lines Rows
    (ds.lineCountRows || []).forEach((line: LineCarCountRow) => {
      const norm = normalizeArabic(line.lineName);
      if (!linesMap.has(norm)) {
        const countsInit: Record<string, number> = {};
        dayKeys.forEach((k) => (countsInit[k] = 0));
        linesMap.set(norm, {
          lineName: line.lineName,
          counts: countsInit,
          total: 0,
        });
      }
      const target = linesMap.get(norm)!;
      dayKeys.forEach((k) => {
        const val = Number(line.counts[k]) || 0;
        target.counts[k] = (target.counts[k] || 0) + val;
        target.total += val;
      });
    });
  });

  // Rebuild aggregated carsCountRows
  base.carsCountRows = Array.from(ownerCountsMap.values());

  // Rebuild carRates list
  base.carRates = Array.from(ownerCountsMap.values()).map((oc) => {
    const norm = normalizeArabic(oc.ownerName);
    const rInfo = ownerRatesMap.get(norm);
    return {
      ownerName: oc.ownerName,
      ratePerDay: rInfo?.rate || 0,
      notes: rInfo?.notes,
    };
  });

  // Rebuild calculationRows
  base.calculationRows = Array.from(ownerCountsMap.values()).map((oc) => {
    const norm = normalizeArabic(oc.ownerName);
    const rate = ownerRatesMap.get(norm)?.rate || 0;
    return {
      ownerName: oc.ownerName,
      isMarsilia: oc.isMarsilia,
      carsCount: oc.total,
      ratePerDay: rate,
      totalAmount: oc.total * rate,
      notes: ownerRatesMap.get(norm)?.notes,
    };
  });

  // Rebuild finalDailyRows
  base.finalDailyRows = Array.from(ownerCountsMap.values()).map((oc) => {
    const norm = normalizeArabic(oc.ownerName);
    const rate = ownerRatesMap.get(norm)?.rate || 0;
    const dailyAmounts: Record<string, number> = {};
    let totalAmount = 0;
    dayKeys.forEach((k) => {
      const count = oc.counts[k] || 0;
      const amt = oc.isMarsilia ? 0 : count * rate;
      dailyAmounts[k] = amt;
      totalAmount += amt;
    });
    return {
      ownerName: oc.ownerName,
      dailyAmounts,
      totalAmount,
    };
  });

  // Rebuild expenseRows
  base.expenseRows = Array.from(expensesMap.values());

  // Rebuild lineCountRows
  base.lineCountRows = Array.from(linesMap.values());

  // Merge daily breakdowns if present
  const allCarsCombined: any[] = [];
  const allExpCombined: any[] = [];
  datasets.forEach((ds) => {
    (ds.dailyBreakdowns || []).forEach((bd) => {
      allCarsCombined.push(...(bd.cars || []));
      allExpCombined.push(...(bd.expenses || []));
    });
  });

  // Recompute fully with recalculateExternalWeeklyData
  return recalculateExternalWeeklyData(base);
}






