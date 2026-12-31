import {
  DynamicExternalWeeklyData,
  DynamicExternalOwner,
  DynamicCar,
  DayDefinition,
  ExternalWeeklyData,
  ExternalOwnerSummary,
  CarCountRow,
  WeeklyCalculationRow,
  FinalDailySettlementRow,
  ExpenseRow,
  DynamicExpenseEntry,
  DynamicMeetingEntry,
  ConsolidatedWeeklySummary,
  ConsolidatedContractorSummary,
  ConsolidatedExpenseItem,
  SavedWeekArchiveItem,
} from '../types/externalWeeklySettlement';
import {
  getSupabase,
  isSupabaseConfigured,
  isTableMissing,
  markTableMissing,
  safeSupabaseInsert,
  isSupabaseConnectionOffline,
  runPagedQuery,
} from './supabase';
import { toNumber } from '../utils/numbers';
import { arabicUserError } from './notify';
import { getDefaultSettlementWeek } from '../utils/arabic';

/**
 * The updated_at stamp each week had when this device last read it from the
 * cloud or wrote it there. A save compares the cloud stamp against that base:
 * if the cloud moved on, someone else saved the week after this screen loaded
 * it, and the save is refused instead of quietly erasing their work.
 */
const weekBaseStamp = new Map<string, string>();

export function getWeekBaseStamp(weekId: string): string | undefined {
  return weekBaseStamp.get(weekId);
}

export function rememberWeekBaseStamp(weekId: string, stamp?: string | null): void {
  if (stamp) weekBaseStamp.set(weekId, stamp);
  else weekBaseStamp.delete(weekId);
}

export const STORAGE_DYNAMIC_EXTERNAL_KEY = 'marsilia_dynamic_external_weekly_v2';
export const STORAGE_EXTERNAL_ARCHIVE_KEY = 'marsilia_external_saved_weeks';
// A deleted week is kept here for a while instead of being dropped, so the
// delete can be undone and a cloud sync cannot bring it back on its own.
export const STORAGE_EXTERNAL_ARCHIVE_TRASH_KEY = 'marsilia_external_deleted_weeks';

export const DEFAULT_WEEK_DAYS: DayDefinition[] = [
  { key: 'sat', dayName: 'السبت', dateLabel: '', fullDate: 'السبت' },
  { key: 'sun', dayName: 'الأحد', dateLabel: '', fullDate: 'الأحد' },
  { key: 'mon', dayName: 'الإثنين', dateLabel: '', fullDate: 'الإثنين' },
  { key: 'tue', dayName: 'الثلاثاء', dateLabel: '', fullDate: 'الثلاثاء' },
  { key: 'wed', dayName: 'الأربعاء', dateLabel: '', fullDate: 'الأربعاء' },
  { key: 'thu', dayName: 'الخميس', dateLabel: '', fullDate: 'الخميس' },
];

/**
 * The exact first and last day of a saved week. Older records carry no explicit
 * dates, but every one of them keeps its day list, and each day already holds its
 * own full date, so the range can always be read back.
 */
