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
