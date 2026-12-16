// Supabase Edge Function: sends the invitation email for one address.
//
// Why this is not done in the app: creating an account for somebody else
// needs the project's secret key, and a secret key in the browser is a
// secret key given to every visitor. It lives here, on Supabase's own
// server, and this function only runs for a caller the database already
// treats as an admin (verified JWT + is_admin() + an active admin row in
// app_users, checked before the service-role client is created).
//
// Required configuration (see supabase/README.md):
//   ALLOWED_ORIGINS        comma-separated site origins, e.g.
//                          https://example.com,http://localhost:3000
//   ALLOWED_REDIRECT_URLS  comma-separated redirect targets; each must be
//                          https (http only for localhost). Defaults to
//                          ALLOWED_ORIGINS when unset.
// SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY are provided
// to functions automatically. Without ALLOWED_ORIGINS the function fails
// closed: no origin is allowed, so no browser call can use it.
//
// Deploy (Supabase CLI, from the repo root):
//   supabase functions deploy invite-user --project-ref <project-ref>

// Pinned exactly (matches package-lock.json); never a floating @2 range.
import { createClient } from 'jsr:@supabase/supabase-js@2.120.0';

const MAX_BODY_BYTES = 8192;
const KNOWN_SECTIONS = new Set([
  'universities', 'trip_booking', 'external_weekly', 'driver_expenses',
  'weekly_settlements', 'wallet', 'fuel_station', 'drivers', 'maintenance',
  'hotels', 'reports', 'settings', 'supervisor',
]);

function envList(name: string): string[] {
  return (Deno.env.get(name) || '')
    .split(',')
    .map((value) => value.trim().replace(/\/$/, ''))
    .filter(Boolean);
}

function isLocalhost(url: URL): boolean {
  return url.hostname === 'localhost' || url.hostname === '127.0.0.1';
}

/** A configured origin/redirect must be https, except local development. */
function isSafeUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || (url.protocol === 'http:' && isLocalhost(url));
  } catch {
    return false;
  }
}

function corsHeaders(origin: string | null, allowedOrigins: string[]): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
  // Echo only an allowlisted origin; never a wildcard.
  if (origin && allowedOrigins.includes(origin.replace(/\/$/, ''))) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

// Best-effort in-function rate limit. Edge instances are ephemeral and may
// run in parallel, so this only blunts bursts from one caller; it is not a
// substitute for Supabase Auth's own email rate limits.
const attempts = new Map<string, number[]>();
function rateLimited(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (attempts.get(key) || []).filter((at) => now - at < windowMs);
  if (recent.length >= limit) {
    attempts.set(key, recent);
    return true;
  }
  recent.push(now);
  attempts.set(key, recent);
  if (attempts.size > 1000) attempts.clear();
  return false;
}

