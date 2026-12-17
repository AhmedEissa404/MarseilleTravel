import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Browser print headers/footers (URL, date, page number) live in the @page
// margin area. Every print template keeps margin: 0 and carries the old
// margin as inner padding instead, so nothing of the browser's appears.
function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx|css)$/.test(name) ? [path] : [];
  });
}

test('every @page rule uses margin 0', () => {
  let pageRules = 0;
  for (const file of sourceFiles('src')) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/@page[\s\S]{0,200}?margin:\s*([^;]+);/g)) {
      pageRules += 1;
      assert.equal(match[1].trim(), '0', `${file}: @page margin must be 0`);
    }
  }
  assert.ok(pageRules >= 10, `expected print templates, found ${pageRules}`);
});
