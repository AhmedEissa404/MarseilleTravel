import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const view = fs.readFileSync('src/components/HomeQuickLinks.tsx', 'utf8');

test('home cards sit vertically centered in the viewport', () => {
  assert.match(view, /flex min-h-\[calc\(100dvh-15rem\)\] items-center/);
  assert.match(view, /mx-auto grid w-full max-w-4xl grid-cols-2/);
  assert.doesNotMatch(view, /mt-\[6vh\]/);
});
