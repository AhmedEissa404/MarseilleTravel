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
    'MT000042'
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
    phone: '01000000001',
    payment_date: '2026-12-01',
    id_issued: true,
    serial: 7,
    scan_count_today: 1,
    duplicate_warning: false,
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.cardStatus, 'active');
  assert.equal(valid.subscriptionStatus, 'settled');
  assert.equal(valid.serial, 7);
  assert.equal(valid.phone, '01000000001');
  assert.equal(valid.paymentDate, '2026-12-01');
  assert.equal(valid.idIssued, true);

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
  assert.equal(revoked.idIssued, false);
  assert.equal(revoked.phone, '');

  const invalid = mapCardVerification({ found: false, valid: false, card_status: 'invalid' });
  assert.equal(invalid.found, false);
  assert.equal(invalid.valid, false);
  assert.equal(invalid.cardStatus, 'invalid');

  // A revoked card can never map to valid, whatever the payload claims.
  const lying = mapCardVerification({ found: true, valid: true, card_status: 'revoked' });
  assert.equal(lying.valid, false);
});

test('duplicate scan warning same Cairo day only (Ahmed, 2026-12-27)', () => {
  const now = new Date('2026-12-14T10:00:00Z');
  assert.equal(isDuplicateScan('2026-12-14T09:00:00Z', now), true);
  assert.equal(isDuplicateScan('2026-12-13T22:00:01Z', now), true);
  assert.equal(isDuplicateScan('2026-12-13T21:59:59Z', now), false);
  assert.equal(isDuplicateScan('', now), false);
  assert.equal(isDuplicateScan(null, now), false);
  assert.equal(isDuplicateScan('not-a-date', now), false);
});

test('schema: card tables owner-write/manager-read, verify RPC is the only anon grant', () => {
  const schema = readFileSync(new URL('../supabase_schema.sql', import.meta.url), 'utf8');
  assert.match(schema, /create table if not exists public\.student_cards/);
  assert.match(schema, /create table if not exists public\.card_scans/);
  assert.match(schema, /student_cards_one_active_per_subscription/);
  assert.match(schema, /'student_cards'[\s\S]*?is_owner\(\) or public\.is_manager\(\)/);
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
  for (const leaked of ['phone', 'paid_amount', 'receipt_url', "'amount'", 'payment_date', 'id_issued']) {
    assert.ok(!rpcBody.includes(leaked), leaked);
  }
});


test('supervisor scan input: QR URL, raw token and short code', () => {
  const token = generateCardToken();
  assert.equal(parseScannedCardInput(`https://example.com/verify/${token}`), token);
  assert.equal(parseScannedCardInput(`  ${token}  `), token);
  assert.equal(parseScannedCardInput('mt-42-k7qx'), 'MT-0042-K7QX');
  assert.equal(parseScannedCardInput('mt000042'), 'MT000042');
  assert.equal(parseScannedCardInput('MT 000042'), 'MT000042');
  assert.equal(parseScannedCardInput('MT000042'), 'MT000042');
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
  // Self-registered supervisors stay locked out until the owner approves.
  assert.equal(canAccessSupervisor(row({ sections: ['supervisor'], approval_status: 'pending' })), false);
  assert.equal(canAccessSupervisor(row({ sections: ['supervisor'], approval_status: 'rejected' })), false);
  assert.equal(canAccessSupervisor(row({ role: 'admin', approval_status: 'pending' })), false);
  assert.equal(canAccessSupervisor(row({ sections: ['supervisor'], approval_status: 'approved' })), true);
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
  // Supervisor result carries mobile, latest payment date and ID-issued
  // state from the active card; the column behind the payment date exists.
  assert.match(schema, /last_payment_date date/);
  const supervisorRpc = schema.slice(schema.indexOf('create or replace function public.supervisor_verify_student_card'));
  const supervisorBody = supervisorRpc.slice(0, supervisorRpc.indexOf('$$;'));
  assert.match(supervisorBody, /'phone', v_phone/);
  assert.match(supervisorBody, /'payment_date', v_payment_date/);
  assert.match(supervisorBody, /'id_issued', v_card\.status = 'active'/);
  assert.match(supervisorBody, /max\(coalesce\(s\.last_payment_date, s\.date\)\)/);
  // Ahmed, 2026-12-22: price / paid / remaining on the scan result, and
  // the photo falls back to sibling rows / form registrations.
  assert.match(supervisorBody, /'subscription_price', v_price/);
  assert.match(supervisorBody, /'remaining_amount', v_remaining/);
  assert.match(supervisorBody, /v_remaining := greatest\(v_price - v_paid, 0\)/);
  // The public verify RPC never carries money.
  const publicRpc = schema.slice(schema.indexOf('create or replace function public.verify_student_card'));
  const publicBody = publicRpc.slice(0, publicRpc.indexOf('$$;'));
  // Form photo by mobile/name when no response is linked (seeded rows):
  // both scan surfaces show it, like the print-shop download does.
  assert.match(supervisorBody, /_form_photo_for\(v_sub\)/);
  assert.match(supervisorBody, /_form_photo_by_name\(v_sub\)/);
  assert.match(publicBody, /_form_photo_for\(v_sub\)/);
  assert.match(schema, /count\(distinct f\.photo_url\) = 1/);
  assert.ok(!publicBody.includes('subscription_price'));
  assert.ok(!publicBody.includes('remaining_amount'));
});

