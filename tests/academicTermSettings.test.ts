import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const settings = readFileSync(new URL('../src/components/SettingsView.tsx', import.meta.url), 'utf8');
const card = readFileSync(new URL('../src/components/AcademicTermsSettingsCard.tsx', import.meta.url), 'utf8');
const dispatch = readFileSync(new URL('../src/components/StudentDispatchView.tsx', import.meta.url), 'utf8');

test('adding a term lives in settings, subscriptions keep only the selector', () => {
  assert.match(settings, /AcademicTermsSettingsCard/);
  assert.match(settings, /isAdmin && <AcademicTermsSettingsCard \/>/);
  assert.match(card, /إضافة ترم جديد/);
  assert.match(card, /saveAcademicTerm/);
  assert.doesNotMatch(dispatch, /إضافة ترم/);
  assert.doesNotMatch(dispatch, /saveAcademicTerm/);
  assert.match(dispatch, /id="academic-term"/);
});
