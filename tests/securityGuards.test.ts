import test from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml, sanitizeHtmlFragment } from '../src/utils/html';
import { filterBackupSettings, purgeDeviceOperationalData } from '../src/services/deviceData';
import {
  enqueueWrite,
  flushWriteQueue,
  getWriteQueueSnapshot,
  isSecretSupabaseKey,
  setWriteQueueOwner,
  validateSupabaseConfig,
  WRITE_QUEUE_STORAGE_KEY,
} from '../src/services/supabase';
import { buildOfficialPrintHtml } from '../src/utils/printReport';
import { getFullLocalBackup, STORAGE_KEYS, SYSTEM_SECTIONS } from '../src/services/database';

// A tiny localStorage so the write queue can run outside a browser.
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => {
    store.set(k, String(v));
  },
  removeItem: (k: string) => {
    store.delete(k);
  },
  clear: () => store.clear(),
  key: (i: number) => Array.from(store.keys())[i] ?? null,
  get length() {
    return store.size;
  },
} as Storage;

test('print escaping neutralizes markup in names and notes', () => {
  assert.equal(
    escapeHtml('<img src=x onerror="alert(1)"> & \'أحمد\''),
    '&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;أحمد&#39;'
  );
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(42), '42');
});

test('sanitizer keeps formatting and drops scripts, handlers and javascript URLs', () => {
  const clean = sanitizeHtmlFragment(
    '<strong style="color:#000">اسم</strong><script>alert(1)</script>' +
      '<span onclick="alert(2)">نص</span><a href="javascript:alert(3)">رابط</a>' +
      '<img src="x" onerror="alert(4)">'
  );
  assert.match(clean, /<strong/);
  assert.doesNotMatch(clean, /script|onclick|onerror|javascript:/i);
});

test('official print html escapes user data in title, cells and notes', () => {
  const html = buildOfficialPrintHtml({
    title: '<script>alert(1)</script>',
    notes: '<img src=x onerror=alert(2)>',
    tables: [
      {
        columns: [
          { header: 'السائق', render: (r: any) => r.name },
          { header: 'ملاحظة', key: 'note' },
        ],
        rows: [{ name: '<b>أحمد</b><script>alert(3)</script>', note: '"><svg onload=alert(4)>' }],
      },
    ],
  });
  assert.doesNotMatch(html, /<script>alert/);
  assert.doesNotMatch(html, /<img src=x onerror/);
  assert.doesNotMatch(html, /<svg onload/);
  assert.match(html, /&lt;script&gt;/);
});

test('backup settings allowlist keeps prices and drops connection, permissions and queue', () => {
  const filtered = filterBackupSettings({
    marsilia_fuel_price: '21.5',
    marsilia_custom_supabase_url: 'https://evil.example',
    marsilia_custom_supabase_anon_key: 'secret-ish',
    marsilia_access_cache: '{"role":"admin"}',
    marsilia_write_queue: '[]',
    marsilia_google_client_id: 'client',
    marsilia_gdrive_token: 'token',
    marsilia_auth: 'x',
    marsilia_student_dispatch_settings: '{"a":1}',
    'marsilia_student_dispatch_2026-01': '[{"id":"1"}]',
    marsilia_custom_watermark: 'javascript:alert(1)',
    unrelated_key: 'x',
  });
  assert.deepEqual(Object.keys(filtered).sort(), [
    'marsilia_fuel_price',
    'marsilia_student_dispatch_2026-01',
    'marsilia_student_dispatch_settings',
  ]);
});

test('restore-side filtering rejects invalid prices and non-JSON settings', () => {
  const filtered = filterBackupSettings({
    marsilia_fuel_price: 'not-a-number',
    marsilia_oil_can_price: '-5',
    marsilia_fleet: 'not json',
    marsilia_hotel_drivers: '["أحمد"]',
  });
  assert.deepEqual(filtered, { marsilia_hotel_drivers: '["أحمد"]' });
});

