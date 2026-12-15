import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  cardShortCode,
  cardTokenFromPath,
  cardVerificationUrl,
  generateCardToken,
  isDuplicateScan,
  isValidCardToken,
  isSupervisorPath,
  isVerifyPath,
  mapCardVerification,
  parseScannedCardInput,
} from '../src/utils/studentCard.ts';

test('card tokens are unguessable, URL-safe and unique', () => {
  const tokens = new Set(Array.from({ length: 200 }, () => generateCardToken()));
  assert.equal(tokens.size, 200);
  for (const token of tokens) {
    assert.ok(isValidCardToken(token), token);
    assert.ok(token.length >= 40, token);
    assert.ok(!/[+/=]/.test(token), token);
  }
  assert.equal(isValidCardToken('short'), false);
  assert.equal(isValidCardToken('has spaces in it has spaces in it xx'), false);
  assert.equal(isValidCardToken(''), false);
});

test('verification URL and path round-trip the token', () => {
  const token = generateCardToken();
  const url = cardVerificationUrl('https://example.com/', token);
  assert.equal(url, `https://example.com/verify/${token}`);
  assert.equal(cardTokenFromPath(`/verify/${token}`), token);
  assert.equal(cardTokenFromPath(`/verify/${token}/`), token);
  assert.equal(cardTokenFromPath('/verify/not-a-token'), '');
  assert.equal(cardTokenFromPath('/'), '');
  assert.equal(isVerifyPath('/verify/abc'), true);
  assert.equal(isVerifyPath('/verify'), true);
  assert.equal(isVerifyPath('/verified'), false);
});

test('short code carries the serial and token tail', () => {
  assert.equal(
    cardShortCode({ token: 'k7qxAbcdefghijklmnopqrstuvwxyz0123456789_-AB', serial: 42 }),
    'MT-0042-K7QX'
  );
});

