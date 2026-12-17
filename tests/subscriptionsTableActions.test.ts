import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const view = readFileSync(new URL('../src/components/StudentDispatchView.tsx', import.meta.url), 'utf8');

test('subscriptions: no ID print option, print-shop download is an icon', () => {
  assert.equal(view.includes('handlePrintCard'), false);
  assert.equal(view.includes('إصدار وطباعة الكارنيهات'), false);
  assert.equal(view.includes('طباعة الكارنيه'), false);
  assert.match(view, /<Download className=/);
  assert.match(view, /aria-label="تنزيل للمطبعة"/);
  assert.equal(view.includes('تصدير للمطبعة'), true);
});

test('subscriptions table fits without horizontal scroll', () => {
  assert.match(view, /hidden sm:block overflow-hidden border border-line rounded-xl/);
  assert.match(view, /w-full table-fixed text-right/);
});

test('subscriptions table: town column spacing before price is normal', () => {
  // Every column width is explicit and sums to 100%, so table-fixed cannot
  // hand the leftover width to unspecified columns and open a gap.
  const header = view.match(/<th className="py-2 px-1 w-\[16%\]">اسم الطالب<\/th>[\s\S]*?<th className="py-2 px-1 text-center whitespace-nowrap w-\[5\.5%\]">إجراءات<\/th>/)?.[0] ?? '';
  const widths = [...header.matchAll(/w-\[(\d+(?:\.\d+)?)%\]/g)].map((m) => Number(m[1]));
  assert.equal(widths.length, 14);
  assert.equal(widths.reduce((a, b) => a + b, 0), 100);
  assert.match(view, /<th className="py-2 px-1 text-center w-\[6%\]">البلد<\/th>\s*<th className="py-2 px-1 text-center whitespace-nowrap w-\[5\.5%\]">السعر<\/th>/);
});
