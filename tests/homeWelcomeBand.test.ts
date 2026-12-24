import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const links = fs.readFileSync('src/components/HomeQuickLinks.tsx', 'utf8');

test('home welcome band uses the company logo, not a portrait', () => {
  assert.match(links, /marsiliaLogo/);
  assert.match(links, /مارسيليا ترافيل لخدمات النقل/);
  assert.match(links, /صباح الخير/);
  assert.doesNotMatch(links, /portrait|signature/);
});

test('home cards keep the arrow, with no number, available label or green dot', () => {
  assert.doesNotMatch(links, /padStart\(2, '0'\)/);
  assert.doesNotMatch(links, /'متاح'/);
  assert.doesNotMatch(links, /bg-success-700/);
  assert.match(links, /ArrowUpLeft/);
  assert.match(links, /متابعة:/);
  assert.match(links, /bg-accent-400/);
  assert.match(links, /bg-brand-800/);
});
