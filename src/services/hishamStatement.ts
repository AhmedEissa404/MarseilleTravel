import type { StudentSubscription } from '../types';
import type { StatementExpenseDay } from './statementData';

/**
 * Hisham's statement, built from the app's own records.
 *
 * The shape follows the statement he already sends: a title with the period,
 * the subscriptions by name and date with their total, the expenses one line
 * per day with their total, a short summary ending in what is left with Hisham,
 * and the company line at the bottom.
 *
 * The numbers are the point. Subscriptions minus expenses is what is left with
 * him, the same arithmetic his own PDF does.
 */

export interface HishamStatementInput {
  startDate: string;
  endDate: string;
  subscriptions: StudentSubscription[];
  expenseDays: StatementExpenseDay[];
}

export interface HishamSubscriptionLine {
  index: number;
  name: string;
  date: string;
  amount: number;
}

export interface HishamExpenseLine {
  index: number;
  dayName: string;
  date: string;
  amount: number;
}

export interface HishamStatementNumbers {
  subscriptionLines: HishamSubscriptionLine[];
  subscriptionsTotal: number;
  expenseLines: HishamExpenseLine[];
  expensesTotal: number;
  remainingWithHisham: number;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

/** dd/mm/yyyy, the way his statement writes dates. */
export function dmy(iso: string): string {
  const [year, month, day] = String(iso || '').split('-');
  return year && month && day ? `${day}/${month}/${year}` : String(iso || '');
}

export function moneyText(value: number): string {
  const rounded = round2(Number(value) || 0);
  return `${rounded.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م`;
}

export function buildHishamStatementNumbers(input: HishamStatementInput): HishamStatementNumbers {
  const subscriptions = input.subscriptions
    .filter((row) => (!input.startDate || row.date >= input.startDate) && (!input.endDate || row.date <= input.endDate))
    .slice()
    // Same-day lines keep the order they were entered in, the way his own sheet
    // lists them; sorting by name would silently reorder his statement.
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  const subscriptionLines: HishamSubscriptionLine[] = subscriptions.map((row, index) => ({
    index: index + 1,
    name: row.student_name,
    date: dmy(row.date),
    amount: round2(Number(row.amount) || 0),
  }));

  const expenseLines: HishamExpenseLine[] = input.expenseDays.map((day, index) => ({
    index: index + 1,
    dayName: day.dayName,
    date: dmy(day.date),
    amount: round2(Number(day.amount) || 0),
  }));

  const subscriptionsTotal = round2(subscriptionLines.reduce((sum, line) => sum + line.amount, 0));
  const expensesTotal = round2(expenseLines.reduce((sum, line) => sum + line.amount, 0));

  return {
    subscriptionLines,
    subscriptionsTotal,
    expenseLines,
    expensesTotal,
    remainingWithHisham: round2(subscriptionsTotal - expensesTotal),
  };
}
