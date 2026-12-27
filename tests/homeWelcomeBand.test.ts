import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const links = fs.readFileSync('src/components/HomeQuickLinks.tsx', 'utf8');
const app = fs.readFileSync('src/App.tsx', 'utf8');

test('home welcome band uses the company logo, not a portrait', () => {
  assert.match(links, /marsiliaLogo/);
  assert.match(links, /مارسيليا ترافيل لخدمات النقل/);
  assert.match(links, /صباح الخير/);
  assert.doesNotMatch(links, /portrait|signature/);
  // Date/company separator dot is black; logo sits in a complete grey
  // circle with no orange dot above it.
  assert.match(links, /h-1\.5 w-1\.5 rounded-full bg-black/);
  assert.match(links, /inset-\[-0\.45rem\] rounded-full border border-slate-300/);
  // The circle overhangs the logo by 0.45rem; the header must pad more
  // than that on every side or overflow-hidden clips a piece of it.
  assert.match(links, /overflow-hidden px-4 pb-\[clamp\(0\.5rem,1\.5dvh,1rem\)\] pt-\[clamp\(0\.75rem,2\.5dvh,1\.75rem\)\]/);
  assert.doesNotMatch(links, /-top-1 left-1\/2 h-2 w-2/);
  // No date under «الصفحة الرئيسية» in the navbar (welcome band has it).
  assert.match(app, /activeSection !== 'home' \? \(\s*<p className="hidden truncate text-xs text-muted sm:block">\{todayFormatted\}<\/p>/);
});

test('home cards have no arrow, number, available label, green dot or navy fill; frame is navy', () => {
  assert.doesNotMatch(links, /padStart\(2, '0'\)/);
  assert.doesNotMatch(links, /'متاح'/);
  assert.doesNotMatch(links, /bg-success-700/);
  assert.doesNotMatch(links, /ArrowUpLeft/);
  assert.match(links, /متابعة:/);
  assert.match(links, /bg-accent-400/);
  // No navy-filled card; the hover/focus frame is navy, not orange.
  assert.doesNotMatch(links, /border-brand-800 bg-brand-800/);
  assert.doesNotMatch(links, /hover:border-accent-400|focus:border-accent-400/);
  assert.match(links, /hover:border-brand-800 focus:border-brand-800/);
});

test('home coach photo sits in a rounded frame at a proportionate size', () => {
  const asset = fs.readFileSync('src/assets/images/homeBuses.ts', 'utf8');
  assert.match(links, /homeBuses/);
  // Coach hidden on mobile only (text overlapped), shown on large screens.
  assert.match(links, /relative mr-auto hidden .* md:block/);
  assert.match(asset, /data:image\/webp;base64,/);
  // Framed photo, not a cutout: rounded card, no floor shadow.
  assert.match(links, /aspect-\[16\/9\].*rounded-2xl object-cover/);
  assert.doesNotMatch(links, /rounded-\[50%\] bg-brand-950\/25|drop-shadow-/);
  assert.match(links, /w-\[clamp\(14rem,27vw,20rem\)\]/);
  assert.match(links, /bg-gradient-to-l from-transparent via-brand-200 to-transparent/);
  // The old drawn bus illustration is gone.
  assert.doesNotMatch(links, /Designed bus illustration|viewBox="0 0 320 120"/);
  // The old decorative orbit circles behind the coach are gone too;
  // only the complete grey circle around the logo remains.
  assert.doesNotMatch(links, /h-56 w-56|h-40 w-40/);
  assert.doesNotMatch(links, /border-brand-100/);
});