Deno.serve(async (req: Request) => {
  const allowedOrigins = envList('ALLOWED_ORIGINS').filter(isSafeUrl);
  const origin = req.headers.get('Origin');
  const cors = corsHeaders(origin, allowedOrigins);
  const reply = (body: Record<string, unknown>, status = 200): Response =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });

  if (req.method === 'OPTIONS') {
    if (!origin || !cors['Access-Control-Allow-Origin']) {
      return reply({ message: 'الطلب مش مسموح من المكان ده.' }, 403);
    }
    return new Response('ok', { headers: cors });
  }
  if (req.method !== 'POST') {
    return reply({ message: 'الطلب مش مسموح بالطريقة دي.' }, 405);
  }
  if (origin && !cors['Access-Control-Allow-Origin']) {
    return reply({ message: 'الطلب مش مسموح من المكان ده.' }, 403);
  }

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anonKey || !serviceKey || allowedOrigins.length === 0) {
    console.error('[invite-user] missing server configuration');
    return reply({ message: 'الدعوات مش مفعّلة على السيرفر دلوقتي. كلّم صاحب المنظومة.' }, 500);
  }

  const authHeader = req.headers.get('Authorization') || '';
  if (!/^Bearer\s+\S+$/.test(authHeader)) {
    return reply({ message: 'لازم تكون داخل بحساب.' }, 401);
  }

  // Who is asking? Verify the JWT with Supabase Auth, as that person.
  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await caller.auth.getUser();
  const callerEmail = userData?.user?.email?.trim().toLowerCase();
  if (userError || !callerEmail) {
    return reply({ message: 'الحساب اللي بيدعو مش معروف.' }, 401);
  }

  // Admin check in the database before any service-role use: is_admin()
  // (owner or active admin row) must say yes.
  const { data: isAdmin, error: adminError } = await caller.rpc('is_admin');
  if (adminError || isAdmin !== true) {
    return reply({ message: 'الدعوات بتتعمل من صاحب المنظومة بس.' }, 403);
  }

  const declaredLength = Number(req.headers.get('Content-Length') || '0');
  if (declaredLength > MAX_BODY_BYTES) {
    return reply({ message: 'الطلب كبير أوي.' }, 413);
  }
  let payload: Record<string, unknown>;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY_BYTES) return reply({ message: 'الطلب كبير أوي.' }, 413);
    payload = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return reply({ message: 'الطلب ناقص.' }, 400);
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return reply({ message: 'الطلب ناقص.' }, 400);
  }

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return reply({ message: 'اكتب إيميل صحيح.' }, 400);
  }
  // Role/sections are validated when present even though the app saves the
  // app_users row itself: an invite must never smuggle an admin grant or an
  // owner-only section through this endpoint.
  if (payload.role !== undefined && payload.role !== 'staff') {
    return reply({ message: 'الدعوة دي مش مسموحة بالدور ده.' }, 400);
  }
  if (payload.sections !== undefined) {
    const sections = payload.sections;
    if (
      !Array.isArray(sections) ||
      sections.length > KNOWN_SECTIONS.size ||
      sections.some((s) => typeof s !== 'string' || !KNOWN_SECTIONS.has(s))
    ) {
      return reply({ message: 'الشاشات المطلوبة مش صحيحة.' }, 400);
    }
  }

  const allowedRedirects = (envList('ALLOWED_REDIRECT_URLS').length
    ? envList('ALLOWED_REDIRECT_URLS')
    : allowedOrigins
  ).filter(isSafeUrl);
  let redirectTo = allowedRedirects[0];
  if (payload.redirectTo !== undefined) {
    if (typeof payload.redirectTo !== 'string' || !isSafeUrl(payload.redirectTo)) {
      return reply({ message: 'لينك الرجوع مش مسموح.' }, 400);
    }
    const wanted = payload.redirectTo.replace(/\/$/, '');
    // Exact allowlist match, or a path under an allowlisted origin.
    const match = allowedRedirects.find(
      (allowed) => wanted === allowed || wanted.startsWith(`${allowed}/`)
    );
    if (!match) return reply({ message: 'لينك الرجوع مش مسموح.' }, 400);
    redirectTo = payload.redirectTo;
  }
  if (!redirectTo) {
    console.error('[invite-user] no allowed redirect configured');
    return reply({ message: 'الدعوات مش مفعّلة على السيرفر دلوقتي. كلّم صاحب المنظومة.' }, 500);
  }

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (
    rateLimited(`caller:${callerEmail}`, 10, 10 * 60 * 1000) ||
    rateLimited(`ip:${ip}`, 20, 10 * 60 * 1000) ||
    rateLimited(`email:${email}`, 3, 60 * 60 * 1000)
  ) {
    return reply({ message: 'دعوات كتير في وقت قصير. استنى شوية وحاول تاني.' }, 429);
  }

  // Only now, after JWT + admin + input checks, use the service role.
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Belt and braces: the caller's own app_users row, read with the service
  // client, must be an active admin — unless is_admin() already vouched for
  // the hardcoded owner, whose row is seeded by the schema.
  const { data: callerRow } = await admin
    .from('app_users')
    .select('role, active')
    .eq('email', callerEmail)
    .maybeSingle();
  if (callerRow && (callerRow.role !== 'admin' || callerRow.active !== true)) {
    return reply({ message: 'الدعوات بتتعمل من صاحب المنظومة بس.' }, 403);
  }

  const { error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo });
  if (!inviteError) {
    return reply({ message: 'تم إرسال الدعوة على الإيميل.' });
  }

  // Existing account: send a password-setup link instead. The response is
  // deliberately identical either way, so this endpoint never reveals
  // whether an address already has an account, and provider error text
  // never reaches the browser.
  console.error('[invite-user] invite failed, trying reset link:', inviteError.name || 'error');
  const { error: resetError } = await admin.auth.resetPasswordForEmail(email, { redirectTo });
  if (resetError) {
    console.error('[invite-user] reset link failed:', resetError.name || 'error');
    return reply({ message: 'مش قادرين نبعت الدعوة دلوقتي. حاول تاني بعد شوية.' }, 502);
  }
  return reply({ message: 'تم إرسال الدعوة على الإيميل.' });
});
