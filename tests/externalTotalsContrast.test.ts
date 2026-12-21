import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const external = fs.readFileSync('src/components/ExternalWeeklySettlementView.tsx', 'utf8');

test('external totals numbers are white on navy', () => {
  assert.doesNotMatch(external, /tabular-nums text-faint text-sm/);
  assert.doesNotMatch(external, /font-bold text-ink-soft border-[lr] border-slate-(700|800)/);
  assert.doesNotMatch(external, /font-bold text-ink-soft text-sm">\s*\{marsiliaMatrixSummary\.totalCarsCount\}/);
  assert.match(external, /إجمالي المصاريف والمقابلات المجمعة[\s\S]{0,200}tabular-nums font-bold text-white text-sm/);
  assert.match(external, /الإجمالي \(المصاريف \+ المقابلات\)[\s\S]{0,600}font-bold text-sm text-white/);
});
