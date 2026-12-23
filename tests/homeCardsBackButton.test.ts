import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const links = fs.readFileSync('src/components/HomeQuickLinks.tsx', 'utf8');
const app = fs.readFileSync('src/App.tsx', 'utf8');

test('home cards are organized in a centered 3-column grid at a suitable size', () => {
  assert.match(links, /home-quick-grid mx-auto grid w-full max-w-4xl auto-rows-fr grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5/);
  assert.doesNotMatch(links, /xl:grid-cols-4/);
  assert.doesNotMatch(links, /min-h-\[9\.5rem\]/);
  assert.doesNotMatch(links, /sm:min-h-\[11rem\]/);
});

test('every section page has a small back button at the top right', () => {
  assert.match(app, /activeSection !== 'home'/);
  assert.match(app, /no-print mb-4 flex justify-start/);
  assert.match(app, /onClick=\{\(\) => changeSection\('home'\)\}/);
  assert.match(app, /inline-flex h-8 items-center gap-1[^"]*text-xs/);
  assert.match(app, /رجوع/);
});