export function getWeekDateRange(data: {
  startDate?: string;
  days?: DayDefinition[];
}): { startDate: string; endDate: string } {
  const dayToYmd = (day?: DayDefinition): string => {
    if (!day) return '';
    const full = (day as DayDefinition & { fullDate?: string }).fullDate;
    if (!full) return '';
    const match = full.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (!match) return '';
    return `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  };
  const days = data.days || [];
  const startDate = data.startDate || dayToYmd(days[0]);
  const endDate = dayToYmd(days[days.length - 1]) || startDate;
  return { startDate, endDate };
}

/** «من 31/10/2026 إلى 5/11/2026», the label he reads in the saved-weeks list. */
export function formatDateRangeLabel(startDate?: string, endDate?: string): string {
  const format = (ymd?: string): string => {
    if (!ymd) return '';
    const [y, m, d] = ymd.split('-');
    if (!y || !m || !d) return ymd;
    return `${d}/${m}/${y}`;
  };
  const from = format(startDate);
  const to = format(endDate);
  if (!from && !to) return '';
  if (!to || from === to) return `من ${from}`;
  return `من ${from} إلى ${to}`;
}

/**
 * One entry per week. Some weeks were saved several times under different ids,
 * which left duplicates of the same week in the archive; the newest copy of each
 * week is the one shown. Nothing is deleted, in the browser or in the cloud.
 */
export function groupSavedWeeksByRange(items: SavedWeekArchiveItem[]): SavedWeekArchiveItem[] {
  const byRange = new Map<string, SavedWeekArchiveItem>();
  for (const item of items) {
    if (!item || !item.id || item.id === 'current' || item.id === 'current_week') continue;
    const { startDate, endDate } = getWeekDateRange(
      item.data ? { startDate: item.data.startDate || item.startDate, days: item.data.days } : { startDate: item.startDate }
    );
    const key = `${startDate}|${endDate}`;
    const current = byRange.get(key);
    const isNewer =
      !current || new Date(item.savedAt || 0).getTime() > new Date(current.savedAt || 0).getTime();
    if (isNewer) byRange.set(key, { ...item, startDate, endDate });
  }
  return Array.from(byRange.values()).sort((a, b) =>
    (b.startDate || '').localeCompare(a.startDate || '')
  );
}

/** Identity of a saved week for duplicate purposes: its exact date range. */
export function savedWeekRangeKey(item: SavedWeekArchiveItem): string {
  const { startDate, endDate } = getWeekDateRange(
    item.data ? { startDate: item.data.startDate || item.startDate, days: item.data.days } : { startDate: item.startDate }
  );
  return startDate || endDate ? `${startDate}|${endDate}` : `id:${item.id}`;
}

/**
 * Every archive copy of the week the given id belongs to. The same week was
 * saved repeatedly under different ids, and the list collapses those copies
 * into one chip — so deleting only the shown id made the next copy appear and
 * he had to delete the "same" week again and again. A delete must take all
 * copies of the range in one action.
 */
export function findSavedWeekCopyIds(items: SavedWeekArchiveItem[], weekId: string): string[] {
  const target = items.find((w) => w.id === weekId);
  if (!target) return weekId ? [weekId] : [];
  const key = savedWeekRangeKey(target);
  const ids = items.filter((w) => savedWeekRangeKey(w) === key).map((w) => w.id);
  return Array.from(new Set(ids));
}


/**
 * Which week the external screen opens on. The active row can still hold
 * last week after Saturday arrives, while this week's Sat-Thu week may
 * already sit in the saved weeks; opening on the stale active row made
 * «الأسبوع الحالي» show a past week and forced picking the real current
 * week from the archive by hand.
 */
export type DefaultExternalWeek =
  | { kind: 'active'; data: DynamicExternalWeeklyData; startDate: string }
  | { kind: 'saved'; week: SavedWeekArchiveItem; startDate: string }
  | { kind: 'rollover'; previous: DynamicExternalWeeklyData; startDate: string };

export function resolveDefaultExternalWeek(
  active: DynamicExternalWeeklyData,
  savedWeeks: SavedWeekArchiveItem[],
  referenceDate: Date = new Date()
): DefaultExternalWeek {
  const { startDate: currentStart } = getDefaultSettlementWeek(referenceDate);
  const activeStart = getWeekDateRange(active).startDate;
  // Current week already active, or a future week started early: keep it.
  // A legacy active week with no readable dates but real records also
  // stays, rather than risking its data on a guess.
  if (activeStart >= currentStart || (!activeStart && (active.owners || []).length > 0)) {
    return { kind: 'active', data: active, startDate: currentStart };
  }
  const savedCurrent = groupSavedWeeksByRange(savedWeeks).find(
    (w) => w.data && getWeekDateRange(w.data).startDate === currentStart
  );
  if (savedCurrent) return { kind: 'saved', week: savedCurrent, startDate: currentStart };
  return { kind: 'rollover', previous: active, startDate: currentStart };
}

/**
 * Builds standard 6-day work week (Saturday to Thursday) with explicit dates
 * calculated automatically from a given starting date (or current Saturday).
 */
export function buildWeekDaysFromStartDate(startDateStr?: string): DayDefinition[] {
  let baseDate = new Date();
  if (startDateStr && startDateStr.trim()) {
    const parts = startDateStr.split('-');
    if (parts.length === 3) {
      baseDate = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    }
  } else {
    // Default to active Saturday
    const day = baseDate.getDay(); // 0 Sun, 1 Mon, ... 6 Sat
    const daysSinceSat = (day + 1) % 7;
    baseDate.setDate(baseDate.getDate() - daysSinceSat);
  }

  const dayKeys = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu'];
  const dayNames = ['السبت', 'الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'];

  return dayKeys.map((key, i) => {
    const d = new Date(baseDate);
    d.setDate(baseDate.getDate() + i);
    const dayNum = d.getDate();
    const monthNum = d.getMonth() + 1;
    const yearNum = d.getFullYear();
    const dateLabel = `${dayNum}/${monthNum}`;
    const fullDate = `${dayNames[i]} ${dayNum}/${monthNum}/${yearNum}`;

    return {
      key,
      dayName: dayNames[i],
      dateLabel,
      fullDate,
    };
  });
}

/**
 * Generates descriptive title for the week based on starting date
 */
export function generateWeekPeriodTitle(startDateStr?: string): string {
  const days = buildWeekDaysFromStartDate(startDateStr);
  const first = days[0];
  const last = days[days.length - 1];
  return `أسبوع ${first.dateLabel} إلى ${last.dateLabel}`;
}

/**
 * Calculates totals for a single owner:
 * - Total cars
 * - Total days worked across all cars
 * - Total amount owed
 * - Daily counts and daily amounts breakdown
 */
export function calculateOwnerTotals(
  owner: DynamicExternalOwner,
  days: DayDefinition[] = DEFAULT_WEEK_DAYS
): {
  totalCars: number;
  uniqueCarsCount: number;
  totalDays: number;
  totalAmount: number;
  dailyCounts: Record<string, number>;
  dailyAmounts: Record<string, number>;
  carsListText: string;
} {
  const cars = owner.cars || [];
  const uniqueCarsCount = cars.length;

  const dailyCounts: Record<string, number> = {};
  const dailyAmounts: Record<string, number> = {};

  days.forEach((d) => {
    dailyCounts[d.key] = 0;
    dailyAmounts[d.key] = 0;
  });

  const uniqueActiveDays = new Set<string>();
  let totalAmount = 0;
  let totalCarRuns = 0;

  cars.forEach((car) => {
    const ownerRate = Number(owner.ratePerDay) || 0;
    const carRate = Number(car.ratePerDay) || 0;
    // If owner has set a rate > 0 and car doesn't have an explicitly different rate, use ownerRate
    const rate = carRate > 0 ? carRate : ownerRate;
    const activeDays = car.activeDays || [];
    totalAmount += activeDays.length * rate;
    totalCarRuns += activeDays.length;

    activeDays.forEach((dayKey) => {
      uniqueActiveDays.add(dayKey);
      if (dailyCounts[dayKey] !== undefined) {
        dailyCounts[dayKey] += 1;
        dailyAmounts[dayKey] += rate;
      }
    });
  });

  // Unique working days where this contractor had active cars (e.g. 5 cars for 5 days = 5 days)
  const totalDays = uniqueActiveDays.size;

  const carsListText = cars.map((c) => c.name || 'سيارة').join(' ، ') || 'لا توجد سيارات مسجلة';

  // If a contractor operated 5 cars every day for 5 days, totalCars is 25 cars/dispatches!
  // If no active days are set yet, fall back to registered cars count
  const totalCars = totalCarRuns > 0 ? totalCarRuns : uniqueCarsCount;

  return {
    totalCars,
    uniqueCarsCount,
    totalDays,
    totalAmount,
    dailyCounts,
    dailyAmounts,
    carsListText,
  };
}

/**
 * Calculates overarching totals across all owners for the week
 */
/**
 * Car-runs actually worked in the given week days. A contractor whose cars
 * never ran this week is hidden from the dashboard and print (Ahmed,
 * 2026-12-31), while staying in the input tab so days can be marked.
 * calculateOwnerTotals.totalCars falls back to the registered car count,
 * so it cannot answer "did he work?".
 */
export function ownerWorkedCars(
  owner: DynamicExternalOwner,
  days: DayDefinition[] = DEFAULT_WEEK_DAYS
): number {
  const dayKeys = new Set(days.map((d) => d.key));
  return (owner.cars || []).reduce(
    (sum, car) => sum + (car.activeDays || []).filter((k) => dayKeys.has(k)).length,
    0
  );
}

export function calculateDynamicExternalSummary(data: DynamicExternalWeeklyData): {
  totalOwners: number;
  totalCars: number;
  totalDays: number;
  grandTotalAmount: number;
  totalExternalAmount: number;
  totalMarsiliaAmount: number;
  totalExternalCars: number;
  totalMarsiliaCars: number;
  totalExpenses: number;
  totalExpensesOnly: number;
  totalMeetingsOnly: number;
  grandTotalWithExpenses: number;
  dailyGrandCounts: Record<string, number>;
  dailyGrandAmounts: Record<string, number>;
} {
  const owners = data.owners || [];
  const days = data.days || DEFAULT_WEEK_DAYS;

  let totalCars = 0;
  let totalDays = 0;
  let grandTotalAmount = 0;
  let totalExternalAmount = 0;
  let totalMarsiliaAmount = 0;
  let totalExternalCars = 0;
  let totalMarsiliaCars = 0;

  const isMarsiliaOwner = (o: DynamicExternalOwner) => {
    const n = (o.ownerName || '').trim().toLowerCase();
    return Boolean(o.isMarsilia) || n.includes('مارسيليا') || n.includes('مرسيليا') || n.includes('marsilia') || n.includes('marseille');
  };

  const dailyGrandCounts: Record<string, number> = {};
  const dailyGrandAmounts: Record<string, number> = {};

  days.forEach((d) => {
    dailyGrandCounts[d.key] = 0;
    dailyGrandAmounts[d.key] = 0;
  });

  owners.forEach((owner) => {
    const calc = calculateOwnerTotals(owner, days);
    totalCars += calc.totalCars;
    totalDays += calc.totalDays;
    grandTotalAmount += calc.totalAmount;

    if (isMarsiliaOwner(owner)) {
      totalMarsiliaAmount += calc.totalAmount;
      totalMarsiliaCars += calc.totalCars;
    } else {
      totalExternalAmount += calc.totalAmount;
      totalExternalCars += calc.totalCars;
    }

    days.forEach((d) => {
      dailyGrandCounts[d.key] += calc.dailyCounts[d.key] || 0;
      dailyGrandAmounts[d.key] += calc.dailyAmounts[d.key] || 0;
    });
  });

  // Also include company cars from marsiliaOwners if not in owners array
  if (Array.isArray(data.marsiliaOwners) && data.marsiliaOwners.length > 0) {
    data.marsiliaOwners.forEach((mOwner) => {
      if (!owners.some((o) => o.id === mOwner.id)) {
        const calc = calculateOwnerTotals(mOwner, days);
        totalCars += calc.totalCars;
        totalDays += calc.totalDays;
        grandTotalAmount += calc.totalAmount;
        totalMarsiliaAmount += calc.totalAmount;
        totalMarsiliaCars += calc.totalCars;

        days.forEach((d) => {
          dailyGrandCounts[d.key] += calc.dailyCounts[d.key] || 0;
          dailyGrandAmounts[d.key] += calc.dailyAmounts[d.key] || 0;
        });
      }
    });
  }

  let totalExpensesOnly = 0;
  let totalMeetingsOnly = 0;

  if (data.expenses && data.expenses.length > 0) {
    data.expenses.forEach((item) => {
      // The row's own type decides, and nothing else. A description that happens
      // to contain the word «مقابل» used to move a row into the meetings column
      // and change the report, which is a silent change to his numbers.
      const isMeeting = Boolean(item.isMeeting);
      const amt = Number(item.totalAmount) || 0;
      if (isMeeting) {
        totalMeetingsOnly += amt;
      } else {
        totalExpensesOnly += amt;
      }
    });
  } else {
    const expensesList = data.expensesList || [];
    const meetingsList = data.meetingsList || [];
    totalExpensesOnly = expensesList.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    totalMeetingsOnly = meetingsList.reduce((s, m) => s + (Number(m.amount) || 0), 0);
  }

  const totalExpenses = totalExpensesOnly + totalMeetingsOnly;
  const grandTotalWithExpenses = grandTotalAmount + totalExpenses;

  return {
    totalOwners: owners.length,
    totalCars,
    totalDays,
    grandTotalAmount,
    totalExternalAmount,
    totalMarsiliaAmount,
    totalExternalCars,
    totalMarsiliaCars,
    totalExpenses,
    totalExpensesOnly,
    totalMeetingsOnly,
    grandTotalWithExpenses,
    dailyGrandCounts,
    dailyGrandAmounts,
  };
}

/**
 * Loads dynamic external data from localStorage.
 * Guaranteed zero static data hardcoded.
 */
export const STORAGE_EXTERNAL_RATES_CATALOG_KEY = 'marsilia_external_rates_catalog';

/**
 * Returns saved rates catalog for owners and cars so prices are never lost
 */
export function getStoredRatesCatalog(): Record<string, number> {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_EXTERNAL_RATES_CATALOG_KEY);
      if (raw) return JSON.parse(raw);
    }
  } catch {}
  return {};
}

/**
 * Saves or updates a rate in the permanent catalog
 */
export function saveRateToCatalog(key: string, rate: number): void {
  if (!key || isNaN(rate) || rate < 0) return;
  try {
    if (typeof localStorage !== 'undefined') {
      const catalog = getStoredRatesCatalog();
      catalog[key.trim()] = rate;
      localStorage.setItem(STORAGE_EXTERNAL_RATES_CATALOG_KEY, JSON.stringify(catalog));
    }
  } catch {}
}

/**
 * Loads dynamic external data from localStorage.
 * Guaranteed zero static data hardcoded and auto-recovers rates from catalog if needed.
 */
export function getStoredDynamicExternalWeeklyData(): DynamicExternalWeeklyData {
  try {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem(STORAGE_DYNAMIC_EXTERNAL_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && Array.isArray(parsed.owners) && Array.isArray(parsed.days)) {
          const catalog = getStoredRatesCatalog();
          parsed.owners.forEach((o: any) => {
            if ((!o.ratePerDay || o.ratePerDay === 0) && o.ownerName && catalog[o.ownerName.trim()]) {
              o.ratePerDay = catalog[o.ownerName.trim()];
            }
            (o.cars || []).forEach((c: any) => {
              if ((!c.ratePerDay || c.ratePerDay === 0) && c.name && catalog[c.name.trim()]) {
                c.ratePerDay = catalog[c.name.trim()];
              }
            });
          });
          return parsed;
        }
      }
    }
  } catch (err) {
    console.warn('Error reading stored dynamic external weekly data:', err);
  }

  // Initial fresh structure with no hardcoded static records
  return {
    title: 'كشف حساب سيارات الخارج الأسبوعي',
    period: 'أسبوع السبت إلى الخميس',
    days: DEFAULT_WEEK_DAYS,
    owners: [],
  };
}

/**
 * Fetches latest external weekly settlement from Supabase and syncs to localStorage.
 * Protects newer local edits from being overwritten by older remote data.
 */
export async function fetchDynamicExternalWeeklyDataFromSupabase(
  weekId: string = 'current_week'
): Promise<DynamicExternalWeeklyData | null> {
  const client = getSupabase();
  if (
    !isSupabaseConfigured() ||
    !client ||
    isTableMissing('external_weekly_settlements') ||
    isSupabaseConnectionOffline()
  ) {
    return null;
  }

  try {
    const { data, error } = await client
      .from('external_weekly_settlements')
      .select('*')
      .eq('id', weekId)
      .maybeSingle();

    if (error) {
      if (error.code === 'PGRST205') {
        markTableMissing('external_weekly_settlements');
      }
      return null;
    }

    if (data && Array.isArray(data.owners) && Array.isArray(data.days)) {
      // Check if local storage has a newer version with user edits
      let localUpdatedTime = 0;
      let localHasData = false;
      try {
        if (typeof localStorage !== 'undefined') {
          const stored = localStorage.getItem(STORAGE_DYNAMIC_EXTERNAL_KEY);
          if (stored) {
            const parsed = JSON.parse(stored);
            if (parsed && Array.isArray(parsed.owners) && parsed.owners.length > 0) {
              localHasData = true;
              if (parsed.updated_at) {
                localUpdatedTime = new Date(parsed.updated_at).getTime();
              }
            }
          }
        }
      } catch {}

      const remoteUpdatedTime = data.updated_at ? new Date(data.updated_at).getTime() : 0;

      // If local has newer edits, do NOT overwrite with older remote data! Push local to remote instead!
      if (localHasData && localUpdatedTime >= remoteUpdatedTime && localUpdatedTime > 0) {
        const localData = getStoredDynamicExternalWeeklyData();
        saveDynamicExternalWeeklyDataToSupabase(localData).catch(() => {});
        return localData;
      }

      const merged: DynamicExternalWeeklyData = {
        id: weekId,
        title: data.title || 'كشف حساب سيارات الخارج الأسبوعي',
        period: data.period || 'أسبوع السبت إلى الخميس',
        startDate: data.week_start_date || data.startDate || getWeekDateRange({ days: data.days }).startDate || undefined,
        days: data.days.length > 0 ? data.days : DEFAULT_WEEK_DAYS,
        owners: data.owners,
        marsiliaOwners: Array.isArray(data.marsilia_owners)
          ? data.marsilia_owners
          : (Array.isArray(data.marsiliaOwners) ? data.marsiliaOwners : undefined),
        expenses: Array.isArray(data.expenses) ? data.expenses : [],
        expensesList: Array.isArray(data.expenses_list) ? data.expenses_list : [],
        meetingsList: Array.isArray(data.meetings_list) ? data.meetings_list : [],
        updated_at: data.updated_at,
      };

      // Remember which cloud version this screen is now editing on top of.
      weekBaseStamp.set(weekId, data.updated_at || '');

      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_DYNAMIC_EXTERNAL_KEY, JSON.stringify(merged));
        window.dispatchEvent(new CustomEvent('marsilia-external-weekly-changed'));
      }
      return merged;
    }
  } catch (e) {
    console.warn('[Supabase] Failed to fetch external weekly settlement:', e);
  }
  return null;
}

/**
 * Saves dynamic external data to Supabase table external_weekly_settlements.
 */
export async function saveDynamicExternalWeeklyDataToSupabase(
  data: DynamicExternalWeeklyData,
  weekId: string = 'current_week',
  options: { force?: boolean } = {}
): Promise<{ success: boolean; message: string; conflict?: boolean }> {
  // A deleted week must stay deleted: a late auto-save of the copy still open
  // on screen would otherwise upsert it straight back into the cloud.
  // Restore passes force after removing the week from the deleted list.
  if (!options.force && getDeletedWeekIds().has(weekId)) {
    return { success: false, message: 'الأسبوع ده محذوف، فمش هيتحفظ تاني. رجّعه من «الأسابيع المحذوفة» لو عاوزه.' };
  }
  const client = getSupabase();
  if (!isSupabaseConfigured() || !client) {
    return { success: false, message: 'قاعدة بيانات Supabase غير متصلة (تم الحفظ محلياً)' };
  }
  if (isTableMissing('external_weekly_settlements')) {
    return { success: false, message: 'جدول سيارات الخارج غير موجود في Supabase. يرجى تشغيل كود SQL' };
  }

  // A whole week lives in one row, so a blind upsert lets whoever saves last
  // erase the other person's week. Read the cloud stamp first and refuse when
  // the cloud copy has moved on since this screen loaded it.
  if (!options.force) {
    const baseStamp = weekBaseStamp.get(weekId);
    if (baseStamp) {
      const { data: remoteRow, error: remoteError } = await client
        .from('external_weekly_settlements')
        .select('updated_at')
        .eq('id', weekId)
        .maybeSingle();
      if (!remoteError && remoteRow && remoteRow.updated_at) {
        const remoteMs = Date.parse(remoteRow.updated_at);
        const baseMs = Date.parse(baseStamp);
        if (Number.isFinite(remoteMs) && Number.isFinite(baseMs) && remoteMs - baseMs > 5000) {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('marsilia-external-weekly-conflict', {
                detail: { weekId, remoteUpdatedAt: remoteRow.updated_at, baseUpdatedAt: baseStamp },
              })
            );
          }
          return {
            success: false,
            conflict: true,
            message: 'فيه حفظ أحدث على السحابة من الكشف ده. اللي عندك اتحفظ على الجهاز بس، ولسه ما اترفعش.',
          };
        }
      }
    }
  }

  try {
    const summary = calculateDynamicExternalSummary(data);
    const payload = {
      id: weekId,
      title: data.title || 'كشف حساب سيارات الخارج الأسبوعي',
      period: data.period || '',
      days: data.days || DEFAULT_WEEK_DAYS,
      owners: data.owners || [],
      marsilia_owners: data.marsiliaOwners || [],
      expenses: data.expenses || [],
      expenses_list: data.expensesList || [],
      meetings_list: data.meetingsList || [],
      total_owners: summary.totalOwners,
      total_cars: summary.totalCars,
      total_days: summary.totalDays,
      grand_total_amount: summary.grandTotalAmount,
      total_expenses: summary.totalExpenses,
      grand_total_with_expenses: summary.grandTotalWithExpenses,
      updated_at: data.updated_at || new Date().toISOString(),
    };

    const { error } = await safeSupabaseInsert('external_weekly_settlements', payload);
    if (error) {
      if (error.code === 'PGRST205') {
        markTableMissing('external_weekly_settlements');
        return { success: false, message: 'قاعدة البيانات محتاجة ملف الإعداد. كلّم صاحب المنظومة.' };
      }
      return { success: false, message: arabicUserError(error, 'خطأ أثناء الحفظ السحابي. البيانات على الجهاز وهيتعاد حفظها.') };
    }

    weekBaseStamp.set(weekId, payload.updated_at);
    return { success: true, message: 'تم الحفظ السحابي بنجاح!' };
  } catch (err: any) {
    return { success: false, message: arabicUserError(err, 'تعذر الاتصال بالسحابة. البيانات على الجهاز.') };
  }
}

/**
 * Saves dynamic external data to localStorage and auto-syncs with Supabase in background
 */
export function saveStoredDynamicExternalWeeklyData(data: DynamicExternalWeeklyData): void {
  const updatedData: DynamicExternalWeeklyData = {
    ...data,
    updated_at: new Date().toISOString(),
  };

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_DYNAMIC_EXTERNAL_KEY, JSON.stringify(updatedData));

      // If this week is an archived week, keep its archived entry up to date
      // too — unless it was deleted, in which case an auto-save of the copy
      // still open on screen must not resurrect it in the archive.
      if (updatedData.id && updatedData.id !== 'current_week' && !getDeletedWeekIds().has(updatedData.id)) {
        const existing = getSavedWeeksArchive();
        const foundIdx = existing.findIndex((w) => w.id === updatedData.id);
        const summary = calculateDynamicExternalSummary(updatedData);
        const archiveItem: SavedWeekArchiveItem = {
          id: updatedData.id,
          title: updatedData.title || 'كشف حساب سيارات الخارج',
          period: updatedData.period || 'أسبوع التشغيل',
          startDate: updatedData.startDate,
          savedAt: new Date().toISOString(),
          totalOwners: summary.totalOwners,
          totalCars: summary.totalCars,
          totalDays: summary.totalDays,
          grandTotal: summary.grandTotalWithExpenses,
          data: updatedData,
        };
        if (foundIdx >= 0) {
          existing[foundIdx] = archiveItem;
        } else {
          existing.unshift(archiveItem);
        }
        localStorage.setItem(STORAGE_EXTERNAL_ARCHIVE_KEY, JSON.stringify(existing));
        window.dispatchEvent(new CustomEvent('marsilia-external-archive-changed'));
      }

      // Cache all contractor and car rates into persistent catalog
      const catalog = getStoredRatesCatalog();
      (updatedData.owners || []).forEach((o) => {
        if (o.ownerName && o.ratePerDay) {
          catalog[o.ownerName.trim()] = o.ratePerDay;
        }
        (o.cars || []).forEach((c) => {
          if (c.name && c.ratePerDay) {
            catalog[c.name.trim()] = c.ratePerDay;
          }
        });
      });
      localStorage.setItem(STORAGE_EXTERNAL_RATES_CATALOG_KEY, JSON.stringify(catalog));

      window.dispatchEvent(new CustomEvent('marsilia-external-weekly-changed'));
    }
  } catch (err) {
    console.warn('Error saving dynamic external weekly data:', err);
  }

  // Auto-sync in background to Supabase (never for a deleted week)
  const syncWeekId = updatedData.id && updatedData.id !== 'current_week' ? updatedData.id : 'current_week';
  if (getDeletedWeekIds().has(syncWeekId)) return;
  saveDynamicExternalWeeklyDataToSupabase(updatedData, syncWeekId).catch((e) => {
    console.warn('[ExternalWeekly] Auto-sync notice:', e);
  });
}

/**
 * Updates the starting date of a week, recalculating its days (Sat-Thu) and title
 */
export function updateStartDateForWeek(
  data: DynamicExternalWeeklyData,
  startDateStr?: string
): DynamicExternalWeeklyData {
  const days = buildWeekDaysFromStartDate(startDateStr);
  const period = generateWeekPeriodTitle(startDateStr);
  return {
    ...data,
    startDate: startDateStr,
    period,
    days,
  };
}

/**
 * Retrieves list of all archived/saved past weeks from local storage
 */
export function getSavedWeeksArchive(): SavedWeekArchiveItem[] {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_EXTERNAL_ARCHIVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          // The active week is not an archived week. Older syncs merged the
          // cloud 'current_week' row into the archive, where it showed as a
          // saved week whose delete button could never work.
          return parsed.filter((w: any) => w && w.id && w.id !== 'current' && w.id !== 'current_week');
        }
      }
    }
  } catch (err) {
    console.warn('Failed to read saved weeks archive:', err);
  }
  return [];
}

/**
 * Fetches all saved weekly settlements from Supabase to ensure complete archive sync
 */
export async function fetchAllExternalWeeklySettlementsFromSupabase(): Promise<SavedWeekArchiveItem[]> {
  const client = getSupabase();
  if (
    !isSupabaseConfigured() ||
    !client ||
    isTableMissing('external_weekly_settlements') ||
    isSupabaseConnectionOffline()
  ) {
    return getSavedWeeksArchive();
  }

  try {
    const { data: remoteRows, error } = await runPagedQuery(
      client.from('external_weekly_settlements').select('*').order('updated_at', { ascending: false })
    );

    if (!error && Array.isArray(remoteRows) && remoteRows.length > 0) {
      const existing = getSavedWeeksArchive();
      const existingMap = new Map(existing.map((w) => [w.id, w]));

      remoteRows.forEach((row) => {
        if (!row.id || row.id === 'current' || row.id === 'current_week' || !Array.isArray(row.owners)) return;
        const weekData: DynamicExternalWeeklyData = {
          id: row.id,
          title: row.title || 'كشف حساب سيارات الخارج الأسبوعي',
          period: row.period || '',
          startDate: row.week_start_date || row.startDate,
          days: Array.isArray(row.days) && row.days.length > 0 ? row.days : DEFAULT_WEEK_DAYS,
          owners: row.owners || [],
          marsiliaOwners: Array.isArray(row.marsilia_owners) ? row.marsilia_owners : [],
          expenses: Array.isArray(row.expenses) ? row.expenses : [],
          expensesList: Array.isArray(row.expenses_list) ? row.expenses_list : [],
          meetingsList: Array.isArray(row.meetings_list) ? row.meetings_list : [],
          updated_at: row.updated_at,
        };

        const summary = calculateDynamicExternalSummary(weekData);
        const range = getWeekDateRange(weekData);
        const item: SavedWeekArchiveItem = {
          id: row.id,
          title: weekData.title,
          period: weekData.period,
          startDate: range.startDate,
          endDate: range.endDate,
          savedAt: row.updated_at || new Date().toISOString(),
          totalOwners: summary.totalOwners,
          totalCars: summary.totalCars,
          totalDays: summary.totalDays,
          grandTotal: summary.grandTotalWithExpenses,
          data: weekData,
        };

        // If local doesn't have it or remote is newer, update
        if (!existingMap.has(row.id)) {
          existingMap.set(row.id, item);
        }
      });

      const deletedIds = getDeletedWeekIds();
      // Also block unknown cloud copies of a deleted week: same date range
      // under an id this device never saw must not bring the chip back.
      const deletedRanges = new Set(getDeletedWeeksArchive().map((w) => savedWeekRangeKey(w)));
      const merged = Array.from(existingMap.values()).filter(
        (w) => !deletedIds.has(w.id) && !deletedRanges.has(savedWeekRangeKey(w))
      );
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_EXTERNAL_ARCHIVE_KEY, JSON.stringify(merged));
        window.dispatchEvent(new CustomEvent('marsilia-external-archive-changed'));
      }
      return merged;
    }
  } catch (e) {
    console.warn('[Supabase] Failed to fetch all external settlements:', e);
  }

  return getSavedWeeksArchive();
}

/**
 * Saves and confirms a completed week to both local archive and Supabase
 */
export async function saveCurrentWeekToArchive(
  data: DynamicExternalWeeklyData
): Promise<{ success: boolean; id: string; message: string }> {
  try {
    const summary = calculateDynamicExternalSummary(data);
    const weekId = data.id && data.id !== 'current_week'
      ? data.id
      : `week_${Date.now()}`;

    const archiveRange = getWeekDateRange(data);
    const archiveItem: SavedWeekArchiveItem = {
      id: weekId,
      title: data.title || 'كشف حساب سيارات الخارج',
      period: data.period || 'أسبوع التشغيل',
      startDate: archiveRange.startDate,
      endDate: archiveRange.endDate,
      savedAt: new Date().toISOString(),
      totalOwners: summary.totalOwners,
      totalCars: summary.totalCars,
      totalDays: summary.totalDays,
      grandTotal: summary.grandTotalWithExpenses,
      data: { ...data, id: weekId },
    };

    // Explicitly saving this week again lifts any earlier delete guard for
    // the same id/range, so the fresh save is not blocked by its own trash.
    if (typeof localStorage !== 'undefined') {
      const rangeKey = savedWeekRangeKey(archiveItem);
      const trash = getDeletedWeeksArchive().filter(
        (w) => w.id !== weekId && savedWeekRangeKey(w) !== rangeKey
      );
      localStorage.setItem(STORAGE_EXTERNAL_ARCHIVE_TRASH_KEY, JSON.stringify(trash));
    }
    const existing = getSavedWeeksArchive();
    const filtered = existing.filter((w) => w.id !== weekId);
    const updated = [archiveItem, ...filtered];

    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_EXTERNAL_ARCHIVE_KEY, JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent('marsilia-external-archive-changed'));
    }

    // Also persist to Supabase under this unique weekId
    await saveDynamicExternalWeeklyDataToSupabase({ ...data, id: weekId }, weekId);

    return { success: true, id: weekId, message: 'تم حفظ الأسبوع بنجاح في الأرشيف والسحابة!' };
  } catch (err: any) {
    return { success: false, id: '', message: arabicUserError(err, 'فشل حفظ الأسبوع. البيانات على الجهاز.') };
  }
}

export interface DeletedWeekArchiveItem extends SavedWeekArchiveItem {
  deletedAt: string;
}

/**
 * Weeks that were removed from the archive. They stay here so a delete can be
 * undone, and so a cloud sync does not quietly bring the week back.
 */
export function getDeletedWeeksArchive(): DeletedWeekArchiveItem[] {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_EXTERNAL_ARCHIVE_TRASH_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    }
  } catch (err) {
    console.warn('Failed to read deleted weeks archive:', err);
  }
  return [];
}

/** Ids that must not be merged back from the cloud after a local delete. */
export function getDeletedWeekIds(): Set<string> {
  return new Set(getDeletedWeeksArchive().map((w) => w.id));
}

/**
 * Deletes saved weeks from the archive in one batch. Every copy of the week
 * (same date range, different ids) goes together, so one confirmed delete
 * removes the week instead of peeling off one duplicate at a time. Deleted
 * weeks are moved to the deleted list first, so the delete can be undone and
 * a cloud sync cannot bring any copy back. The active week can never be
 * deleted here. Returns the ids actually removed.
 */
export function deleteWeeksFromArchive(weekIds: string[], knownItems: SavedWeekArchiveItem[] = []): string[] {
  const ids = Array.from(
    new Set(weekIds.filter((id) => id && id !== 'current' && id !== 'current_week'))
  );
  if (ids.length === 0) return [];
  try {
    if (typeof localStorage === 'undefined') return [];
    const existing = getSavedWeeksArchive();
    const idSet = new Set(ids);
    // Copies known to the screen but missing from local storage (cloud-only)
    // still need a trash entry, or the next sync would merge them back.
    const knownById = new Map(knownItems.filter((w) => w && idSet.has(w.id)).map((w) => [w.id, w]));
    const targets = ids
      .map((id) => existing.find((w) => w.id === id) || knownById.get(id))
      .filter(Boolean) as SavedWeekArchiveItem[];
    const remaining = existing.filter((w) => !idSet.has(w.id));

    if (targets.length > 0) {
      const deletedAt = new Date().toISOString();
      const entries: DeletedWeekArchiveItem[] = targets.map((target) => ({ ...target, deletedAt }));
      const trash = getDeletedWeeksArchive().filter((w) => !idSet.has(w.id));
      localStorage.setItem(
        STORAGE_EXTERNAL_ARCHIVE_TRASH_KEY,
        JSON.stringify([...entries, ...trash].slice(0, 30))
      );
    }

    localStorage.setItem(STORAGE_EXTERNAL_ARCHIVE_KEY, JSON.stringify(remaining));
    window.dispatchEvent(new CustomEvent('marsilia-external-archive-changed'));
    return ids;
  } catch {
    return [];
  }
}

export function deleteWeekFromArchive(weekId: string): boolean {
  return deleteWeeksFromArchive([weekId]).length > 0;
}

/** Puts deleted weeks back in the archive, all copies together. */
export function restoreWeeksFromArchive(weekIds: string[]): string[] {
  const ids = Array.from(new Set(weekIds.filter(Boolean)));
  if (ids.length === 0) return [];
  try {
    if (typeof localStorage === 'undefined') return [];
    const idSet = new Set(ids);
    const trash = getDeletedWeeksArchive();
    const targets = trash.filter((w) => idSet.has(w.id));
    if (targets.length === 0) return [];

    const restored = targets.map(({ deletedAt, ...weekItem }) => weekItem);
    const archive = getSavedWeeksArchive().filter((w) => !idSet.has(w.id));
    localStorage.setItem(STORAGE_EXTERNAL_ARCHIVE_KEY, JSON.stringify([...restored, ...archive]));
    localStorage.setItem(
      STORAGE_EXTERNAL_ARCHIVE_TRASH_KEY,
      JSON.stringify(trash.filter((w) => !idSet.has(w.id)))
    );
    window.dispatchEvent(new CustomEvent('marsilia-external-archive-changed'));
    return targets.map((w) => w.id);
  } catch {
    return [];
  }
}

export function restoreWeekFromArchive(weekId: string): boolean {
  return restoreWeeksFromArchive([weekId]).length > 0;
}

/**
 * Removes the weeks' rows from the cloud in one batch delete, so the archive
 * and the cloud agree — including every duplicate copy of the same week. A
 * failure here is reported, never hidden: the local delete already happened
 * and the weeks stay in the deleted list, which also stops a later sync from
 * merging any copy back.
 */
export async function deleteExternalWeeklySettlementsFromSupabase(
  weekIds: string[]
): Promise<{ success: boolean; message: string }> {
  const ids = Array.from(new Set(weekIds.filter(Boolean)));
  if (ids.length === 0) return { success: true, message: 'واتحذف من السحابة كمان' };
  const client = getSupabase();
  if (!isSupabaseConfigured() || !client || isTableMissing('external_weekly_settlements')) {
    return { success: false, message: 'السحابة مش متاحة، فالحذف على الجهاز بس' };
  }
  try {
    const { error } = await client.from('external_weekly_settlements').delete().in('id', ids);
    if (error) {
      return { success: false, message: 'السحابة رفضت الحذف، فالحذف على الجهاز بس' };
    }
    // PostgREST reports no error when row-level security quietly deletes
    // nothing, so confirm the rows are really gone before claiming success.
    const { data: remainingRows, error: verifyError } = await client
      .from('external_weekly_settlements')
      .select('id')
      .in('id', ids);
    if (verifyError || (Array.isArray(remainingRows) && remainingRows.length > 0)) {
      return {
        success: false,
        message: 'السحابة ما أكدتش حذف الأسبوع، فالحذف على الجهاز بس وهيظهر تاني على أجهزة تانية',
      };
    }
    ids.forEach((id) => weekBaseStamp.delete(id));
    return { success: true, message: 'واتحذف من السحابة كمان' };
  } catch {
    return { success: false, message: 'السحابة مش متاحة، فالحذف على الجهاز بس' };
  }
}

export async function deleteExternalWeeklySettlementFromSupabase(
  weekId: string
): Promise<{ success: boolean; message: string }> {
  return deleteExternalWeeklySettlementsFromSupabase([weekId]);
}

/**
 * Creates a brand new empty week starting on a given date (or next Saturday)
 */
export function createNewEmptyWeek(startDateStr?: string): DynamicExternalWeeklyData {
  const days = buildWeekDaysFromStartDate(startDateStr);
  const period = generateWeekPeriodTitle(startDateStr);
  return {
    id: `week_${Date.now()}`,
    title: 'كشف حساب سيارات الخارج الأسبوعي',
    period,
    startDate: startDateStr,
    days,
    owners: [],
    marsiliaOwners: [
      {
        id: 'marsilia_fleet_default',
        ownerName: 'أسطول سيارات شركة مارسيليا',
        isMarsilia: true,
        ratePerDay: 0,
        notes: 'تشغيل داخلي لسيارات أسطول الشركة',
        cars: [],
      },
    ],
    expensesList: [],
    meetingsList: [],
    expenses: [],
  };
}

/**
 * Creates a new week copying contractors and car names from a previous week,
 * while resetting active days (attendance), notes, expenses, and meetings.
 */
export function createNewWeekWithPreviousContractors(
  previousData: DynamicExternalWeeklyData,
  startDateStr?: string
): DynamicExternalWeeklyData {
  const days = buildWeekDaysFromStartDate(startDateStr);
  const period = generateWeekPeriodTitle(startDateStr);

  const looksMarsilia = (name: string, isM?: boolean) => {
    if (isM) return true;
    const n = (name || '').trim().toLowerCase();
    return n.includes('مارسيليا') || n.includes('مرسيليا') || n.includes('marsilia');
  };

  const cleanOwners: DynamicExternalOwner[] = (previousData.owners || [])
    .filter((o) => !looksMarsilia(o.ownerName, o.isMarsilia))
    .map((o) => ({
    id: `owner_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    ownerName: o.ownerName,
    ratePerDay: o.ratePerDay,
    notes: o.notes || '',
    isMarsilia: o.isMarsilia,
    cars: (o.cars || []).map((c) => ({
      id: `car_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      name: c.name,
      driverName: c.driverName,
      ratePerDay: c.ratePerDay || o.ratePerDay,
      activeDays: [], // Clear attendance for the new week
    })),
    }));

  // Marseille keeps the same cars and drivers, with every day left empty: the
  // days worked belong to the week that just closed, never to the new one.
  const previousMarsiliaCars: DynamicCar[] = [];
  const seenMarsiliaCarIds = new Set<string>();
  const addMarsiliaCars = (owner?: DynamicExternalOwner) => {
    (owner?.cars || []).forEach((c) => {
      if (seenMarsiliaCarIds.has(c.id)) return;
      seenMarsiliaCarIds.add(c.id);
      previousMarsiliaCars.push(c);
    });
  };
  (previousData.marsiliaOwners || []).forEach(addMarsiliaCars);
  (previousData.owners || [])
    .filter((o) => looksMarsilia(o.ownerName, o.isMarsilia))
    .forEach(addMarsiliaCars);

  const cleanMarsilia: DynamicExternalOwner[] =
    previousMarsiliaCars.length > 0
      ? [
          {
            id: 'marsilia_fleet_primary',
            ownerName: 'تشغيل سيارات مارسيليا',
            isMarsilia: true,
            ratePerDay: 0,
            notes: 'تشغيل أسطول سيارات مارسيليا',
            cars: previousMarsiliaCars.map((c) => ({
              ...c,
              id: `car_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
              activeDays: [],
              dayNotes: {},
            })),
          },
        ]
      : [];

  return {
    id: `week_${Date.now()}`,
    title: 'كشف حساب سيارات الخارج الأسبوعي',
    period,
    startDate: startDateStr,
    days,
    owners: cleanOwners,
    marsiliaOwners: cleanMarsilia.length > 0 ? cleanMarsilia : undefined,
    expensesList: [],
    meetingsList: [],
    expenses: [],
  };
}

