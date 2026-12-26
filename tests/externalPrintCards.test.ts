import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/utils/printExternalWeekly.ts', import.meta.url), 'utf8');

test('external print keeps per-person net boxes commented out, tables stay', () => {
  // Boxes code preserved as comments for possible return, never active in print.
  assert.match(source, /\/\/ afterTableHtml: renderContractorCardsHtml\(data\.externalOwners\)/);
  assert.match(source, /\/\/ afterTableHtml: cardsHtml/);
  assert.doesNotMatch(source, /^\s+afterTableHtml: (renderContractorCardsHtml|cardsHtml)/m);
  assert.doesNotMatch(source, /^\s+customBottomHtml: renderContractorCardsHtml/m);
  // Top table plus expenses and meetings tables remain in both print paths.
  assert.match(source, /title: 'حساب السيارات الخارجية'/);
  assert.match(source, /title: 'مصاريف التشغيل الأسبوعية'/);
  assert.match(source, /title: 'المقابلات'/);
  assert.match(source, /title: 'مصاريف التشغيل المجمعة للفترة'/);
  assert.match(source, /title: 'المقابلات المجمعة للفترة'/);
  // Weekly and consolidated monthly expenses/meetings flow after the top
  // table, filling the page until done; no forced page break anywhere in
  // external print (Ahmed, 2026-12-26: كشف الشهور المجمع يملي الصفحة).
  const weekly = source.slice(
    source.indexOf('printExternalMasterReport'),
    source.indexOf('printMarsiliaMatrixReport')
  );
  assert.doesNotMatch(weekly, /pageBreakBefore/);
  const consolidated = source.slice(source.indexOf('buildConsolidatedMonthlyReportHtml'));
  assert.doesNotMatch(consolidated, /pageBreakBefore/);
  assert.match(consolidated, /break-before: auto !important/);
  // No net wording anywhere in external print (Ahmed, 2026-12-19).
  assert.doesNotMatch(source, /صافي/);
});

test('meetings print totals row covers only the final total column', () => {
  assert.match(source, /colSpan: 2 \+ days\.length, content: 'إجمالي المقابلات'/);
  assert.match(source, /colSpan: 2 \+ weeksList\.length, content: 'إجمالي المقابلات'/);
});

test('weekly external print: من السبت إلى الخميس centered under title, no الميعاد', () => {
  assert.match(source, /formatExternalWeekSubtitle/);
  assert.match(source, /من \$\{first\} إلى \$\{last\}/);
  assert.equal((source.match(/subtitle: display/g) || []).length, 2);
  assert.doesNotMatch(source, /period: display/);
});
