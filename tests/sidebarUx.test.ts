import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sidebar = readFileSync(new URL('../src/components/Sidebar.tsx', import.meta.url), 'utf8');

test('trips is an operations tab, not a sidebar item', () => {
  assert.doesNotMatch(sidebar, /label: 'حجز الرحلات'/);
});

test('drivers is an operations tab, not a sidebar item', () => {
  assert.doesNotMatch(sidebar, /label: 'السائقين والسيارات'/);
  assert.match(sidebar, /'fuel_station', 'drivers'\]/);
});

test('sidebar selected item is navy with white text and icon', () => {
  assert.match(sidebar, /'bg-brand-800 font-bold text-white'/);
  assert.match(sidebar, /active \? 'text-white' : 'text-muted'/);
});

test('sidebar unselected icons use the clearer muted tone', () => {
  assert.doesNotMatch(sidebar, /text-faint/);
});

test('sidebar is one flat list with no section headings', () => {
  assert.doesNotMatch(sidebar, /heading:/);
  assert.doesNotMatch(sidebar, /NavGroup/);
});
