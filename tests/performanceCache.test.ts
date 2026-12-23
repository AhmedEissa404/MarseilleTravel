import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('hashed bundles are cached immutably on every hosting config', () => {
  for (const path of ['public/_headers', 'netlify.toml', 'vercel.json']) {
    assert.match(read(path), /max-age=31536000, immutable/, path);
    assert.match(read(path), /sw\.js[\s\S]{0,200}no-cache/, path);
  }
});

test('service worker caches hashed assets and falls back to the app shell on weak networks', () => {
  const sw = read('public/sw.js');
  assert.match(sw, /startsWith\('\/assets\/'\)/);
  assert.match(sw, /caches\.match\(request\)\.then\(\(cached\) => cached \|\| fetch/);
  assert.match(sw, /if \(!isStaticAsset\) return;/);
  assert.match(sw, /marseille-travel-static-v4/);
  assert.match(sw, /request\.mode === 'navigate'/);
  assert.match(sw, /NAVIGATION_TIMEOUT_MS = 4000/);
  assert.match(sw, /caches\.match\(SHELL\)/);
});

test('photos ship as sized WebP from build-time conversion', () => {
  const images = read('src/assets/images/index.ts');
  const imports = images.match(/from '[^']+'/g) ?? [];
  assert.ok(imports.length >= 2);
  for (const line of imports) assert.match(line, /format=webp/, line);
  assert.match(images, /marsilia_van_login[^']*w=1000/);
  assert.match(images, /marsilia_travel_logo[^']*w=256/);
  assert.match(read('vite.config.ts'), /imagetools\(\)/);
  const login = read('src/components/Login.tsx');
  assert.match(login, /fetchPriority="high"/);
});