/**
 * Consolidates multiple weeks (e.g. for a full month or selected period)
 * into a single unified financial and operational summary.
 */
export function consolidateWeeks(
  weeksList: DynamicExternalWeeklyData[],
  customTitle?: string
): ConsolidatedWeeklySummary {
  const validWeeks = weeksList.filter((w) => w && Array.isArray(w.owners));
  const weeksMeta = validWeeks.map((w, idx) => ({
    id: w.id || `week_${idx}`,
    period: w.period || `أسبوع ${idx + 1}`,
    startDate: w.startDate,
  }));

  // Consolidate Contractors
  const contractorsMap = new Map<string, {
    ownerName: string;
    ratePerDay: number;
    totalCars: number;
    totalDays: number;
    totalAmount: number;
    vehicles: Set<string>;
    weeklyBreakdown: { weekId: string; period: string; carsCount: number; amount: number }[];
  }>();

  validWeeks.forEach((week) => {
    const weekId = week.id || 'current';
    const weekDays = week.days || DEFAULT_WEEK_DAYS;

    (week.owners || []).forEach((owner) => {
      const isMarsilia = Boolean(owner.isMarsilia) ||
        (owner.ownerName || '').trim().toLowerCase().includes('مارسيليا') ||
        (owner.ownerName || '').trim().toLowerCase().includes('مرسيليا');
      if (isMarsilia) return; // Skip Marseille cars from contractor totals

      const normName = owner.ownerName.trim();
      if (!normName) return;

      const calc = calculateOwnerTotals(owner, weekDays);
      const workedCars = ownerWorkedCars(owner, weekDays);
      const weekDayKeys = new Set(weekDays.map((d) => d.key));
      const workedDays = new Set(
        (owner.cars || []).flatMap((c) =>
          (c.activeDays || []).filter((k) => weekDayKeys.has(k))
        )
      ).size;
      if (!contractorsMap.has(normName)) {
        contractorsMap.set(normName, {
          ownerName: normName,
          ratePerDay: owner.ratePerDay || 0,
          totalCars: 0,
          totalDays: 0,
          totalAmount: 0,
          vehicles: new Set<string>(),
          weeklyBreakdown: [],
        });
      }

      const rec = contractorsMap.get(normName)!;
      if (owner.ratePerDay > 0) rec.ratePerDay = owner.ratePerDay;
      rec.totalCars += workedCars;
      rec.totalDays += workedDays;
      rec.totalAmount += calc.totalAmount;
      (owner.cars || []).forEach((c) => {
        if (c.name) rec.vehicles.add(c.name);
      });

      rec.weeklyBreakdown.push({
        weekId,
        period: week.period || 'أسبوع',
        carsCount: workedCars,
        amount: calc.totalAmount,
      });
    });
  });

  const contractors: ConsolidatedContractorSummary[] = Array.from(contractorsMap.values())
    .filter((c) => c.totalDays > 0)
    .map((c) => ({
    ownerName: c.ownerName,
    ratePerDay: c.ratePerDay,
    totalCars: c.totalCars,
    totalDays: c.totalDays,
    totalAmount: c.totalAmount,
    vehicles: Array.from(c.vehicles),
    weeklyBreakdown: c.weeklyBreakdown,
  }));

  // Consolidate Expenses & Meetings
  const expensesMap = new Map<string, {
    id: string;
    description: string;
    totalAmount: number;
    isMeeting: boolean;
    weeklyAmounts: Record<string, number>;
  }>();

  validWeeks.forEach((week) => {
    const weekId = week.id || 'current';

    if (Array.isArray(week.expenses) && week.expenses.length > 0) {
      week.expenses.forEach((item) => {
        const desc = item.description.trim();
        if (!desc) return;
        // Legacy weeks saved before the row carried its own type: the word is
        // the only signal those rows have, so it is read here and only here.
        const isMeeting = Boolean(item.isMeeting) || desc.includes('مقابل') || desc.includes('مقابله');
        const amt = Number(item.totalAmount) || 0;
        if (!expensesMap.has(desc)) {
          expensesMap.set(desc, {
            id: `cons_exp_${desc}`,
            description: desc,
            totalAmount: 0,
            isMeeting,
            weeklyAmounts: {},
          });
        }
        const exp = expensesMap.get(desc)!;
        exp.totalAmount += amt;
        exp.weeklyAmounts[weekId] = (exp.weeklyAmounts[weekId] || 0) + amt;
      });
    } else {
      const allEntries = [
        ...(week.expensesList || []).map((e) => ({ ...e, isMeeting: false })),
        ...(week.meetingsList || []).map((m) => ({ ...m, isMeeting: true })),
      ];
      allEntries.forEach((entry) => {
        const desc = entry.description.trim();
        if (!desc) return;
        // Same as above: the explicit type first, the word only for weeks saved
        // before the type existed.
        const isMeeting = entry.isMeeting || desc.includes('مقابل') || desc.includes('مقابله');
        const amt = Number(entry.amount) || 0;
        if (!expensesMap.has(desc)) {
          expensesMap.set(desc, {
            id: `cons_exp_${desc}`,
            description: desc,
            totalAmount: 0,
            isMeeting,
            weeklyAmounts: {},
          });
        }
        const exp = expensesMap.get(desc)!;
        exp.totalAmount += amt;
        exp.weeklyAmounts[weekId] = (exp.weeklyAmounts[weekId] || 0) + amt;
      });
    }
  });

  const expenses: ConsolidatedExpenseItem[] = Array.from(expensesMap.values());

  // Consolidate Marseille fleet
  const marsiliaFleetMap = new Map<string, {
    name: string;
    driverName?: string;
    totalRuns: number;
    ratePerDay: number;
    totalAmount: number;
  }>();

  validWeeks.forEach((week) => {
    const mCars = getMarsiliaCarsFromData(week);
    mCars.forEach((c) => {
      const name = c.name.trim();
      const runs = (c.activeDays || []).length;
      const rate = Number(c.ratePerDay) || 0;
      const amt = runs * rate;
      if (!marsiliaFleetMap.has(name)) {
        marsiliaFleetMap.set(name, {
          name,
          driverName: c.driverName,
          totalRuns: 0,
          ratePerDay: rate,
          totalAmount: 0,
        });
      }
      const item = marsiliaFleetMap.get(name)!;
      item.totalRuns += runs;
      item.totalAmount += amt;
      if (c.driverName) item.driverName = c.driverName;
      if (rate > 0) item.ratePerDay = rate;
    });
  });

  const marsiliaCars = Array.from(marsiliaFleetMap.values());

  const totalExternalAmount = contractors.reduce((s, c) => s + c.totalAmount, 0);
  const totalExternalCars = contractors.reduce((s, c) => s + c.totalCars, 0);
  const totalMarsiliaAmount = marsiliaCars.reduce((s, c) => s + c.totalAmount, 0);
  const totalMarsiliaCars = marsiliaCars.reduce((s, c) => s + c.totalRuns, 0);
  const totalCarsAmount = totalExternalAmount + totalMarsiliaAmount;

  const totalExpensesOnly = expenses.filter((e) => !e.isMeeting).reduce((s, e) => s + e.totalAmount, 0);
  const totalMeetingsOnly = expenses.filter((e) => e.isMeeting).reduce((s, e) => s + e.totalAmount, 0);
  const totalExpenses = totalExpensesOnly + totalMeetingsOnly;
  const grandTotalWithExpenses = totalExternalAmount + totalExpenses;

  return {
    periodTitle: customTitle || (validWeeks.length > 1 ? `تقرير مجمع لـ (${validWeeks.length}) أسابيع` : (validWeeks[0]?.period || 'تقرير مجمع')),
    weeksCount: validWeeks.length,
    weeksList: weeksMeta,
    contractors,
    expenses,
    marsiliaCars,
    stats: {
      totalExternalAmount,
      totalMarsiliaAmount,
      totalCarsAmount,
      totalExternalCars,
      totalMarsiliaCars,
      totalExpenses,
      totalExpensesOnly,
      totalMeetingsOnly,
      grandTotalWithExpenses,
      externalOwnersCount: contractors.length,
    },
  };
}

