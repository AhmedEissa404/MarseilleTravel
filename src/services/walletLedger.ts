// The wallet's one rule for money and balance.
//
// The same arithmetic used to live in three places - the database layer, the wallet
// screen and the reports screen - so a change in one of them could quietly disagree
// with the others. It lives here now, and everything reads the balance from it.

import { WalletTransaction } from '../types';

/**
 * True when the row brings money in. Everything else takes money out, including the
 * legacy Arabic labels the older rows were saved with.
 */
export function isCreditWalletTx(t: { type?: string }): boolean {
  const val = (t.type || '').trim().toLowerCase();
  return (
    val === 'in' ||
    val === 'إضافة' ||
    val === 'اضافة' ||
    val === 'استلام' ||
    val === 'إيداع' ||
    val === 'ايداع' ||
    val === 'قبض'
  );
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
