// The wallet's one rule for money and balance.
//
// The same arithmetic used to live in three places - the database layer, the wallet
// screen and the reports screen - so a change in one of them could quietly disagree
// with the others. It lives here now, and everything reads the balance from it.

import { WalletTransaction } from '../types';

/**
 * The one direction rule for a wallet row, used by the wallet screen (list,
 * filters, edit form, print) and by reports (screen and print totals), so a
 * legacy row can never read as money in on one screen and money out — or
 * vanish from the totals — on another.
 *
 * Credit labels: the current `in` plus every legacy Arabic label older rows
 * were saved with (إضافة/اضافة, استلام/إستلام, إيداع/ايداع, قبض), with hamza
 * and ة/ه spelling differences folded away. Everything else — `out`, سحب,
 * خصم, تحويل, an empty or unknown label — takes money out.
 */
const CREDIT_WALLET_TYPES = new Set([
  'in',
  'credit',
  'deposit',
  'received',
  'اضافه',
  'استلام',
  'ايداع',
  'قبض',
]);

function normalizeWalletType(type: string | null | undefined): string {
  return String(type ?? '')
    .trim()
    .toLowerCase()
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/\s+/g, ' ');
}

/** `'in'` when the row brings money in, `'out'` when it takes money out. */
export function walletTxDirection(t: { type?: string | null }): 'in' | 'out' {
  return CREDIT_WALLET_TYPES.has(normalizeWalletType(t?.type)) ? 'in' : 'out';
}

/** True when the row brings money in. */
export function isCreditWalletTx(t: { type?: string | null }): boolean {
  return walletTxDirection(t) === 'in';
}

export interface WalletTotals {
  /** Money in, net of service fees. */
  totalIn: number;
  /** Money out, including service fees. */
  totalOut: number;
  totalFees: number;
}

/** Print/screen totals over a set of rows, by the same direction rule. */
export function walletTotals(
  list: readonly { type?: string | null; amount?: unknown; service_fee?: unknown }[]
): WalletTotals {
  const totals: WalletTotals = { totalIn: 0, totalOut: 0, totalFees: 0 };
  for (const tx of list ?? []) {
    const amount = Number(tx.amount) || 0;
    const fee = Number(tx.service_fee) || 0;
    totals.totalFees += fee;
    if (isCreditWalletTx(tx)) totals.totalIn += amount - fee;
    else totals.totalOut += amount + fee;
  }
  return totals;
}

/** The signed effect of one row on the wallet: money in is positive, money out negative. */
export function walletTxEffect(t: WalletTransaction): number {
  const amount = Number(t.amount) || 0;
  const fee = Number(t.service_fee) || 0;
  return isCreditWalletTx(t) ? amount - fee : -(amount + fee);
}

/**
 * Date first, then the order the rows were entered in, so two rows on the same day
 * keep the order the user typed them and the running balance reads correctly.
 */
export function sortWalletTransactions<T extends WalletTransaction>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const cmpDate = (a.date || '').localeCompare(b.date || '');
    if (cmpDate !== 0) return cmpDate;
    if (typeof a.order_seq === 'number' && typeof b.order_seq === 'number') {
      return a.order_seq - b.order_seq;
    }
    if (a.created_at && b.created_at && a.created_at !== b.created_at) {
      return a.created_at.localeCompare(b.created_at);
    }
    return 0;
  });
}

export interface WalletLedgerRow extends WalletTransaction {
  balance_after: number;
}

/**
 * Rebuilds the running balance from the rows themselves. Stored balance_after values
 * are ignored on purpose: after a row is edited or deleted they are stale, and a
 * balance is a fact about the whole history, not about one row.
 *
 * A negative balance is kept as it is. It is real money owed, and clamping it to zero
 * hid the shortfall and made every later balance wrong.
 */
export function computeWalletLedger(list: WalletTransaction[]): { rows: WalletLedgerRow[]; balance: number } {
  let running = 0;
  const rows = sortWalletTransactions(list).map((tx) => {
    running += walletTxEffect(tx);
    return {
      ...tx,
      amount: Number(tx.amount) || 0,
      service_fee: Number(tx.service_fee) || 0,
      balance_after: running,
    };
  });
  return { rows, balance: running };
}

/** The wallet balance for a set of rows, using the same rule as the ledger. */
export function getWalletBalance(list: WalletTransaction[]): number {
  return computeWalletLedger(list).balance;
}