/**
 * Converts an imported Excel ExternalWeeklyData object into our dynamic format
 * so that users can edit uploaded spreadsheets seamlessly without anything remaining static.
 */
export function convertParsedExcelToDynamic(
  excelData: ExternalWeeklyData
): DynamicExternalWeeklyData {
  const days = excelData.days && excelData.days.length > 0 ? excelData.days : DEFAULT_WEEK_DAYS;
  const owners: DynamicExternalOwner[] = [];

  const rawOwners = excelData.externalOwners || [];
  rawOwners.forEach((raw, idx) => {
    const ownerName = raw.ownerName || `صاحب سيارة ${idx + 1}`;
    const ratePerDay = raw.ratePerDay || 0;
    const cars: DynamicCar[] = [];

    // Find all cars belonging to this owner from the daily breakdowns
    const dayVehiclesMap = new Map<string, Set<string>>();
    days.forEach((d) => {
      const bd = excelData.dailyBreakdowns?.find((b) => b.dayKey === d.key);
      if (bd) {
        const ownerDayCars = bd.cars.filter((c) => c.ownerName === raw.ownerName);
        ownerDayCars.forEach((c) => {
          const carName = c.carName || `سيارة ${c.id}`;
          if (!dayVehiclesMap.has(carName)) {
            dayVehiclesMap.set(carName, new Set());
          }
          dayVehiclesMap.get(carName)!.add(d.key);
        });
      }
    });

    if (dayVehiclesMap.size > 0) {
      dayVehiclesMap.forEach((activeDaysSet, carName) => {
        cars.push({
          id: `car_${Date.now()}_${Math.random().toString(36).substr(2, 7)}`,
          name: carName,
          ratePerDay,
          activeDays: Array.from(activeDaysSet),
        });
      });
    } else {
      // Reconstruct from total cars & daily counts
      const carCount = Math.max(1, raw.totalCars || 1);
      for (let i = 0; i < carCount; i++) {
        const carName = raw.vehicles?.[i] || (carCount === 1 ? 'سيارة رئيسية' : `سيارة ${i + 1}`);
        const activeDays: string[] = [];

        days.forEach((d) => {
          const countOnDay = raw.dailyCounts[d.key] || 0;
          if (countOnDay > i) {
            activeDays.push(d.key);
          }
        });

        cars.push({
          id: `car_${Date.now()}_${Math.random().toString(36).substr(2, 7)}`,
          name: carName,
          ratePerDay,
          activeDays,
        });
      }
    }

    owners.push({
      id: `owner_${Date.now()}_${Math.random().toString(36).substr(2, 7)}`,
      ownerName,
      ratePerDay,
      cars,
    });
  });

  const expensesList: DynamicExpenseEntry[] = [];
  const meetingsList: DynamicMeetingEntry[] = [];

  // Parse expenses and meetings from daily breakdowns if available
  if (excelData.dailyBreakdowns && excelData.dailyBreakdowns.length > 0) {
    excelData.dailyBreakdowns.forEach((bd) => {
      (bd.expenses || []).forEach((exp, idx) => {
        const isMeeting = exp.description.includes('مقابل') || exp.description.includes('مقابله');
        const entry = {
          id: `item_${bd.dayKey}_${idx}_${Date.now()}`,
          dayName: bd.dayName,
          date: bd.dateLabel,
          description: exp.description,
          amount: Number(exp.amount) || 0,
        };
        if (isMeeting) {
          meetingsList.push(entry);
        } else {
          expensesList.push(entry);
        }
      });
    });
  }

  // Fallback to expenseRows if daily breakdowns had no items
  if (expensesList.length === 0 && meetingsList.length === 0 && excelData.expenseRows) {
    excelData.expenseRows.forEach((row, rIdx) => {
      const isMeeting = row.description.includes('مقابل') || row.description.includes('مقابله');
      days.forEach((d) => {
        const amt = row.dailyAmounts[d.key] || 0;
        if (amt > 0) {
          const entry = {
            id: `row_${rIdx}_${d.key}_${Date.now()}`,
            dayName: d.dayName,
            date: d.dateLabel,
            description: row.description,
            amount: amt,
          };
          if (isMeeting) {
            meetingsList.push(entry);
          } else {
            expensesList.push(entry);
          }
        }
      });
    });
  }

  const expenses = (excelData.expenseRows || []).map((e, idx) => ({
    id: `exp_${Date.now()}_${idx}`,
    description: e.description,
    dailyAmounts: e.dailyAmounts || {},
    totalAmount: e.totalAmount || 0,
  }));

  return {
    title: excelData.title || 'كشف حساب سيارات الخارج الأسبوعي',
    period: excelData.period || 'أسبوع التشغيل',
    days,
    owners,
    expenses,
    expensesList,
    meetingsList,
  };
}

