import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildOfficialPrintHtml } from '../src/utils/printReport';

test('weekly print: summary cards shrink to page width, no fixed min-width overflow', () => {
  const html = buildOfficialPrintHtml({
    title: 'حساب السائقين الاسبوعي',
    summaryCards: Array.from({ length: 6 }, (_, i) => ({ label: `كارت ${i + 1}`, value: '١٬٠٠٠ ج.م' })),
    tables: [],
  });
  assert.match(html, /\.summary-card \{\s+flex: 1 1 0;\s+min-width: 0;/);
  assert.doesNotMatch(html, /min-width: 120px/);
});

test('weekly print: negative footer cell renders red value, never raw span markup', () => {
  const html = buildOfficialPrintHtml({
    title: 'حساب السائقين الاسبوعي',
    tables: [
      {
        columns: [{ header: 'السلف', align: 'center', render: () => '- ٥٦٠ ج.م' }],
        rows: [{}],
        footerCells: [{ content: '- ٥٦٠ ج.م', align: 'center', negative: true }],
      },
    ],
  });
  assert.match(html, /color: #dc2626[^>]*>\s*- ٥٦٠ ج\.م/);
  assert.doesNotMatch(html, /&lt;span/);
});

test('weekly print paths center every table column and footer cell', () => {
  const source = readFileSync(new URL('../src/components/WeeklySettlementView.tsx', import.meta.url), 'utf8');
  const start = source.indexOf('const handleExportSinglePdf');
  const end = source.indexOf('className="space-y-6', start);
  const printSource = source.slice(start, end);
  assert.doesNotMatch(printSource, /align: '(right|left)'/);
  assert.match(printSource, /align: 'center'/);
  // Summary/footer values are plain text; markup spans only in body renders.
  assert.doesNotMatch(printSource, /content: `<span/);
  assert.doesNotMatch(printSource, /value: [^,]*<span/);
});

test('weekly print tables keep original style with Cairo writing font only', () => {
  const source = readFileSync(new URL('../src/components/WeeklySettlementView.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /screenStyle/);
  const html = buildOfficialPrintHtml({
    title: 'حساب السائقين الاسبوعي',
    tables: [{ columns: [{ header: 'السائق', align: 'center', render: () => 'سائق' }], rows: [{}] }],
  });
  assert.doesNotMatch(html, /report-table-screen/);
  assert.match(html, /table\.report-table \{\s+font-family: 'Cairo', system-ui, -apple-system, sans-serif;/);
  // Original table look: full grid borders, slate header, 10px text.
  assert.match(html, /table\.report-table th \{[^}]*background-color: #f1f5f9;[^}]*border: 1px solid #94a3b8;[^}]*font-size: 10px;/s);
  assert.match(html, /table\.report-table td \{[^}]*border: 1px solid #cbd5e1;[^}]*font-size: 10px;/s);
  assert.doesNotMatch(html, /@media print \{\s+body \{\s+padding: 0;/);
});
