import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const login = readFileSync(new URL('../src/components/Login.tsx', import.meta.url), 'utf8');
const availability = readFileSync(
  new URL('../src/components/UsernameAvailability.tsx', import.meta.url),
  'utf8'
);
const supervisor = readFileSync(new URL('../src/components/SupervisorView.tsx', import.meta.url), 'utf8');
const team = readFileSync(new URL('../src/components/TeamAccessCard.tsx', import.meta.url), 'utf8');

test('main login is username-based, email only for the owner, with sign-up + activation', () => {
  assert.match(login, /label="اسم المستخدم"/);
  assert.match(login, /الدخول بالإيميل لصاحب المنظومة بس/);
  assert.match(login, /إنشاء حساب/);
  assert.match(login, /كود التفعيل/);
  assert.match(login, /resolveUsernameLogin/);
  assert.ok(!login.includes('label="الإيميل"'));
});

test('available name and check are small and muted, red text is not bold', () => {
  assert.match(availability, /text-xs font-normal text-muted/);
  assert.match(availability, /h-3\.5 w-3\.5/);
  assert.match(availability, /text-xs font-normal text-danger-700/);
  assert.ok(supervisor.includes('UsernameAvailability'));
  assert.ok(!supervisor.includes('text-sm font-bold text-danger-700" role="alert">الاسم ده موجود'));
});

test('owner assigns pending screens and usernames from settings', () => {
  assert.match(team, /طلبات الحسابات/);
  assert.match(team, /ownerSetPendingSections/);
  assert.match(team, /ownerSetUsername/);
});
