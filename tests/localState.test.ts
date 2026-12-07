import test from 'node:test';
import assert from 'node:assert/strict';
import { deduplicateDrivers, cacheTtlFor, STORAGE_KEYS } from '../src/services/database';
import type { Driver } from '../src/types';

const driver = (id: string, name: string): Driver => ({ id, name } as Driver);

test('two drivers with one name stay two people', () => {
  const { clean, duplicatesToDelete, remap } = deduplicateDrivers([
    driver('a', 'أحمد محمود'),
    driver('b', 'أحمد محمود'),
  ]);

  assert.deepEqual(clean.map((d) => d.id), ['a', 'b'], 'neither was folded into the other');
  assert.deepEqual(duplicatesToDelete, [], 'neither is marked for deletion');
  assert.deepEqual(remap, {}, 'no row gets rewritten onto the other driver');
});

test('the same driver twice is still one driver', () => {
  const { clean, duplicatesToDelete } = deduplicateDrivers([
    driver('a', 'أحمد محمود'),
    driver('a', 'أحمد محمود'),
  ]);

  assert.deepEqual(clean.map((d) => d.id), ['a']);
  assert.deepEqual(duplicatesToDelete, []);
});

test('money tables are cached for three seconds, the rest for forty-five', () => {
  assert.equal(cacheTtlFor(STORAGE_KEYS.OPERATIONS), 3000);
  assert.equal(cacheTtlFor(STORAGE_KEYS.WALLET_TRANSACTIONS), 3000);
  assert.equal(cacheTtlFor(STORAGE_KEYS.DRIVER_PAYMENTS), 3000);
  assert.equal(cacheTtlFor(STORAGE_KEYS.UNIVERSITIES), 45000);
});