test('verify result mapping: valid, revoked and invalid', () => {
  const valid = mapCardVerification({
    found: true,
    valid: true,
    card_status: 'active',
    student_name: 'طالب تجريبي',
    photo_url: 'https://example.com/p.jpg',
    university: 'الدلتا',
    subscription_type: 'جامعي',
    term_name: 'الترم الأول',
    term_year: '2026/2027',
    term_active: true,
    subscription_status: 'settled',
    serial: 7,
    scan_count_today: 1,
    duplicate_warning: false,
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.cardStatus, 'active');
  assert.equal(valid.subscriptionStatus, 'settled');
  assert.equal(valid.serial, 7);

  const revoked = mapCardVerification({
    found: true,
    valid: false,
    card_status: 'revoked',
    student_name: 'طالب تجريبي',
    subscription_status: 'remaining',
    scan_count_today: 3,
    duplicate_warning: true,
  });
  assert.equal(revoked.valid, false);
  assert.equal(revoked.cardStatus, 'revoked');
  assert.equal(revoked.duplicateWarning, true);
  assert.equal(revoked.scanCountToday, 3);

  const invalid = mapCardVerification({ found: false, valid: false, card_status: 'invalid' });
  assert.equal(invalid.found, false);
  assert.equal(invalid.valid, false);
  assert.equal(invalid.cardStatus, 'invalid');

  // A revoked card can never map to valid, whatever the payload claims.
  const lying = mapCardVerification({ found: true, valid: true, card_status: 'revoked' });
  assert.equal(lying.valid, false);
});

test('duplicate scan warning inside 12 hours only', () => {
  const now = new Date('2026-12-14T10:00:00Z');
  assert.equal(isDuplicateScan('2026-12-14T09:00:00Z', now), true);
  assert.equal(isDuplicateScan('2026-12-13T22:00:01Z', now), true);
  assert.equal(isDuplicateScan('2026-12-13T21:59:59Z', now), false);
  assert.equal(isDuplicateScan('', now), false);
  assert.equal(isDuplicateScan(null, now), false);
  assert.equal(isDuplicateScan('not-a-date', now), false);
});

test('schema: card tables owner-only, verify RPC is the only anon grant', () => {
  const schema = readFileSync(new URL('../supabase_schema.sql', import.meta.url), 'utf8');
  assert.match(schema, /create table if not exists public\.student_cards/);
  assert.match(schema, /create table if not exists public\.card_scans/);
  assert.match(schema, /student_cards_one_active_per_subscription/);
  assert.match(schema, /create policy student_cards_owner on public\.student_cards[\s\S]*?public\.is_owner\(\)/);
  assert.match(schema, /create policy card_scans_owner_select on public\.card_scans[\s\S]*?public\.is_owner\(\)/);
  assert.match(schema, /grant execute on function public\.verify_student_card\(text\) to anon, authenticated;/);
  assert.ok(!/grant execute on function public\.issue_student_card[^;]*\banon\b/.test(schema));
  assert.ok(!/grant execute on function public\.revoke_student_card[^;]*\banon\b/.test(schema));
  assert.ok(!/grant[^;]*on public\.student_cards[^;]*\bto anon\b/.test(schema));
  assert.ok(!/grant[^;]*on public\.card_scans[^;]*\bto anon\b/.test(schema));
  // The public RPC never returns phone, amounts or receipt fields.
  const rpc = schema.slice(schema.indexOf('create or replace function public.verify_student_card'));
  const returned = rpc.slice(rpc.indexOf("'found', true"));
  const rpcBody = returned.slice(0, returned.indexOf('$$;'));
  for (const leaked of ['phone', 'paid_amount', 'receipt_url', "'amount'"]) {
    assert.ok(!rpcBody.includes(leaked), leaked);
  }
});


test('supervisor scan input: QR URL, raw token and short code', () => {
  const token = generateCardToken();
  assert.equal(parseScannedCardInput(`https://example.com/verify/${token}`), token);
  assert.equal(parseScannedCardInput(`  ${token}  `), token);
  assert.equal(parseScannedCardInput('mt-42-k7qx'), 'MT-0042-K7QX');
  assert.equal(parseScannedCardInput('MT-0042-K7QX'), 'MT-0042-K7QX');
  assert.equal(parseScannedCardInput('hello'), '');
  assert.equal(parseScannedCardInput(''), '');
  assert.equal(isSupervisorPath('/supervisor'), true);
  assert.equal(isSupervisorPath('/supervisor/'), true);
  assert.equal(isSupervisorPath('/supervisors'), false);
});

test('supervisor permission: owner/admin/granted staff only', async () => {
  const { canAccessSupervisor, OWNER_EMAIL } = await import('../src/services/accessControl.ts');
  const row = (over: any) => ({
    email: 'staff@example.com', role: 'staff', sections: [], active: true,
    user_id: null, display_name: null, note: null, ...over,
  });
  assert.equal(canAccessSupervisor(row({ email: OWNER_EMAIL })), true);
  assert.equal(canAccessSupervisor(row({ role: 'admin' })), true);
  assert.equal(canAccessSupervisor(row({ sections: ['supervisor'] })), true);
  assert.equal(canAccessSupervisor(row({ sections: ['drivers'] })), false);
  assert.equal(canAccessSupervisor(row({ sections: ['supervisor'], active: false })), false);
  assert.equal(canAccessSupervisor(null), false);
});

test('schema: supervisor RPC authenticated only, scans carry supervisor email', () => {
  const schema = readFileSync(new URL('../supabase_schema.sql', import.meta.url), 'utf8');
  assert.match(schema, /supervisor_email text default '' not null/);
  assert.match(schema, /create or replace function public\.supervisor_verify_student_card\(p_input text\)/);
  assert.match(schema, /public\.can\('supervisor'\)/);
  assert.match(schema, /grant execute on function public\.supervisor_verify_student_card\(text\) to authenticated;/);
  assert.ok(!/grant execute on function public\.supervisor_verify_student_card[^;]*\banon\b/.test(schema));
  assert.ok(!/grant execute on function public\.supervisor_recent_card_scans[^;]*\banon\b/.test(schema));
  assert.match(schema, /''supervisor''\]/);
});
