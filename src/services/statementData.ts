import {
  getDriverExpenses,
  getHotelFuelRecords,
  getHotelVehicleExpenses,
  getMaintenanceRecords,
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

export interface StatementExpensesWithBreakdown extends StatementExpenses {
  /** One line per kind of spending, so a missing kind is visible before printing. */
  breakdown: ExpenseBreakdownItem[];
}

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
  endDate: string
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

  for (const source of sources) {
    const rows = source.rows.filter(inRange);
    allRows.push(...rows);
    breakdown.push({
      key: source.key,
      label: source.label,
      total: round2(rows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0)),
      rowsCount: rows.length,
    });
  }

  const grouped = groupExpensesByDay(allRows, startDate, endDate);
  return { ...grouped, breakdown };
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
  const [driverRows, fuelRows, hotelVehicleRows, maintenanceRows, walletRows] = await Promise.all([
    getDriverExpenses({ startDate, endDate }).catch(() => []),
    getHotelFuelRecords({ startDate, endDate }).catch(() => []),
    getHotelVehicleExpenses({ startDate, endDate }).catch(() => []),
    getMaintenanceRecords({ startDate, endDate }).catch(() => []),
    getWalletTransactions({ type: 'out', startDate, endDate }).catch(() => []),
  ]);

  return combineExpenseSources(
    [
      {
        key: 'driver_expenses',
        label: 'مصاريف السائقين',
        rows: driverRows.map((row) => ({ date: row.date, amount: row.amount })),
      },
      {
        key: 'fuel',
        label: 'بنزين',
        rows: fuelRows.map((row) => ({ date: row.date, amount: row.total_cost })),
      },
      {
        key: 'hotel_vehicle_expenses',
        label: 'صيانة وقطع غيار (الفنادق)',
        rows: hotelVehicleRows.map((row) => ({ date: row.date, amount: row.amount })),
      },
      {
        key: 'maintenance',
        label: 'صيانة ورشة',
        rows: maintenanceRows.map((row) => ({ date: row.date, amount: row.amount })),
      },
      {
        key: 'wallet',
        label: 'المحفظة (خارج)',
        rows: walletRows.map((row) => ({ date: row.date, amount: row.amount })),
      },
    ],
    startDate,
    endDate
  );
}