test('sign-out purge removes operational data but keeps the connection', () => {
  const backing = new Map<string, string>([
    ['marsilia_operations', '[]'],
    ['marsilia_access_cache', '{}'],
    ['marsilia_write_queue', '[]'],
    ['marsilia_custom_supabase_url', 'https://project.supabase.co'],
    ['marsilia_custom_supabase_anon_key', 'anon'],
    ['other_app_key', 'keep'],
  ]);
  const fake = {
    get length() {
      return backing.size;
    },
    key: (i: number) => Array.from(backing.keys())[i] ?? null,
    removeItem: (k: string) => {
      backing.delete(k);
    },
  };
  const removed = purgeDeviceOperationalData(fake, undefined);
  assert.deepEqual(removed.sort(), [
    'marsilia_access_cache',
    'marsilia_operations',
    'marsilia_write_queue',
  ]);
  assert.equal(backing.get('marsilia_custom_supabase_url'), 'https://project.supabase.co');
  assert.equal(backing.get('other_app_key'), 'keep');
});

function jwtWithRole(role: string): string {
  const encode = (obj: object) =>
    Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${encode({ alg: 'HS256' })}.${encode({ role })}.signature`;
}

test('secret and service-role keys are rejected, anon keys are not', () => {
  assert.equal(isSecretSupabaseKey('sb_secret_abc123'), true);
  assert.equal(isSecretSupabaseKey(jwtWithRole('service_role')), true);
  assert.equal(isSecretSupabaseKey(jwtWithRole('anon')), false);
  assert.equal(isSecretSupabaseKey('sb_publishable_abc123'), false);

  const secret = validateSupabaseConfig(
    'https://project.supabase.co',
    jwtWithRole('service_role')
  );
  assert.equal(secret.ok, false);
  assert.match(secret.message, /سري/);
});

test('custom connection requires https except on localhost', () => {
  const anon = jwtWithRole('anon');
  assert.equal(validateSupabaseConfig('http://project.supabase.co', anon).ok, false);
  assert.equal(validateSupabaseConfig('https://project.supabase.co', anon).ok, true);
  assert.equal(validateSupabaseConfig('http://localhost:54321', anon).ok, true);
  assert.equal(validateSupabaseConfig('not a url', anon).ok, false);
});

test('queued writes are bound to their owner and never replay under another', async () => {
  store.clear();
  setWriteQueueOwner('first@example.com');
  enqueueWrite({
    table: 'operations',
    op: 'update',
    targetId: 'op-owner',
    payload: { id: 'op-owner' },
    error: new Error('offline'),
  });
  const stamped = getWriteQueueSnapshot().entries.find((e) => e.targetId === 'op-owner');
  assert.equal(stamped?.owner, 'first@example.com');

  // A legacy entry with no owner, as written before the binding existed.
  const queue = JSON.parse(store.get(WRITE_QUEUE_STORAGE_KEY) || '[]');
  queue.push({
    id: 'legacy',
    table: 'operations',
    op: 'delete',
    targetId: 'op-legacy',
    createdAt: new Date().toISOString(),
    attempts: 0,
  });
  store.set(WRITE_QUEUE_STORAGE_KEY, JSON.stringify(queue));

  // A different person signs in: both entries are dropped, none executed.
  setWriteQueueOwner('second@example.com');
  const result = await flushWriteQueue();
  assert.equal(result.flushed, 0);
  assert.equal(getWriteQueueSnapshot().entries.length, 0);

  // With no known identity nothing replays either.
  setWriteQueueOwner(null);
  enqueueWrite({
    table: 'operations',
    op: 'update',
    targetId: 'op-anon',
    payload: { id: 'op-anon' },
    error: new Error('offline'),
  });
  const anonResult = await flushWriteQueue();
  assert.equal(anonResult.flushed, 0);
  assert.equal(getWriteQueueSnapshot().entries.length, 1);
  store.clear();
  setWriteQueueOwner(null);
});


test('invoices are gone from backup, sections and storage keys', () => {
  const backup = getFullLocalBackup();
  assert.equal('invoices' in backup.data, false);
  assert.equal('invoices' in backup.counts, false);
  assert.ok(!Object.values(STORAGE_KEYS).includes('marsilia_invoices' as never));
  for (const section of SYSTEM_SECTIONS) {
    assert.notEqual(section.id, 'invoices');
    assert.ok(!section.remoteTables.includes('invoices'));
    assert.ok(!section.storageKeys.includes('marsilia_invoices'));
  }
});
