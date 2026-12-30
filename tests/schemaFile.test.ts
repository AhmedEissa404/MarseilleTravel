import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { RESTORABLE_TABLES } from '../src/services/database.ts';

const schema = readFileSync(new URL('../supabase_schema.sql', import.meta.url), 'utf8');
const supabaseService = readFileSync(new URL('../src/services/supabase.ts', import.meta.url), 'utf8');

test('final schema has no open policies and drops every old policy first', () => {
  assert.ok(!/create policy[^;]*using\s*\(\s*true\s*\)/i.test(schema));
  assert.ok(!/allow all|allow public full access/i.test(schema.replace(/--.*$/gm, '')));
  assert.match(schema, /from pg_policies[\s\S]*drop policy/);
  assert.match(schema, /force row level security/);
});

test('settle_driver_week is admin-only and never granted to anon', () => {
  assert.match(schema, /if not public\.is_admin\(\) then/);
  assert.ok(!/grant execute on function public\.settle_driver_week[^;]*\banon\b/i.test(schema));
  assert.match(schema, /revoke execute on function public\.settle_driver_week[\s\S]*?from public, anon;/);
});

test('invoices are gone from the schema and no SQL is embedded in the app', () => {
  assert.match(schema, /drop table if exists public\.invoices/);
  assert.ok(!/create table if not exists public\.invoices/.test(schema));
  assert.ok(!supabaseService.includes('SUPABASE_SQL_SCHEMA'));
  assert.ok(!/create policy/i.test(supabaseService));
  assert.ok(supabaseService.includes("SUPABASE_SCHEMA_FILE = 'supabase_schema.sql'"));
});

test('conflicting numbered SQL files are gone', () => {
  for (const f of ['00_app_schema.sql', '02_access_control_policies.sql',
    '09_access_control_run.sql', '99_access_control_rollback.sql',
    'README_access_control.md']) {
    assert.equal(existsSync(new URL(`../supabase/${f}`, import.meta.url)), false, f);
  }
});

test('hotel advances restore uses the real table name', () => {
  assert.ok(RESTORABLE_TABLES.includes('hotel_driver_advances'));
  assert.ok(!RESTORABLE_TABLES.includes('hotel_advances'));
});

test('schema starts with a full reset of previous queries', () => {
  const resetAt = schema.indexOf('FULL RESET');
  const firstTableAt = schema.indexOf('create table if not exists public.universities');
  assert.ok(resetAt > 0 && resetAt < firstTableAt);
  // every object class previous queries may have created in public
  for (const drop of ['drop event trigger', 'drop publication', 'drop view',
    'drop materialized view', 'drop foreign table', 'drop sequence',
    'drop table if exists public.%I cascade', 'drop procedure',
    'drop aggregate', 'drop function if exists public.%I(%s) cascade',
    'drop type if exists public.%I cascade', 'drop collation',
    'drop operator if exists public.%s', 'drop operator class',
    'drop operator family', 'alter default privileges']) {
    assert.ok(schema.includes(drop), drop);
  }
  // extension-owned objects are never dropped; storage is best-effort
  assert.match(schema, /deptype = 'e'/);
  assert.match(schema, /schemaname = 'storage'/);
  assert.match(schema, /update storage\.buckets set public = false/);
  // Arabic re-run warning: running again wipes data
  assert.match(schema, /لو شغّلته تاني بعد ما دخلت داتا حقيقية، الداتا دي هتتمسح/);
});

test('audit triggers cover every operational table and redact sensitive values', () => {
  for (const t of ['universities', 'drivers', 'vehicles', 'fuel_station_settings',
    'trip_external_fleet', 'operations', 'app_users']) {
    assert.ok(schema.includes(`'${t}'`), t);
  }
  assert.match(schema, /create or replace function public\._audit_redact\(p_value jsonb\)/);
  assert.match(schema, /public\._audit_redact\(v_before\)/);
  assert.match(schema, /public\._audit_redact\(v_after\)/);
  assert.match(schema, /\[redacted data-url\]/);
  assert.match(schema, /revoke execute on function public\._audit_redact\(jsonb\) from public, anon, authenticated;/);
});

