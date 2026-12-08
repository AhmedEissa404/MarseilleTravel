import { getDriverExpenses } from './database';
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

/** The same thing, read from the app's recorded driver expenses for the period. */
export async function getStatementExpenses(startDate: string, endDate: string): Promise<StatementExpenses> {
  const expenses = await getDriverExpenses({ startDate, endDate });
  return groupExpensesByDay(
    expenses.map((expense) => ({ date: expense.date, amount: expense.amount })),
    startDate,
    endDate
  );
}
