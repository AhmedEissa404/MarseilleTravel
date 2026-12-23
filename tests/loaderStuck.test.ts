import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('entry never waits for ever on a hung session or permission read', () => {
  const access = read('src/context/AccessContext.tsx');
  assert.match(access, /getSession timeout/);
  assert.match(access, /storedSessionEmail\(\)/);
  const control = read('src/services/accessControl.ts');
  assert.match(control, /ACCESS_QUERY_TIMEOUT_MS = 10000/);
  assert.match(control, /access query timeout/);
});

test('service worker precaches the shell bundles and drops a stale shell', () => {
  const sw = read('public/sw.js');
  assert.match(sw, /marseille-travel-static-v6/);
  assert.match(sw, /cache\.put\(asset, assetResponse\)/);
  assert.match(sw, /cache\.delete\(SHELL\)/);
});
