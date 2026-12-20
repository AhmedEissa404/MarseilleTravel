import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

test('download actions share one distinctive navy style site-wide', () => {
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  assert.match(css, /\.download-action \{[^}]*background: var\(--color-brand-800\) !important;[^}]*color: #ffffff !important;/s);
  assert.match(css, /\.download-action:hover:not\(:disabled\)/);
  const dir = new URL('../src/components/', import.meta.url);
  let count = 0;
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.tsx')) continue;
    count += (readFileSync(new URL(name, dir), 'utf8').match(/download-action/g) || []).length;
  }
  assert.ok(count >= 20, `expected download actions across the site, found ${count}`);
});

test('per-student print-shop download matches edit/delete icons in university subscriptions', () => {
  const view = readFileSync(new URL('../src/components/StudentDispatchView.tsx', import.meta.url), 'utf8');
  const buttons = view.match(/handleDownloadPrintShopStudent\(st\)[^>]*className="([^"]+)"/g) || [];
  assert.equal(buttons.length, 2);
  for (const button of buttons) assert.doesNotMatch(button, /download-action/);
});

test('download actions have no gold/orange underline', () => {
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  const block = css.match(/\.download-action \{([^}]*)\}/)?.[1] || '';
  assert.doesNotMatch(block, /accent|box-shadow/);
});

test('page load shows branded loader before the app starts', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /app-loader/);
  assert.match(html, /marsilia-logo\.jpg/);
  assert.match(html, /مارسيليا ترافيل/);
});
