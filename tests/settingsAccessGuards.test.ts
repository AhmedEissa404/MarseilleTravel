import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const settings = readFileSync(new URL('../src/components/SettingsView.tsx', import.meta.url), 'utf8');
const autoBackup = readFileSync(new URL('../src/components/AutoBackupCard.tsx', import.meta.url), 'utf8');
const teamAccess = readFileSync(new URL('../src/components/TeamAccessCard.tsx', import.meta.url), 'utf8');

test('AutoBackupCard is admin-only in Settings (render and handlers)', () => {
  // Settings never renders it for a non-admin.
  assert.match(settings, /\{settingsTab === 'backup' && isAdmin && <AutoBackupCard isAdmin=\{isAdmin\} \/>\}/);
  assert.ok(!/^\s*<AutoBackupCard \/>/m.test(settings));
  // The card itself defaults to non-admin, renders nothing, and every
  // download/restore/list path refuses to run.
  assert.match(autoBackup, /function AutoBackupCard\(\{ isAdmin = false \}/);
  assert.match(autoBackup, /if \(!isAdmin\) return null;/);
  for (const handler of ['const refresh', 'const handleDownload', 'const handleRestore']) {
    const at = autoBackup.indexOf(handler);
    assert.ok(at > 0, handler);
    assert.match(autoBackup.slice(at, at + 160), /if \(!isAdmin\) return;/, handler);
  }
});

test('deleting a team email requires confirmation first', () => {
  // The trash button only opens the dialog; it never deletes directly.
  assert.match(teamAccess, /onClick=\{\(\) => setPendingDelete\(row\)\}/);
  assert.ok(!teamAccess.includes('onClick={() => handleDelete(row)}'));
  // Short Arabic confirmation showing the email, wired to the delete.
  assert.match(teamAccess, /<ConfirmModal/);
  assert.match(teamAccess, /isOpen=\{pendingDelete !== null\}/);
  assert.match(teamAccess, /title="حذف الحساب؟"/);
  assert.match(teamAccess, /object=\{pendingDelete\?\.username \|\| pendingDelete\?\.email\}/);
  assert.match(teamAccess, /confirmText="حذف"/);
  assert.match(teamAccess, /cancelText="إلغاء"/);
  assert.match(teamAccess, /if \(pendingDelete\) void handleDelete\(pendingDelete\);/);
  assert.match(teamAccess, /onCancel=\{\(\) => setPendingDelete\(null\)\}/);
  assert.ok(!/placeholder=/.test(teamAccess));
});

test('audit log lives in Settings beside إعادة الضبط, not the sidebar', () => {
  const sidebar = readFileSync(new URL('../src/components/Sidebar.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(sidebar, /label: 'سجل التعديلات'/);
  assert.match(settings, /\{ id: 'audit', label: 'سجل التعديلات' \}, \{ id: 'danger', label: 'إعادة الضبط' \}/);
  assert.match(settings, /settingsTab === 'audit' && isAdmin/);
});
