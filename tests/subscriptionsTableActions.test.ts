import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const view = readFileSync(new URL('../src/components/StudentDispatchView.tsx', import.meta.url), 'utf8');

test('subscriptions: no ID print option, print-shop download is an icon', () => {
  assert.equal(view.includes('handlePrintCard'), false);
  assert.equal(view.includes('إصدار وطباعة الكارنيهات'), false);
  assert.equal(view.includes('طباعة الكارنيه'), false);
  assert.match(view, /<Download className=/);
  assert.match(view, /aria-label="تنزيل QR"/);
  assert.equal(view.includes('تصدير للمطبعة'), false);
  assert.equal(view.includes('الكارنيه اتسلّم'), false);
  assert.equal(view.includes('renderIdCheckbox'), false);
  assert.equal([...view.matchAll(/\+ إضافة اشتراك/g)].length, 1);
});

test('subscriptions table fits without horizontal scroll', () => {
  assert.match(view, /hidden sm:block overflow-hidden border border-line rounded-xl/);
  assert.match(view, /w-full table-fixed text-right/);
});

test('subscriptions table: town column spacing before price is normal', () => {
  // Every column width is explicit and sums to 100%, so table-fixed cannot
  // hand the leftover width to unspecified columns and open a gap.
  const header = view.match(/<th className="py-2 px-1 w-\[17\.5%\]">اسم الطالب<\/th>[\s\S]*?<th className="py-2 px-1 text-center whitespace-nowrap w-\[15%\]">إجراءات<\/th>/)?.[0] ?? '';
  const widths = [...header.matchAll(/w-\[(\d+(?:\.\d+)?)%\]/g)].map((m) => Number(m[1]));
  assert.equal(widths.length, 12);
  assert.equal(widths.reduce((a, b) => a + b, 0), 100);
  assert.match(view, /<th className="py-2 px-1 text-center w-\[6%\]">البلد<\/th>\s*<th className="py-2 px-1 text-center whitespace-nowrap w-\[5\.5%\]">السعر<\/th>/);
});

test('sign-in always opens on the home page', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /useState<NavSection>\('home'\)/);
  assert.equal(app.includes("localStorage.getItem('marsilia_current_section')"), false);
  assert.equal(app.includes("localStorage.setItem('marsilia_current_section'"), false);
});

test('subscriptions fit a phone screen without horizontal scroll', () => {
  assert.match(view, /flex flex-wrap sm:flex-nowrap items-center border-b/);
  assert.match(view, /grid grid-cols-2 sm:flex/);
  assert.match(view, /col-span-2 sm:col-span-1/);
  assert.match(view, /min-h-10 min-w-10 justify-center cursor-pointer inline-flex items-center disabled:opacity-60" title="تنزيل QR"/);
});

test('student registration link shown with copy in settings and form tab', () => {
  const link = readFileSync(new URL('../src/components/StudentRegistrationLink.tsx', import.meta.url), 'utf8');
  const card = readFileSync(new URL('../src/components/RegistrationFormSettingsCard.tsx', import.meta.url), 'utf8');
  assert.match(link, /window\.location\.origin\}\/register/);
  assert.match(link, /navigator\.clipboard\.writeText/);
  assert.match(card, /<StudentRegistrationLink \/>/);
  assert.match(view, /<StudentRegistrationLink \/>/);
});

test('site is installable as an app', () => {
  const manifest = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));
  assert.equal(manifest.name, 'مارسيليا ترافيل');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  assert.ok(manifest.icons.some((i: any) => i.sizes === '512x512' && i.purpose === 'maskable'));
  const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert.match(sw, /isStaticAsset/);
  const index = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(index, /rel="manifest"/);
});

test('manager gets his own whole-company reports, read-only in schema', () => {
  const access = readFileSync(new URL('../src/services/accessControl.ts', import.meta.url), 'utf8');
  assert.match(access, /row\.role === 'manager'\) return new Set\(\['home'\]\)/);
  const schema = readFileSync(new URL('../supabase_schema.sql', import.meta.url), 'utf8');
  assert.match(schema, /when public\.is_manager\(\) then p_section = 'reports'/);
  assert.match(schema, /student_subscriptions_select[\s\S]*?is_owner\(\) or public\.is_manager\(\)/);
  assert.match(schema, /student_subscriptions_insert[\s\S]*?with check \(public\.is_owner\(\)\)/);
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /access\.isManager \? \(\s*<ManagerReportsView \/>/);
  const view = readFileSync(new URL('../src/components/ManagerReportsView.tsx', import.meta.url), 'utf8');
  for (const label of ['اشتراكات الجامعة', 'تشغيل مارسيليا', 'سيارات الخارج', 'المقابلات',
    'حجز الرحلات', 'مصاريف السائقين', 'الحسابات الأسبوعية', 'المحفظة',
    'حساب البنزينة', 'الفنادق', 'الصيانة', 'السائقين والسيارات']) {
    assert.ok(view.includes(label), label);
  }
  assert.ok([...view.matchAll(/placeholder="([^"]*)"/g)].every(m=>m[1]==='بحث...'));
});

test('no dark text on navy backgrounds', () => {
  const files = ['ReportsView', 'TripBookingView', 'TripBookingModal', 'ExternalWeeklySettlementView', 'SettingsView'];
  for (const f of files) {
    const src = readFileSync(new URL(`../src/components/${f}.tsx`, import.meta.url), 'utf8');
    assert.equal(/bg-(brand|slate)-[789]00(?!\/[0-6]0)[^'"]*text-(ink|slate-[6789]00|amber-950)/.test(src), false, f);
  }
});

test('white table-header text sits on navy, not the light canvas rule', () => {
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  assert.equal(/main table thead th \{[^}]*background: var\(--color-canvas\)/.test(css), false);
  assert.match(css, /main table thead \{\s*background: var\(--color-canvas\);/);
});

test('form responses: mobile stacked like subscriptions, desktop table kept', () => {
  assert.match(view, /hidden sm:block max-w-full overflow-x-auto max-h-\[560px\]/);
  assert.match(view, /sm:hidden max-h-\[560px\] overflow-y-auto divide-y-2 divide-slate-300/);
  assert.match(view, /each form response stacked vertically/);
});

test('subscriptions actions keep delete button visible desktop and mobile', () => {
  assert.equal([...view.matchAll(/onClick=\{\(\) => handleDeleteStudent\(st\.id\)\}/g)].length, 2);
  assert.match(view, /w-\[15%\]">إجراءات/);
});
