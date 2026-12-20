import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sidebar = readFileSync(new URL('../src/components/Sidebar.tsx', import.meta.url), 'utf8');

test('sidebar drivers item uses a vehicle icon', () => {
  assert.match(sidebar, /label: 'السائقين والسيارات', icon: CarTaxiFront/);
});

test('sidebar selected item is navy with white text and icon', () => {
  assert.match(sidebar, /'bg-brand-800 font-bold text-white'/);
  assert.match(sidebar, /active \? 'text-white' : 'text-muted'/);
});

test('sidebar unselected icons use the clearer muted tone', () => {
  assert.doesNotMatch(sidebar, /text-faint/);
});
