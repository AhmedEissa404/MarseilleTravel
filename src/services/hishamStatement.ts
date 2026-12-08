import type { PrintReportOptions, TableConfig } from '../utils/printReport';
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
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        String(a.created_at || '').localeCompare(String(b.created_at || '')) ||
        a.student_name.localeCompare(b.student_name)
    );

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

/** The whole print document, ready for the app's official report printer. */
export function buildHishamStatementOptions(input: HishamStatementInput): PrintReportOptions {
  const numbers = buildHishamStatementNumbers(input);

  const subscriptionsTable: TableConfig = {
    title: 'الاشتراكات',
    columns: [
      { header: 'م', key: 'index', align: 'center', width: '8%' },
      { header: 'الاشتراكات', key: 'name', align: 'right' },
      { header: 'التاريخ', key: 'date', align: 'center', width: '22%' },
      {
        header: 'المبلغ',
        key: 'amount',
        align: 'center',
        width: '18%',
        render: (row: HishamSubscriptionLine) => moneyText(row.amount),
      },
    ],
    rows: numbers.subscriptionLines,
    footerCells: [
      { colSpan: 2, content: 'إجمالي الاشتراكات', align: 'right' },
      { content: '', align: 'center' },
      { content: moneyText(numbers.subscriptionsTotal), align: 'center' },
    ],
    emptyMessage: 'مفيش اشتراكات مسجلة في الفترة دي.',
  };

  const expensesTable: TableConfig = {
    title: 'المصاريف',
    columns: [
      { header: 'م', key: 'index', align: 'center', width: '8%' },
      { header: 'المصاريف', key: 'dayName', align: 'right' },
      { header: 'التاريخ', key: 'date', align: 'center', width: '22%' },
      {
        header: 'المبلغ',
        key: 'amount',
        align: 'center',
        width: '18%',
        render: (row: HishamExpenseLine) => moneyText(row.amount),
      },
    ],
    rows: numbers.expenseLines,
    footerCells: [
      { colSpan: 2, content: 'إجمالي المصاريف', align: 'right' },
      { content: '', align: 'center' },
      { content: moneyText(numbers.expensesTotal), align: 'center' },
    ],
    emptyMessage: 'مفيش مصاريف مسجلة في الفترة دي.',
    pageBreakBefore: false,
  };

  const summaryTable: TableConfig = {
    title: 'الملخص',
    columns: [
      { header: 'البند', key: 'label', align: 'right' },
      { header: 'المبلغ', key: 'value', align: 'center', width: '30%' },
    ],
    rows: [
      { label: 'الاشتراكات', value: moneyText(numbers.subscriptionsTotal) },
      { label: 'المصاريف', value: moneyText(numbers.expensesTotal) },
      { label: 'الباقي مع هشام', value: moneyText(numbers.remainingWithHisham) },
    ],
  };

  return {
    title: `كشف حساب هشام (${dmy(input.startDate)} - ${dmy(input.endDate)})`,
    hideMetaBar: true,
    tables: [subscriptionsTable, expensesTable, summaryTable],
    // His statement is a plain sheet: a title, the three sections and the company
    // line. The printer's logo block and the prepared-by/management signatures are
    // hidden here so the page matches his own PDF, which has neither.
    customCss: `
      .logo-circle, .logo-container, .company-title, .signatures-section { display: none !important; }
    `,
  };
}
