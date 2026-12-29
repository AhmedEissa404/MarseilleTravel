import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  REGISTER_FORM_EMBED_URL,
  REGISTER_FORM_URL,
  isRegisterPath,
} from '../src/utils/registerForm.ts';

test('register path matches only /register', () => {
  assert.equal(isRegisterPath('/register'), true);
  assert.equal(isRegisterPath('/register/'), true);
  assert.equal(isRegisterPath('/registerx'), false);
  assert.equal(isRegisterPath('/'), false);
  assert.equal(isRegisterPath('/supervisor'), false);
});

test('embedded form stays on Google Forms', () => {
  assert.match(
    REGISTER_FORM_EMBED_URL,
    /^https:\/\/docs\.google\.com\/forms\/d\/e\/[\w-]+\/viewform\?embedded=true$/,
  );
  assert.equal(REGISTER_FORM_URL, 'https://docs.google.com/forms/d/e/1FAIpQLSdyvVmwGLQaPMi2yaMgGV6P8KHxIx1nFwGerBXdPE-YIkZatg/viewform?usp=sharing');
  assert.match(REGISTER_FORM_EMBED_URL, /1FAIpQLSdyvVmwGLQaPMi2yaMgGV6P8KHxIx1nFwGerBXdPE-YIkZatg/);
});

test('hosting CSP allows framing the Google form', () => {
  for (const file of ['public/_headers', 'netlify.toml', 'vercel.json']) {
    const content = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.match(content, /frame-src 'self' https:\/\/accounts\.google\.com https:\/\/docs\.google\.com/, file);
  }
});

import { normalizeRegisterFormUrl } from '../src/utils/registerForm.ts';

test('editable form link accepts only Google Forms links', () => {
  assert.deepEqual(normalizeRegisterFormUrl('https://forms.gle/AbC123'), {
    embedUrl: 'https://forms.gle/AbC123', openUrl: 'https://forms.gle/AbC123',
  });
  const docs = normalizeRegisterFormUrl('https://docs.google.com/forms/d/e/XYZ_123/viewform');
  assert.match(docs!.embedUrl, /embedded=true/);
  assert.doesNotMatch(docs!.openUrl, /embedded/);
  assert.equal(normalizeRegisterFormUrl('https://example.com/form'), null);
  assert.equal(normalizeRegisterFormUrl('http://forms.gle/AbC123'), null);
  assert.equal(normalizeRegisterFormUrl(''), null);
});

test('register page loads without the whole operations app', () => {
  const main = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
  assert.ok(!main.includes("import App from './App.tsx'"));
  assert.ok(main.includes("import('./components/RegisterView')"));
  assert.ok(main.includes('!isRegisterPage'));
  const view = readFileSync(new URL('../src/components/RegisterView.tsx', import.meta.url), 'utf8');
  assert.ok(view.includes('loading="eager"'));
  assert.ok(!view.includes('loading="lazy"'));
});
