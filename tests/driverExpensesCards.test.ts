import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../src/components/DriverExpensesView.tsx', import.meta.url), 'utf8');
test('driver expenses opens on driver cards, one driver at a time', () => {
  assert.match(src, /openDriverId.*useState<string \| null>\(null\)/);
  assert.match(src, /عرض الكشف/);
  assert.match(src, /رجوع للسواقين/);
  assert.doesNotMatch(src, /كل السائقين \(/);
});