/**
 * Converts dynamic data back into ExternalWeeklyData for full compatibility
 * with print functions and exports
 */
/**
 * Initial sample Marseille cars matching the user's operational sheet
 */
export const INITIAL_MARSEILLE_FLEET_CARS: DynamicCar[] = [
  { id: 'mcar_1', name: 'عبر المحيطات 1846', driverName: 'ابو عزة', ratePerDay: 5500, activeDays: ['sun', 'mon'] },
  { id: 'mcar_2', name: 'بارادايس 683', driverName: 'علي', ratePerDay: 5500, activeDays: ['sat', 'sun', 'mon', 'tue'] },
  { id: 'mcar_3', name: 'الجيوشي 1 (4768)', driverName: 'حمادة', ratePerDay: 4000, activeDays: ['sat', 'sun', 'mon', 'tue'] },
  { id: 'mcar_4', name: 'الجيوشي 2 (4765)', driverName: 'رضا الصعيدي', ratePerDay: 4000, activeDays: ['sat', 'sun', 'mon', 'tue'] },
  { id: 'mcar_5', name: 'السوداني 561', driverName: 'عباس', ratePerDay: 5500, activeDays: ['sat', 'sun', 'mon', 'tue'] },
  { id: 'mcar_6', name: 'مارسيليا 5612', driverName: 'ابراهيم', ratePerDay: 5500, activeDays: ['sat', 'sun', 'mon', 'tue'] },
  { id: 'mcar_7', name: 'مارسيليا الموف 354', driverName: 'العناني', ratePerDay: 5500, activeDays: ['sat', 'sun', 'mon', 'tue'] },
  { id: 'mcar_8', name: 'MCV 3572', driverName: 'طارق', ratePerDay: 4000, activeDays: ['sat', 'sun', 'mon', 'tue'], dayNotes: { sat: 'هشام' } },
  { id: 'mcar_9', name: 'كايرو 9357', driverName: 'اسامة', ratePerDay: 5500, activeDays: ['mon', 'tue'] },
];