test('supervisor scan screen: dedicated result page, exact labels (Ahmed, 2026-12-22)', () => {
  const view = readFileSync(new URL('../src/components/SupervisorView.tsx', import.meta.url), 'utf8');
  // Result replaces the scan screen instead of sitting under the camera.
  assert.match(view, /phase === 'ready' && !result/);
  assert.match(view, /phase === 'ready' && result/);
  assert.ok(view.includes('استعلام آخر'));
  assert.ok(view.includes('الطالب مُسجل'));
  assert.ok(view.includes('غير مسجل'));
  assert.ok(view.includes('سعر الاشتراك'));
  assert.ok(view.includes('حالة السداد'));
  assert.ok(view.includes('عليه باقي'));
  assert.ok(view.includes('فتح الكاميرا'));
  assert.ok(!view.includes('مسحاتك النهارده'));
  assert.ok(!view.includes('امسح اللي بعده'));
  assert.ok(!view.includes('كارنيه ساري'));
  assert.ok(!view.includes('تم إصدار ID'));
  assert.ok(!view.includes('افتح الكاميرا وامسح'));
  // Result page: back only, no logout icon (Ahmed, 2026-12-22); the
  // remaining balance shows its amount inside حالة السداد.
  const resultPage = view.slice(view.indexOf("phase === 'ready' && result"));
  assert.ok(!resultPage.includes('LogOut'));
  assert.ok(resultPage.includes('رجوع'));
  assert.ok(resultPage.includes('عليه باقي ${formatMoney(result.remainingAmount)}'));
});

test('duplicate rows share one active card; checkbox truth is the card', async () => {
  const { activeCardForStudent, isStudentCardIssued, studentIdentityKey } =
    await import('../src/utils/studentCard.ts');
  const rows = [
    { id: 'a', studentName: 'طالب تجريبي', phone: '01000000001', idCardDelivered: false },
    { id: 'b', studentName: 'طالب تجريبي', phone: '', idCardDelivered: false },
    { id: 'c', studentName: 'طالب آخر', phone: '01000000002', idCardDelivered: true },
  ];
  const cards = new Map<string, any>([
    ['b', { id: 'card-1', subscription_id: 'b', token: 'x'.repeat(40), status: 'active' }],
    ['c', { id: 'card-2', subscription_id: 'c', token: 'y'.repeat(40), status: 'revoked' }],
  ]);
  assert.equal(studentIdentityKey(rows[0]), studentIdentityKey(rows[1]));
  assert.equal(activeCardForStudent(rows[0], rows, cards)?.id, 'card-1', 'sibling row holds the card');
  assert.equal(isStudentCardIssued(rows[0], rows, cards, true), true, 'stale flag does not uncheck him');
  assert.equal(isStudentCardIssued(rows[1], rows, cards, true), true);
  assert.equal(isStudentCardIssued(rows[2], rows, cards, true), false, 'revoked card beats a stale flag');
  assert.equal(isStudentCardIssued(rows[2], rows, cards, false), true, 'flag is the fallback only');
});

test('workbook import issues one real card per flagged student, skipping active/withdrawn', async () => {
  const { planImportedCardIssues } = await import('../src/utils/studentCard.ts');
  const rows = [
    { id: 'a', student_name: 'طالب تجريبي', id_card_delivered: true },
    { id: 'b', student_name: 'طالب تجريبي', id_card_delivered: false },
    { id: 'c', student_name: 'طالب عنده كارنيه', id_card_delivered: true },
    { id: 'd', student_name: 'طالب سحب', id_card_delivered: true, registration_status: 'سحب اشتراك' },
    { id: 'e', student_name: 'طالب من غير كارنيه', id_card_delivered: false },
  ];
  const cards = new Map<string, any>([
    ['c', { id: 'card-1', subscription_id: 'c', status: 'active' }],
  ]);
  assert.deepEqual(planImportedCardIssues(rows, cards), [
    { subscriptionId: 'a', siblingIds: ['b'] },
  ]);
});

