import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const view = readFileSync(new URL('../src/components/StudentDispatchView.tsx', import.meta.url), 'utf8');
const panels = readFileSync(new URL('../src/components/UniversityPanels.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');

test('university tabs keep their approved order, lines last after the form', () => {
  const labels = ['لوحة التحكم', 'الاشتراكات (', 'البواقي', 'سحب الاشتراك', 'المصاريف', 'فورم الاشتراك', 'تقسيم الخطوط'];
  const positions = labels.map((label) => view.indexOf(label, view.indexOf('Sub-tabs')));
  assert.ok(positions.every((pos) => pos >= 0), positions.join(','));
  assert.deepEqual([...positions].sort((a, b) => a - b), positions);
});

test('every university table header is navy with white text', () => {
  const heads = [...`${view}\n${panels}`.matchAll(/<thead className="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(heads.length, 9);
  for (const head of heads) {
    assert.match(head, /bg-brand-800/);
    assert.match(head, /text-white/);
    assert.doesNotMatch(head, /bg-canvas|bg-slate-100|text-slate-/);
  }
  // The scoped screen rule beats the general light header-cell colour.
  assert.match(css, /\.uni-subs table thead th \{\s*background: var\(--color-brand-800\);\s*color: #ffffff;/);
});

test('dashboard totals cards are one calm unified voice', () => {
  const kpi = panels.slice(panels.indexOf('function Kpi'), panels.indexOf('function BreakdownTable'));
  assert.doesNotMatch(kpi, /strong|bg-brand-700|text-brand-100/);
  assert.match(kpi, /border-line bg-white/);
  assert.match(kpi, /shadow-card/);
  assert.equal(panels.includes('strong />'), false);
  // Subscriptions and remaining totals match: no single canvas-tinted card.
  assert.equal(view.includes('rounded-xl border border-line bg-canvas px-3 py-2'), false);
});

test('filters sit in an organized bar above their tables', () => {
  assert.ok((view.match(/uni-filter-bar/g) ?? []).length >= 2);
  assert.ok(view.indexOf('uni-filter-bar') < view.indexOf('إجمالي الاشتراكات', view.indexOf("activeMainTab === 'all_students'")));
});

test('phone layout: no page-wide horizontal scroll in any tab', () => {
  assert.match(css, /\.uni-subs \{ max-width: 100%; overflow-x: clip; \}/);
  assert.match(css, /\.uni-subs table thead th \{ white-space: normal; \}/);
  assert.match(view, /flex flex-wrap items-center gap-1\.5/); // time slots wrap
  assert.match(view, /flex w-full flex-wrap items-center bg-slate-100/); // dispatch date controls wrap
});

test('selected line card keeps white text on navy', () => {
  assert.equal(view.includes("? 'text-slate-700' : 'text-ink'"), false);
  assert.match(view, /selectedLineId === 'line-mit-ghamr' \? 'text-white' : 'text-ink'/);
  assert.match(view, /selectedLineId === 'line-mit-elamel' \? 'text-white' : 'text-ink'/);
});

test('subscriptions table and pager are untouched', () => {
  assert.match(view, /usePager\(filteredLedgerRows, 50, true\)/);
  assert.match(view, /<Pager pager=\{ledgerPager\} simple \/>/);
  const actions = view.slice(view.indexOf('تنزيل للمطبعة'), view.indexOf('Mobile: each subscription'));
  assert.ok(actions.indexOf('<Download') < actions.indexOf('<Pencil'));
  assert.ok(actions.indexOf('<Pencil') < actions.indexOf('<Trash2'));
});

test('search placeholder only, no decorative icons added in the section', () => {
  assert.ok([...(view+panels).matchAll(/placeholder="([^"]*)"/g)].every(m=>m[1]==='بحث...'));
  assert.match(view, /import \{ Pencil, Trash2, Download, Loader2 \} from 'lucide-react';/);
});

test('mobile students stacked vertically with gray separator', () => {
  const mobile = view.slice(view.indexOf('Mobile: each subscription stacked'), view.indexOf('<Pager pager={ledgerPager}'));
  assert.match(mobile, /sm:hidden border border-slate-300 rounded-xl divide-y-2 divide-slate-300/);
  assert.doesNotMatch(mobile, /grid-cols-3|flex flex-wrap gap-x-3/);
  for (const label of ['التاريخ:', 'الحالة:', 'الجامعة:', 'النوع:', 'البلد:', 'الموبايل:', 'السعر:', 'المدفوع:', 'الباقي:', 'الدفع:', 'المصدر:']) {
    assert.ok(mobile.includes(label), label);
  }
  // Desktop table untouched
  assert.match(view, /hidden sm:block overflow-hidden border border-line rounded-xl/);
});

test('expenses tab: no week filter, every expense visible grouped by item section', () => {
  const expensesPanel = panels.slice(panels.indexOf('export function ExpensesPanel'));
  assert.doesNotMatch(expensesPanel, /weekOffset|الأسبوع اللي قبله|الأسبوع اللي بعده|إجمالي الأسبوع/);
  assert.match(expensesPanel, /byCategory/);
  assert.match(expensesPanel, /categoryOrder\.map/);
  assert.match(expensesPanel, /aria-expanded=\{isOpen\}/);
  assert.match(expensesPanel, /const isOpen = !closedCategories\[category\]/); // open by default: all visible
  assert.match(expensesPanel, /مصاريف الترم \(\{expenses\.length\}\)/);
});
