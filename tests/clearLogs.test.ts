import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const schema = readFileSync(new URL('../supabase_schema.sql', import.meta.url), 'utf8');
const auditView = readFileSync(new URL('../src/components/AuditLogView.tsx', import.meta.url), 'utf8');
const scanCard = readFileSync(
  new URL('../src/components/SupervisorScanLogCard.tsx', import.meta.url),
  'utf8'
);
const database = readFileSync(new URL('../src/services/database.ts', import.meta.url), 'utf8');
const studentCards = readFileSync(new URL('../src/services/studentCards.ts', import.meta.url), 'utf8');

function fnBody(name: string): string {
  const start = schema.indexOf(`create or replace function public.${name}`);
  assert.ok(start >= 0, `${name} exists`);
  return schema.slice(start, schema.indexOf('$$;', start));
}

test('clearing the audit log is owner-only in the database', () => {
  const body = fnBody('clear_audit_log');
  assert.match(body, /security definer/);
  assert.match(body, /if public\.is_owner\(\) is not true then/);
  assert.match(body, /truncate table public\.audit_log;/);
  assert.ok(
    schema.includes('revoke execute on function public.clear_audit_log() from public, anon;')
  );
  assert.ok(schema.includes('grant execute on function public.clear_audit_log() to authenticated;'));
  assert.ok(!/grant execute on function public\.clear_audit_log\(\)[^;]*\banon\b/.test(schema));
});

test('clearing the supervisor scan log is admin-only in the database', () => {
  const body = fnBody('clear_supervisor_scan_log');
  assert.match(body, /security definer/);
  assert.match(body, /if public\.is_admin\(\) is not true then/);
  assert.match(body, /truncate table public\.card_scans;/);
  assert.ok(
    schema.includes(
      'revoke execute on function public.clear_supervisor_scan_log() from public, anon;'
    )
  );
  assert.ok(
    schema.includes('grant execute on function public.clear_supervisor_scan_log() to authenticated;')
  );
  assert.ok(
    !/grant execute on function public\.clear_supervisor_scan_log\(\)[^;]*\banon\b/.test(schema)
  );
});

test('neither log table is audited, so clearing writes no new log rows', () => {
  const audited = schema.match(/audited text\[\] := array\[([\s\S]*?)\];/);
  assert.ok(audited);
  assert.ok(!audited[1].includes("'audit_log'"));
  assert.ok(!audited[1].includes("'card_scans'"));
});

test('both screens offer delete-all behind a destructive confirmation', () => {
  for (const [name, src] of [
    ['audit', auditView],
    ['scan', scanCard],
  ] as const) {
    assert.match(src, /'حذف السجل'/, name);
    assert.doesNotMatch(src, /حذف كل السجل/, name);
    assert.match(src, /confirmDialog\(\{/, name);
    assert.match(src, /destructive: true/, name);
    assert.match(src, /confirmText: 'حذف السجل'/, name);
  }
  // The audit button is owner-only in the UI as well as in the database.
  assert.match(auditView, /isOwnerEmail\(access\.email \|\| ''\)/);
  assert.match(database, /client\.rpc\('clear_audit_log'\)/);
  assert.match(studentCards, /client\.rpc\('clear_supervisor_scan_log'\)/);
});

test('clearing uses truncate so a big log cannot hit the statement timeout', () => {
  assert.match(fnBody('clear_audit_log'), /truncate table public\.audit_log;/);
  assert.match(fnBody('clear_supervisor_scan_log'), /truncate table public\.card_scans;/);
  assert.match(fnBody('issue_student_card'), /statement_timeout', '30s'/);
});
