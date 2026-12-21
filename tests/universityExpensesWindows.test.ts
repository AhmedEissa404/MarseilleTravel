import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const panel = readFileSync(new URL('../src/components/UniversityPanels.tsx', import.meta.url), 'utf8');
const dispatch = readFileSync(new URL('../src/components/StudentDispatchView.tsx', import.meta.url), 'utf8');

test('university expenses: items by name open a window, no stacked tables', () => {
  assert.match(panel, /setOpenCategory\(category\)/);
  assert.match(panel, /<PanelWindow title=\{openCategory\}/);
  assert.match(panel, />الإجمالي</);
  assert.equal(panel.includes('closedCategories'), false);
});

test('university expenses: external debts is a top tab opening its own window with add inside', () => {
  assert.match(panel, /onClick=\{\(\) => setDebtsOpen\(true\)\}[\s\S]*?الديون الخارجية/);
  assert.match(panel, /<PanelWindow title="الديون الخارجية"/);
  assert.match(panel, /حفظ الدين/);
});

test('university expenses: add opens a window named إضافة مصاريف, no مين دفع column, no split', () => {
  assert.match(panel, />إضافة مصاريف</);
  assert.match(panel, /expenseForm\.id \? 'تعديل مصروف' : 'إضافة مصاريف'/);
  assert.equal(panel.includes('>مين دفع</th>'), false);
  assert.equal(panel.includes('مارسيليا بكام'), false);
  assert.equal(panel.includes('محمد ممدوح بكام'), false);
  assert.equal(dispatch.includes('مارسيليا بكام'), false);
});
