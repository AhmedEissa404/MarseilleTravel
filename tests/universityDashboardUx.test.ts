import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const panel = readFileSync('src/components/UniversityPanels.tsx', 'utf8');
const dispatch = readFileSync('src/components/StudentDispatchView.tsx', 'utf8');

test('university dashboard is simple: money strip, stats line, two panels, folded details', () => {
  for (const removed of ['حسب قناة التحصيل', 'حالة الطلبة', 'اتدفعت بعد التسجيل', 'رد فورم', '>المسحوب<']) {
    assert.equal(panel.includes(removed), false, removed);
  }
  for (const kept of ['الصافي', 'الاشتراكات المحصلة', 'المصاريف والسحب', 'البواقي على الطلبة', 'حسب الجامعة', 'المصاريف حسب البند', 'تفاصيل', 'حسب المصدر / الشيت', 'حسب نوع الاشتراك']) {
    assert.equal(panel.includes(kept), true, kept);
  }
  assert.match(panel, /<details/);
  assert.match(dispatch, /onNavigate=\{\(tab\) => setActiveMainTab\(tab\)\}/);
});