test('university subscriptions schema has terms and owner-write/manager-read tables', () => {
  for (const table of ['academic_terms', 'student_withdrawals', 'university_expenses',
    'external_debts', 'form_registrations', 'university_expense_items', 'post_cheque_withdrawals']) {
    assert.match(schema, new RegExp(`create table if not exists public\\.${table}`), table);
    assert.ok(schema.includes(`'${table}'`), table);
    assert.ok(schema.includes(`'${table}'`), `audit/rls list: ${table}`);
  }
  assert.match(schema, /is_owner\(\) or public\.is_manager\(\)/);
  assert.match(schema, /insert into public\.academic_terms[\s\S]*?'term-2-2026-2027', 'الترم الثاني', '2026\/2027'/);
  assert.equal(schema.includes('term-1-2026-2027'), false, 'deleted first term never reseeds');
  assert.match(schema, /student_subscriptions_term_fk[\s\S]*?references public\.academic_terms\(id\) on delete restrict/);
  for (const column of ['term_id', 'source_channel', 'receipt_url', 'photo_url', 'id_photo_url', 'registration_status', 'later_paid_amount', 'import_key']) {
    assert.match(schema, new RegExp(`student_subscriptions add column if not exists ${column}`), column);
  }
  assert.match(schema, /student_withdrawals[\s\S]*?remaining_amount numeric\(12,2\) generated always as \(paid_amount - refunded_amount\)/);
  assert.match(schema, /student_subscriptions_import_key_unique/);
});

test('app never tells anyone the full-reset schema is safe to re-run', () => {
  // The schema file starts with a FULL RESET (asserted above), so any
  // in-app wording calling it safe to re-run — or telling a live project
  // to just run it — could wipe real data. Later changes are incremental
  // migrations; the UI must say so instead.
  const uiFiles = [
    '../src/services/database.ts',
    '../src/services/supabase.ts',
    '../src/components/StudentDispatchView.tsx',
    '../src/components/SupabaseConnectModal.tsx',
    '../src/components/SettingsView.tsx',
    '../README.md',
    '../supabase/README.md',
  ];
  for (const f of uiFiles) {
    const text = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.ok(!text.includes('آمن لإعادة التشغيل'), f);
    assert.ok(!/safe to re-run/i.test(text), f);
    assert.ok(!text.includes('شغّل ملف السكيما الأول'), f);
    assert.ok(!/\b\d{2}_[a-z_]+\.sql/.test(text), f); // removed numbered SQL files
  }
  const settings = readFileSync(new URL('../src/components/SettingsView.tsx', import.meta.url), 'utf8');
  assert.match(settings, /إعادة تشغيله على مشروع شغال بتمسح بياناته/);
  const dispatch = readFileSync(new URL('../src/services/database.ts', import.meta.url), 'utf8');
  assert.match(dispatch, /متشغّلش ملف السكيما الكامل/);
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  assert.match(readme, /migration إضافي/);
  const supaReadme = readFileSync(new URL('../supabase/README.md', import.meta.url), 'utf8');
  assert.match(supaReadme, /never re-run the full schema/);
});

test('audit triggers log updates and deletes only, not inserts', () => {
  assert.match(schema, /create trigger audit_%s after update or delete on public\.%I/);
  assert.doesNotMatch(schema, /create trigger audit_%s after insert/);
});

test('audit_log is readable by the owner only, not other admins', () => {
  const policy = schema.match(/create policy audit_log_select on public\.audit_log[^;]*;/);
  assert.ok(policy, 'audit_log_select policy exists');
  assert.match(policy[0], /for select to authenticated using \(public\.is_owner\(\)\)/);
  assert.ok(!policy[0].includes('is_admin'));
});

