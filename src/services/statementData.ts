import {
  getDriverExpenses,
  getFuelStationOilEntries,
  getFuelStationPayments,
  getHotelFuelRecords,
  getHotelVehicleExpenses,
  getMaintenanceRecords,
  getVehicles,
  getWalletTransactions,
} from './database';
import { getArabicDayName } from '../utils/arabic';

/**
 * The numbers a statement needs, taken from what the app already records.
 *
 * Both of his statements share this part: the expenses of a period, one line per
 * day, with the day's Arabic name and the amount. The subscriptions half of
 * Hisham's statement has no source in the app yet, so it is deliberately not
 * built here; this file only answers "what did the app spend, day by day".
 */

export interface StatementExpenseDay {
  /** YYYY-MM-DD */
  date: string;
  /** السبت، الأحد… */
  dayName: string;
  amount: number;
  /** How many app rows make up this day's number, so a line can be checked. */
  rowsCount: number;
}

export interface StatementExpenses {
  days: StatementExpenseDay[];
  total: number;
  rowsCount: number;
}

interface DatedAmount {
  date?: string;
  amount?: number | string;
  /** The car the money was spent on, when the record names one. */
  vehicle?: string;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

/**
 * Groups dated amounts into one line per day inside the period.
 *
 * Days with no spending are left out, the way his own statement is written: it
 * carries the days that have a number, not a row of zeros for every day of the
 * week.
 */
export function groupExpensesByDay(
  rows: DatedAmount[],
  startDate: string,
  endDate: string
): StatementExpenses {
  const totals = new Map<string, { amount: number; rowsCount: number }>();

  for (const row of rows) {
    const date = String(row.date ?? '').slice(0, 10);
    if (!date) continue;
    if (startDate && date < startDate) continue;
    if (endDate && date > endDate) continue;
    const amount = Number(row.amount);
    if (!Number.isFinite(amount) || amount === 0) continue;
    const current = totals.get(date) ?? { amount: 0, rowsCount: 0 };
    current.amount += amount;
    current.rowsCount += 1;
    totals.set(date, current);
  }

  const days: StatementExpenseDay[] = Array.from(totals.entries())
    .map(([date, value]) => ({
      date,
      dayName: getArabicDayName(date),
      amount: round2(value.amount),
      rowsCount: value.rowsCount,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return {
    days,
    total: round2(days.reduce((sum, day) => sum + day.amount, 0)),
    rowsCount: days.reduce((sum, day) => sum + day.rowsCount, 0),
  };
}

export interface ExpenseBreakdownItem {
  key: string;
  label: string;
  total: number;
  rowsCount: number;
}

/**
 * The same money recorded twice: one amount, one day, one car, in two kinds.
 * Nothing is removed for this; the screen names it so he can decide.
 */
export interface DuplicateExpense {
  date: string;
  amount: number;
  vehicle: string;
  /** The kinds that carry this same amount. */
  kinds: string[];
}

/** The fuel station's running account. Shown for information, never added in. */
export interface FuelStationAccount {
  paymentsTotal: number;
  paymentsCount: number;
  oilTotal: number;
  oilCount: number;
  total: number;
}

export interface StatementExpensesWithBreakdown extends StatementExpenses {
  /** One line per kind of spending, so a missing kind is visible before printing. */
  breakdown: ExpenseBreakdownItem[];
  duplicates: DuplicateExpense[];
  fuelStation: FuelStationAccount;
}

export const emptyFuelStationAccount = (): FuelStationAccount => ({
  paymentsTotal: 0,
  paymentsCount: 0,
  oilTotal: 0,
  oilCount: 0,
  total: 0,
});

const vehicleKey = (value?: string): string =>
  String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

export interface ExpenseSource {
  key: string;
  label: string;
  rows: DatedAmount[];
}

/**
 * Every kind of money the app records going out in the period, added up, with
 * the per-kind lines kept so a category that is empty, or recorded somewhere
 * else, shows as zero instead of disappearing into one number.
 */
export function combineExpenseSources(
  sources: ExpenseSource[],
  startDate: string,
  endDate: string,
  fuelStation: FuelStationAccount = emptyFuelStationAccount()
): StatementExpensesWithBreakdown {
  const inRange = (row: DatedAmount): boolean => {
    const day = String(row.date ?? '').slice(0, 10);
    if (!day) return false;
    if (startDate && day < startDate) return false;
    if (endDate && day > endDate) return false;
    const amount = Number(row.amount);
    return Number.isFinite(amount) && amount !== 0;
  };

  const breakdown: ExpenseBreakdownItem[] = [];
  const allRows: DatedAmount[] = [];
  const byAmount = new Map<string, DuplicateExpense>();

  for (const source of sources) {
    const rows = source.rows.filter(inRange);
    allRows.push(...rows);
    breakdown.push({
      key: source.key,
      label: source.label,
      total: round2(rows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0)),
      rowsCount: rows.length,
    });

    for (const row of rows) {
      const vehicle = vehicleKey(row.vehicle);
      // Without a car there is nothing to compare: same amount on the same day
      // in two kinds may be two different cars.
      if (!vehicle) continue;
      const amount = round2(Number(row.amount) || 0);
      const date = String(row.date ?? '').slice(0, 10);
      const key = `${date}|${amount}|${vehicle}`;
      const found = byAmount.get(key);
      if (!found) {
        byAmount.set(key, { date, amount, vehicle: String(row.vehicle ?? '').trim(), kinds: [source.label] });
      } else if (!found.kinds.includes(source.label)) {
        found.kinds.push(source.label);
      }
    }
  }

  const duplicates = Array.from(byAmount.values())
    .filter((item) => item.kinds.length > 1)
    .sort((a, b) => a.date.localeCompare(b.date) || a.amount - b.amount);

  const grouped = groupExpensesByDay(allRows, startDate, endDate);
  return { ...grouped, breakdown, duplicates, fuelStation };
}

/** The same thing, read from the app's recorded driver expenses for the period. */
export async function getStatementExpenses(startDate: string, endDate: string): Promise<StatementExpenses> {
  const expenses = await getDriverExpenses({ startDate, endDate });
  return groupExpensesByDay(
    expenses.map((expense) => ({ date: expense.date, amount: expense.amount })),
    startDate,
    endDate
  );
}

/**
 * The fuel station's own account for the period: what was paid to the station
 * and what oil was taken on it. Kept apart from the day's spending on purpose.
 */
export function summarizeFuelStationAccount(
  payments: DatedAmount[],
  oilEntries: DatedAmount[],
  startDate: string,
  endDate: string
): FuelStationAccount {
  const inRange = (row: DatedAmount): number => {
    const day = String(row.date ?? '').slice(0, 10);
    if (!day) return 0;
    if (startDate && day < startDate) return 0;
    if (endDate && day > endDate) return 0;
    const amount = Number(row.amount);
    return Number.isFinite(amount) && amount !== 0 ? amount : 0;
  };

  let paymentsTotal = 0;
  let paymentsCount = 0;
  for (const row of payments) {
    const amount = inRange(row);
    if (!amount) continue;
    paymentsTotal += amount;
    paymentsCount += 1;
  }

  let oilTotal = 0;
  let oilCount = 0;
  for (const row of oilEntries) {
    const amount = inRange(row);
    if (!amount) continue;
    oilTotal += amount;
    oilCount += 1;
  }

  return {
    paymentsTotal: round2(paymentsTotal),
    paymentsCount,
    oilTotal: round2(oilTotal),
    oilCount,
    total: round2(paymentsTotal + oilTotal),
  };
}

/**
 * Hisham's statement expenses: every kind of spending the app records for the
 * period, not only the driver expenses. His own PDF carries the whole day
 * (fuel, maintenance, drivers, wallet), so the statement has to as well, and
 * each kind is returned separately so a missing one shows before printing.
 *
 * The fuel station's own account (payments to the station and the oil taken on
 * it) is deliberately not counted here: it is a running balance with the
 * station, not the day's spending, and adding it would double the fuel.
 */
export async function getHishamStatementExpenses(
  startDate: string,
  endDate: string
): Promise<StatementExpensesWithBreakdown> {
  if (import.meta.env.VITE_DEMO_LEDGER === '1') {
    return combineExpenseSources(
      [
        { key: 'driver_expenses', label: 'مصاريف السائقين', rows: [
          { date: '2026-12-05', amount: 1200, vehicle: 'عربية 1' },
          { date: '2026-12-06', amount: 2600, vehicle: 'عربية 3' }] },
        { key: 'fuel', label: 'بنزين', rows: [
          { date: '2026-12-06', amount: 6800, vehicle: 'عربية 1' },
          { date: '2026-12-07', amount: 3000, vehicle: 'عربية 2' }] },
        { key: 'hotel_vehicle_expenses', label: 'صيانة وقطع غيار (الفنادق)', rows: [
          { date: '2026-12-07', amount: 2000, vehicle: 'عربية 1' }] },
        { key: 'maintenance', label: 'صيانة ورشة', rows: [
          { date: '2026-12-07', amount: 2000, vehicle: 'عربية 1' }] },
        { key: 'wallet', label: 'المحفظة (خارج)', rows: [
          { date: '2026-12-06', amount: 1200 }, { date: '2026-12-07', amount: 2100 }] },
      ],
      startDate,
      endDate,
      { paymentsTotal: 12000, paymentsCount: 4, oilTotal: 3000, oilCount: 2, total: 15000 }
    );
  }
  const [driverRows, fuelRows, hotelVehicleRows, maintenanceRows, walletRows, vehicleRows, paymentRows, oilRows] =
    await Promise.all([
      getDriverExpenses({ startDate, endDate }).catch(() => []),
      getHotelFuelRecords({ startDate, endDate }).catch(() => []),
      getHotelVehicleExpenses({ startDate, endDate }).catch(() => []),
      getMaintenanceRecords({ startDate, endDate }).catch(() => []),
      getWalletTransactions({ type: 'out', startDate, endDate }).catch(() => []),
      getVehicles().catch(() => []),
      getFuelStationPayments().catch(() => []),
      getFuelStationOilEntries().catch(() => []),
    ]);

  const carName = new Map<string, string>();
  for (const vehicle of vehicleRows) {
    carName.set(vehicle.id, vehicle.name || vehicle.plate_number || '');
  }
  const carOf = (id?: string, name?: string): string | undefined =>
    name || (id ? carName.get(id) ?? id : undefined);

  return combineExpenseSources(
    [
      {
        key: 'driver_expenses',
        label: 'مصاريف السائقين',
        rows: driverRows.map((row) => ({ date: row.date, amount: row.amount, vehicle: carOf(row.vehicle_id) })),
      },
      {
        key: 'fuel',
        label: 'بنزين',
        rows: fuelRows.map((row) => ({ date: row.date, amount: row.total_cost, vehicle: row.vehicle_name })),
      },
      {
        key: 'hotel_vehicle_expenses',
        label: 'صيانة وقطع غيار (الفنادق)',
        rows: hotelVehicleRows.map((row) => ({
          date: row.date,
          amount: row.amount,
          vehicle: carOf(row.vehicle_id, row.vehicle_name),
        })),
      },
      {
        key: 'maintenance',
        label: 'صيانة ورشة',
        rows: maintenanceRows.map((row) => ({ date: row.date, amount: row.amount, vehicle: carOf(row.vehicle_id) })),
      },
      {
        key: 'wallet',
        label: 'المحفظة (خارج)',
        rows: walletRows.map((row) => ({ date: row.date, amount: row.amount })),
      },
    ],
    startDate,
    endDate,
    summarizeFuelStationAccount(
      paymentRows.map((row) => ({ date: row.date, amount: row.amount })),
      oilRows.map((row) => ({ date: row.date, amount: row.total_price })),
      startDate,
      endDate
    )
  );
}