test('registered follows subscription, not ID issuance (Ahmed, 2026-12-22)', async () => {
  const { mapCardVerification } = await import('../src/utils/studentCard.ts');
  // Card revoked / ID never marked, but subscription exists and not withdrawn.
  const revoked = mapCardVerification({
    found: true, valid: false, card_status: 'revoked',
    subscription_status: 'settled', id_issued: false,
  });
  assert.equal(revoked.registered, true);
  assert.equal(revoked.valid, false);
  const withdrawn = mapCardVerification({
    found: true, valid: true, card_status: 'active',
    subscription_status: 'withdrawn', registered: false,
  });
  assert.equal(withdrawn.registered, false);
  assert.equal(mapCardVerification({ found: false }).registered, false);
  const schema = readFileSync(new URL('../supabase_schema.sql', import.meta.url), 'utf8');
  assert.match(schema, /'registered', v_sub\.id is not null and v_status <> 'withdrawn'/);
  const view = readFileSync(new URL('../src/components/SupervisorView.tsx', import.meta.url), 'utf8');
  assert.match(view, /result\.registered \? \(/);
  assert.ok(view.includes('max-w-sm'), 'result card sized for mobile');
  assert.ok(view.includes('h-28 w-28'), 'smaller photo');
});


test('supervisor today scans: calm repeat notice + collapsible list (Ahmed, 2026-12-27)', () => {
  const view = readFileSync(new URL('../src/components/SupervisorView.tsx', import.meta.url), 'utf8');
  assert.ok(view.includes('اتمسح النهارده الساعة'));
  assert.ok(view.includes('بواسطة'));
  assert.ok(view.includes('مسحات النهارده'));
  assert.match(view, /aria-expanded=\{todayOpen\}/);
  assert.match(view, /getSupervisorRecentScans/);
  // Calm only: the repeat notice is neutral, never red/amber.
  const notice = view.slice(view.indexOf('result.previousScanAt ?'));
  assert.doesNotMatch(notice.slice(0, 500), /danger|amber|red-/);
  assert.match(notice.slice(0, 500), /border-line bg-canvas/);
  const schema = readFileSync(new URL('../supabase_schema.sql', import.meta.url), 'utf8');
  const sup = schema.slice(schema.indexOf('create or replace function public.supervisor_verify_student_card'));
  const supBody = sup.slice(0, sup.indexOf('$$;'));
  assert.match(supBody, /previous_supervisor_name/);
  assert.match(supBody, /Africa\/Cairo/);
  const recent = schema.slice(schema.indexOf('create or replace function public.supervisor_recent_card_scans'));
  const recentBody = recent.slice(0, recent.indexOf('$$;'));
  // Every supervisor's scans today, so a shared QR shows across supervisors;
  // the Cairo-date filter is what empties the list on a new day.
  assert.ok(!recentBody.includes('c.supervisor_email = public.current_email()'));
  assert.match(recentBody, /supervisor_name/);
  assert.match(recentBody, /Africa\/Cairo/);
  // Public verify never learns who scanned before.
  const pub = schema.slice(schema.indexOf('create or replace function public.verify_student_card'));
  assert.ok(!pub.slice(0, pub.indexOf('$$;')).includes('previous_supervisor'));
});

test('scan/verify: الطالب مُسجل plain, no scanned-today notice on public verify (Ahmed, 2026-12-22/27)', async () => {
  const { readFileSync } = await import('node:fs');
  for (const file of ['VerifyCardView.tsx', 'SupervisorScanLogCard.tsx']) {
    const source = readFileSync(new URL(`../src/components/${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /اتمسح قبل كده/, file);
    assert.doesNotMatch(source, /duplicateWarning/, file);
  }
  const verify = readFileSync(new URL('../src/components/VerifyCardView.tsx', import.meta.url), 'utf8');
  assert.ok(verify.includes('الطالب مُسجل'));
  assert.ok(verify.includes('غير مسجل'));
  assert.ok(!verify.includes('كارنيه ساري'));
  assert.ok(!verify.includes('موجود بالفعل'));
  // No green banner/frame around the sentence: plain green text only.
  assert.ok(!verify.includes('bg-emerald-600'));
  assert.match(verify, /result\.registered \? 'text-emerald-700' : 'text-danger-700'/);
  const supervisor = readFileSync(new URL('../src/components/SupervisorView.tsx', import.meta.url), 'utf8');
  const registeredLine = supervisor.slice(supervisor.indexOf('result.registered ? ('));
  assert.doesNotMatch(registeredLine.slice(0, 300), /bg-emerald|ring-emerald|border-emerald/);
  // Public RPC carries registered too, so /verify agrees with the supervisor.
  const schema = readFileSync(new URL('../supabase_schema.sql', import.meta.url), 'utf8');
  const publicRpc = schema.slice(schema.indexOf('create or replace function public.verify_student_card'));
  assert.match(publicRpc.slice(0, publicRpc.indexOf('$$;')), /'registered', v_sub\.id is not null and v_status <> 'withdrawn'/);
  // Cache bumped so phones drop the old bundle.
  const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert.match(sw, /marseille-travel-static-v6/);
});