test('public verify_student_card does not log invalid or non-valid scans', () => {
  const start = schema.indexOf('create or replace function public.verify_student_card');
  const end = schema.indexOf('create or replace function public.supervisor_verify_student_card');
  assert.ok(start > 0 && end > start);
  const fn = schema.slice(start, end);
  // Unknown/malformed token: returns invalid without writing a scan row.
  const invalidBranch = fn.slice(fn.indexOf('if v_card.id is null then'), fn.indexOf('select * into v_sub'));
  assert.ok(!invalidBranch.includes('insert into public.card_scans'), invalidBranch);
  assert.match(invalidBranch, /'card_status', 'invalid'/);
  assert.match(invalidBranch, /'duplicate_warning', false/);
  // The only scan insert is inside the valid-result branch, behind the
  // same-card 2-minute repeat guard and the per-card advisory lock.
  assert.equal(fn.split('insert into public.card_scans').length - 1, 1);
  const validBranch = fn.slice(fn.indexOf("if v_result = 'valid' then"));
  assert.ok(validBranch.includes('insert into public.card_scans'));
  assert.ok(validBranch.indexOf("interval '2 minutes'") < validBranch.indexOf('insert into public.card_scans'));
  assert.match(validBranch, /pg_advisory_xact_lock\(hashtext\('card_scan:' \|\| v_card\.id\)\)/);
  // Duplicate warning is only computed for a logged valid scan.
  assert.equal(fn.split('v_duplicate :=').length - 1, 1);
  assert.ok(validBranch.includes('v_duplicate :='));
  assert.match(validBranch, /where card_id = v_card\.id and result = 'valid'/);
  // Valid-card response shape and the public grant are unchanged.
  for (const key of ["'found', true", "'valid', v_result = 'valid'", "'student_name'",
    "'photo_url'", "'university'", "'term_name'", "'subscription_status'",
    "'scan_count_today', v_count_today", "'duplicate_warning', v_duplicate"]) {
    assert.ok(fn.includes(key), key);
  }
  assert.match(schema, /grant execute on function public\.verify_student_card\(text\) to anon, authenticated;/);
  // Supervisor RPC keeps logging its (authenticated) scans.
  const supStart = end;
  const supEnd = schema.indexOf('create or replace function public.supervisor_recent_card_scans');
  const sup = schema.slice(supStart, supEnd);
  assert.match(sup, /insert into public\.card_scans \(token_hash, result, supervisor_email, scanned_at\)/);
  assert.match(sup, /public\.can\('supervisor'\)/);
});


