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
  assert.match(view, /<th className="py-2 px-1\.5 w-\[6%\]">البلد<\/th>/);
});