/**
 * Extracts all Marseille fleet cars from DynamicExternalWeeklyData
 */
export function getMarsiliaCarsFromData(data: DynamicExternalWeeklyData): DynamicCar[] {
  const isMarsilia = (name: string, isM?: boolean) => {
    if (isM) return true;
    const n = (name || '').trim().toLowerCase();
    return n.includes('مارسيليا') || n.includes('مرسيليا') || n.includes('marsilia');
  };

  const cars: DynamicCar[] = [];
  const seenIds = new Set<string>();

  // 1. From marsiliaOwners
  if (Array.isArray(data.marsiliaOwners)) {
    data.marsiliaOwners.forEach((mo) => {
      (mo.cars || []).forEach((c) => {
        if (!seenIds.has(c.id)) {
          seenIds.add(c.id);
          cars.push(c);
        }
      });
    });
  }

  // 2. From owners marked as Marseille
  if (Array.isArray(data.owners)) {
    data.owners
      .filter((o) => isMarsilia(o.ownerName, o.isMarsilia))
      .forEach((mo) => {
        (mo.cars || []).forEach((c) => {
          if (!seenIds.has(c.id)) {
            seenIds.add(c.id);
            cars.push(c);
          }
        });
      });
  }

  // If no cars found at all, show the default fleet names with an empty week:
  // the demo days must never arrive pre-ticked on a fresh week.
  if (cars.length === 0) {
    return INITIAL_MARSEILLE_FLEET_CARS.map((c) => ({ ...c, activeDays: [], dayNotes: {} }));
  }

  return cars;
}

