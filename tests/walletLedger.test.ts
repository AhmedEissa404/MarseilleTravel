import test from 'node:test';
import assert from 'node:assert/strict';
import { computeWalletLedger, getWalletBalance, isCreditWalletTx } from '../src/services/walletLedger';
import type { WalletTransaction } from '../src/types';

const tx = (id: string, date: string, type: string, amount: number): WalletTransaction =>
  ({ id, date, type, amount } as WalletTransaction);

test('a running balance adds what comes in and subtracts what goes out', () => {
  const list = [
    tx('1', '2026-12-01', 'in', 1000),
    tx('2', '2026-12-02', 'out', 300),
    tx('3', '2026-12-03', 'in', 200),
  ];
  const { rows, balance } = computeWalletLedger(list);
  assert.equal(balance, 900);
  assert.deepEqual(rows.map((r) => r.balance_after), [1000, 700, 900]);
});

test('the balance may go below zero, and says so instead of stopping at zero', () => {
  const list = [
    tx('1', '2026-12-01', 'out', 400),
    tx('2', '2026-12-02', 'in', 100),
  ];
  const { rows, balance } = computeWalletLedger(list);
  assert.equal(balance, -300);
  assert.equal(rows[0].balance_after, -400);
  assert.equal(rows[1].balance_after, -300);
});

test('the wallet balance is the sum of every movement', () => {
  const list = [tx('1', '2026-12-01', 'in', 500), tx('2', '2026-12-02', 'out', 150.5)];
  assert.equal(getWalletBalance(list), 349.5);
});

test('credit and debit are read from the type the app actually writes', () => {
  assert.equal(isCreditWalletTx({ type: 'in' }), true);
  assert.equal(isCreditWalletTx({ type: 'out' }), false);
});

test('the older Arabic labels still count as money coming in', () => {
  for (const label of ['إضافة', 'استلام', 'إيداع', 'قبض', ' IN ']) {
    assert.equal(isCreditWalletTx({ type: label }), true, `"${label}" should be a credit`);
  }
  assert.equal(isCreditWalletTx({ type: '' }), false);
});

test('a transfer fee is taken off what comes in and added to what goes out', () => {
  const list = [
    { id: '1', date: '2026-12-01', type: 'in', amount: 1000, service_fee: 10 } as WalletTransaction,
    { id: '2', date: '2026-12-02', type: 'out', amount: 200, service_fee: 5 } as WalletTransaction,
  ];
  const { rows, balance } = computeWalletLedger(list);
  assert.equal(rows[0].balance_after, 990);
  assert.equal(rows[1].balance_after, 785);
  assert.equal(balance, 785);
});

test('rows on the same day keep the order he entered them', () => {
  const list = [
    { id: 'b', date: '2026-12-01', type: 'out', amount: 100, order_seq: 2 } as WalletTransaction,
    { id: 'a', date: '2026-12-01', type: 'in', amount: 500, order_seq: 1 } as WalletTransaction,
  ];
  const { rows, balance } = computeWalletLedger(list);
  assert.deepEqual(rows.map((r) => r.id), ['a', 'b']);
  assert.equal(balance, 400);
});
