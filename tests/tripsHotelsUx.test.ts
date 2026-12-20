import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const trips = readFileSync(new URL('../src/components/TripBookingView.tsx', import.meta.url), 'utf8');
const hotels = readFileSync(new URL('../src/components/HotelsView.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');

test('trip filters sit above the totals cards, totals above the table', () => {
  const bookings = trips.indexOf("activeTab === 'bookings'");
  const filter = trips.indexOf('trip-filter-bar', bookings);
  const totals = trips.indexOf('إجمالي الرحلات', bookings);
  const table = trips.indexOf('حجوزات الرحلات', bookings) >= 0
    ? trips.indexOf('{/* Bookings Table */}', bookings)
    : -1;
  assert.ok(filter > bookings && filter < totals, `${filter},${totals}`);
  assert.ok(totals < table, `${totals},${table}`);
  assert.equal((trips.match(/min-w-0 bg-white border border-line rounded-xl p-3 sm:p-4 shadow-card/g) ?? []).length, 4);
});

test('every trip and hotel table header is navy with white text', () => {
  for (const [name, view, count] of [['trips', trips, 3], ['hotels', hotels, 4]] as const) {
    const rows = [...view.matchAll(/<thead[^>]*>\s*<tr className="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(rows.length, count, name);
    for (const row of rows) {
      assert.match(row, /bg-brand-800/, name);
      assert.match(row, /text-white/, name);
      assert.doesNotMatch(row, /bg-canvas|bg-slate-100|text-slate-/, name);
    }
  }
  assert.match(css, /\.trip-bookings table thead th, \.hotels-view table thead th \{\s*background: var\(--color-brand-800\);\s*color: #ffffff;/);
  // No dark text or icons left on navy in either section.
  assert.equal(trips.includes('text-slate-700">{selectedClient}'), false);
  assert.equal(trips.includes('text-slate-400">العربون'), false);
  assert.equal(/className="w-[^"]*text-slate-700"/.test(trips), false);
});

test('trip tables carry a header for every body column', () => {
  assert.match(trips, /<th className="py-3 px-3 text-center text-white">الحالة<\/th>\s*<th className="py-3 px-3 text-center text-white">إجراءات<\/th>/);
  assert.match(trips, /<th className="py-3 px-3">التاريخ<\/th>\s*<th className="py-3 px-3 text-center">اليوم<\/th>\s*<th className="py-3 px-3">العربية والسائق<\/th>/);
});

test('hotels stay organized per hotel with totals above each table', () => {
  for (const label of ['بورتو غالب', 'بورتو فينو', 'الكل']) assert.ok(hotels.includes(label), label);
  assert.equal(hotels.includes('overflow-x-auto">\n          <button'), false);
  const workTotals = hotels.indexOf('إجمالي المستحق', hotels.indexOf("activeMainTab === 'work'"));
  assert.ok(workTotals > 0 && workTotals < hotels.indexOf('{/* Main Table */}'));
  for (const label of ['قبض', 'لم يقبض', 'السلف المخصومة']) assert.ok(hotels.includes(`label: '${label}'`), label);
  const expenseTotals = hotels.indexOf("label: 'إجمالي مصاريف سيارات الفندق'");
  assert.ok(expenseTotals > 0 && expenseTotals < hotels.indexOf('{/* Vehicle Expenses Table */}'));
  assert.ok(hotels.indexOf('إجمالي السلف') < hotels.indexOf("activeMainTab === 'vehicle_expenses'"));
  assert.ok(hotels.indexOf('إجمالي تكلفة الجاز') > hotels.indexOf("activeMainTab === 'fuel'"));
});

test('phone layout: no page-wide horizontal scroll in either section', () => {
  assert.match(css, /\.trip-bookings, \.hotels-view \{ max-width: 100%; overflow-x: clip; \}/);
  assert.match(css, /\.trip-bookings table thead th, \.hotels-view table thead th \{ white-space: normal; \}/);
  assert.equal(hotels.includes('shrink-0 overflow-x-auto'), false);
  assert.match(hotels, /flex flex-wrap items-center gap-1 bg-slate-100/);
  assert.match(trips, /relative min-w-0 flex-1 basis-full sm:basis-auto/);
});

test('search placeholder only, no new explanatory text in either section', () => {
  assert.ok([...(trips+hotels).matchAll(/placeholder="([^"]*)"/g)].every(m=>m[1]==='بحث...'));
});