/**
 * Updates Marsilia fleet cars in DynamicExternalWeeklyData and returns the new data object
 */
export function setMarsiliaCarsInData(
  data: DynamicExternalWeeklyData,
  cars: DynamicCar[]
): DynamicExternalWeeklyData {
  const isMarsilia = (name: string, isM?: boolean) => {
    if (isM) return true;
    const n = (name || '').trim().toLowerCase();
    return n.includes('مارسيليا') || n.includes('مرسيليا') || n.includes('marsilia');
  };

  // Remove any Marsilia owner from data.owners so external contractors remain 100% separate
  const cleanExternalOwners = (data.owners || []).filter(
    (o) => !isMarsilia(o.ownerName, o.isMarsilia)
  );

  const marsiliaOwner: DynamicExternalOwner = {
    id: 'marsilia_fleet_primary',
    ownerName: 'تشغيل سيارات مارسيليا',
    isMarsilia: true,
    ratePerDay: 0,
    notes: 'تشغيل أسطول سيارات مارسيليا',
    cars,
  };

  return {
    ...data,
    owners: cleanExternalOwners,
    marsiliaOwners: [marsiliaOwner],
  };
}

/**
 * Calculates daily counts and financial totals for Marsilia Matrix Table
 */
export function calculateMarsiliaMatrixSummary(
  cars: DynamicCar[],
  days: DayDefinition[] = DEFAULT_WEEK_DAYS
): {
  dailyCounts: Record<string, number>;
  dailyAmounts: Record<string, number>;
  dayCarsCount: Record<string, number>;
  dayAmounts: Record<string, number>;
  totalCarDays: number;
  totalCarsCount: number;
  grandTotalAmount: number;
} {
  const dailyCounts: Record<string, number> = {};
  const dailyAmounts: Record<string, number> = {};

  days.forEach((d) => {
    dailyCounts[d.key] = 0;
    dailyAmounts[d.key] = 0;
  });

  let totalCarDays = 0;
  let grandTotalAmount = 0;

  cars.forEach((car) => {
    const rate = Number(car.ratePerDay) || 0;
    const activeDays = car.activeDays || [];
    totalCarDays += activeDays.length;
    grandTotalAmount += activeDays.length * rate;

    activeDays.forEach((dayKey) => {
      if (dailyCounts[dayKey] !== undefined) {
        dailyCounts[dayKey] += 1;
        dailyAmounts[dayKey] += rate;
      }
    });
  });

  return {
    dailyCounts,
    dailyAmounts,
    dayCarsCount: dailyCounts,
    dayAmounts: dailyAmounts,
    totalCarDays,
    totalCarsCount: totalCarDays,
    grandTotalAmount,
  };
}