test('supervisor username registration: owner-held 6-digit code, 360s, scan log admin-only', () => {
  assert.match(schema, /approval_status text default 'approved' not null/);
  assert.match(schema, /app_users_pending_inactive[\s\S]*?approval_status = ''approved'' or active = false/);
  assert.match(schema, /username text/);
  assert.match(schema, /app_users_username_unique[\s\S]*?lower\(username\)/);
  assert.match(schema, /app_users_username_valid/);
  // Helpers never count a pending/rejected row as active/admin/granted.
  for (const fn of ['is_admin', 'is_active_user', 'can']) {
    const start = schema.indexOf(`create or replace function public.${fn}(`);
    assert.ok(start > 0, fn);
    assert.ok(schema.slice(start, start + 900).includes("approval_status = 'approved'"), fn);
  }
  // Codes live in a locked table: RLS forced, no policy, no grants.
  assert.match(schema, /create table if not exists public\.supervisor_activation_codes/);
  assert.ok(schema.includes("'supervisor_activation_codes','audit_log','registration_settings']"));
  assert.match(schema, /revoke all on public\.supervisor_activation_codes from public, anon, authenticated;/);
  assert.ok(!/create policy[^;]*supervisor_activation_codes/.test(schema));
  assert.ok(!/grant[^;]*on public\.supervisor_activation_codes/.test(schema));
  // Availability is the only anon-callable piece and returns a boolean.
  const available = schema.slice(
    schema.indexOf('create or replace function public.supervisor_username_available'),
    schema.indexOf('create or replace function public.request_user_access')
  );
  assert.match(available, /returns boolean/);
  assert.match(available, /auth\.users/);
  assert.match(schema, /grant execute on function public\.supervisor_username_available\(text, boolean\) to anon, authenticated;/);
  // Plain supervisor names: digit required only when p_require_digit /
  // for main accounts, never for supervisors.
  assert.match(available, /p_require_digit boolean default true/);
  assert.match(available, /coalesce\(p_require_digit, true\) and v_username !~ '\[0-9\]'/);
  // Request derives the username from the synthetic address and only ever
  // creates a pending row plus a 360-second code.
  const request = schema.slice(
    schema.indexOf('create or replace function public.request_user_access'),
    schema.indexOf('create or replace function public.verify_supervisor_activation_code')
  );
  assert.match(request, /security definer/);
  assert.match(request, /supervisor\\.marseilletravel\\.local/);
  assert.match(request, /case when v_type = 'supervisor' then array\['supervisor'\] else '\{\}'::text\[\] end/);
  assert.match(request, /request_user_access\('supervisor'\)/);
  assert.match(request, /v_type <> 'supervisor' and v_username !~ '\[0-9\]'/);
  assert.match(schema, /account_type = ''supervisor'' or username ~ ''\[0-9\]''/);
  assert.match(request, /owner_set_pending_sections/);
  assert.match(request, /owner_set_username/);
  assert.match(request, /interval '360 seconds'/);
  assert.ok(!/approval_status = 'approved', active = true/.test(request));
  // Verify: expiry server-side, 5 attempts invalidate, approval supervisor-only.
  const verify = schema.slice(
    schema.indexOf('create or replace function public.verify_supervisor_activation_code'),
    schema.indexOf('create or replace function public.renew_supervisor_activation_code')
  );
  assert.match(verify, /expires_at <= now\(\)/);
  assert.match(verify, /attempts >= 5/);
  assert.match(verify, /attempts = attempts \+ 1/);
  assert.match(verify, /approval_status = 'approved', active = true/);
  assert.ok(!/sections = array\['supervisor'\]/.test(verify));
  assert.match(verify, /student_dispatch/);
  assert.match(verify, /delete from public\.supervisor_activation_codes/);
  // Renew: own pending account or owner, 30-second cooldown, 360s validity.
  const renew = schema.slice(
    schema.indexOf('create or replace function public.renew_supervisor_activation_code'),
    schema.indexOf('create or replace function public.owner_supervisor_activation_codes')
  );
  assert.match(renew, /not public\.is_owner\(\)/);
  assert.match(renew, /interval '30 seconds'/);
  assert.match(renew, /interval '360 seconds'/);
  // Codes are owner-readable only; rejection is owner-only too.
  const ownerCodes = schema.slice(
    schema.indexOf('create or replace function public.owner_supervisor_activation_codes'),
    schema.indexOf('create or replace function public.reject_supervisor_request')
  );
  assert.match(ownerCodes, /if not public\.is_owner\(\) then/);
  assert.match(ownerCodes, /approval_status = 'pending'/);
  const reject = schema.slice(
    schema.indexOf('create or replace function public.reject_supervisor_request'),
    schema.indexOf('create or replace function public.supervisor_scan_log')
  );
  assert.match(reject, /if not public\.is_owner\(\) then/);
  assert.match(reject, /approval_status = 'rejected', active = false/);
  // Direct-table path: a non-owner admin cannot decide a pending request,
  // and the username cannot be changed through the API.
  assert.match(schema, /old\.approval_status = 'pending'[\s\S]*?not public\.is_owner\(\)/);
  assert.match(schema, /marsille\.activation_verified/);
  assert.match(schema, /new\.username is distinct from old\.username/);
  const log = schema.slice(
    schema.indexOf('create or replace function public.supervisor_scan_log'),
    schema.indexOf('-- Normalize')
  );
  assert.match(log, /if not public\.is_admin\(\) then/);
  assert.match(log, /Africa\/Cairo/);
  assert.match(log, /supervisor_name/);
  assert.match(log, /student_name/);
  assert.match(log, /duplicate_warning/);
  for (const fn of [
    'request_supervisor_access()',
    'request_user_access(text)',
    'owner_set_pending_sections(text, text[])',
    'owner_set_username(text, text)',
    'verify_supervisor_activation_code(text)',
    'renew_supervisor_activation_code(text)',
    'owner_supervisor_activation_codes()',
    'reject_supervisor_request(text)',
    'supervisor_scan_log(date)',
  ]) {
    assert.ok(schema.includes(`grant execute on function public.${fn} to authenticated;`), fn);
    assert.ok(!new RegExp(`grant execute on function public\\.${fn.replace(/[()]/g, '\\$&')}[^;]*\\banon\\b`).test(schema), fn);
  }
  // Auth checklist: sign-ups on, confirm email off, no email template.
  assert.match(schema, /"Allow new users to sign/);
  assert.match(schema, /"Confirm email" OFF/);
  assert.ok(!schema.includes('{{ .Token }}'));
});
