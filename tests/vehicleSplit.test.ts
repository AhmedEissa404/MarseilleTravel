import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canDivideByThree,
  nextSplitDivisor,
  normalizeVehicleNameForSplit,
} from '../src/utils/vehicleSplit.ts';

test('divide-by-3 is offered only for الجيوشي 1 and الجيوشي 2', () => {
  assert.equal(canDivideByThree('الجيوشي 1'), true);
  assert.equal(canDivideByThree('الجيوشي 2'), true);
  assert.equal(canDivideByThree('الجيوشي 3'), false);
  assert.equal(canDivideByThree('الجيوشي'), false);
  assert.equal(canDivideByThree('مارسيليا 1'), false);
  assert.equal(canDivideByThree(''), false);
  assert.equal(canDivideByThree(undefined), false);
  assert.equal(canDivideByThree(null), false);
});

test('name matching tolerates Arabic digits and spacing variants', () => {
  assert.equal(canDivideByThree('الجيوشي ١'), true);
  assert.equal(canDivideByThree('الجيوشي ٢'), true);
  assert.equal(canDivideByThree('الجيوشي1'), true);
  assert.equal(canDivideByThree('الجيوشي-2'), true);
  assert.equal(canDivideByThree('  الجيوشي   1  '), true);
  assert.equal(canDivideByThree('الجيوشى 2'), true);
  assert.equal(normalizeVehicleNameForSplit('الجيوشي ١'), 'الجيوشي1');
});

test('÷2 and ÷3 are mutually exclusive and toggling off restores full', () => {
  assert.equal(nextSplitDivisor(undefined, 2, true), 2);
  assert.equal(nextSplitDivisor(undefined, 3, true), 3);
  assert.equal(nextSplitDivisor(2, 3, true), 3);
  assert.equal(nextSplitDivisor(3, 2, true), 2);
  assert.equal(nextSplitDivisor(2, 2, false), undefined);
  assert.equal(nextSplitDivisor(3, 3, false), undefined);
  // Unchecking the inactive option must not clear the active one.
  assert.equal(nextSplitDivisor(3, 2, false), 3);
  assert.equal(nextSplitDivisor(undefined, 3, false), undefined);
});