/**
 * Converts dynamic data back into ExternalWeeklyData for full compatibility
 * with print functions and exports
 */
export function convertDynamicToExternalWeeklyData(
  data: DynamicExternalWeeklyData
): ExternalWeeklyData {
  const summary = calculateDynamicExternalSummary(data);
  const days = data.days || DEFAULT_WEEK_DAYS;

  // Separate external contractors vs company fleet (Marseille)
  const isMarsiliaName = (name: string) => {
    const n = (name || '').trim().toLowerCase();
    return n.includes('مارسيليا') || n.includes('مرسيليا') || n.includes('marsilia') || n.includes('marseille');
  };

  const allSummaries: ExternalOwnerSummary[] = (data.owners || []).map((owner) => {
    const calc = calculateOwnerTotals(owner, days);
    const isMarsilia = Boolean(owner.isMarsilia) || isMarsiliaName(owner.ownerName);
    return {
      ownerName: owner.ownerName,
      isMarsilia,
      totalCars: calc.totalCars,
      totalDays: calc.totalDays,
      ratePerDay: owner.ratePerDay,
      totalAmount: calc.totalAmount,
      dailyCounts: calc.dailyCounts,
      dailyAmounts: calc.dailyAmounts,
      lines: [],
      vehicles: owner.cars.map((c) => c.name),
      notes: owner.notes || (isMarsilia ? 'أسطول سيارات شركة مارسيليا' : ''),
    };
  });

  // Print shows only contractors who worked this week (Ahmed, 2026-12-31).
  const externalOwners = allSummaries.filter(
    (s) => !s.isMarsilia && Object.values(s.dailyCounts).some((c) => c > 0)
  );
  let marsiliaOwner = allSummaries.find((s) => s.isMarsilia);

  if (!marsiliaOwner && data.marsiliaOwners && data.marsiliaOwners.length > 0) {
    const mOwner = data.marsiliaOwners[0];
    const calc = calculateOwnerTotals(mOwner, days);
    marsiliaOwner = {
      ownerName: mOwner.ownerName || 'أسطول سيارات شركة مارسيليا',
      isMarsilia: true,
      totalCars: calc.totalCars,
      totalDays: calc.totalDays,
      ratePerDay: mOwner.ratePerDay || 0,
      totalAmount: calc.totalAmount,
      dailyCounts: calc.dailyCounts,
      dailyAmounts: calc.dailyAmounts,
      lines: [],
      vehicles: mOwner.cars.map((c) => c.name),
      notes: mOwner.notes || 'أسطول سيارات شركة مارسيليا',
    };
  }

  // Strictly external contractors for cars count & calculations rows
  const carsCountRows: CarCountRow[] = externalOwners.map((owner) => {
    return {
      ownerName: owner.ownerName,
      isMarsilia: false,
      counts: owner.dailyCounts,
      total: owner.totalCars,
    };
  });

  const calculationRows: WeeklyCalculationRow[] = externalOwners.map((owner) => {
    return {
      ownerName: owner.ownerName,
      isMarsilia: false,
      carsCount: owner.totalCars,
      ratePerDay: owner.ratePerDay,
      totalAmount: owner.totalAmount,
      notes: owner.notes,
    };
  });

  const finalDailyRows: FinalDailySettlementRow[] = externalOwners.map((owner) => {
    return {
      ownerName: owner.ownerName,
      dailyAmounts: owner.dailyAmounts,
      totalAmount: owner.totalAmount,
    };
  });

  const combinedEntries = [
    ...(data.expensesList || []).map((e) => ({ ...e, isMeeting: false })),
    ...(data.meetingsList || []).map((m) => ({ ...m, isMeeting: true })),
  ];

  const expenseRows: ExpenseRow[] = [];
  if (data.expenses && data.expenses.length > 0) {
    // Print rows exactly as entered on screen, one row per entry. Grouping the
    // discrete lists by description merged every meeting sharing a name into a
    // single row showing only the day total (Ahmed, 2026-12-21). The summary
    // above already reads the matrix first, so print now matches it.
    data.expenses.forEach((e) => {
      const dailyAmounts = e.dailyAmounts || {};
      const total = days.reduce((sum, d) => sum + toNumber(dailyAmounts[d.key]), 0);
      if (total <= 0) return;
      expenseRows.push({
        description: e.description,
        dailyAmounts,
        totalAmount: total,
        isMeeting: e.isMeeting,
      });
    });
  } else if (combinedEntries.length > 0) {
    // Group by type AND description: a meeting and an expense that happen to share
    // a description are two different rows and must not merge.
    const grouped = new Map<string, { description: string; isMeeting: boolean; dailyAmounts: Record<string, number> }>();
    combinedEntries.forEach((entry) => {
      const desc = entry.description;
      const key = `${entry.isMeeting ? 'meeting' : 'expense'}::${desc}`;
      if (!grouped.has(key)) {
        const dailyMap: Record<string, number> = {};
        days.forEach((d) => (dailyMap[d.key] = 0));
        grouped.set(key, { description: desc, isMeeting: entry.isMeeting, dailyAmounts: dailyMap });
      }
      const dayObj = days.find((d) => d.dayName === entry.dayName);
      const dayKey = dayObj ? dayObj.key : 'sat';
      const group = grouped.get(key)!;
      group.dailyAmounts[dayKey] = (group.dailyAmounts[dayKey] || 0) + toNumber(entry.amount);
    });

    grouped.forEach((group) => {
      const total = Object.values(group.dailyAmounts).reduce((a, b) => a + b, 0);
      expenseRows.push({
        description: group.description,
        dailyAmounts: group.dailyAmounts,
        totalAmount: total,
        isMeeting: group.isMeeting,
      });
    });
  }

  const expenseDailyTotals: Record<string, number> = {};
  days.forEach((d) => {
    expenseDailyTotals[d.key] = expenseRows.reduce(
      (s, e) => s + (e.dailyAmounts[d.key] || 0),
      0
    );
  });

  const totalExternalAmount = externalOwners.reduce((s, o) => s + o.totalAmount, 0);
  const totalMarsiliaAmount = marsiliaOwner ? marsiliaOwner.totalAmount : 0;
  const totalCarsAmount = totalExternalAmount + totalMarsiliaAmount;

  return {
    title: data.title || 'كشف حساب سيارات الخارج الأسبوعي',
    period: data.period || 'أسبوع التشغيل',
    days,
    externalOwners,
    marsiliaOwner,
    stats: {
      totalExternalAmount,
      totalMarsiliaAmount,
      totalCarsAmount,
      totalExternalCars: externalOwners.reduce((s, o) => s + o.totalCars, 0),
      totalMarsiliaCars: marsiliaOwner ? marsiliaOwner.totalCars : 0,
      totalAllCars: summary.totalCars,
      totalExpenses: summary.totalExpenses,
      totalExpensesOnly: summary.totalExpensesOnly,
      totalMeetingsOnly: summary.totalMeetingsOnly,
      grandTotalWithExpenses: totalCarsAmount + summary.totalExpenses,
      externalOwnersCount: externalOwners.length,
    },
    carsCountRows,
    carsCountTotals: {
      counts: summary.dailyGrandCounts,
      grandTotal: summary.totalDays,
    },
    calculationRows,
    calculationTotals: {
      totalCars: summary.totalCars,
      totalAmount: summary.grandTotalAmount,
    },
    finalDailyRows,
    finalDailyTotals: {
      dailyAmounts: summary.dailyGrandAmounts,
      grandTotal: summary.grandTotalAmount,
    },
    expenseRows,
    expenseTotals: {
      dailyAmounts: expenseDailyTotals,
      grandTotal: summary.totalExpenses,
    },
    lineCountRows: [],
    lineCountTotals: {
      counts: {},
      grandTotal: 0,
    },

    dailyBreakdowns: days.map((d) => {
      const dayCars: any[] = [];
      data.owners.forEach((owner) => {
        owner.cars.forEach((car, cIdx) => {
          if (car.activeDays.includes(d.key)) {
            dayCars.push({
              id: cIdx + 1,
              lineName: 'تشغيل خارجي',
              ownerName: owner.ownerName,
              carName: car.name,
            });
          }
        });
      });
      return {
        dayKey: d.key,
        dayName: d.dayName,
        dateLabel: d.dateLabel,
        fullDate: d.fullDate || d.dayName,
        cars: dayCars,
        expenses: [],
        totalExpenses: 0,
        carsCount: dayCars.length,
      };
    }),
    carRates: data.owners.map((o) => ({
      ownerName: o.ownerName,
      ratePerDay: o.ratePerDay,
    })),
  };
}