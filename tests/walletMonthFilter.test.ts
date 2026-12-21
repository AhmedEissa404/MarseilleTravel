import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { shiftMonthString } from '../src/utils/arabic.ts';

const w = fs.readFileSync('src/components/WalletView.tsx', 'utf8');

test('wallet month filter: prev/next month, all month rows, no density pager', () => {
  assert.match(w, /shiftMonthString\(m, -1\)/);
  assert.match(w, /shiftMonthString\(m, 1\)/);
  assert.match(w, />\s*السابق\s*</);
  assert.match(w, />\s*التالي\s*</);
  assert.match(w, /type="month"/);
  assert.match(w, /listWithBalances\.map/);
  assert.doesNotMatch(w, /Pager|usePager|مريحة|مضغوطة|تحديد فترة|كل الفترات/);
});

test('shiftMonthString rolls the year both ways', () => {
  assert.equal(shiftMonthString('2026-12', 1), '2027-01');
  assert.equal(shiftMonthString('2026-01', -1), '2025-12');
  assert.equal(shiftMonthString('2026-12', -1), '2026-11');
});
