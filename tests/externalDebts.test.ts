import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildUniversityDashboard, isExternalDebtTotalRow, parseUniversityWorkbook, realExternalDebts } from '../src/services/universitySubscriptions.ts';

const debts = [
  { amount: 1000, is_settled: false },
  { amount: 500, is_settled: false },
];

test('marking an external debt settled deducts it from the outstanding total', () => {
  const before = buildUniversityDashboard({ subscriptions: [], withdrawals: [], expenses: [], externalDebts: debts });
  assert.equal(before.totals.externalDebts, 1500);
  const settled = debts.map((d, i) => (i === 0 ? { ...d, is_settled: true } : d));
  const after = buildUniversityDashboard({ subscriptions: [], withdrawals: [], expenses: [], externalDebts: settled });
  assert.equal(after.totals.externalDebts, 500);
  const restored = buildUniversityDashboard({ subscriptions: [], withdrawals: [], expenses: [], externalDebts: debts });
  assert.equal(restored.totals.externalDebts, 1500);
});

test('each debt row has a direct settled checkbox', () => {
  const panels = readFileSync(new URL('../src/components/UniversityPanels.tsx', import.meta.url), 'utf8');
  assert.match(panels, /onToggleDebtSettled\(row, e\.target\.checked\)/);
});

test('the workbook الإجمالي summary row is not a debt (unpaid stays 200,000)', () => {
  const rows = [
    { title: 'دين أول', amount: 100000, is_settled: false },
    { title: 'دين مسدد', amount: 62085, is_settled: true },
    { title: 'دين تاني', amount: 100000, is_settled: false },
    { title: 'الإجمالي', amount: 262085, is_settled: false },
  ];
  assert.equal(isExternalDebtTotalRow('الإجمالي'), true);
  assert.equal(realExternalDebts(rows).length, 3);
  const d = buildUniversityDashboard({ subscriptions: [], withdrawals: [], expenses: [], externalDebts: rows });
  assert.equal(d.totals.externalDebts, 200000);
  const parsed = parseUniversityWorkbook({ 'ديون خارجية': [
    ['', 'الديون', 'المبلغ', 'التاريخ', 'ملاحظات'],
    ['', 'دين أول', 100000, '', ''],
    ['', 'الإجمالي', 262085, '', ''],
  ] }, 'term-1-2026-2027');
  assert.equal(parsed.externalDebts.length, 1);
  assert.equal(parsed.externalDebts[0].amount, 100000);
});
