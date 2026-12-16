import { getDefaultSettlementWeek, isActualOperation } from './arabic';
import { effectiveSubscriptionAmounts } from './subscriptionAmounts';

/**
 * Pure logic for the calm alert strip on the manager dashboard overview.
 *
 * Each alert is a count (plus a money total where that is the point) computed
 * from data the dashboard already loads — no extra queries, no business-rule
 * changes. Zero-count alerts are omitted entirely so a quiet day shows
 * nothing. Structural input types keep this testable without the database.
 */

/** A single maintenance bill at or above this (EGP) is worth surfacing. */
export const HIGH_COST_MAINTENANCE_THRESHOLD = 10000;
/** How far back the high-cost maintenance alert looks, in days. */
export const HIGH_COST_MAINTENANCE_WINDOW_DAYS = 30;

export type DashboardAlertId =
  | 'pending_expenses'
  | 'unsettled_operations'
  | 'high_cost_maintenance'
  | 'subscription_balances';

export interface DashboardAlert {
  id: DashboardAlertId;
  /** Section the alert opens. */
  section: string;
  count: number;
  /** Money total in EGP, when the alert is about money. */
  total?: number;
}

export interface ExpenseLike {
  amount?: number | null;
  status?: string | null;
  is_paid?: boolean | null;
}

export interface OperationLike {
  date?: string | null;
  is_settled?: boolean | null;
  operation_amount?: number | null;
  driver_amount?: number | null;
  toll_amount?: number | null;
  description?: string | null;
  fuel_liters?: number | null;
  oil_liters?: number | string | null;
}

export interface MaintenanceLike {
  date?: string | null;
  amount?: number | null;
}

export interface SubscriptionLike {
  amount?: number | null;
  paid_amount?: number | null;
  remaining_amount?: number | null;
}

function money(value: number): number {
  return Math.round(value * 100) / 100;
}

function amountOf(value: number | null | undefined): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * A driver expense still waiting on the office: not paid out, and not already
 * decided. `approved` is excluded on purpose — approval is the decision this
 * alert asks for; `rejected`/`paid` are closed. A missing status counts as
 * pending, matching how older rows were written.
 */
export function isPendingDriverExpense(expense: ExpenseLike): boolean {
  if (!expense || expense.is_paid) return false;
  const status = String(expense.status || '').trim().toLowerCase();
  return status !== 'paid' && status !== 'approved' && status !== 'rejected';
}

export function pendingDriverExpenses(expenses: ExpenseLike[]): { count: number; total: number } {
  const pending = (expenses || []).filter(isPendingDriverExpense);
  return {
    count: pending.length,
    total: money(pending.reduce((sum, e) => sum + amountOf(e.amount), 0)),
  };
}

/**
 * Real (paying) operations in the current Saturday–Thursday settlement week
 * that are not settled yet. Maintenance days and fuel-only days are not
 * operations to settle, so isActualOperation excludes them.
 */
export function unsettledOperationsThisWeek(
  operations: OperationLike[],
  referenceDate: Date = new Date()
): { count: number; total: number; startDate: string; endDate: string } {
  const { startDate, endDate } = getDefaultSettlementWeek(referenceDate);
  const unsettled = (operations || []).filter(
    (op) =>
      op &&
      typeof op.date === 'string' &&
      op.date >= startDate &&
      op.date <= endDate &&
      !op.is_settled &&
      isActualOperation(op)
  );
  return {
    count: unsettled.length,
    total: money(unsettled.reduce((sum, op) => sum + amountOf(op.operation_amount), 0)),
    startDate,
    endDate,
  };
}

function toYmd(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Maintenance bills at/above the threshold in the last
 * HIGH_COST_MAINTENANCE_WINDOW_DAYS days (today included, future-dated rows
 * excluded). Date strings compare lexicographically, so no timezone maths.
 */
export function recentHighCostMaintenance(
  records: MaintenanceLike[],
  referenceDate: Date = new Date(),
  threshold: number = HIGH_COST_MAINTENANCE_THRESHOLD,
  windowDays: number = HIGH_COST_MAINTENANCE_WINDOW_DAYS
): { count: number; total: number } {
  const today = toYmd(referenceDate);
  const cutoffDate = new Date(referenceDate);
  cutoffDate.setDate(cutoffDate.getDate() - (windowDays - 1));
  const cutoff = toYmd(cutoffDate);

  const recent = (records || []).filter(
    (record) =>
      record &&
      typeof record.date === 'string' &&
      record.date >= cutoff &&
      record.date <= today &&
      amountOf(record.amount) >= threshold
  );
  return {
    count: recent.length,
    total: money(recent.reduce((sum, r) => sum + amountOf(r.amount), 0)),
  };
}

/**
 * Student subscription balances still owed. Owner-only: the student ledger is
 * the owner's screen, so for anyone else this returns null and no alert (or
 * figure) is ever derived for display.
 */
export function overdueSubscriptionBalances(
  subscriptions: SubscriptionLike[],
  isOwner: boolean
): { count: number; total: number } | null {
  if (!isOwner) return null;
  let count = 0;
  let total = 0;
  for (const row of subscriptions || []) {
    if (!row) continue;
    // Effective amounts: settled/overpaid students owe 0, whatever the
    // database's raw remaining_amount says.
    const remaining =
      row.amount !== null && row.amount !== undefined
        ? effectiveSubscriptionAmounts(row.amount, row.paid_amount).remaining
        : Math.max(0, amountOf(row.remaining_amount));
    if (remaining > 0) {
      count += 1;
      total += remaining;
    }
  }
  return { count, total: money(total) };
}

export interface DashboardAlertInput {
  expenses?: ExpenseLike[];
  operations?: OperationLike[];
  maintenance?: MaintenanceLike[];
  subscriptions?: SubscriptionLike[];
  /** True only for the owner's email — gates the subscription alert. */
  isOwner: boolean;
  referenceDate?: Date;
}

/** The alerts worth showing, in a stable order; empty when all is quiet. */
export function buildDashboardAlerts(input: DashboardAlertInput): DashboardAlert[] {
  const referenceDate = input.referenceDate || new Date();
  const alerts: DashboardAlert[] = [];

  const pending = pendingDriverExpenses(input.expenses || []);
  if (pending.count > 0) {
    alerts.push({
      id: 'pending_expenses',
      section: 'driver_expenses',
      count: pending.count,
      total: pending.total,
    });
  }

  const unsettled = unsettledOperationsThisWeek(input.operations || [], referenceDate);
  if (unsettled.count > 0) {
    alerts.push({
      id: 'unsettled_operations',
      section: 'universities',
      count: unsettled.count,
      total: unsettled.total,
    });
  }

  const maintenance = recentHighCostMaintenance(input.maintenance || [], referenceDate);
  if (maintenance.count > 0) {
    alerts.push({
      id: 'high_cost_maintenance',
      section: 'maintenance',
      count: maintenance.count,
      total: maintenance.total,
    });
  }

  const balances = overdueSubscriptionBalances(input.subscriptions || [], input.isOwner);
  if (balances && balances.count > 0) {
    alerts.push({
      id: 'subscription_balances',
      section: 'student_dispatch',
      count: balances.count,
      total: balances.total,
    });
  }

  return alerts;
}
