import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  OPERATIONS_SECTION_IDS,
  displaySectionIds,
  isSectionGrantOn,
  toggleSectionGrant,
} from '../src/services/accessControl.ts';

test('تشغيل مارسيليا grant opens every operations tab at once', () => {
  const on = toggleSectionGrant(['wallet'], 'universities');
  assert.deepEqual([...on].sort(), ['wallet', ...OPERATIONS_SECTION_IDS].sort());
  assert.equal(isSectionGrantOn(on, 'universities'), true);
  assert.deepEqual(toggleSectionGrant(on, 'universities'), ['wallet']);
  // A legacy partial grant completes instead of switching off.
  const partial = toggleSectionGrant(['maintenance'], 'universities');
  assert.equal(isSectionGrantOn(partial, 'universities'), true);
  assert.deepEqual(displaySectionIds(partial), ['universities']);
  assert.deepEqual(displaySectionIds(['maintenance', 'wallet', 'fuel_station']), ['universities', 'wallet']);
});

test('operations tabs are centered at the top', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /aria-label="تشغيل مارسيليا" className="mb-5 flex flex-wrap justify-center/);
});

test('permissions picker hides operations sub-tabs behind the one grant', () => {
  const card = readFileSync(new URL('../src/components/TeamAccessCard.tsx', import.meta.url), 'utf8');
  assert.match(card, /toggleSectionGrant\(current\.sections, id\)/);
  assert.match(card, /toggleSectionGrant\(current, id\)/);
  assert.match(card, /!OPERATIONS_SECTION_IDS\.includes\(section\.id\)/);
});
