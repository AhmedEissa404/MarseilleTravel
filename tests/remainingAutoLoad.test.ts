import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/components/StudentDispatchView.tsx', import.meta.url), 'utf8');

test('البواقي ظاهرة على طول من غير زرار عرض', () => {
  assert.doesNotMatch(src, /اعرض البواقي/);
  assert.doesNotMatch(src, /تصدير للمحصّل/);
  assert.match(src, /activeMainTab !== 'remaining'/);
  assert.match(src, /void loadRemaining\(remainingAsOf\)/);
  assert.doesNotMatch(src, /remainingCollector|المحصّل/);
});
