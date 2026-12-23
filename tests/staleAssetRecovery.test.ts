import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('a missing hashed bundle is a real 404, never SPA HTML, on every host', () => {
  const guard = read('functions/assets/[[path]].js');
  assert.match(guard, /text\/html/);
  assert.match(guard, /status: 404/);
  assert.match(guard, /no-store/);
  assert.ok(existsSync(new URL('../public/assets/404.html', import.meta.url)));
  const netlify = read('netlify.toml');
  assert.ok(netlify.indexOf('from = "/assets/*"') < netlify.indexOf('from = "/*"'));
  assert.match(netlify, /to = "\/assets\/404\.html"\s*\n\s*status = 404/);
  const vercel = JSON.parse(read('vercel.json'));
  assert.equal(vercel.rewrites[0].source, '/((?!assets/).*)');
});

test('service worker never caches HTML under an asset name', () => {
  const sw = read('public/sw.js');
  assert.match(sw, /marseille-travel-static-v6/);
  assert.match(sw, /assetResponse\.ok && !type\.includes\('text\/html'\)/);
  assert.match(sw, /path\.startsWith\('\/assets\/'\) && type\.includes\('text\/html'\)/);
  assert.match(sw, /new Response\('Not found', \{ status: 404/);
});

test('loader self-recovery clears stale caches and reloads once', () => {
  const html = read('index.html');
  assert.ok(html.indexOf('/loader-recovery.js') < html.indexOf('/src/main.tsx'));
  const recovery = read('public/loader-recovery.js');
  assert.match(recovery, /app-loader/);
  assert.match(recovery, /caches\.delete/);
  assert.match(recovery, /unregister/);
  assert.match(recovery, /mt_loader_recovery_at/);
  assert.match(recovery, /TIMEOUT_MS = 15000/);
  for (const path of ['public/_headers', 'netlify.toml', 'vercel.json']) {
    assert.match(read(path), /loader-recovery\.js[\s\S]{0,120}no-cache/, path);
  }
});
