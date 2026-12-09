-- ============================================================================
-- Marseille Travel — إغلاق قاعدة البيانات (بديل مصحّح لملف 02)
--
-- الملف ده بيعمل اللي كان 02 المفروض يعمله، بس على أساس طريقة الدخول الحقيقية
-- في التطبيق: Supabase Auth + جدول app_users + الأقسام (sections).
--
-- اتصلّح فيه حاجات كانت هتقفل التطبيق على حساب الموظف:
--   1. الجداول اللي بتفتح من أقسام (المحفظة، الفنادق، حجز الرحلات، سيارات
--      الخارج، الإعدادات) كانت في 02 مكتوبة «للمدير بس»، يعني الموظف اللي
--      عنده القسم ده كان هيفتح الشاشة ويلاقيها فاضية أو مايقدرش يحفظ.
--   2. الشاشة الرئيسية والتقارير بيقروا من كل الجداول عشان يجمعوا الأرقام،
--      فلو القراءة اتقفلت بالأقسام كانت الأرقام هتطلع صفر.
--   3. جداول ناقصة من 02: hotel_fuel_records و student_subscriptions
--      و audit_log و app_users.
--   4. مفتاح anon (اللي بيتحمّل مع الصفحة) كان لسه واصل للجداول. الملف ده
--      بيسحبه خالص، فلو حصل أي غلط في سياسة، برضه محدش من بره هيشوف حاجة.
--
-- القاعدة اللي ماشي عليها:
--   • أي حد مسجل دخول يقرأ (عشان الرئيسية والتقارير والأسماء في كل الشاشات).
--   • الحفظ والتعديل والحذف: كل جدول لقسمه بس.
--   • الفواتير والإعدادات وسجل التعديلات وكشف الطلاب: للمالك/المدير بس.
--   • مفتاح anon: مالوش أي وصول لأي جدول.
--
-- يتشغّل بعد 01_access_control_additive.sql (اللي بيعمل app_users والدوال).
-- لو حصلت مشكلة: شغّل supabase/99_access_control_rollback.sql وترجع زي ما كانت.
--
-- الصق الملف كله في Supabase → SQL Editor → New query → Run.
-- ============================================================================

begin;

-- 0) تأكد إن الجزء الأول اتعمل -------------------------------------------------
do $$
begin
  if to_regclass('public.app_users') is null
     or to_regprocedure('public.can(text)') is null
     or to_regprocedure('public.is_admin()') is null then
    raise exception 'شغّل ملف 01_access_control_additive.sql الأول، وبعدها شغّل الملف ده';
  end if;
end $$;

-- 1) مفتاح anon (اللي بيتبعت مع الصفحة لأي زائر) مبقاش له أي وصول ------------
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all functions in schema public from anon;
grant execute on all functions in schema public to authenticated;

-- 2) المسجل دخول: حقوق الجداول، والسياسات هي اللي تحدد الصفوف -----------------
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables    in schema public to authenticated;
grant usage, select                  on all sequences in schema public to authenticated;

-- 3) تشغيل الحماية على كل جدول في public -------------------------------------
do $$
declare
  t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public'
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- 4) شيل سياسات «Allow all» القديمة -------------------------------------------
do $$
declare
  p record;
begin
  for p in select tablename, policyname
             from pg_policies
            where schemaname = 'public'
              and lower(policyname) like '%allow all%'
  loop
    execute format('drop policy if exists %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- 5) القراءة: أي حد مسجل دخول ------------------------------------------------
-- الرئيسية والتقارير بيجمعوا من الجداول دي، وكل الشاشات بتطبع أسماء العربيات
-- والسواقين والجامعات. القراءة مفتوحة للمسجلين، والكتابة لأصحاب القسم بس.
do $$
declare
  t text;
begin
  foreach t in array array[
    'universities',
    'drivers',
    'vehicles',
    'operations',
    'driver_expenses',
    'driver_payments',
    'maintenance',
    'fuel_station_payments',
    'fuel_station_oil_entries',
    'fuel_station_settings',
    'wallet_transactions',
    'hotel_work',
    'hotel_fuel',
    'hotel_fuel_records',
    'hotel_vehicle_expenses',
    'hotel_driver_advances',
    'trip_bookings',
    'trip_external_fleet',
    'external_weekly_settlements',
    'weekly_settlements',
    'sync_logs'
  ]
  loop
    if to_regclass(format('public.%I', t)) is null then
      continue;
    end if;
    execute format('drop policy if exists %I on public.%I', t || ' read', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (true)',
      t || ' read', t
    );
  end loop;
end $$;

-- 6) الكتابة: كل جدول لقسمه ---------------------------------------------------
-- أسماء الأقسام هي نفسها اللي في التطبيق (accessControl.ts).
-- driver_payments بيتكتب من شاشة مصاريف السائقين ومن اعتماد الحسابات الأسبوعية،
-- فالاتنين مسموح لهم.
do $$
declare
  m record;
