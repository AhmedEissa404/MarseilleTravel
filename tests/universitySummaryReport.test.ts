import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const reports = readFileSync('src/components/ReportsView.tsx', 'utf8');
const summary = readFileSync('src/components/UniversitySummaryReport.tsx', 'utf8');

test('reports has an owner-only university subscriptions summary tab', () => {
  assert.match(reports, /'university'/);
  assert.match(reports, /isOwnerEmail\(access\.email\)/);
  assert.match(reports, /\{isOwner && \([\s\S]*?اشتراكات الجامعة/);
  assert.match(reports, /isOwner && activeTab === 'university' && <UniversitySummaryReport \/>/);
});

test('university summary print carries subscriptions, expenses, remaining and net', () => {
  assert.match(summary, /ملخص لوحة تحكم اشتراكات الجامعة/);
  assert.match(summary, /buildUniversityDashboard/);
  for (const label of ['الاشتراكات', 'المصاريف', 'البواقي', 'الصافي']) {
    assert.equal(summary.includes(`label: '${label}'`), true, label);
  }
  assert.match(summary, /expensesAndWithdrawals/);
  assert.match(summary, /الاشتراكات حسب الجامعة/);
  assert.match(summary, /expensesByCategory/);
  assert.match(summary, /getAcademicTerms/);
});
