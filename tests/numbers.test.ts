import test from 'node:test';
import assert from 'node:assert/strict';
import { toNumber, normalizeDigits } from '../src/utils/numbers';

test('an Arabic amount is a number, not a string to concatenate', () => {
  assert.equal(toNumber('١٢٠٠'), 1200);
  assert.equal(toNumber('١٬٢٠٠٫٥٠'), 1200.5);
  assert.equal(toNumber('1200'), 1200);
  assert.equal(toNumber('1,200.50'), 1200.5);
  assert.equal(toNumber(' 1 200 '), 1200);
});

test('negatives survive the way he writes them', () => {
  assert.equal(toNumber('(500)'), -500);
  assert.equal(toNumber('-500'), -500);
});

test('an unreadable amount becomes zero, never NaN', () => {
  for (const value of ['', '   ', 'abc', null, undefined, {}, Number.NaN]) {
    const result = toNumber(value);
    assert.equal(result, 0);
    assert.equal(Number.isNaN(result), false);
  }
});

test('digits are normalised from both Arabic forms', () => {
  assert.equal(normalizeDigits('٠١٢٣٤٥٦٧٨٩'), '0123456789');
  assert.equal(normalizeDigits('۰۱۲۳۴۵۶۷۸۹'), '0123456789');
});
