import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('one branded loader: round logo, name and navy bar', () => {
  const loader = read('src/components/BrandLoader.tsx');
  assert.match(loader, /marsiliaLogo/);
  assert.match(loader, /rounded-full object-cover/);
  assert.match(loader, /مارسيليا ترافيل/);
  assert.match(loader, /app-loading-bar/);
  assert.match(loader, /bg-brand-800/);
});

test('section opening and refresh use the branded loader, not plain text', () => {
  const app = read('src/App.tsx');
  assert.doesNotMatch(app, /جاري فتح الصفحة/);
  assert.doesNotMatch(app, /جاري الفتح/);
  assert.match(app, /function SectionLoading\(\) \{\s*return <LoadingState \/>;/);
  const primitives = read('src/components/ui/primitives.tsx');
  assert.match(primitives, /export function LoadingState[\s\S]*?<BrandLoader/);
  assert.doesNotMatch(primitives, /animate-spin/);
  const access = read('src/components/AccessScreens.tsx');
  assert.match(access, /<BrandLoader fullScreen \/>/);
  const dashboard = read('src/components/ManagerDashboardView.tsx');
  assert.match(dashboard, /<LoadingState label="جاري التحميل" \/>/);
  assert.doesNotMatch(dashboard, /جاري تحميل ملخص الشهر/);
  const boundary = read('src/components/PageErrorBoundary.tsx');
  assert.match(boundary, /<LoadingState label="جاري تحديث الصفحة…" \/>/);
});

test('no plain-text page loading states remain in components', () => {
  const dir = new URL('../src/components/', import.meta.url);
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.tsx')) continue;
    const src = readFileSync(new URL(name, dir), 'utf8');
    assert.doesNotMatch(src, />\s*جاري التحميل[.…]*\s*</, `${name} still shows plain loading text`);
    assert.doesNotMatch(src, />بيتحمّل…</, `${name} still shows plain loading text`);
  }
});

test('oil tab stays open under the maintenance grant and loader stays simple', () => {
  const app = read('src/App.tsx');
  assert.match(app, /access\.can\(currentSection === 'oil' \? 'maintenance' : currentSection\)/);
  assert.doesNotMatch(app, /access\.can\(currentSection\) \? currentSection/);
  const loader = read('src/components/BrandLoader.tsx');
  assert.match(loader, /h-16 w-16/);
  assert.doesNotMatch(loader, /shadow-card/);
  assert.match(read('index.html'), /width:64px;height:64px/);
});