begin
  for m in
    select * from (values
      ('universities',                'public.can(''universities'')'),
      ('operations',                  'public.can(''universities'')'),
      ('driver_expenses',             'public.can(''driver_expenses'')'),
      ('driver_payments',             'public.can(''driver_expenses'') or public.can(''weekly_settlements'')'),
      ('maintenance',                 'public.can(''maintenance'')'),
      ('fuel_station_payments',       'public.can(''fuel_station'')'),
      ('fuel_station_oil_entries',    'public.can(''fuel_station'')'),
      ('fuel_station_settings',       'public.can(''fuel_station'')'),
      ('drivers',                     'public.can(''drivers'')'),
      ('vehicles',                    'public.can(''drivers'')'),
      ('wallet_transactions',         'public.can(''wallet'')'),
      ('hotel_work',                  'public.can(''hotels'')'),
      ('hotel_fuel',                  'public.can(''hotels'')'),
      ('hotel_fuel_records',          'public.can(''hotels'')'),
      ('hotel_vehicle_expenses',      'public.can(''hotels'')'),
      ('hotel_driver_advances',       'public.can(''hotels'')'),
      ('trip_bookings',               'public.can(''trip_booking'')'),
      ('trip_external_fleet',         'public.can(''trip_booking'')'),
      ('external_weekly_settlements', 'public.can(''external_weekly'')'),
      ('sync_logs',                   'public.can(''settings'')')
    ) as v(tbl, expr)
  loop
    if to_regclass(format('public.%I', m.tbl)) is null then
      continue;
    end if;

    execute format('drop policy if exists %I on public.%I', m.tbl || ' insert', m.tbl);
    execute format('drop policy if exists %I on public.%I', m.tbl || ' update', m.tbl);
    execute format('drop policy if exists %I on public.%I', m.tbl || ' delete', m.tbl);

    execute format(
      'create policy %I on public.%I for insert to authenticated with check (%s)',
      m.tbl || ' insert', m.tbl, m.expr
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (%s) with check (%s)',
      m.tbl || ' update', m.tbl, m.expr, m.expr
    );
    execute format(
      'create policy %I on public.%I for delete to authenticated using (%s)',
      m.tbl || ' delete', m.tbl, m.expr
    );
  end loop;
end $$;

-- 7) الحسابات الأسبوعية: الكل يقرأ، والاعتماد للمدير بس ----------------------
-- الاعتماد بيمشي من دالة settle_driver_week وهي أصلاً بتتأكد إن اللي بيعتمد مدير.
do $$
begin
  if to_regclass('public.weekly_settlements') is not null then
    execute 'drop policy if exists "weekly_settlements insert" on public.weekly_settlements';
    execute 'drop policy if exists "weekly_settlements update" on public.weekly_settlements';
    execute 'drop policy if exists "weekly_settlements delete" on public.weekly_settlements';
    execute 'drop policy if exists "weekly_settlements admin write" on public.weekly_settlements';
    execute 'create policy "weekly_settlements admin write" on public.weekly_settlements for all to authenticated using (public.is_admin()) with check (public.is_admin())';
  end if;
end $$;

-- 8) للمدير بس ---------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['invoices', 'app_settings']
  loop
    if to_regclass(format('public.%I', t)) is null then
      continue;
    end if;
    execute format('drop policy if exists %I on public.%I', t || ' admin only', t);
    execute format('drop policy if exists %I on public.%I', t || ' read', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())',
      t || ' admin only', t
    );
  end loop;
end $$;

-- 9) سجل التعديلات: قراءة للمدير، ومفيش كتابة من التطبيق ---------------------
-- السجل بيتكتب من trigger في قاعدة البيانات، فمش محتاج سياسة كتابة.
do $$
begin
  if to_regclass('public.audit_log') is not null then
    execute 'alter table public.audit_log enable row level security';
    execute 'drop policy if exists "audit_log read" on public.audit_log';
    execute 'drop policy if exists "audit_log admin read" on public.audit_log';
    execute 'create policy "audit_log admin read" on public.audit_log for select to authenticated using (public.is_admin())';
    execute 'revoke all on public.audit_log from anon';
  end if;
end $$;

-- 10) كشف الطلاب: للمالك بس --------------------------------------------------
do $$
begin
  if to_regclass('public.student_subscriptions') is not null then
    execute 'alter table public.student_subscriptions enable row level security';
    execute 'drop policy if exists "student_subscriptions admin only" on public.student_subscriptions';
    execute 'drop policy if exists "student_subscriptions signed in" on public.student_subscriptions';
    execute 'drop policy if exists "student_subscriptions owner only" on public.student_subscriptions';
    execute $p$create policy "student_subscriptions owner only" on public.student_subscriptions for all to authenticated
      using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'marseilliatravel.a@gmail.com')
      with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'marseilliatravel.a@gmail.com')$p$;
  end if;
end $$;

-- 11) شبكة أمان: أي جدول لسه من غير أي سياسة يبقى للمدير بس -------------------
-- عشان مايفضلش ولا جدول مفتوح بالغلط.
do $$
declare
  t text;
begin
  for t in
    select c.relname
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind = 'r'
       and not exists (
         select 1 from pg_policies p
          where p.schemaname = 'public' and p.tablename = c.relname
       )
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())',
      t || ' admin only', t
    );
  end loop;
end $$;

commit;

-- ============================================================================
-- 12) الفحص بعد التشغيل — لازم النتيجة تطلع زي ما هو مكتوب تحت
-- ============================================================================

-- (أ) كل جدول لازم يكون عليه سياسة واحدة على الأقل. لازم ترجع صفر صفوف.
select t.tablename as "جداول من غير سياسة"
  from pg_tables t
 where t.schemaname = 'public'
   and not exists (
     select 1 from pg_policies p
      where p.schemaname = 'public' and p.tablename = t.tablename
   );

-- (ب) مفيش سياسة مفتوحة للزوار. لازم ترجع صفر صفوف.
select tablename, policyname
  from pg_policies
 where schemaname = 'public'
   and coalesce(qual, '') = 'true'
   and (roles::text like '%anon%' or roles::text like '%public%');

-- (ج) قايمة السياسات، للمراجعة.
select tablename, policyname, cmd, roles::text
  from pg_policies
 where schemaname = 'public'
 order by tablename, policyname;
