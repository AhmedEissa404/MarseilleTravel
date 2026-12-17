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
  // Expenses/meetings flow after the top table on the same page; no forced page break.
  assert.doesNotMatch(source, /pageBreakBefore/);
});
