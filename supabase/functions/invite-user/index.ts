// Supabase Edge Function: sends the invitation email for one address.
//
// Why this is not done in the app: creating an account for somebody else needs
// the project's secret key, and a secret key in the browser is a secret key given
// to every visitor. It lives here, on Supabase's own server, and this function
// only runs for a caller the database already treats as an admin.
//
// Deploy once (needs the Supabase CLI, run from the repo root):
//   supabase functions deploy invite-user --project-ref <project-ref>
// The service role key is provided to functions automatically; nothing to set.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function reply(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anonKey || !serviceKey) {
    return reply({ message: 'إعدادات المشروع ناقصة على السيرفر.' }, 500);
  }

  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader) {
    return reply({ message: 'لازم تكون داخل بحساب.' }, 401);
  }

  // Who is asking? Ask the database, as that person.
  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userError } = await caller.auth.getUser();
  if (userError || !userData?.user?.email) {
    return reply({ message: 'الحساب اللي بيدعو مش معروف.' }, 401);
  }

  const { data: isAdmin, error: adminError } = await caller.rpc('is_admin');
  if (adminError || isAdmin !== true) {
    return reply({ message: 'الدعوات بتتعمل من صاحب المنظومة بس.' }, 403);
  }

  let payload: { email?: string; redirectTo?: string } = {};
  try {
    payload = await req.json();
  } catch {
    return reply({ message: 'الطلب ناقص.' }, 400);
  }

  const email = (payload.email || '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return reply({ message: 'اكتب إيميل صحيح.' }, 400);
  }

  const admin = createClient(url, serviceKey);
  const { error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: payload.redirectTo,
  });

  if (inviteError) {
    const text = inviteError.message || '';
    if (/already/i.test(text)) {
      // The account exists already: send a reset link instead, so he can still get in.
      const { error: resetError } = await admin.auth.resetPasswordForEmail(email, {
        redirectTo: payload.redirectTo,
      });
      if (resetError) return reply({ message: resetError.message }, 400);
      return reply({ message: 'الحساب موجود بالفعل، وبعتنا له لينك يحدد كلمة المرور.' });
    }
    return reply({ message: text }, 400);
  }

  return reply({ message: 'تم إرسال الدعوة على الإيميل.' });
});
