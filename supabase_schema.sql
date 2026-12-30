-- ============================================================================
-- مارسيليا ترافيل — ملف السكيما النهائي الوحيد / Marseille Travel final schema
-- ============================================================================
-- ده الملف الوحيد اللي يتشغّل في Supabase SQL Editor كـ query جديد، مرة
-- واحدة في الآخر عند الإعداد.
--
-- ⚠️ تحذير مهم: الملف ده بيعمل RESET كامل الأول. بيلغي أثر كل الـ queries
-- اللي اتعملها run قبل كده في سكيما public (جداول، views، دوال، triggers،
-- policies، sequences، types) وبيمسح كل الداتا اللي فيها، وبعدين بيبني
-- السكيما النهائية الآمنة من الصفر، عشان ميحصلش أي تعارض مع القديم.
-- لو شغّلته تاني بعد ما دخلت داتا حقيقية، الداتا دي هتتمسح. شغّله مرة
-- واحدة بس عند الإعداد، وماتشغّلوش تاني إلا لو قصدك تصفّر كل حاجة.
--
-- This is the ONLY schema file to run, once at setup, as a new query in the
-- Supabase SQL Editor. It first performs a FULL RESET: every object previous
-- queries created in the public schema (tables, views, materialized views,
-- foreign tables, sequences, functions/procedures/aggregates, types/domains,
-- triggers, policies, event triggers calling public functions, publication
-- membership, default privileges) is dropped, and ALL data in public is
-- wiped. It then rebuilds the final secure schema from scratch, so nothing
-- from older/conflicting SQL (open "Allow all" policies, the rollback file,
-- any order) can conflict or survive. Extension-owned objects are skipped.
-- Re-running it wipes data entered since the first run — run once at setup.
--
-- What it does / بيعمل ايه:
--   * RESET (above), then creates every table+column the app code uses.
--   * Section-scoped RLS on every table. anon gets nothing on operational
--     or financial tables. A signed-in employee reads/writes only their
--     granted sections; admins read/write everything except the owner-only
--     student ledger. Audit log: admin read, trigger-written, immutable,
--     with sensitive/long values redacted before storage.
--   * University subscriptions (اشتراكات الجامعة): academic_terms (seeded
--     الترم الثاني 2026/2027; the first term was deleted with all its data
--     on 2026-12-31), student_subscriptions (payment is post only: no
--     receiver, no source), student_withdrawals, university_expenses with
--     user-added university_expense_items (يومي/أسبوعي), external_debts,
--     form_registrations and post_cheque_withdrawals (حساب البريد).
--     All owner-only under RLS, like the ledger.
--   * settle_driver_week(): admin-only, amounts recalculated server-side.
--   * No Supabase Storage buckets are created: the app stores receipt
--     images as data-URLs in text columns and never uses Storage. The
--     reset drops old storage policies and forces any existing bucket
--     private where the SQL-Editor role allows; deleting leftover buckets
--     and their objects is a manual dashboard step (SQL cannot safely do
--     it), listed in the checklist below.
--   * Auth accounts (auth.users) are NOT touched and survive the reset.
--
-- Bootstrap / أول مدير: the owner row marseilletravel.a@gmail.com is
-- seeded below and that email is also hardcoded in is_admin(), so the owner
-- can never be locked out by a table mistake. If the owner email ever
-- changes, edit it in is_owner()/is_admin() and the seed insert, then
-- re-run this file from the SQL Editor (remember: re-running wipes data).
-- That path cannot be abused through the API: app_users writes are
-- admin-only under RLS, and only someone with dashboard/SQL-Editor access
-- can run this file.
--
-- Manual dashboard checklist (SQL cannot do these) / خطوات يدوية في اللوحة:
--   [ ] Authentication -> Providers -> Email: "Allow new users to sign
--       up" ON and "Confirm email" OFF. Supervisors register from
--       /supervisor with a USERNAME (plain name, no digit required) mapped to a
--       synthetic internal address; no email is sent to them and no
--       SMTP/email template is needed. The account stays pending with
--       NO access until the supervisor enters the 6-digit activation
--       code shown only to the owner in Settings (valid 360 seconds,
--       renewable; approval_status='pending' in app_users).
--   [ ] Authentication -> URL Configuration: Site URL = the real site,
--       Redirect URLs = only the real site origin(s), nothing else.
--   [ ] Authentication -> Policies: minimum password length >= 10,
--       leaked-password protection ON if available; enable MFA for admins.
--   [ ] Storage: delete any leftover buckets/objects (app needs none);
--       the reset already dropped their policies and forced buckets
--       private where permitted, but bucket/object deletion is manual.
--   [ ] Edge Functions: set ALLOWED_ORIGINS / ALLOWED_REDIRECT_URLS
--       secrets and redeploy invite-user (see supabase/README.md).
--   [ ] After running: sign in as owner, open Settings -> accounts, add
--       each employee email with only the sections they need.
-- ============================================================================

begin;
set local lock_timeout = '10s';
-- gen_random_uuid() is core PostgreSQL 13+; no extension needed.

-- 0) FULL RESET: cancel every previously-run query's effect in public -------
-- Drops every non-extension object previous SQL may have created in the
-- public schema, so the rebuild below starts from a known-empty state and
-- nothing old can conflict. Extension-owned objects (pg_depend deptype='e',
-- e.g. pgcrypto/uuid-ossp installed into public) are never dropped.
-- auth/storage/extensions schemas themselves are not dropped; auth users
-- survive. Storage policies from old queries are dropped and existing
-- buckets forced private on a best-effort basis (manual bucket deletion
-- remains a dashboard step).
do $reset$
declare
  r record;
  v_public oid := 'public'::regnamespace::oid;
begin
  -- 0a. Event triggers that call a public-schema function (old queries).
  --     Internal triggers (e.g. PostgREST DDL watch) do not call public
  --     functions and are left alone.
  for r in
    select e.evtname
      from pg_event_trigger e
      join pg_proc p on p.oid = e.evtfoid
     where p.pronamespace = v_public
       and not exists (select 1 from pg_depend d
                        where d.classid = 'pg_event_trigger'::regclass
                          and d.objid = e.oid and d.deptype = 'e')
  loop
    execute format('drop event trigger if exists %I cascade', r.evtname);
  end loop;

  -- 0b. Publications: empty supabase_realtime of public tables (the four
  --     needed tables are re-added below); drop any other publication that
  --     publishes all tables or any public table, so old realtime exposure
  --     cannot silently re-attach to the rebuilt tables.
  for r in
    select pub.pubname, pub.puballtables, pub.oid as puboid
      from pg_publication pub
     where not exists (select 1 from pg_depend d
                        where d.classid = 'pg_publication'::regclass
                          and d.objid = pub.oid and d.deptype = 'e')
  loop
    if r.pubname = 'supabase_realtime' then
      declare t record;
      begin
        for t in
          select tablename from pg_publication_tables
           where pubname = 'supabase_realtime' and schemaname = 'public'
        loop
          execute format('alter publication supabase_realtime drop table public.%I',
                         t.tablename);
        end loop;
      exception when insufficient_privilege then
        raise notice 'reset: could not empty supabase_realtime publication (%)', sqlerrm;
      end;
    elsif r.puballtables or exists (
            select 1 from pg_publication_tables pt
             where pt.pubname = r.pubname and pt.schemaname = 'public') then
      begin
        execute format('drop publication if exists %I cascade', r.pubname);
      exception when insufficient_privilege then
        raise notice 'reset: could not drop publication % (%)', r.pubname, sqlerrm;
      end;
    end if;
  end loop;

  -- 0c. Storage policies old queries may have created + force buckets
  --     private. Best-effort: the SQL-Editor role may not own storage
  --     objects on every project; failures are notices, and the header
  --     checklist covers manual bucket/object deletion.
  begin
    for r in
      select policyname, tablename from pg_policies where schemaname = 'storage'
    loop
      execute format('drop policy if exists %I on storage.%I',
                     r.policyname, r.tablename);
    end loop;
  exception when insufficient_privilege or undefined_table then
    raise notice 'reset: could not drop storage policies (%)', sqlerrm;
  end;
  begin
    if to_regclass('storage.buckets') is not null then
      update storage.buckets set public = false where public;
    end if;
  exception when insufficient_privilege or undefined_table or undefined_column then
    raise notice 'reset: could not force storage buckets private (%)', sqlerrm;
  end;

  -- 0d. Views / materialized views / foreign tables first, then tables
  --     (partitioned included; dropping a table also drops its triggers,
  --     policies, indexes and constraints), then standalone sequences.
  for r in
    select c.relname, c.relkind
      from pg_class c
     where c.relnamespace = v_public
       and c.relkind in ('v','m','f','r','p','S')
       and not exists (select 1 from pg_depend d
                        where d.classid = 'pg_class'::regclass
                          and d.objid = c.oid and d.deptype = 'e')
     order by case c.relkind when 'v' then 0 when 'm' then 1 when 'f' then 2
                             when 'r' then 3 when 'p' then 3 else 4 end,
              c.relname
  loop
    if r.relkind = 'v' then
      execute format('drop view if exists public.%I cascade', r.relname);
    elsif r.relkind = 'm' then
      execute format('drop materialized view if exists public.%I cascade', r.relname);
    elsif r.relkind = 'f' then
      execute format('drop foreign table if exists public.%I cascade', r.relname);
    elsif r.relkind = 'S' then
      execute format('drop sequence if exists public.%I cascade', r.relname);
    else
      execute format('drop table if exists public.%I cascade', r.relname);
    end if;
  end loop;

  -- 0e. Functions / procedures / aggregates / window functions. Cascade
  --     also removes triggers on auth.users / storage.objects that old
  --     queries pointed at public functions. Extension functions skipped.
  for r in
    select p.proname, p.prokind,
           pg_get_function_identity_arguments(p.oid) as args
      from pg_proc p
     where p.pronamespace = v_public
       and not exists (select 1 from pg_depend d
                        where d.classid = 'pg_proc'::regclass
                          and d.objid = p.oid and d.deptype = 'e')
  loop
    if r.prokind = 'p' then
      execute format('drop procedure if exists public.%I(%s) cascade', r.proname, r.args);
    elsif r.prokind = 'a' then
      execute format('drop aggregate if exists public.%I(%s) cascade', r.proname, r.args);
    else
      execute format('drop function if exists public.%I(%s) cascade', r.proname, r.args);
    end if;
  end loop;

  -- 0f. Types and domains left behind (enum/range/multirange/domain/
  --     standalone composite). Array types and extension types skipped;
  --     table row-types already died with their tables above.
  for r in
    select t.typname
      from pg_type t
     where t.typnamespace = v_public
       and t.typtype in ('d','e','r','m','c')
       and t.typelem = 0
       and not exists (select 1 from pg_depend d
                        where d.classid = 'pg_type'::regclass
                          and d.objid = t.oid and d.deptype = 'e')
  loop
    execute format('drop type if exists public.%I cascade', r.typname);
  end loop;

  -- 0g. Remaining schema-scoped odds and ends old queries may have made:
  --     collations, conversions, text-search objects, operators and
  --     operator classes/families. Extension-owned ones are skipped.
  for r in
    select collname as name from pg_collation
     where collnamespace = v_public
       and not exists (select 1 from pg_depend d
                        where d.classid = 'pg_collation'::regclass
                          and d.objid = pg_collation.oid and d.deptype = 'e')
  loop
    execute format('drop collation if exists public.%I cascade', r.name);
  end loop;
  for r in
    select conname as name from pg_conversion
     where connamespace = v_public
       and not exists (select 1 from pg_depend d
                        where d.classid = 'pg_conversion'::regclass
                          and d.objid = pg_conversion.oid and d.deptype = 'e')
  loop
    execute format('drop conversion if exists public.%I cascade', r.name);
  end loop;
  for r in
    select cfgname as name from pg_ts_config
     where cfgnamespace = v_public
       and not exists (select 1 from pg_depend d
                        where d.classid = 'pg_ts_config'::regclass
                          and d.objid = pg_ts_config.oid and d.deptype = 'e')
  loop
    execute format('drop text search configuration if exists public.%I cascade', r.name);
  end loop;
  for r in
    select dictname as name from pg_ts_dict
     where dictnamespace = v_public
       and not exists (select 1 from pg_depend d
                        where d.classid = 'pg_ts_dict'::regclass
                          and d.objid = pg_ts_dict.oid and d.deptype = 'e')
  loop
    execute format('drop text search dictionary if exists public.%I cascade', r.name);
  end loop;
  for r in
    select prsname as name from pg_ts_parser
     where prsnamespace = v_public
       and not exists (select 1 from pg_depend d
                        where d.classid = 'pg_ts_parser'::regclass
                          and d.objid = pg_ts_parser.oid and d.deptype = 'e')
  loop
    execute format('drop text search parser if exists public.%I cascade', r.name);
  end loop;
  for r in
    select tmplname as name from pg_ts_template
     where tmplnamespace = v_public
       and not exists (select 1 from pg_depend d
                        where d.classid = 'pg_ts_template'::regclass
                          and d.objid = pg_ts_template.oid and d.deptype = 'e')
  loop
    execute format('drop text search template if exists public.%I cascade', r.name);
  end loop;
  for r in
    select o.oprname as name,
           format_type(o.oprleft, null) as left_type,
           format_type(o.oprright, null) as right_type
      from pg_operator o
     where o.oprnamespace = v_public
       and not exists (select 1 from pg_depend d
                        where d.classid = 'pg_operator'::regclass
                          and d.objid = o.oid and d.deptype = 'e')
  loop
    execute format('drop operator if exists public.%s (%s, %s) cascade',
                   r.name, coalesce(r.left_type, 'none'),
                   coalesce(r.right_type, 'none'));
  end loop;
  for r in
    select opcname as name, am.amname as method
      from pg_opclass oc join pg_am am on am.oid = oc.opcmethod
     where oc.opcnamespace = v_public
       and not exists (select 1 from pg_depend d
                        where d.classid = 'pg_opclass'::regclass
                          and d.objid = oc.oid and d.deptype = 'e')
  loop
    execute format('drop operator class if exists public.%I using %I cascade',
                   r.name, r.method);
  end loop;
  for r in
    select opfname as name, am.amname as method
      from pg_opfamily ofm join pg_am am on am.oid = ofm.opfmethod
     where ofm.opfnamespace = v_public
       and not exists (select 1 from pg_depend d
                        where d.classid = 'pg_opfamily'::regclass
                          and d.objid = ofm.oid and d.deptype = 'e')
  loop
    execute format('drop operator family if exists public.%I using %I cascade',
                   r.name, r.method);
  end loop;

  -- 0h. Default privileges old queries set for ANY role in public: revoke
  --     everything from public/anon/authenticated so future objects cannot
  --     silently reopen. The intended defaults are re-applied in section 7
  --     for the role running this file (and postgres when present).
  for r in
    select distinct pg_get_userbyid(defaclrole) as role_name
      from pg_default_acl
     where defaclnamespace = v_public
  loop
    begin
      execute format('alter default privileges for role %I in schema public '
                     'revoke all on tables from public, anon, authenticated',
                     r.role_name);
      execute format('alter default privileges for role %I in schema public '
                     'revoke all on sequences from public, anon, authenticated',
                     r.role_name);
      execute format('alter default privileges for role %I in schema public '
                     'revoke execute on functions from public, anon, authenticated',
                     r.role_name);
      execute format('alter default privileges for role %I in schema public '
                     'revoke all on types from public, anon, authenticated',
                     r.role_name);
    exception when insufficient_privilege then
      raise notice 'reset: could not clear default privileges for role % (%)',
        r.role_name, sqlerrm;
    end;
  end loop;

  -- 0i. Schema-level grants: nobody creates objects in public except the
  --     owner/service roles; API roles only get USAGE (RLS gates tables).
  begin
    revoke all on schema public from public, anon, authenticated;
    grant usage on schema public to anon, authenticated, service_role;
  exception when undefined_object then
    -- service_role may not exist outside Supabase; retry without it.
    -- (Inner block only: a failure here must not roll back the reset.)
    revoke all on schema public from public, anon, authenticated;
    grant usage on schema public to anon, authenticated;
  end;
end $reset$;

-- Permanently dead tables/columns (approved drops; experimental data).
drop table if exists public.invoices cascade;
drop table if exists public.oil_entries cascade;
drop table if exists public.app_settings cascade;
drop table if exists public.external_weekly_archives cascade;
drop table if exists public.hotel_fuel_records cascade;
drop table if exists public.hotel_advances cascade;
alter table if exists public.maintenance drop column if exists invoice_url;

-- 1) Tables ------------------------------------------------------------------
create table if not exists public.universities (
  id text primary key default gen_random_uuid()::text,
  name text default '' not null,
  notes text default '',
  created_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.drivers (
  id text primary key default gen_random_uuid()::text,
  name text default '' not null,
  phone text default '',
  default_vehicle_id text,
  notes text default '',
  created_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.vehicles (
  id text primary key default gen_random_uuid()::text,
  name text default '' not null,
  plate_number text default '',
  driver_id text,
  university_id text,
  notes text default '',
  oil_interval_km numeric,
  oil_origin text default 'ميت غمر',
  created_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.operations (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  driver_id text,
  vehicle_id text,
  university_id text,
  operation_type text default 'university',
  description text default '',
  fuel_liters numeric default 0,
  oil_jerricans text default '',
  oil_liters text default '',
  oil_size text default 'large',
  fuel_price_per_liter numeric default 0,
  fuel_smoke_per_liter numeric default 0,
  operation_amount numeric default 0 not null,
  driver_amount numeric default 0 not null,
  toll_amount numeric default 0 not null,
  net_operation numeric default 0 not null,
  is_settled boolean default false,
  notes text default '',
  created_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.driver_expenses (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  driver_id text,
  vehicle_id text,
  category text default '',
  description text default '',
  amount numeric default 0 not null,
  receipt_url text default '',
  status text default 'pending',
  is_paid boolean default false,
  notes text default '',
  created_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.maintenance (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  vehicle_id text,
  workshop text default '',
  type text default '',
  description text default '',
  amount numeric default 0 not null,
  notes text default '',
  created_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.vehicle_oil_changes (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  vehicle_id text,
  notes text default '',
  created_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.oil_route_distances (
  id text primary key,
  origin text default '' not null,
  destination text default '' not null,
  round_trip_km numeric default 0 not null,
  created_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.wallet_transactions (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  type text default 'in',
  category text default '',
  amount numeric default 0 not null,
  service_fee numeric default 0,
  description text default '',
  recipient_or_source text default '',
  driver_id text,
  balance_after numeric default 0,
  order_seq integer default 0,
  notes text default '',
  created_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.driver_payments (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  driver_id text,
  amount numeric default 0 not null,
  payment_method text default 'نقدي',
  wallet_transaction_id text,
  description text default '',
  notes text default '',
  settlement_id text,
  is_repaid boolean default false not null,
  deducted_settlement_id text,
  created_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.weekly_settlements (
  id text primary key default gen_random_uuid()::text,
  driver_id text default '' not null,
  start_date date not null,
  end_date date not null,
  settled_at text default '',
  gross_due numeric default 0,
  advances_deducted numeric default 0,
  advances_carried_over numeric default 0,
  net_paid numeric default 0,
  notes text default '',
  settled_by text default '',
  carried_payment_id text,
  approved_at timestamptz,
  created_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.hotel_work (
  id text primary key default gen_random_uuid()::text,
  worker_name text default '' not null,
  driver_id text,
  hotel_name text default '' not null,
  vehicle_name text default '',
  start_date date not null,
  end_date date not null,
  days_count numeric default 1 not null,
  daily_rate numeric default 0 not null,
  monthly_salary numeric default 0,
  calculation_mode text default 'daily',
  total_amount numeric default 0 not null,
  payout_date date,
  paid_amount numeric default 0 not null,
  remaining_amount numeric default 0 not null,
  advances_amount numeric default 0,
  status text default 'pending',
  is_vacation boolean default false,
  notes text default '',
  created_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.hotel_fuel (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  worker_name text default '' not null,
  driver_id text,
  hotel_name text default '',
  vehicle_name text default '',
  fuel_liters numeric default 0 not null,
  fuel_price_per_liter numeric default 0,
  fuel_smoke_per_liter numeric default 0,
  fuel_smoke_amount numeric default 0,
  total_cost numeric default 0 not null,
  paid_by text default 'نقدي',
  station_name text default '',
  notes text default '',
  created_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.hotel_vehicle_expenses (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  hotel_name text default '' not null,
  vehicle_id text,
  vehicle_name text default '' not null,
  driver_id text,
  driver_name text default '',
  expense_type text default 'صيانة / طلبات',
  description text default '' not null,
  amount numeric default 0 not null,
  paid_by text default 'عهدة الفندق',
  receipt_url text default '',
  notes text default '',
  created_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.hotel_driver_advances (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  worker_name text default '' not null,
  hotel_name text default '' not null,
  amount numeric default 0 not null,
  work_record_id text,
  paid_by text default '',
  notes text default '',
  is_repaid boolean default false not null,
  created_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.fuel_station_settings (
  id text primary key default 'default',
  station_name text default 'محطة موبيل اجا' not null,
  opening_balance numeric default 0 not null,
  opening_balance_date text default '',
  fuel_price_per_liter numeric default 20.5 not null,
  smoke_price_per_liter numeric default 0.20,
  oil_price_per_jerrican numeric default 0,
  oil_price_small_jerrican numeric default 0,
  updated_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.registration_settings (
  id text primary key default 'default',
  form_url text default 'https://docs.google.com/forms/d/e/1FAIpQLSdyvVmwGLQaPMi2yaMgGV6P8KHxIx1nFwGerBXdPE-YIkZatg/viewform?usp=sharing' not null,
  updated_at timestamptz default timezone('utc'::text, now())
);
insert into public.registration_settings (id, form_url)
values ('default', 'https://docs.google.com/forms/d/e/1FAIpQLSdyvVmwGLQaPMi2yaMgGV6P8KHxIx1nFwGerBXdPE-YIkZatg/viewform?usp=sharing')
on conflict (id) do nothing;

create table if not exists public.fuel_station_payments (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  amount numeric default 0 not null,
  payment_method text default 'كاش عن طريق احمد',
  details text default '',
  notes text default '',
  created_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.fuel_station_oil_entries (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  vehicle_id text,
  driver_id text,
  jerricans_count numeric default 0 not null,
  oil_size text default 'large',
  price_per_jerrican numeric default 0 not null,
  total_price numeric default 0 not null,
  notes text default '',
  created_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.external_weekly_settlements (
  id text primary key default 'current_week',
  title text default 'كشف حساب سيارات الخارج الأسبوعي' not null,
  period text default '',
  week_start_date date,
  week_end_date date,
  start_date text default '',
  days jsonb default '[]'::jsonb,
  owners jsonb default '[]'::jsonb,
  marsilia_owners jsonb default '[]'::jsonb,
  expenses jsonb default '[]'::jsonb,
  expenses_list jsonb default '[]'::jsonb,
  meetings_list jsonb default '[]'::jsonb,
  total_owners integer default 0,
  total_cars integer default 0,
  total_days integer default 0,
  grand_total_amount numeric default 0,
  total_expenses numeric default 0,
  grand_total_with_expenses numeric default 0,
  notes text default '',
  updated_at timestamptz default timezone('utc'::text, now()),
  created_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.trip_bookings (
  id text primary key default gen_random_uuid()::text,
  trip_start_date date not null,
  trip_end_date date not null,
  day_name text default '',
  route text default '' not null,
  client_name text default '',
  client_phone text default '',
  vehicles_count integer default 1,
  assigned_vehicles jsonb default '[]'::jsonb,
  vehicle_rate numeric default 0,
  total_amount numeric default 0,
  deposit_amount numeric default 0,
  deposit_receiver text default '',
  remaining_amount numeric default 0,
  status text default 'confirmed',
  notes text default '',
  client_settlement_status text default 'not_received',
  created_at timestamptz default timezone('utc'::text, now()),
  updated_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.trip_external_fleet (
  id text primary key default gen_random_uuid()::text,
  driver_name text default '' not null,
  driver_phone text default '',
  vehicle_name text default '' not null,
  plate_number text default '',
  notes text default '',
  created_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.academic_terms (
  id text primary key default gen_random_uuid()::text,
  name text default '' not null,
  academic_year text default '' not null,
  is_active boolean default true not null,
  sort_order integer default 1 not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);
create table if not exists public.student_subscriptions (
  id text primary key default gen_random_uuid()::text,
  term_id text,
  student_name text default '' not null,
  student_number text default '',
  phone text default '',
  university text default '',
  subscription_type text default 'جامعي',
  town text default '',
  -- Legacy dispatch column: a subscription has no ride time, new rows save ''.
  time_slot text default '',
  amount numeric(12,2) default 0 not null,
  paid_amount numeric(12,2) default 0 not null,
  later_paid_amount numeric(12,2) default 0 not null,
  -- تاريخ آخر دفعة (تسجيل البواقي يحدّثه؛ القديم يرجع لتاريخ الاشتراك).
  last_payment_date date,
  payment_method text default '',
  collected_by text default '',
  source_channel text default '',
  receipt_url text default '',
  photo_url text default '',
  id_photo_url text default '',
  registration_status text default '',
  alert_note text default '',
  import_key text default '',
  id_card_delivered boolean default false not null,
  date date not null,
  description text default '',
  notes text default '',
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  remaining_amount numeric(12,2) generated always as (amount - paid_amount) stored
);
create table if not exists public.student_withdrawals (
  id text primary key default gen_random_uuid()::text,
  term_id text,
  subscription_id text,
  student_name text default '' not null,
  university text default '',
  paid_amount numeric(12,2) default 0 not null,
  refunded_amount numeric(12,2) default 0 not null,
  source_channel text default '',
  date date,
  notes text default '',
  import_key text default '',
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  remaining_amount numeric(12,2) generated always as (paid_amount - refunded_amount) stored
);
create table if not exists public.university_expenses (
  id text primary key default gen_random_uuid()::text,
  term_id text,
  category text default '' not null,
  description text default '',
  amount numeric(12,2) default 0 not null,
  date date,
  week_label text default '',
  paid_by text default '',
  marseille_amount numeric(12,2),
  mohamed_amount numeric(12,2),
  notes text default '',
  import_key text default '',
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);
create table if not exists public.external_debts (
  id text primary key default gen_random_uuid()::text,
  term_id text,
  title text default '' not null,
  amount numeric(12,2) default 0 not null,
  date date,
  notes text default '',
  is_settled boolean default false not null,
  import_key text default '',
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);
create table if not exists public.university_expense_items (
  id text primary key default gen_random_uuid()::text,
  term_id text,
  name text default '' not null,
  date_type text default 'يومي' not null check (date_type in ('يومي', 'أسبوعي')),
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);
create table if not exists public.post_cheque_withdrawals (
  id text primary key default gen_random_uuid()::text,
  term_id text,
  date date,
  cheque_number text default '' not null,
  reason text default '',
  withdrawn_by text default '',
  amount numeric(12,2) default 0 not null check (amount >= 0),
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);
create table if not exists public.form_registrations (
  id text primary key default gen_random_uuid()::text,
  term_id text,
  submitted_at timestamptz,
  subscription_type text default '',
  student_name text default '' not null,
  town text default '',
  phone text default '',
  university text default '',
  receipt_date date,
  receipt_url text default '',
  photo_url text default '',
  id_photo_url text default '',
  declaration text default '',
  matched_subscription_id text,
  status text default 'جديد' not null,
  import_key text default '',
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);
-- Student ID cards: unguessable QR token per subscription. Reissuing
-- revokes the old token in the same transaction, so a copied old card
-- stops verifying. Verification is public but minimal: name, photo,
-- university, term and status only — never phone, amounts or receipt.
create table if not exists public.student_cards (
  id text primary key default gen_random_uuid()::text,
  subscription_id text not null references public.student_subscriptions(id) on delete cascade,
  token text not null unique,
  serial bigint generated by default as identity unique,
  status text default 'active' not null check (status in ('active','revoked')),
  issued_at timestamptz default now() not null,
  revoked_at timestamptz,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);
create unique index if not exists student_cards_one_active_per_subscription
  on public.student_cards(subscription_id) where status = 'active';
create index if not exists idx_student_cards_subscription
  on public.student_cards(subscription_id, issued_at desc);

create table if not exists public.card_scans (
  id bigint generated by default as identity primary key,
  card_id text references public.student_cards(id) on delete set null,
  subscription_id text references public.student_subscriptions(id) on delete set null,
  token_hash text default '' not null,
  result text default '' not null check (result in ('valid','revoked','invalid','inactive_term')),
  duplicate_warning boolean default false not null,
  supervisor_email text default '' not null,
  scanned_at timestamptz default now() not null
);
create index if not exists idx_card_scans_card_time
  on public.card_scans(card_id, scanned_at desc);
create index if not exists idx_card_scans_supervisor_time
  on public.card_scans(supervisor_email, scanned_at desc);

-- Seed the second term before any foreign key below can reference it.
insert into public.academic_terms (id, name, academic_year, is_active, sort_order)
values ('term-2-2026-2027', 'الترم الثاني', '2026/2027', true, 2)
on conflict (id) do nothing;
create table if not exists public.sync_logs (
  id text primary key,
  sync_type text default 'google_drive_daily' not null,
  target_folder text default '',
  month text default '' not null,
  total_records integer default 0,
  status text default 'success' not null,
  details jsonb default '{}'::jsonb,
  created_at timestamptz default timezone('utc'::text, now())
);
create table if not exists public.app_users (
  email text primary key,
  role text default 'staff' not null,
  sections text[] default '{}'::text[] not null,
  active boolean default true not null,
  approval_status text default 'approved' not null
    check (approval_status in ('pending','approved','rejected')),
  username text,
  account_type text default 'user' not null
    check (account_type in ('user','supervisor')),
  user_id uuid,
  display_name text,
  note text,
  created_at timestamptz default now() not null,
  last_seen_at timestamptz
);
-- Supervisor activation codes: plaintext by design (the owner reads the
-- code in Settings and gives it to the supervisor), so this table is
-- locked down completely: RLS forced, no policies, no grants. Only the
-- security-definer RPCs below touch it, and only the owner can read a code.
create table if not exists public.supervisor_activation_codes (
  email text primary key references public.app_users(email) on delete cascade,
  code text,
  expires_at timestamptz,
  attempts integer default 0 not null,
  last_renewed_at timestamptz default now() not null,
  created_at timestamptz default now() not null
);
create table if not exists public.audit_log (
  id bigint generated by default as identity primary key,
  at timestamptz default now() not null,
  actor_email text default '',
  table_name text default '' not null,
  row_id text default '',
  action text default '' not null,
  before_row jsonb,
  after_row jsonb,
  changed_columns text[],
  reason text default '',
  group_id text default ''
);

-- 2) Missing columns on pre-existing tables (old shapes converge) ------------
alter table public.universities add column if not exists name text default '';
alter table public.universities add column if not exists notes text default '';
alter table public.universities add column if not exists created_at timestamptz default timezone('utc'::text, now());
alter table public.drivers add column if not exists name text default '';
alter table public.drivers add column if not exists phone text default '';
alter table public.drivers add column if not exists default_vehicle_id text;
alter table public.drivers add column if not exists notes text default '';
alter table public.drivers add column if not exists created_at timestamptz default timezone('utc'::text, now());
alter table public.vehicles add column if not exists name text default '';
alter table public.vehicles add column if not exists plate_number text default '';
alter table public.vehicles add column if not exists driver_id text;
alter table public.vehicles add column if not exists university_id text;
alter table public.vehicles add column if not exists notes text default '';
alter table public.vehicles add column if not exists created_at timestamptz default timezone('utc'::text, now());
alter table public.operations add column if not exists date date;
alter table public.operations add column if not exists driver_id text;
alter table public.operations add column if not exists vehicle_id text;
alter table public.operations add column if not exists university_id text;
alter table public.operations add column if not exists operation_type text default 'university';
alter table public.operations add column if not exists description text default '';
alter table public.operations add column if not exists fuel_liters numeric default 0;
alter table public.operations add column if not exists oil_jerricans text default '';
alter table public.operations add column if not exists oil_liters text default '';
alter table public.operations add column if not exists oil_size text default 'large';
alter table public.operations add column if not exists fuel_price_per_liter numeric default 0;
alter table public.operations add column if not exists fuel_smoke_per_liter numeric default 0;
alter table public.operations add column if not exists operation_amount numeric default 0;
alter table public.operations add column if not exists driver_amount numeric default 0;
alter table public.operations add column if not exists toll_amount numeric default 0;
alter table public.operations add column if not exists net_operation numeric default 0;
alter table public.operations add column if not exists is_settled boolean default false;
alter table public.operations add column if not exists notes text default '';
alter table public.operations add column if not exists created_at timestamptz default timezone('utc'::text, now());
alter table public.driver_expenses add column if not exists date date;
alter table public.driver_expenses add column if not exists driver_id text;
alter table public.driver_expenses add column if not exists vehicle_id text;
alter table public.driver_expenses add column if not exists category text default '';
alter table public.driver_expenses add column if not exists description text default '';
alter table public.driver_expenses add column if not exists amount numeric default 0;
alter table public.driver_expenses add column if not exists receipt_url text default '';
alter table public.driver_expenses add column if not exists status text default 'pending';
alter table public.driver_expenses add column if not exists is_paid boolean default false;
alter table public.driver_expenses add column if not exists notes text default '';
alter table public.driver_expenses add column if not exists created_at timestamptz default timezone('utc'::text, now());
alter table public.maintenance add column if not exists date date;
alter table public.maintenance add column if not exists vehicle_id text;
alter table public.maintenance add column if not exists workshop text default '';
alter table public.maintenance add column if not exists type text default '';
alter table public.maintenance add column if not exists description text default '';
alter table public.maintenance add column if not exists amount numeric default 0;
alter table public.maintenance add column if not exists notes text default '';
alter table public.maintenance add column if not exists created_at timestamptz default timezone('utc'::text, now());
alter table public.vehicles add column if not exists oil_interval_km numeric;
alter table public.vehicles add column if not exists oil_origin text default 'ميت غمر';
alter table public.vehicle_oil_changes add column if not exists date date;
alter table public.vehicle_oil_changes add column if not exists vehicle_id text;
alter table public.vehicle_oil_changes add column if not exists notes text default '';
alter table public.vehicle_oil_changes add column if not exists created_at timestamptz default timezone('utc'::text, now());
create index if not exists idx_vehicle_oil_changes_vehicle_date
  on public.vehicle_oil_changes(vehicle_id, date desc);
alter table public.wallet_transactions add column if not exists date date;
alter table public.wallet_transactions add column if not exists type text default 'in';
alter table public.wallet_transactions add column if not exists category text default '';
alter table public.wallet_transactions add column if not exists amount numeric default 0;
alter table public.wallet_transactions add column if not exists service_fee numeric default 0;
alter table public.wallet_transactions add column if not exists description text default '';
alter table public.wallet_transactions add column if not exists recipient_or_source text default '';
alter table public.wallet_transactions add column if not exists driver_id text;
alter table public.wallet_transactions add column if not exists balance_after numeric default 0;
alter table public.wallet_transactions add column if not exists order_seq integer default 0;
alter table public.wallet_transactions add column if not exists notes text default '';
alter table public.wallet_transactions add column if not exists created_at timestamptz default timezone('utc'::text, now());
alter table public.driver_payments add column if not exists date date;
alter table public.driver_payments add column if not exists driver_id text;
alter table public.driver_payments add column if not exists amount numeric default 0;
alter table public.driver_payments add column if not exists payment_method text default 'نقدي';
alter table public.driver_payments add column if not exists wallet_transaction_id text;
alter table public.driver_payments add column if not exists description text default '';
alter table public.driver_payments add column if not exists notes text default '';
alter table public.driver_payments add column if not exists settlement_id text;
alter table public.driver_payments add column if not exists is_repaid boolean default false not null;
alter table public.driver_payments add column if not exists deducted_settlement_id text;
alter table public.driver_payments add column if not exists created_at timestamptz default timezone('utc'::text, now());
alter table public.weekly_settlements add column if not exists driver_id text default '';
alter table public.weekly_settlements add column if not exists start_date date;
alter table public.weekly_settlements add column if not exists end_date date;
alter table public.weekly_settlements add column if not exists settled_at text default '';
alter table public.weekly_settlements add column if not exists gross_due numeric default 0;
alter table public.weekly_settlements add column if not exists advances_deducted numeric default 0;
alter table public.weekly_settlements add column if not exists advances_carried_over numeric default 0;
alter table public.weekly_settlements add column if not exists net_paid numeric default 0;
alter table public.weekly_settlements add column if not exists notes text default '';
alter table public.weekly_settlements add column if not exists settled_by text default '';
alter table public.weekly_settlements add column if not exists carried_payment_id text;
alter table public.weekly_settlements add column if not exists approved_at timestamptz;
alter table public.weekly_settlements add column if not exists created_at timestamptz default timezone('utc'::text, now());
alter table public.hotel_work add column if not exists worker_name text default '';
alter table public.hotel_work add column if not exists driver_id text;
alter table public.hotel_work add column if not exists hotel_name text default '';
alter table public.hotel_work add column if not exists vehicle_name text default '';
alter table public.hotel_work add column if not exists start_date date;
alter table public.hotel_work add column if not exists end_date date;
alter table public.hotel_work add column if not exists days_count numeric default 1;
alter table public.hotel_work add column if not exists daily_rate numeric default 0;
alter table public.hotel_work add column if not exists monthly_salary numeric default 0;
alter table public.hotel_work add column if not exists calculation_mode text default 'daily';
alter table public.hotel_work add column if not exists total_amount numeric default 0;
alter table public.hotel_work add column if not exists payout_date date;
alter table public.hotel_work add column if not exists paid_amount numeric default 0;
alter table public.hotel_work add column if not exists remaining_amount numeric default 0;
alter table public.hotel_work add column if not exists advances_amount numeric default 0;
alter table public.hotel_work add column if not exists status text default 'pending';
alter table public.hotel_work add column if not exists is_vacation boolean default false;
alter table public.hotel_work add column if not exists notes text default '';
alter table public.hotel_work add column if not exists created_at timestamptz default timezone('utc'::text, now());
alter table public.hotel_fuel add column if not exists date date;
alter table public.hotel_fuel add column if not exists worker_name text default '';
alter table public.hotel_fuel add column if not exists driver_id text;
alter table public.hotel_fuel add column if not exists hotel_name text default '';
alter table public.hotel_fuel add column if not exists vehicle_name text default '';
alter table public.hotel_fuel add column if not exists fuel_liters numeric default 0;
alter table public.hotel_fuel add column if not exists fuel_price_per_liter numeric default 0;
alter table public.hotel_fuel add column if not exists fuel_smoke_per_liter numeric default 0;
alter table public.hotel_fuel add column if not exists fuel_smoke_amount numeric default 0;
alter table public.hotel_fuel add column if not exists total_cost numeric default 0;
alter table public.hotel_fuel add column if not exists paid_by text default 'نقدي';
alter table public.hotel_fuel add column if not exists station_name text default '';
alter table public.hotel_fuel add column if not exists notes text default '';
alter table public.hotel_fuel add column if not exists created_at timestamptz default timezone('utc'::text, now());
alter table public.hotel_vehicle_expenses add column if not exists date date;
alter table public.hotel_vehicle_expenses add column if not exists hotel_name text default '';
alter table public.hotel_vehicle_expenses add column if not exists vehicle_id text;
alter table public.hotel_vehicle_expenses add column if not exists vehicle_name text default '';
alter table public.hotel_vehicle_expenses add column if not exists driver_id text;
alter table public.hotel_vehicle_expenses add column if not exists driver_name text default '';
alter table public.hotel_vehicle_expenses add column if not exists expense_type text default 'صيانة / طلبات';
alter table public.hotel_vehicle_expenses add column if not exists description text default '';
alter table public.hotel_vehicle_expenses add column if not exists amount numeric default 0;
alter table public.hotel_vehicle_expenses add column if not exists paid_by text default 'عهدة الفندق';
alter table public.hotel_vehicle_expenses add column if not exists receipt_url text default '';
alter table public.hotel_vehicle_expenses add column if not exists notes text default '';
alter table public.hotel_vehicle_expenses add column if not exists created_at timestamptz default timezone('utc'::text, now());
alter table public.hotel_driver_advances add column if not exists date date;
alter table public.hotel_driver_advances add column if not exists worker_name text default '';
alter table public.hotel_driver_advances add column if not exists hotel_name text default '';
alter table public.hotel_driver_advances add column if not exists amount numeric default 0;
alter table public.hotel_driver_advances add column if not exists work_record_id text;
alter table public.hotel_driver_advances add column if not exists paid_by text default '';
alter table public.hotel_driver_advances add column if not exists notes text default '';
alter table public.hotel_driver_advances add column if not exists is_repaid boolean default false not null;
alter table public.hotel_driver_advances add column if not exists created_at timestamptz default timezone('utc'::text, now());
alter table public.fuel_station_settings add column if not exists station_name text default 'محطة موبيل اجا';
alter table public.fuel_station_settings add column if not exists opening_balance numeric default 0;
alter table public.fuel_station_settings add column if not exists opening_balance_date text default '';
alter table public.fuel_station_settings add column if not exists fuel_price_per_liter numeric default 20.5;
alter table public.fuel_station_settings add column if not exists smoke_price_per_liter numeric default 0.20;
alter table public.fuel_station_settings add column if not exists oil_price_per_jerrican numeric default 0;
alter table public.fuel_station_settings add column if not exists oil_price_small_jerrican numeric default 0;
alter table public.fuel_station_settings add column if not exists updated_at timestamptz default timezone('utc'::text, now());
alter table public.fuel_station_payments add column if not exists date date;
alter table public.fuel_station_payments add column if not exists amount numeric default 0;
alter table public.fuel_station_payments add column if not exists payment_method text default 'كاش عن طريق احمد';
alter table public.fuel_station_payments add column if not exists details text default '';
alter table public.fuel_station_payments add column if not exists notes text default '';
alter table public.fuel_station_payments add column if not exists created_at timestamptz default timezone('utc'::text, now());
alter table public.fuel_station_oil_entries add column if not exists date date;
alter table public.fuel_station_oil_entries add column if not exists vehicle_id text;
alter table public.fuel_station_oil_entries add column if not exists driver_id text;
alter table public.fuel_station_oil_entries add column if not exists jerricans_count numeric default 0;
alter table public.fuel_station_oil_entries add column if not exists oil_size text default 'large';
alter table public.fuel_station_oil_entries add column if not exists price_per_jerrican numeric default 0;
alter table public.fuel_station_oil_entries add column if not exists total_price numeric default 0;
alter table public.fuel_station_oil_entries add column if not exists notes text default '';
alter table public.fuel_station_oil_entries add column if not exists created_at timestamptz default timezone('utc'::text, now());
alter table public.external_weekly_settlements add column if not exists title text default 'كشف حساب سيارات الخارج الأسبوعي';
alter table public.external_weekly_settlements add column if not exists period text default '';
alter table public.external_weekly_settlements add column if not exists week_start_date date;
alter table public.external_weekly_settlements add column if not exists week_end_date date;
alter table public.external_weekly_settlements add column if not exists start_date text default '';
alter table public.external_weekly_settlements add column if not exists days jsonb default '[]'::jsonb;
alter table public.external_weekly_settlements add column if not exists owners jsonb default '[]'::jsonb;
alter table public.external_weekly_settlements add column if not exists marsilia_owners jsonb default '[]'::jsonb;
alter table public.external_weekly_settlements add column if not exists expenses jsonb default '[]'::jsonb;
alter table public.external_weekly_settlements add column if not exists expenses_list jsonb default '[]'::jsonb;
alter table public.external_weekly_settlements add column if not exists meetings_list jsonb default '[]'::jsonb;
alter table public.external_weekly_settlements add column if not exists total_owners integer default 0;
alter table public.external_weekly_settlements add column if not exists total_cars integer default 0;
alter table public.external_weekly_settlements add column if not exists total_days integer default 0;
alter table public.external_weekly_settlements add column if not exists grand_total_amount numeric default 0;
alter table public.external_weekly_settlements add column if not exists total_expenses numeric default 0;
alter table public.external_weekly_settlements add column if not exists grand_total_with_expenses numeric default 0;
alter table public.external_weekly_settlements add column if not exists notes text default '';
alter table public.external_weekly_settlements add column if not exists updated_at timestamptz default timezone('utc'::text, now());
alter table public.external_weekly_settlements add column if not exists created_at timestamptz default timezone('utc'::text, now());
alter table public.trip_bookings add column if not exists trip_start_date date;
alter table public.trip_bookings add column if not exists trip_end_date date;
alter table public.trip_bookings add column if not exists day_name text default '';
alter table public.trip_bookings add column if not exists route text default '';
alter table public.trip_bookings add column if not exists client_name text default '';
alter table public.trip_bookings add column if not exists client_phone text default '';
alter table public.trip_bookings add column if not exists vehicles_count integer default 1;
alter table public.trip_bookings add column if not exists assigned_vehicles jsonb default '[]'::jsonb;
alter table public.trip_bookings add column if not exists vehicle_rate numeric default 0;
alter table public.trip_bookings add column if not exists total_amount numeric default 0;
alter table public.trip_bookings add column if not exists deposit_amount numeric default 0;
alter table public.trip_bookings add column if not exists deposit_receiver text default '';
alter table public.trip_bookings add column if not exists remaining_amount numeric default 0;
alter table public.trip_bookings add column if not exists status text default 'confirmed';
alter table public.trip_bookings add column if not exists notes text default '';
alter table public.trip_bookings add column if not exists client_settlement_status text default 'not_received';
alter table public.trip_bookings add column if not exists created_at timestamptz default timezone('utc'::text, now());
alter table public.trip_bookings add column if not exists updated_at timestamptz default timezone('utc'::text, now());
alter table public.trip_external_fleet add column if not exists driver_name text default '';
alter table public.trip_external_fleet add column if not exists driver_phone text default '';
alter table public.trip_external_fleet add column if not exists vehicle_name text default '';
alter table public.trip_external_fleet add column if not exists plate_number text default '';
alter table public.trip_external_fleet add column if not exists notes text default '';
alter table public.trip_external_fleet add column if not exists created_at timestamptz default timezone('utc'::text, now());
alter table public.student_subscriptions add column if not exists student_name text default '';
alter table public.student_subscriptions add column if not exists student_number text default '';
alter table public.student_subscriptions add column if not exists phone text default '';
alter table public.student_subscriptions add column if not exists university text default '';
alter table public.student_subscriptions add column if not exists subscription_type text default 'جامعي';
alter table public.student_subscriptions add column if not exists town text default '';
alter table public.student_subscriptions add column if not exists time_slot text default '';
alter table public.student_subscriptions add column if not exists amount numeric(12,2) default 0;
alter table public.student_subscriptions add column if not exists paid_amount numeric(12,2) default 0;
alter table public.student_subscriptions add column if not exists payment_method text default '';
alter table public.student_subscriptions add column if not exists collected_by text default '';
alter table public.student_subscriptions add column if not exists id_card_delivered boolean default false;
alter table public.student_subscriptions add column if not exists date date;
alter table public.student_subscriptions add column if not exists description text default '';
alter table public.student_subscriptions add column if not exists notes text default '';
alter table public.student_subscriptions add column if not exists created_at timestamptz default now();
alter table public.academic_terms add column if not exists name text default '';
alter table public.academic_terms add column if not exists academic_year text default '';
alter table public.academic_terms add column if not exists is_active boolean default true;
alter table public.academic_terms add column if not exists sort_order integer default 1;
alter table public.academic_terms add column if not exists created_at timestamptz default now();
alter table public.academic_terms add column if not exists updated_at timestamptz default now();
alter table public.student_subscriptions add column if not exists term_id text;
alter table public.student_subscriptions add column if not exists later_paid_amount numeric(12,2) default 0;
alter table public.student_subscriptions add column if not exists last_payment_date date;
alter table public.student_subscriptions add column if not exists source_channel text default '';
alter table public.student_subscriptions add column if not exists receipt_url text default '';
alter table public.student_subscriptions add column if not exists photo_url text default '';
alter table public.student_subscriptions add column if not exists id_photo_url text default '';
alter table public.student_subscriptions add column if not exists registration_status text default '';
alter table public.student_subscriptions add column if not exists alert_note text default '';
alter table public.student_subscriptions add column if not exists import_key text default '';
alter table public.student_subscriptions add column if not exists updated_at timestamptz default now();
alter table public.student_withdrawals add column if not exists term_id text;
alter table public.student_withdrawals add column if not exists subscription_id text;
alter table public.student_withdrawals add column if not exists student_name text default '';
alter table public.student_withdrawals add column if not exists university text default '';
alter table public.student_withdrawals add column if not exists paid_amount numeric(12,2) default 0;
alter table public.student_withdrawals add column if not exists refunded_amount numeric(12,2) default 0;
alter table public.student_withdrawals add column if not exists source_channel text default '';
alter table public.student_withdrawals add column if not exists date date;
alter table public.student_withdrawals add column if not exists notes text default '';
alter table public.student_withdrawals add column if not exists import_key text default '';
alter table public.student_withdrawals add column if not exists created_at timestamptz default now();
alter table public.student_withdrawals add column if not exists updated_at timestamptz default now();
alter table public.student_withdrawals add column if not exists remaining_amount numeric(12,2) generated always as (paid_amount - refunded_amount) stored;
alter table public.university_expenses add column if not exists term_id text;
alter table public.university_expenses add column if not exists category text default '';
alter table public.university_expenses add column if not exists description text default '';
alter table public.university_expenses add column if not exists amount numeric(12,2) default 0;
alter table public.university_expenses add column if not exists date date;
alter table public.university_expenses add column if not exists week_label text default '';
alter table public.university_expenses add column if not exists paid_by text default '';
alter table public.university_expenses add column if not exists marseille_amount numeric(12,2);
alter table public.university_expenses add column if not exists mohamed_amount numeric(12,2);
alter table public.university_expenses add column if not exists notes text default '';
alter table public.university_expenses add column if not exists import_key text default '';
alter table public.university_expenses add column if not exists created_at timestamptz default now();
alter table public.university_expenses add column if not exists updated_at timestamptz default now();
alter table public.external_debts add column if not exists term_id text;
alter table public.external_debts add column if not exists title text default '';
alter table public.external_debts add column if not exists amount numeric(12,2) default 0;
alter table public.external_debts add column if not exists date date;
alter table public.external_debts add column if not exists notes text default '';
alter table public.external_debts add column if not exists is_settled boolean default false;
alter table public.external_debts add column if not exists import_key text default '';
alter table public.external_debts add column if not exists created_at timestamptz default now();
alter table public.external_debts add column if not exists updated_at timestamptz default now();
alter table public.university_expense_items add column if not exists term_id text;
alter table public.university_expense_items add column if not exists name text default '';
alter table public.university_expense_items add column if not exists date_type text default 'يومي';
alter table public.university_expense_items add column if not exists created_at timestamptz default now();
alter table public.university_expense_items add column if not exists updated_at timestamptz default now();
alter table public.post_cheque_withdrawals add column if not exists term_id text;
alter table public.post_cheque_withdrawals add column if not exists date date;
alter table public.post_cheque_withdrawals add column if not exists cheque_number text default '';
alter table public.post_cheque_withdrawals add column if not exists reason text default '';
alter table public.post_cheque_withdrawals add column if not exists withdrawn_by text default '';
alter table public.post_cheque_withdrawals add column if not exists amount numeric(12,2) default 0;
alter table public.post_cheque_withdrawals add column if not exists created_at timestamptz default now();
alter table public.post_cheque_withdrawals add column if not exists updated_at timestamptz default now();
alter table public.form_registrations add column if not exists term_id text;
alter table public.form_registrations add column if not exists submitted_at timestamptz;
alter table public.form_registrations add column if not exists subscription_type text default '';
alter table public.form_registrations add column if not exists student_name text default '';
alter table public.form_registrations add column if not exists town text default '';
alter table public.form_registrations add column if not exists phone text default '';
alter table public.form_registrations add column if not exists university text default '';
alter table public.form_registrations add column if not exists receipt_date date;
alter table public.form_registrations add column if not exists receipt_url text default '';
alter table public.form_registrations add column if not exists photo_url text default '';
alter table public.form_registrations add column if not exists id_photo_url text default '';
alter table public.form_registrations add column if not exists declaration text default '';
alter table public.form_registrations add column if not exists matched_subscription_id text;
alter table public.form_registrations add column if not exists status text default 'جديد';
alter table public.form_registrations add column if not exists import_key text default '';
alter table public.form_registrations add column if not exists created_at timestamptz default now();
alter table public.form_registrations add column if not exists updated_at timestamptz default now();
alter table public.card_scans add column if not exists supervisor_email text default '';
alter table public.sync_logs add column if not exists sync_type text default 'google_drive_daily';
alter table public.sync_logs add column if not exists target_folder text default '';
alter table public.sync_logs add column if not exists month text default '';
alter table public.sync_logs add column if not exists total_records integer default 0;
alter table public.sync_logs add column if not exists status text default 'success';
alter table public.sync_logs add column if not exists details jsonb default '{}'::jsonb;
alter table public.sync_logs add column if not exists created_at timestamptz default timezone('utc'::text, now());
alter table public.app_users add column if not exists role text default 'staff';
alter table public.app_users add column if not exists sections text[] default '{}'::text[];
alter table public.app_users add column if not exists active boolean default true;
alter table public.app_users add column if not exists approval_status text default 'approved';
alter table public.app_users add column if not exists username text;
alter table public.app_users add column if not exists account_type text default 'user';
alter table public.app_users add column if not exists user_id uuid;
alter table public.app_users add column if not exists display_name text;
alter table public.app_users add column if not exists note text;
alter table public.app_users add column if not exists created_at timestamptz default now();
alter table public.app_users add column if not exists last_seen_at timestamptz;
alter table public.audit_log add column if not exists at timestamptz default now();
alter table public.audit_log add column if not exists actor_email text default '';
alter table public.audit_log add column if not exists table_name text default '';
alter table public.audit_log add column if not exists row_id text default '';
alter table public.audit_log add column if not exists action text default '';
alter table public.audit_log add column if not exists before_row jsonb;
alter table public.audit_log add column if not exists after_row jsonb;
alter table public.audit_log add column if not exists changed_columns text[];
alter table public.audit_log add column if not exists reason text default '';
alter table public.audit_log add column if not exists group_id text default '';
alter table public.student_subscriptions add column if not exists remaining_amount numeric(12,2) generated always as (amount - paid_amount) stored;

-- Type convergence for columns whose old type breaks the current app:
-- opening_balance_date may be sent as '' by the app, so it is text, not date.
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='fuel_station_settings' and column_name='opening_balance_date' and data_type='date') then
    alter table public.fuel_station_settings alter column opening_balance_date type text using coalesce(opening_balance_date::text,'');
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='weekly_settlements' and column_name='settled_at' and data_type <> 'text') then
    alter table public.weekly_settlements alter column settled_at type text using coalesce(settled_at::text,'');
  end if;
end $$;

-- Backfill NULLs, then defaults + NOT NULL where the app guarantees a value.
update public.universities set name = '' where name is null;
alter table public.universities alter column name set default '', alter column name set not null;
update public.drivers set name = '' where name is null;
alter table public.drivers alter column name set default '', alter column name set not null;
update public.vehicles set name = '' where name is null;
alter table public.vehicles alter column name set default '', alter column name set not null;
update public.operations set operation_amount = 0 where operation_amount is null;
alter table public.operations alter column operation_amount set default 0, alter column operation_amount set not null;
update public.operations set driver_amount = 0 where driver_amount is null;
alter table public.operations alter column driver_amount set default 0, alter column driver_amount set not null;
update public.operations set toll_amount = 0 where toll_amount is null;
alter table public.operations alter column toll_amount set default 0, alter column toll_amount set not null;
update public.operations set net_operation = 0 where net_operation is null;
alter table public.operations alter column net_operation set default 0, alter column net_operation set not null;
update public.driver_expenses set amount = 0 where amount is null;
alter table public.driver_expenses alter column amount set default 0, alter column amount set not null;
update public.maintenance set amount = 0 where amount is null;
alter table public.maintenance alter column amount set default 0, alter column amount set not null;
update public.wallet_transactions set amount = 0 where amount is null;
alter table public.wallet_transactions alter column amount set default 0, alter column amount set not null;
update public.driver_payments set amount = 0 where amount is null;
alter table public.driver_payments alter column amount set default 0, alter column amount set not null;
update public.weekly_settlements set driver_id = '' where driver_id is null;
alter table public.weekly_settlements alter column driver_id set default '', alter column driver_id set not null;
update public.hotel_work set worker_name = '' where worker_name is null;
alter table public.hotel_work alter column worker_name set default '', alter column worker_name set not null;
update public.hotel_work set hotel_name = '' where hotel_name is null;
alter table public.hotel_work alter column hotel_name set default '', alter column hotel_name set not null;
update public.hotel_work set days_count = 1 where days_count is null;
alter table public.hotel_work alter column days_count set default 1, alter column days_count set not null;
update public.hotel_work set daily_rate = 0 where daily_rate is null;
alter table public.hotel_work alter column daily_rate set default 0, alter column daily_rate set not null;
update public.hotel_work set total_amount = 0 where total_amount is null;
alter table public.hotel_work alter column total_amount set default 0, alter column total_amount set not null;
update public.hotel_work set paid_amount = 0 where paid_amount is null;
alter table public.hotel_work alter column paid_amount set default 0, alter column paid_amount set not null;
update public.hotel_work set remaining_amount = 0 where remaining_amount is null;
alter table public.hotel_work alter column remaining_amount set default 0, alter column remaining_amount set not null;
update public.hotel_fuel set worker_name = '' where worker_name is null;
alter table public.hotel_fuel alter column worker_name set default '', alter column worker_name set not null;
update public.hotel_fuel set fuel_liters = 0 where fuel_liters is null;
alter table public.hotel_fuel alter column fuel_liters set default 0, alter column fuel_liters set not null;
update public.hotel_fuel set total_cost = 0 where total_cost is null;
alter table public.hotel_fuel alter column total_cost set default 0, alter column total_cost set not null;
update public.hotel_vehicle_expenses set hotel_name = '' where hotel_name is null;
alter table public.hotel_vehicle_expenses alter column hotel_name set default '', alter column hotel_name set not null;
update public.hotel_vehicle_expenses set vehicle_name = '' where vehicle_name is null;
alter table public.hotel_vehicle_expenses alter column vehicle_name set default '', alter column vehicle_name set not null;
update public.hotel_vehicle_expenses set description = '' where description is null;
alter table public.hotel_vehicle_expenses alter column description set default '', alter column description set not null;
update public.hotel_vehicle_expenses set amount = 0 where amount is null;
alter table public.hotel_vehicle_expenses alter column amount set default 0, alter column amount set not null;
update public.hotel_driver_advances set worker_name = '' where worker_name is null;
alter table public.hotel_driver_advances alter column worker_name set default '', alter column worker_name set not null;
update public.hotel_driver_advances set hotel_name = '' where hotel_name is null;
alter table public.hotel_driver_advances alter column hotel_name set default '', alter column hotel_name set not null;
update public.hotel_driver_advances set amount = 0 where amount is null;
alter table public.hotel_driver_advances alter column amount set default 0, alter column amount set not null;
update public.fuel_station_settings set station_name = 'محطة موبيل اجا' where station_name is null;
alter table public.fuel_station_settings alter column station_name set default 'محطة موبيل اجا', alter column station_name set not null;
update public.fuel_station_settings set opening_balance = 0 where opening_balance is null;
alter table public.fuel_station_settings alter column opening_balance set default 0, alter column opening_balance set not null;
update public.fuel_station_settings set fuel_price_per_liter = 20.5 where fuel_price_per_liter is null;
alter table public.fuel_station_settings alter column fuel_price_per_liter set default 20.5, alter column fuel_price_per_liter set not null;
update public.fuel_station_payments set amount = 0 where amount is null;
alter table public.fuel_station_payments alter column amount set default 0, alter column amount set not null;
update public.fuel_station_oil_entries set jerricans_count = 0 where jerricans_count is null;
alter table public.fuel_station_oil_entries alter column jerricans_count set default 0, alter column jerricans_count set not null;
update public.fuel_station_oil_entries set price_per_jerrican = 0 where price_per_jerrican is null;
alter table public.fuel_station_oil_entries alter column price_per_jerrican set default 0, alter column price_per_jerrican set not null;
update public.fuel_station_oil_entries set total_price = 0 where total_price is null;
alter table public.fuel_station_oil_entries alter column total_price set default 0, alter column total_price set not null;
update public.external_weekly_settlements set title = 'كشف حساب سيارات الخارج الأسبوعي' where title is null;
alter table public.external_weekly_settlements alter column title set default 'كشف حساب سيارات الخارج الأسبوعي', alter column title set not null;
update public.trip_bookings set route = '' where route is null;
alter table public.trip_bookings alter column route set default '', alter column route set not null;
update public.trip_external_fleet set driver_name = '' where driver_name is null;
alter table public.trip_external_fleet alter column driver_name set default '', alter column driver_name set not null;
update public.trip_external_fleet set vehicle_name = '' where vehicle_name is null;
alter table public.trip_external_fleet alter column vehicle_name set default '', alter column vehicle_name set not null;
update public.student_subscriptions set student_name = '' where student_name is null;
alter table public.student_subscriptions alter column student_name set default '', alter column student_name set not null;
update public.student_subscriptions set amount = 0 where amount is null;
alter table public.student_subscriptions alter column amount set default 0, alter column amount set not null;
update public.student_subscriptions set paid_amount = 0 where paid_amount is null;
alter table public.student_subscriptions alter column paid_amount set default 0, alter column paid_amount set not null;
update public.student_subscriptions set id_card_delivered = false where id_card_delivered is null;
alter table public.student_subscriptions alter column id_card_delivered set default false, alter column id_card_delivered set not null;
update public.student_subscriptions set created_at = now() where created_at is null;
alter table public.student_subscriptions alter column created_at set default now(), alter column created_at set not null;
update public.sync_logs set sync_type = 'google_drive_daily' where sync_type is null;
alter table public.sync_logs alter column sync_type set default 'google_drive_daily', alter column sync_type set not null;
update public.sync_logs set month = '' where month is null;
alter table public.sync_logs alter column month set default '', alter column month set not null;
update public.sync_logs set status = 'success' where status is null;
alter table public.sync_logs alter column status set default 'success', alter column status set not null;
update public.app_users set role = 'staff' where role is null;
alter table public.app_users alter column role set default 'staff', alter column role set not null;
update public.app_users set sections = '{}'::text[] where sections is null;
alter table public.app_users alter column sections set default '{}'::text[], alter column sections set not null;
update public.app_users set active = true where active is null;
alter table public.app_users alter column active set default true, alter column active set not null;
update public.app_users set approval_status = 'approved'
 where approval_status is null or approval_status not in ('pending','approved','rejected');
alter table public.app_users alter column approval_status set default 'approved',
  alter column approval_status set not null;
update public.app_users set created_at = now() where created_at is null;
alter table public.app_users alter column created_at set default now(), alter column created_at set not null;
update public.audit_log set at = now() where at is null;
alter table public.audit_log alter column at set default now(), alter column at set not null;
update public.audit_log set table_name = '' where table_name is null;
alter table public.audit_log alter column table_name set default '', alter column table_name set not null;
update public.audit_log set action = '' where action is null;
alter table public.audit_log alter column action set default '', alter column action set not null;
-- 3) Defensive cleanup of disposable-but-possibly-dirty rows -----------------
-- app_users: emails are identity, so they are stored lower-case only.
update public.app_users set email = lower(btrim(email)) where email <> lower(btrim(email));
-- Duplicate emails differing only by case: keep the admin/active row.
delete from public.app_users a using public.app_users b
 where a.email = b.email and a.ctid < b.ctid
   and (b.role = 'admin' or a.role <> 'admin');
-- Duplicate user_id links: keep the first, unlink the rest.
update public.app_users u set user_id = null
 where user_id is not null and exists (
   select 1 from public.app_users o
    where o.user_id = u.user_id and o.email < u.email);
update public.app_users set sections = '{}' where sections is null;

-- Empty-string references become NULL (the app uses '' as "none" in places),
-- and references to rows that no longer exist are unlinked, so the foreign
-- keys below can be added without failing on dirty experimental data.
update public.drivers set default_vehicle_id = null
 where default_vehicle_id is not null and (btrim(default_vehicle_id) = ''
    or not exists (select 1 from public.vehicles v where v.id = drivers.default_vehicle_id));
update public.vehicles set driver_id = null
 where driver_id is not null and (btrim(driver_id) = ''
    or not exists (select 1 from public.drivers d where d.id = vehicles.driver_id));
update public.vehicles set university_id = null
 where university_id is not null and (btrim(university_id) = ''
    or not exists (select 1 from public.universities u where u.id = vehicles.university_id));
update public.operations set driver_id = null
 where driver_id is not null and (btrim(driver_id) = ''
    or not exists (select 1 from public.drivers d where d.id = operations.driver_id));
update public.operations set vehicle_id = null
 where vehicle_id is not null and (btrim(vehicle_id) = ''
    or not exists (select 1 from public.vehicles v where v.id = operations.vehicle_id));
update public.operations set university_id = null
 where university_id is not null and (btrim(university_id) = ''
    or not exists (select 1 from public.universities u where u.id = operations.university_id));
update public.driver_expenses set driver_id = null
 where driver_id is not null and (btrim(driver_id) = ''
    or not exists (select 1 from public.drivers d where d.id = driver_expenses.driver_id));
update public.driver_expenses set vehicle_id = null
 where vehicle_id is not null and (btrim(vehicle_id) = ''
    or not exists (select 1 from public.vehicles v where v.id = driver_expenses.vehicle_id));
update public.maintenance set vehicle_id = null
 where vehicle_id is not null and (btrim(vehicle_id) = ''
    or not exists (select 1 from public.vehicles v where v.id = maintenance.vehicle_id));
update public.wallet_transactions set driver_id = null
 where driver_id is not null and (btrim(driver_id) = ''
    or not exists (select 1 from public.drivers d where d.id = wallet_transactions.driver_id));
update public.driver_payments set driver_id = null
 where driver_id is not null and (btrim(driver_id) = ''
    or not exists (select 1 from public.drivers d where d.id = driver_payments.driver_id));
update public.driver_payments set wallet_transaction_id = null
 where wallet_transaction_id is not null and (btrim(wallet_transaction_id) = ''
    or not exists (select 1 from public.wallet_transactions w where w.id = driver_payments.wallet_transaction_id));
update public.driver_payments set settlement_id = null
 where settlement_id is not null and (btrim(settlement_id) = ''
    or not exists (select 1 from public.weekly_settlements s where s.id = driver_payments.settlement_id));
update public.driver_payments set deducted_settlement_id = null
 where deducted_settlement_id is not null and (btrim(deducted_settlement_id) = ''
    or not exists (select 1 from public.weekly_settlements s where s.id = driver_payments.deducted_settlement_id));
update public.hotel_work set driver_id = null
 where driver_id is not null and (btrim(driver_id) = ''
    or not exists (select 1 from public.drivers d where d.id = hotel_work.driver_id));
update public.hotel_fuel set driver_id = null
 where driver_id is not null and (btrim(driver_id) = ''
    or not exists (select 1 from public.drivers d where d.id = hotel_fuel.driver_id));
update public.hotel_vehicle_expenses set vehicle_id = null
 where vehicle_id is not null and (btrim(vehicle_id) = ''
    or not exists (select 1 from public.vehicles v where v.id = hotel_vehicle_expenses.vehicle_id));
update public.hotel_vehicle_expenses set driver_id = null
 where driver_id is not null and (btrim(driver_id) = ''
    or not exists (select 1 from public.drivers d where d.id = hotel_vehicle_expenses.driver_id));
update public.hotel_driver_advances set work_record_id = null
 where work_record_id is not null and (btrim(work_record_id) = ''
    or not exists (select 1 from public.hotel_work h where h.id = hotel_driver_advances.work_record_id));
update public.fuel_station_oil_entries set vehicle_id = null
 where vehicle_id is not null and (btrim(vehicle_id) = ''
    or not exists (select 1 from public.vehicles v where v.id = fuel_station_oil_entries.vehicle_id));
update public.fuel_station_oil_entries set driver_id = null
 where driver_id is not null and (btrim(driver_id) = ''
    or not exists (select 1 from public.drivers d where d.id = fuel_station_oil_entries.driver_id));

update public.student_withdrawals set subscription_id = null
 where subscription_id is not null and (btrim(subscription_id) = ''
    or not exists (select 1 from public.student_subscriptions s where s.id = student_withdrawals.subscription_id));
update public.form_registrations set matched_subscription_id = null
 where matched_subscription_id is not null and (btrim(matched_subscription_id) = ''
    or not exists (select 1 from public.student_subscriptions s where s.id = form_registrations.matched_subscription_id));

-- Duplicate plates (normalized): keep the first vehicle, blank the rest.
update public.vehicles v set plate_number = ''
 where btrim(coalesce(v.plate_number,'')) <> '' and exists (
   select 1 from public.vehicles o
    where o.id < v.id
      and lower(regexp_replace(o.plate_number,'[\s\-_.]','','g'))
        = lower(regexp_replace(v.plate_number,'[\s\-_.]','','g')));
-- Duplicate settlements for one driver-week: keep the latest approved.
delete from public.weekly_settlements s using public.weekly_settlements o
 where s.driver_id = o.driver_id and s.start_date = o.start_date
   and s.end_date = o.end_date
   and (coalesce(o.approved_at, o.created_at) > coalesce(s.approved_at, s.created_at)
        or (coalesce(o.approved_at, o.created_at) = coalesce(s.approved_at, s.created_at) and o.id > s.id));

-- 4) Constraints --------------------------------------------------------------
-- Helper: add a constraint only if missing (idempotent re-runs).
create or replace function public._add_constraint(p_table text, p_name text, p_def text)
returns void language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from pg_constraint where conname = p_name
                  and conrelid = ('public.' || p_table)::regclass) then
    execute format('alter table public.%I add constraint %I %s', p_table, p_name, p_def);
  end if;
end $$;

-- Foreign keys: ON DELETE SET NULL everywhere the app unlinks on delete,
-- except driver_payments.driver_id CASCADE (the app deletes a driver's
-- payments with the driver). weekly_settlements.driver_id deliberately has
-- no FK: settlement history must survive driver deletion, and the unique
-- constraint below is what prevents duplicate approval.
select public._add_constraint('drivers','drivers_default_vehicle_fk',
  'foreign key (default_vehicle_id) references public.vehicles(id) on delete set null');
select public._add_constraint('vehicles','vehicles_driver_fk',
  'foreign key (driver_id) references public.drivers(id) on delete set null');
select public._add_constraint('vehicles','vehicles_university_fk',
  'foreign key (university_id) references public.universities(id) on delete set null');
select public._add_constraint('operations','operations_driver_fk',
  'foreign key (driver_id) references public.drivers(id) on delete set null');
select public._add_constraint('operations','operations_vehicle_fk',
  'foreign key (vehicle_id) references public.vehicles(id) on delete set null');
select public._add_constraint('operations','operations_university_fk',
  'foreign key (university_id) references public.universities(id) on delete set null');
select public._add_constraint('driver_expenses','driver_expenses_driver_fk',
  'foreign key (driver_id) references public.drivers(id) on delete set null');
select public._add_constraint('driver_expenses','driver_expenses_vehicle_fk',
  'foreign key (vehicle_id) references public.vehicles(id) on delete set null');
select public._add_constraint('maintenance','maintenance_vehicle_fk',
  'foreign key (vehicle_id) references public.vehicles(id) on delete set null');
select public._add_constraint('wallet_transactions','wallet_transactions_driver_fk',
  'foreign key (driver_id) references public.drivers(id) on delete set null');
select public._add_constraint('driver_payments','driver_payments_driver_fk',
  'foreign key (driver_id) references public.drivers(id) on delete cascade');
select public._add_constraint('driver_payments','driver_payments_wallet_fk',
  'foreign key (wallet_transaction_id) references public.wallet_transactions(id) on delete set null');
select public._add_constraint('driver_payments','driver_payments_settlement_fk',
  'foreign key (settlement_id) references public.weekly_settlements(id) on delete set null');
select public._add_constraint('driver_payments','driver_payments_deducted_settlement_fk',
  'foreign key (deducted_settlement_id) references public.weekly_settlements(id) on delete set null');
select public._add_constraint('hotel_work','hotel_work_driver_fk',
  'foreign key (driver_id) references public.drivers(id) on delete set null');
select public._add_constraint('hotel_fuel','hotel_fuel_driver_fk',
  'foreign key (driver_id) references public.drivers(id) on delete set null');
select public._add_constraint('hotel_vehicle_expenses','hotel_vehicle_expenses_vehicle_fk',
  'foreign key (vehicle_id) references public.vehicles(id) on delete set null');
select public._add_constraint('hotel_vehicle_expenses','hotel_vehicle_expenses_driver_fk',
  'foreign key (driver_id) references public.drivers(id) on delete set null');
select public._add_constraint('hotel_driver_advances','hotel_driver_advances_work_fk',
  'foreign key (work_record_id) references public.hotel_work(id) on delete set null');
select public._add_constraint('fuel_station_oil_entries','fuel_station_oil_entries_vehicle_fk',
  'foreign key (vehicle_id) references public.vehicles(id) on delete set null');
select public._add_constraint('fuel_station_oil_entries','fuel_station_oil_entries_driver_fk',
  'foreign key (driver_id) references public.drivers(id) on delete set null');
-- University subscriptions: a term is never deleted out from under its rows
-- (restrict), while a deleted subscription only unlinks withdrawals/form rows.
select public._add_constraint('student_subscriptions','student_subscriptions_term_fk',
  'foreign key (term_id) references public.academic_terms(id) on delete restrict');
select public._add_constraint('student_withdrawals','student_withdrawals_term_fk',
  'foreign key (term_id) references public.academic_terms(id) on delete restrict');
select public._add_constraint('student_withdrawals','student_withdrawals_subscription_fk',
  'foreign key (subscription_id) references public.student_subscriptions(id) on delete set null');
select public._add_constraint('university_expenses','university_expenses_term_fk',
  'foreign key (term_id) references public.academic_terms(id) on delete restrict');
select public._add_constraint('external_debts','external_debts_term_fk',
  'foreign key (term_id) references public.academic_terms(id) on delete set null');
select public._add_constraint('university_expense_items','university_expense_items_term_fk',
  'foreign key (term_id) references public.academic_terms(id) on delete restrict');
select public._add_constraint('post_cheque_withdrawals','post_cheque_withdrawals_term_fk',
  'foreign key (term_id) references public.academic_terms(id) on delete restrict');
select public._add_constraint('form_registrations','form_registrations_term_fk',
  'foreign key (term_id) references public.academic_terms(id) on delete restrict');
select public._add_constraint('form_registrations','form_registrations_matched_fk',
  'foreign key (matched_subscription_id) references public.student_subscriptions(id) on delete set null');

-- Money/amount checks. NOT VALID: enforced on every new/updated row, but
-- pre-existing dirty experimental rows cannot make this file fail. Validate
-- later, once data is clean, with: alter table ... validate constraint ...;
select public._add_constraint('operations','operations_amounts_not_negative',
  'check (operation_amount >= 0 and driver_amount >= 0 and toll_amount >= 0 and fuel_liters >= 0 and fuel_price_per_liter >= 0 and fuel_smoke_per_liter >= 0) not valid');
select public._add_constraint('driver_expenses','driver_expenses_amount_not_negative',
  'check (amount >= 0) not valid');
select public._add_constraint('driver_payments','driver_payments_amount_not_negative',
  'check (amount >= 0) not valid');
select public._add_constraint('wallet_transactions','wallet_transactions_amount_not_negative',
  'check (amount >= 0 and coalesce(service_fee,0) >= 0) not valid');
select public._add_constraint('maintenance','maintenance_amount_not_negative',
  'check (amount >= 0) not valid');
select public._add_constraint('hotel_work','hotel_work_amounts_not_negative',
  'check (days_count >= 0 and daily_rate >= 0 and total_amount >= 0 and paid_amount >= 0) not valid');
select public._add_constraint('hotel_fuel','hotel_fuel_amounts_not_negative',
  'check (fuel_liters >= 0 and total_cost >= 0) not valid');
select public._add_constraint('hotel_vehicle_expenses','hotel_vehicle_expenses_amount_not_negative',
  'check (amount >= 0) not valid');
select public._add_constraint('hotel_driver_advances','hotel_driver_advances_amount_not_negative',
  'check (amount >= 0) not valid');
select public._add_constraint('fuel_station_payments','fuel_station_payments_amount_not_negative',
  'check (amount >= 0) not valid');
select public._add_constraint('fuel_station_oil_entries','fuel_station_oil_entries_amounts_not_negative',
  'check (jerricans_count >= 0 and price_per_jerrican >= 0 and total_price >= 0) not valid');
select public._add_constraint('weekly_settlements','weekly_settlements_amounts_not_negative',
  'check (gross_due >= 0 and advances_deducted >= 0 and advances_carried_over >= 0) not valid');
select public._add_constraint('trip_bookings','trip_bookings_amounts_not_negative',
  'check (vehicles_count >= 0 and vehicle_rate >= 0 and total_amount >= 0 and deposit_amount >= 0) not valid');
-- paid_amount may exceed amount (a student overpaid); remaining goes negative.
select public._add_constraint('student_subscriptions','student_subscriptions_amounts_valid',
  'check (amount >= 0 and paid_amount >= 0 and later_paid_amount >= 0) not valid');
select public._add_constraint('student_withdrawals','student_withdrawals_amounts_valid',
  'check (paid_amount >= 0 and refunded_amount >= 0) not valid');
select public._add_constraint('university_expenses','university_expenses_amount_not_negative',
  'check (amount >= 0) not valid');
select public._add_constraint('external_debts','external_debts_amount_not_negative',
  'check (amount >= 0) not valid');
select public._add_constraint('academic_terms','academic_terms_name_present',
  'check (btrim(name) <> '''') not valid');
-- net_paid / remaining_amount / balance_after may legitimately be negative
-- (driver owes the company), so they are deliberately not constrained.

-- Date-range and enum-ish checks (NOT VALID for the same dirty-data reason;
-- status/type vocabularies in the app include Arabic variants, so only the
-- closed sets the code actually writes are constrained).
select public._add_constraint('weekly_settlements','weekly_settlements_range_valid',
  'check (end_date >= start_date) not valid');
select public._add_constraint('hotel_work','hotel_work_range_valid',
  'check (end_date >= start_date) not valid');
select public._add_constraint('trip_bookings','trip_bookings_range_valid',
  'check (trip_end_date >= trip_start_date) not valid');
select public._add_constraint('app_users','app_users_role_valid',
  'check (role in (''admin'',''staff'',''manager''))');
select public._add_constraint('app_users','app_users_approval_status_valid',
  'check (approval_status in (''pending'',''approved'',''rejected''))');
select public._add_constraint('app_users','app_users_pending_inactive',
  'check (approval_status = ''approved'' or active = false)');
select public._add_constraint('app_users','app_users_account_type_valid',
  'check (account_type in (''user'',''supervisor'')) not valid');
select public._add_constraint('app_users','app_users_username_valid',
  'check (username is null or (username = lower(username) and username ~ ''^[a-z0-9]{4,30}$'' and username ~ ''[a-z]'' and (account_type = ''supervisor'' or username ~ ''[0-9]''))) not valid');
select public._add_constraint('app_users','app_users_email_lower',
  'check (email = lower(btrim(email)) and position(''@'' in email) > 1) not valid');
select public._add_constraint('app_users','app_users_sections_known',
  'check (sections <@ array[''universities'',''trip_booking'',''external_weekly'',''driver_expenses'',''weekly_settlements'',''wallet'',''fuel_station'',''drivers'',''maintenance'',''hotels'',''reports'',''settings'',''supervisor'']::text[]) not valid');
select public._add_constraint('audit_log','audit_log_action_valid',
  'check (action in (''insert'',''update'',''delete'')) not valid');

-- One settlement per driver-week, one vehicle per normalized plate,
-- one app_users row per auth user.
select public._add_constraint('weekly_settlements','weekly_settlements_driver_week_unique',
  'unique (driver_id, start_date, end_date)');
create unique index if not exists vehicles_plate_unique on public.vehicles
  (lower(regexp_replace(plate_number,'[\s\-_.]','','g')))
  where btrim(coalesce(plate_number,'')) <> '';
create unique index if not exists app_users_user_id_unique on public.app_users (user_id)
  where user_id is not null;
create unique index if not exists app_users_username_unique on public.app_users (lower(username))
  where username is not null;

-- Performance indexes (the ones the app's filters/orders actually use).
create index if not exists idx_operations_date_driver on public.operations(date, driver_id);
create index if not exists idx_operations_vehicle_date on public.operations(vehicle_id, date);
create index if not exists idx_driver_expenses_date_driver on public.driver_expenses(date desc, driver_id);
create index if not exists idx_driver_payments_date_driver on public.driver_payments(date desc, driver_id);
create index if not exists idx_driver_payments_settlement on public.driver_payments(settlement_id);
create index if not exists idx_driver_payments_outstanding on public.driver_payments(driver_id, date) where is_repaid = false;
create index if not exists idx_maintenance_date_vehicle on public.maintenance(date desc, vehicle_id);
create index if not exists idx_wallet_date on public.wallet_transactions(date, created_at);
create index if not exists idx_weekly_settlements_driver on public.weekly_settlements(driver_id, start_date);
create index if not exists idx_hotel_work_start on public.hotel_work(start_date desc, hotel_name);
create index if not exists idx_hotel_fuel_date on public.hotel_fuel(date desc, hotel_name);
create index if not exists idx_hotel_vehicle_expenses_date on public.hotel_vehicle_expenses(date desc, hotel_name);
create index if not exists idx_hotel_driver_advances_date on public.hotel_driver_advances(date desc, hotel_name);
create index if not exists idx_fuel_station_payments_date on public.fuel_station_payments(date desc);
create index if not exists idx_fuel_station_oil_date on public.fuel_station_oil_entries(date desc, vehicle_id);
create index if not exists idx_trip_bookings_start on public.trip_bookings(trip_start_date desc);
create index if not exists idx_student_subscriptions_date on public.student_subscriptions(date desc, student_name);
create index if not exists idx_student_subscriptions_term on public.student_subscriptions(term_id, date desc);
create index if not exists idx_student_subscriptions_phone on public.student_subscriptions(phone);
create index if not exists idx_student_withdrawals_term on public.student_withdrawals(term_id, date desc);
create index if not exists idx_university_expenses_term on public.university_expenses(term_id, category, date desc);
create index if not exists idx_external_debts_term on public.external_debts(term_id, is_settled);
create unique index if not exists university_expense_items_term_name_unique
  on public.university_expense_items(term_id, name);
create index if not exists idx_post_cheque_withdrawals_term
  on public.post_cheque_withdrawals(term_id, date desc);
create index if not exists idx_form_registrations_term on public.form_registrations(term_id, submitted_at desc);
create index if not exists idx_form_registrations_phone on public.form_registrations(phone);
-- Re-importing the same workbook must not duplicate rows.
create unique index if not exists student_subscriptions_import_key_unique
  on public.student_subscriptions(term_id, import_key) where btrim(coalesce(import_key,'')) <> '';
create unique index if not exists student_withdrawals_import_key_unique
  on public.student_withdrawals(term_id, import_key) where btrim(coalesce(import_key,'')) <> '';
create unique index if not exists university_expenses_import_key_unique
  on public.university_expenses(term_id, import_key) where btrim(coalesce(import_key,'')) <> '';
create unique index if not exists external_debts_import_key_unique
  on public.external_debts(term_id, import_key) where btrim(coalesce(import_key,'')) <> '';
create unique index if not exists form_registrations_import_key_unique
  on public.form_registrations(term_id, import_key) where btrim(coalesce(import_key,'')) <> '';
create index if not exists idx_audit_log_at on public.audit_log(at desc);
create index if not exists idx_audit_log_table_row on public.audit_log(table_name, row_id);
create index if not exists idx_audit_log_actor on public.audit_log(actor_email, at desc);
create index if not exists idx_audit_log_group on public.audit_log(group_id) where group_id <> '';

-- 5) Access-control helpers ---------------------------------------------------
-- Owner email is hardcoded (same as src/services/accessControl.ts) so no
-- table mistake can lock the owner out. Owner-only sections (audit_log,
-- sheet_reconciliation, student_dispatch) are never grantable: can() denies
-- them to every non-owner, even admins, matching the app.
create or replace function public.current_email()
returns text language sql stable set search_path = public as $$
  select nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '')
$$;

create or replace function public.is_owner()
returns boolean language sql stable set search_path = public as $$
  select public.current_email() = 'marseilletravel.a@gmail.com'
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_owner() or exists (
    select 1 from public.app_users u
     where u.email = public.current_email() and u.active
       and u.approval_status = 'approved' and u.role = 'admin')
$$;

create or replace function public.is_manager()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.app_users u
     where u.email = public.current_email() and u.active
       and u.approval_status = 'approved' and u.role = 'manager')
$$;

create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_owner() or exists (
    select 1 from public.app_users u
     where u.email = public.current_email() and u.active
       and u.approval_status = 'approved')
$$;

create or replace function public.can(p_section text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    -- Manager: whole-company reports, read-only. can() is true for reports
    -- (select allowances) and false for every write section.
    when public.is_manager() then p_section = 'reports'
    when p_section in ('audit_log','sheet_reconciliation','student_dispatch')
      then public.is_owner()
    when public.is_admin() then true
    else exists (
      select 1 from public.app_users u
       where u.email = public.current_email() and u.active
         and u.approval_status = 'approved'
         and p_section = any (u.sections))
  end
$$;

create or replace function public.touch_last_seen()
returns void language sql security definer set search_path = public as $$
  update public.app_users set last_seen_at = now()
   where email = public.current_email() and active and approval_status = 'approved'
$$;

create or replace function public.issue_student_card(p_subscription_id text, p_token text)
returns public.student_cards
language plpgsql security definer set search_path = public as $$
declare
  v_card public.student_cards;
begin
  perform set_config('statement_timeout', '30s', true);
  if not public.is_owner() then
    raise exception 'إصدار الكارنيهات لصاحب المنظومة بس.';
  end if;
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{32,128}$' then
    raise exception 'رمز الكارنيه غير صالح.';
  end if;
  if not exists (select 1 from public.student_subscriptions where id = p_subscription_id) then
    raise exception 'الاشتراك مش موجود.';
  end if;
  update public.student_cards
     set status = 'revoked', revoked_at = now(), updated_at = now()
   where subscription_id = p_subscription_id and status = 'active';
  insert into public.student_cards (subscription_id, token, status, issued_at)
  values (p_subscription_id, p_token, 'active', now())
  returning * into v_card;
  return v_card;
end $$;

create or replace function public.revoke_student_card(p_subscription_id text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then
    raise exception 'إلغاء الكارنيهات لصاحب المنظومة بس.';
  end if;
  update public.student_cards
     set status = 'revoked', revoked_at = now(), updated_at = now()
   where subscription_id = p_subscription_id and status = 'active';
end $$;


-- Photo matching keys, mirroring src/utils/studentPhoto.ts: a form
-- response seeded from the workbook has no matched_subscription_id, so
-- the scan finds its photo by mobile, then by normalized name.
create or replace function public._photo_phone_key(p_phone text)
returns text language sql immutable as $$
  select case
    when d like '0020%' then substr(d, 5)
    when length(d) = 12 and d like '20%' then substr(d, 3)
    when length(d) = 10 and d like '1%' then '0' || d
    else d end
  from (select regexp_replace(
      translate(coalesce(p_phone, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'),
      '\D', '', 'g') as d) t;
$$;

create or replace function public._photo_name_key(p_name text)
returns text language sql immutable as $$
  select lower(regexp_replace(
    translate(btrim(coalesce(p_name, '')), 'أإآٱةىـ', 'ااااهي'),
    '\s+', ' ', 'g'));
$$;

-- The form photo for a subscription with no photo of its own and no
-- linked response: same term, same mobile first, then same name, and
-- only when every match agrees on one photo (never a wrong student).
create or replace function public._form_photo_for(p_sub public.student_subscriptions)
returns text language sql stable as $$
  select coalesce(
    (select case when count(distinct f.photo_url) = 1 then max(f.photo_url) else '' end
       from public.form_registrations f
      where coalesce(f.term_id, '') = coalesce(p_sub.term_id, '')
        and btrim(coalesce(f.photo_url, '')) <> ''
        and public._photo_phone_key(f.phone) <> ''
        and public._photo_phone_key(f.phone) = public._photo_phone_key(p_sub.phone)),
    '');
$$;

create or replace function public._form_photo_by_name(p_sub public.student_subscriptions)
returns text language sql stable as $$
  select coalesce(
    (select case when count(distinct f.photo_url) = 1 then max(f.photo_url) else '' end
       from public.form_registrations f
      where coalesce(f.term_id, '') = coalesce(p_sub.term_id, '')
        and btrim(coalesce(f.photo_url, '')) <> ''
        and public._photo_name_key(f.student_name) = public._photo_name_key(p_sub.student_name)),
    '');
$$;

create or replace function public.verify_student_card(p_token text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_card public.student_cards;
  v_sub public.student_subscriptions;
  v_term public.academic_terms;
  v_photo text := '';
  v_status text := '';
  v_result text := 'invalid';
  v_previous timestamptz;
  v_count_today integer := 0;
  v_duplicate boolean := false;
  v_now timestamptz := now();
begin
  if p_token is not null and p_token ~ '^[A-Za-z0-9_-]{32,128}$' then
    select * into v_card from public.student_cards where token = p_token;
  end if;

  if v_card.id is null then
    -- Public endpoint: never log unknown/malformed tokens, or anyone could
    -- fill card_scans endlessly with invented tokens.
    return jsonb_build_object(
      'found', false, 'valid', false, 'card_status', 'invalid',
      'scanned_at', v_now, 'scan_count_today', 0, 'duplicate_warning', false);
  end if;

  select * into v_sub from public.student_subscriptions where id = v_card.subscription_id;
  select * into v_term from public.academic_terms where id = v_sub.term_id;

  v_photo := coalesce(nullif(btrim(coalesce(v_sub.photo_url, '')), ''), '');
  if v_photo = '' then
    select coalesce(f.photo_url, '') into v_photo
      from public.form_registrations f
     where f.matched_subscription_id = v_sub.id
       and btrim(coalesce(f.photo_url, '')) <> ''
     order by f.created_at desc
     limit 1;
    v_photo := coalesce(v_photo, '');
  end if;
  if v_photo = '' then
    v_photo := public._form_photo_for(v_sub);
  end if;
  if v_photo = '' then
    v_photo := public._form_photo_by_name(v_sub);
  end if;

  if coalesce(v_sub.registration_status, '') like '%سحب%'
     or exists (select 1 from public.student_withdrawals w
                 where w.subscription_id = v_sub.id) then
    v_status := 'withdrawn';
  elsif coalesce(v_sub.paid_amount, 0) >= coalesce(v_sub.amount, 0)
        and (coalesce(v_sub.amount, 0) > 0 or coalesce(v_sub.paid_amount, 0) > 0) then
    v_status := 'settled';
  else
    v_status := 'remaining';
  end if;

  v_result := case
    when v_card.status <> 'active' then 'revoked'
    when v_term.id is not null and not coalesce(v_term.is_active, false) then 'inactive_term'
    else 'valid'
  end;

  -- Only a valid scan is logged (and can raise the duplicate warning):
  -- revoked / inactive-term cards return without writing, so a copied old
  -- card cannot spam the log either. A repeat of the same card within
  -- 2 minutes (refresh, double-tap, or spam) is the same scan event: it
  -- still verifies, but writes no new row and raises no warning. The
  -- advisory lock serializes concurrent scans of one card so the
  -- check-then-insert cannot be raced into duplicate rows.
  if v_result = 'valid' then
    perform pg_advisory_xact_lock(hashtext('card_scan:' || v_card.id));
    select max(scanned_at), count(*) filter (
             where (scanned_at at time zone 'Africa/Cairo')::date
                 = (v_now at time zone 'Africa/Cairo')::date)
      into v_previous, v_count_today
      from public.card_scans
     where card_id = v_card.id and result = 'valid';
    if v_previous is null or v_now - v_previous >= interval '2 minutes' then
      v_duplicate := v_previous is not null
                     and v_now - v_previous < interval '12 hours'
                     and v_now >= v_previous;
      insert into public.card_scans
        (card_id, subscription_id, token_hash, result, duplicate_warning, scanned_at)
      values
        (v_card.id, v_sub.id, md5(p_token), v_result, v_duplicate, v_now);
      v_count_today := coalesce(v_count_today, 0) + 1;
    else
      v_count_today := coalesce(v_count_today, 0);
    end if;
  end if;

  return jsonb_build_object(
    'found', true,
    'valid', v_result = 'valid',
    'card_status', v_card.status,
    'student_name', coalesce(v_sub.student_name, ''),
    'photo_url', v_photo,
    'university', coalesce(v_sub.university, ''),
    'subscription_type', coalesce(v_sub.subscription_type, ''),
    'term_name', coalesce(v_term.name, ''),
    'term_year', coalesce(v_term.academic_year, ''),
    'term_active', coalesce(v_term.is_active, false),
    'subscription_status', v_status,
    'registered', v_sub.id is not null and v_status <> 'withdrawn',
    'serial', v_card.serial,
    'issued_at', v_card.issued_at,
    'scanned_at', v_now,
    'previous_scan_at', v_previous,
    'scan_count_today', v_count_today,
    'duplicate_warning', v_duplicate);
end $$;

create or replace function public.supervisor_verify_student_card(p_input text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_card public.student_cards;
  v_sub public.student_subscriptions;
  v_term public.academic_terms;
  v_photo text := '';
  v_status text := '';
  v_result text := 'invalid';
  v_previous timestamptz;
  v_count_today integer := 0;
  v_duplicate boolean := false;
  v_previous_supervisor text := '';
  v_previous_supervisor_name text := '';
  v_now timestamptz := now();
  v_input text := btrim(coalesce(p_input, ''));
  v_supervisor text := public.current_email();
  v_phone text := '';
  v_payment_date date;
  v_price numeric := 0;
  v_paid numeric := 0;
  v_remaining numeric := 0;
begin
  -- Supervisor page only: owner/admin, or staff granted the supervisor
  -- section. Re-checked here so the screen gate is never the security.
  if v_supervisor is null or not public.can('supervisor') then
    raise exception 'الحساب ده مش واخد صلاحية مسح كارنيهات الطلاب.';
  end if;

  if v_input ~ '^[A-Za-z0-9_-]{32,128}$' then
    select * into v_card from public.student_cards where token = v_input;
  elsif upper(v_input) ~ '^MT[0-9]{6}$' then
    -- MT + 6 digits: the digits are the unique card serial (Ahmed, 2026-12-22).
    select * into v_card from public.student_cards
     where serial = substring(upper(v_input) from 3)::bigint
     order by issued_at desc
     limit 1;
  elsif upper(v_input) ~ '^MT-[0-9]{1,10}-[A-Z0-9]{4}$' then
    select * into v_card from public.student_cards
     where serial = split_part(upper(v_input), '-', 2)::bigint
       and upper(left(regexp_replace(token, '[^A-Za-z0-9]', '', 'g'), 4))
           = split_part(upper(v_input), '-', 3)
     order by issued_at desc
     limit 1;
  end if;

  if v_card.id is null then
    insert into public.card_scans (token_hash, result, supervisor_email, scanned_at)
    values (md5(v_input), 'invalid', v_supervisor, v_now);
    return jsonb_build_object(
      'found', false, 'valid', false, 'card_status', 'invalid',
      'supervisor_email', v_supervisor,
      'scanned_at', v_now, 'scan_count_today', 0, 'duplicate_warning', false);
  end if;

  select * into v_sub from public.student_subscriptions where id = v_card.subscription_id;
  select * into v_term from public.academic_terms where id = v_sub.term_id;

  v_photo := coalesce(nullif(btrim(coalesce(v_sub.photo_url, '')), ''), '');
  if v_photo = '' then
    select coalesce(f.photo_url, '') into v_photo
      from public.form_registrations f
     where f.matched_subscription_id = v_sub.id
       and btrim(coalesce(f.photo_url, '')) <> ''
     order by f.created_at desc
     limit 1;
    v_photo := coalesce(v_photo, '');
  end if;
  if v_photo = '' then
    -- Duplicate ledger rows are one student: borrow the photo from a
    -- sibling row or a form registration matched to any of his rows.
    select coalesce(nullif(btrim(coalesce(s.photo_url, '')), ''), '') into v_photo
      from public.student_subscriptions s
     where btrim(s.student_name) = btrim(v_sub.student_name)
       and coalesce(s.term_id, '') = coalesce(v_sub.term_id, '')
       and btrim(coalesce(s.photo_url, '')) <> ''
     order by s.date desc
     limit 1;
    v_photo := coalesce(v_photo, '');
  end if;
  if v_photo = '' then
    select coalesce(f.photo_url, '') into v_photo
      from public.form_registrations f
      join public.student_subscriptions s on s.id = f.matched_subscription_id
     where btrim(s.student_name) = btrim(v_sub.student_name)
       and coalesce(s.term_id, '') = coalesce(v_sub.term_id, '')
       and btrim(coalesce(f.photo_url, '')) <> ''
     order by f.created_at desc
     limit 1;
    v_photo := coalesce(v_photo, '');
  end if;
  if v_photo = '' then
    v_photo := public._form_photo_for(v_sub);
  end if;
  if v_photo = '' then
    v_photo := public._form_photo_by_name(v_sub);
  end if;

  if coalesce(v_sub.registration_status, '') like '%سحب%'
     or exists (select 1 from public.student_withdrawals w
                 where w.subscription_id = v_sub.id) then
    v_status := 'withdrawn';
  elsif coalesce(v_sub.paid_amount, 0) >= coalesce(v_sub.amount, 0)
        and (coalesce(v_sub.amount, 0) > 0 or coalesce(v_sub.paid_amount, 0) > 0) then
    v_status := 'settled';
  else
    v_status := 'remaining';
  end if;

  -- Supervisor-only fields: mobile + latest payment date. Duplicate
  -- ledger rows are one student, so phone falls back to a sibling row
  -- and the payment date is the latest across his rows.
  v_phone := coalesce(nullif(btrim(coalesce(v_sub.phone, '')), ''), '');
  if v_phone = '' then
    select coalesce(nullif(btrim(coalesce(s.phone, '')), ''), '') into v_phone
      from public.student_subscriptions s
     where btrim(s.student_name) = btrim(v_sub.student_name)
       and coalesce(s.term_id, '') = coalesce(v_sub.term_id, '')
       and btrim(coalesce(s.phone, '')) <> ''
     order by s.date desc
     limit 1;
    v_phone := coalesce(v_phone, '');
  end if;
  select max(coalesce(s.last_payment_date, s.date)) into v_payment_date
    from public.student_subscriptions s
   where btrim(s.student_name) = btrim(v_sub.student_name)
     and coalesce(s.term_id, '') = coalesce(v_sub.term_id, '');
  v_payment_date := coalesce(v_payment_date, v_sub.date);
  -- Supervisor-only money: price / paid / remaining across the student's
  -- rows in this term. A settled student's price is exactly what he paid.
  select coalesce(sum(coalesce(s.amount, 0)), 0),
         coalesce(sum(coalesce(s.paid_amount, 0)), 0)
    into v_price, v_paid
    from public.student_subscriptions s
   where btrim(s.student_name) = btrim(v_sub.student_name)
     and coalesce(s.term_id, '') = coalesce(v_sub.term_id, '');
  if v_status = 'settled' then
    v_price := v_paid;
    v_remaining := 0;
  else
    v_remaining := greatest(v_price - v_paid, 0);
  end if;

  -- Earlier scan of this same card today (Africa/Cairo), whoever did it:
  -- a calm heads-up on the supervisor page, resetting with the new day.
  select c.scanned_at, coalesce(c.supervisor_email, ''),
         coalesce(u.username, u.display_name, '')
    into v_previous, v_previous_supervisor, v_previous_supervisor_name
    from public.card_scans c
    left join public.app_users u on u.email = c.supervisor_email
   where c.card_id = v_card.id
     and (c.scanned_at at time zone 'Africa/Cairo')::date
         = (v_now at time zone 'Africa/Cairo')::date
   order by c.scanned_at desc
   limit 1;
  select count(*) into v_count_today
    from public.card_scans
   where card_id = v_card.id
     and (scanned_at at time zone 'Africa/Cairo')::date
         = (v_now at time zone 'Africa/Cairo')::date;
  v_duplicate := v_previous is not null;
  v_count_today := coalesce(v_count_today, 0) + 1;

  v_result := case
    when v_card.status <> 'active' then 'revoked'
    when v_term.id is not null and not coalesce(v_term.is_active, false) then 'inactive_term'
    else 'valid'
  end;

  insert into public.card_scans
    (card_id, subscription_id, token_hash, result, duplicate_warning, supervisor_email, scanned_at)
  values
    (v_card.id, v_sub.id, md5(v_input), v_result, v_duplicate, v_supervisor, v_now);

  return jsonb_build_object(
    'found', true,
    'valid', v_result = 'valid',
    'card_status', v_card.status,
    'student_name', coalesce(v_sub.student_name, ''),
    'photo_url', v_photo,
    'university', coalesce(v_sub.university, ''),
    'subscription_type', coalesce(v_sub.subscription_type, ''),
    'town', coalesce(v_sub.town, ''),
    'phone', v_phone,
    'payment_date', v_payment_date,
    'subscription_price', v_price,
    'paid_amount', v_paid,
    'remaining_amount', v_remaining,
    'id_issued', v_card.status = 'active',
    -- Registered in subscriptions and not withdrawn: «الطالب مُسجل» even
    -- when the ID was never marked issued (Ahmed, 2026-12-22).
    'registered', v_sub.id is not null and v_status <> 'withdrawn',
    'term_name', coalesce(v_term.name, ''),
    'term_year', coalesce(v_term.academic_year, ''),
    'term_active', coalesce(v_term.is_active, false),
    'subscription_status', v_status,
    'serial', v_card.serial,
    'issued_at', v_card.issued_at,
    'supervisor_email', v_supervisor,
    'scanned_at', v_now,
    'previous_scan_at', v_previous,
    'previous_supervisor_email', coalesce(v_previous_supervisor, ''),
    'previous_supervisor_name', coalesce(v_previous_supervisor_name, ''),
    'scan_count_today', v_count_today,
    'duplicate_warning', v_duplicate);
end $$;

create or replace function public.supervisor_recent_card_scans()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_rows jsonb;
begin
  if public.current_email() is null or not public.can('supervisor') then
    raise exception 'الحساب ده مش واخد صلاحية مسح كارنيهات الطلاب.';
  end if;
  select coalesce(jsonb_agg(row_to_json(t) order by t.scanned_at desc), '[]'::jsonb)
    into v_rows
    from (
      select coalesce(u.username, u.display_name, '') as supervisor_name,
             coalesce(c.supervisor_email, '') as supervisor_email,
             coalesce(s.student_name, '') as student_name,
             c.result,
             c.duplicate_warning,
             c.scanned_at,
             k.serial
        from public.card_scans c
        left join public.student_subscriptions s on s.id = c.subscription_id
        left join public.student_cards k on k.id = c.card_id
        left join public.app_users u on u.email = c.supervisor_email
       where c.supervisor_email <> ''
         and (c.scanned_at at time zone 'Africa/Cairo')::date
             = (now() at time zone 'Africa/Cairo')::date
       order by c.scanned_at desc
       limit 200
    ) t;
  return v_rows;
end $$;

-- Supervisor self-registration (/supervisor): username + password, no
-- email. The username maps to a synthetic internal Auth address
-- (<username>@supervisor.marseilletravel.local); this RPC derives the
-- username from the signed-in address, never from client input, and can
-- only create the caller's OWN pending row (staff, supervisor section,
-- inactive) plus a 6-digit activation code valid 360 seconds. The code
-- lives in supervisor_activation_codes (no grants, no policies) and is
-- readable only by the owner (owner_supervisor_activation_codes below),
-- who gives it to the supervisor; entering it approves the account.
create or replace function public._supervisor_activation_code()
returns text language sql volatile set search_path = public as $$
  select lpad(((('x' || substr(md5(gen_random_uuid()::text || clock_timestamp()::text), 1, 7))::bit(28)::int) % 1000000)::text, 6, '0')
$$;

-- Live availability for the sign-up form (before any account exists, so
-- anon may call it). Returns only a boolean; a username is taken when an
-- app_users row or an Auth account already holds it.
drop function if exists public.supervisor_username_available(text);
create or replace function public.supervisor_username_available(p_username text, p_require_digit boolean default true)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_username text := lower(btrim(coalesce(p_username, '')));
  v_auth_taken boolean := false;
begin
  if v_username !~ '^[a-z0-9]{4,30}$' or v_username !~ '[a-z]'
     or (coalesce(p_require_digit, true) and v_username !~ '[0-9]') then
    return false;
  end if;
  if exists (select 1 from public.app_users
              where lower(coalesce(username, '')) = v_username
                 or email = v_username || '@supervisor.marseilletravel.local') then
    return false;
  end if;
  if to_regclass('auth.users') is not null then
    execute 'select exists (select 1 from auth.users where lower(email) = $1)'
      into v_auth_taken
      using v_username || '@supervisor.marseilletravel.local';
    if v_auth_taken then
      return false;
    end if;
  end if;
  return true;
end $$;

create or replace function public.request_user_access(p_account_type text default 'user')
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_email text := public.current_email();
  v_username text;
  v_row public.app_users;
  v_type text := case when p_account_type = 'supervisor' then 'supervisor' else 'user' end;
begin
  if v_email is null then
    raise exception 'لازم تسجل دخول الأول.';
  end if;
  if public.is_owner() then
    return 'approved';
  end if;
  if v_email !~ '^[a-z0-9]{4,30}@supervisor\.marseilletravel\.local$' then
    raise exception 'إنشاء الحساب باسم مستخدم بس.';
  end if;
  v_username := split_part(v_email, '@', 1);
  -- Supervisors may use a plain name with no digit; main accounts still
  -- need letters and numbers. Uniqueness holds for both.
  if v_username !~ '[a-z]' or (v_type <> 'supervisor' and v_username !~ '[0-9]') then
    raise exception 'اسم المستخدم لازم حروف وأرقام.';
  end if;
  select * into v_row from public.app_users where email = v_email;
  if found then
    if v_row.approval_status = 'pending' then
      if v_row.username is null then
        update public.app_users set username = v_username where email = v_email;
      end if;
      insert into public.supervisor_activation_codes (email, code, expires_at)
      values (v_email, public._supervisor_activation_code(), now() + interval '360 seconds')
      on conflict (email) do nothing;
    end if;
    return v_row.approval_status;
  end if;
  insert into public.app_users
    (email, role, sections, active, approval_status, username, account_type, display_name)
  values
    (v_email, 'staff',
     case when v_type = 'supervisor' then array['supervisor'] else '{}'::text[] end,
     false, 'pending', v_username, v_type, v_username);
  insert into public.supervisor_activation_codes (email, code, expires_at)
  values (v_email, public._supervisor_activation_code(), now() + interval '360 seconds');
  return 'pending';
end $$;

create or replace function public.request_supervisor_access()
returns text
language sql security definer set search_path = public as $$
  select public.request_user_access('supervisor')
$$;

-- Owner assigns screens to a pending account before activation. The
-- account stays pending/inactive; only the activation code approves it.
create or replace function public.owner_set_pending_sections(p_email text, p_sections text[])
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_sections text[];
begin
  if not public.is_owner() then
    raise exception 'تحديد صلاحيات الحسابات الجديدة لصاحب المنظومة بس.';
  end if;
  select coalesce(array_agg(distinct x), '{}'::text[]) into v_sections
    from unnest(coalesce(p_sections, '{}'::text[])) as x
   where x = any (array['universities','trip_booking','external_weekly','driver_expenses','weekly_settlements','wallet','fuel_station','drivers','maintenance','hotels','reports','settings','supervisor']);
  update public.app_users set sections = v_sections
   where email = v_email and approval_status = 'pending';
  if not found then
    raise exception 'الطلب ده مش موجود أو اتحسم خلاص.';
  end if;
  return 'saved';
end $$;

-- Owner gives an existing email account a username so its owner can sign
-- in by username on the main site like everyone else.
create or replace function public.owner_set_username(p_email text, p_username text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_username text := lower(btrim(coalesce(p_username, '')));
  v_row public.app_users;
begin
  if not public.is_owner() then
    raise exception 'تحديد اسم المستخدم لصاحب المنظومة بس.';
  end if;
  if v_email = 'marseilletravel.a@gmail.com' then
    raise exception 'صاحب المنظومة بيدخل بالإيميل.';
  end if;
  select * into v_row from public.app_users where email = v_email for update;
  if not found then
    raise exception 'الحساب ده مش موجود.';
  end if;
  if v_row.username is not null and v_row.username <> v_username then
    raise exception 'اسم المستخدم مش بيتغير.';
  end if;
  if not public.supervisor_username_available(v_username) then
    -- Available check also sees this row itself when re-saving same name.
    if v_row.username is distinct from v_username then
      raise exception 'الاسم ده موجود بالفعل.';
    end if;
  end if;
  update public.app_users set username = v_username where email = v_email;
  return 'saved';
end $$;

-- Username sign-in resolution: approved/active alias accounts resolve to
-- their real address; everyone else resolves to the synthetic address, so
-- the reply never confirms whether a pending/rejected username exists.
create or replace function public.resolve_username_login(p_username text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_username text := lower(btrim(coalesce(p_username, '')));
  v_email text;
begin
  if v_username !~ '^[a-z0-9]{4,30}$' then
    return v_username || '@supervisor.marseilletravel.local';
  end if;
  select email into v_email from public.app_users
   where lower(coalesce(username, '')) = v_username
     and approval_status = 'approved' and active;
  return coalesce(v_email, v_username || '@supervisor.marseilletravel.local');
end $$;

-- The supervisor enters the code the owner gave him. Returns a status
-- word instead of raising, so a wrong attempt is still counted (an
-- exception would roll the increment back). Five wrong attempts
-- invalidate the code; it must then be renewed.
create or replace function public.verify_supervisor_activation_code(p_code text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_email text := public.current_email();
  v_row public.app_users;
  v_code public.supervisor_activation_codes;
begin
  if v_email is null then
    return 'not-pending';
  end if;
  select * into v_row from public.app_users where email = v_email for update;
  if not found or v_row.approval_status <> 'pending' then
    return 'not-pending';
  end if;
  select * into v_code from public.supervisor_activation_codes
   where email = v_email for update;
  if not found or v_code.code is null or v_code.expires_at is null
     or v_code.expires_at <= now() then
    return 'expired';
  end if;
  if v_code.attempts >= 5 then
    update public.supervisor_activation_codes
       set code = null, expires_at = now() where email = v_email;
    return 'locked';
  end if;
  if md5(v_code.code) <> md5(btrim(coalesce(p_code, ''))) then
    update public.supervisor_activation_codes
       set attempts = attempts + 1,
           code = case when attempts + 1 >= 5 then null else code end,
           expires_at = case when attempts + 1 >= 5 then now() else expires_at end
     where email = v_email;
    return case when v_code.attempts + 1 >= 5 then 'locked' else 'wrong' end;
  end if;
  perform set_config('marsille.activation_verified', '1', true);
  update public.app_users
     set approval_status = 'approved', active = true, role = 'staff',
         sections = coalesce((
           select array_agg(x) from unnest(sections) as x
            where x <> 'student_dispatch' and x <> 'audit_log'), '{}'::text[])
   where email = v_email;
  delete from public.supervisor_activation_codes where email = v_email;
  return 'approved';
end $$;

-- Renewal: the pending supervisor himself, or the owner for a pending
-- request. Minimum 30 seconds between renewals; attempts reset.
create or replace function public.renew_supervisor_activation_code(p_email text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_caller text := public.current_email();
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_row public.app_users;
  v_code public.supervisor_activation_codes;
begin
  if v_caller is null then
    return 'not-pending';
  end if;
  if v_email = '' then
    v_email := v_caller;
  end if;
  if v_email <> v_caller and not public.is_owner() then
    raise exception 'تجديد الكود لصاحب المنظومة بس.';
  end if;
  select * into v_row from public.app_users where email = v_email for update;
  if not found or v_row.approval_status <> 'pending' then
    return 'not-pending';
  end if;
  select * into v_code from public.supervisor_activation_codes
   where email = v_email for update;
  if found and v_code.last_renewed_at > now() - interval '30 seconds' then
    return 'cooldown';
  end if;
  insert into public.supervisor_activation_codes
    (email, code, expires_at, attempts, last_renewed_at)
  values
    (v_email, public._supervisor_activation_code(), now() + interval '360 seconds', 0, now())
  on conflict (email) do update
    set code = excluded.code, expires_at = excluded.expires_at,
        attempts = 0, last_renewed_at = now();
  return 'renewed';
end $$;

-- Owner-only: pending requests with their live activation codes for
-- Settings. Non-owner admins never see a code.
create or replace function public.owner_supervisor_activation_codes()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_rows jsonb;
begin
  if not public.is_owner() then
    raise exception 'أكواد تفعيل المشرفين لصاحب المنظومة بس.';
  end if;
  select coalesce(jsonb_agg(row_to_json(t) order by t.created_at), '[]'::jsonb)
    into v_rows
    from (
      select u.email,
             coalesce(u.username, split_part(u.email, '@', 1)) as username,
             u.account_type,
             u.sections,
             case when c.expires_at > now() then c.code else null end as code,
             c.expires_at,
             coalesce(c.attempts, 0) as attempts,
             u.created_at
        from public.app_users u
        left join public.supervisor_activation_codes c on c.email = u.email
       where u.approval_status = 'pending'
    ) t;
  return v_rows;
end $$;

-- Owner-only rejection of a pending supervisor request (approval happens
-- only through the activation code above).
create or replace function public.reject_supervisor_request(p_email text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_row public.app_users;
begin
  if not public.is_owner() then
    raise exception 'رفض طلبات المشرفين لصاحب المنظومة بس.';
  end if;
  select * into v_row from public.app_users where email = v_email for update;
  if not found or v_row.approval_status <> 'pending' then
    raise exception 'الطلب ده مش موجود أو اتحسم خلاص.';
  end if;
  update public.app_users
     set approval_status = 'rejected', active = false, role = 'staff',
         sections = '{}'::text[]
   where email = v_email;
  delete from public.supervisor_activation_codes where email = v_email;
  return 'rejected';
end $$;

-- Owner/admin scan log for one Cairo day: every supervisor's scans with the
-- student name. Supervisors themselves only ever see their own recent scans
-- (supervisor_recent_card_scans above).
create or replace function public.supervisor_scan_log(p_date date default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_date date := coalesce(p_date, (now() at time zone 'Africa/Cairo')::date);
  v_rows jsonb;
begin
  if not public.is_admin() then
    raise exception 'سجل مسح المشرفين للإدارة بس.';
  end if;
  select coalesce(jsonb_agg(row_to_json(t) order by t.scanned_at desc), '[]'::jsonb)
    into v_rows
    from (
      select c.supervisor_email,
             coalesce(u.username, u.display_name, '') as supervisor_name,
             coalesce(s.student_name, '') as student_name,
             c.result,
             c.duplicate_warning,
             c.scanned_at,
             k.serial
        from public.card_scans c
        left join public.student_subscriptions s on s.id = c.subscription_id
        left join public.student_cards k on k.id = c.card_id
        left join public.app_users u on u.email = c.supervisor_email
       where c.supervisor_email <> ''
         and (c.scanned_at at time zone 'Africa/Cairo')::date = v_date
       order by c.scanned_at desc
       limit 1000
    ) t;
  return v_rows;
end $$;

-- Clear-all for the two logs (Ahmed, 2026-12-21): a precaution so the free
-- database space can be reclaimed if the logs ever grow. Audit log holds
-- university-subscription rows, so clearing it is owner-only, exactly like
-- reading it; the scan log follows its read rule (admin). Neither table is
-- audited itself, so clearing writes no new log rows. Returns rows deleted.
create or replace function public.clear_audit_log()
returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_deleted bigint;
begin
  if public.is_owner() is not true then
    raise exception 'حذف سجل التعديلات لصاحب المنظومة بس.';
  end if;
  -- TRUNCATE, not DELETE: a big log deleted row by row can hit the API
  -- statement timeout (Ahmed, 2026-12-21: «السجل ما اتحذفش»), and truncate
  -- also returns the disk space, which is the point of clearing.
  select count(*) into v_deleted from public.audit_log;
  truncate table public.audit_log;
  return v_deleted;
end $$;

create or replace function public.clear_supervisor_scan_log()
returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_deleted bigint;
begin
  if public.is_admin() is not true then
    raise exception 'حذف سجل اسكانات المشرفين للإدارة بس.';
  end if;
  select count(*) into v_deleted from public.card_scans;
  truncate table public.card_scans;
  return v_deleted;
end $$;

-- Normalize '' references to NULL on write (app sentinel), so FKs hold.
create or replace function public.normalize_empty_refs()
returns trigger language plpgsql set search_path = public as $$
declare
  j jsonb := to_jsonb(new);
  col text;
begin
  foreach col in array tg_argv loop
    if j ->> col = '' then
      j := jsonb_set(j, array[col], 'null'::jsonb);
    end if;
  end loop;
  new := jsonb_populate_record(new, j);
  return new;
end $$;

-- Required driver on creation. A table CHECK would also block the app's
-- delete-unlink flow (deleting a driver nulls his operations), so this is
-- enforced on INSERT only; settle_driver_week validates ownership itself.
create or replace function public.enforce_required_driver()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.driver_id is null or btrim(new.driver_id) = '' then
    raise exception 'لازم يتحدد السائق في السجل ده.';
  end if;
  return new;
end $$;

-- app_users protection: owner row immutable, last admin cannot be removed,
-- emails stored lower-case. Self-promotion is impossible because only
-- admins may write app_users at all (policies below).
create or replace function public.protect_app_users()
returns trigger language plpgsql security definer set search_path = public as $$
declare others int;
begin
  if tg_op in ('INSERT','UPDATE') then
    new.email := lower(btrim(new.email));
  end if;
  if tg_op = 'DELETE' then
    if old.email = 'marseilletravel.a@gmail.com' then
      raise exception 'إيميل صاحب المنظومة مش بيتحذف.';
    end if;
    if old.role = 'admin' and old.active and old.approval_status = 'approved' then
      select count(*) into others from public.app_users
       where role = 'admin' and active and approval_status = 'approved'
         and email <> old.email;
      if others = 0 then raise exception 'لا يمكن حذف حساب المدير الوحيد'; end if;
    end if;
    return old;
  end if;
  if old.email = 'marseilletravel.a@gmail.com'
     and (new.email <> old.email or new.role <> 'admin' or not new.active
          or new.approval_status <> 'approved') then
    raise exception 'إيميل صاحب المنظومة ثابت ومش بيتعدل.';
  end if;
  -- A pending supervisor request is decided by the owner alone: a non-owner
  -- admin writing app_users directly cannot approve/reject/activate it.
  -- (current_email() is null for SQL-Editor/service work, which is trusted.)
  if old.approval_status = 'pending'
     and (new.approval_status <> 'pending' or new.active)
     and public.current_email() is not null and not public.is_owner()
     and coalesce(current_setting('marsille.activation_verified', true), '') <> '1' then
    raise exception 'الموافقة على طلبات المشرفين لصاحب المنظومة بس.';
  end if;
  if (new.role = 'manager' or old.role = 'manager') and new.role is distinct from old.role
     and public.current_email() is not null and not public.is_owner() then
    raise exception 'تعيين المدير لصاحب المنظومة بس.';
  end if;
  if old.username is not null and new.username is distinct from old.username
     and public.current_email() is not null and not public.is_owner() then
    raise exception 'اسم المستخدم مش بيتغير.';
  end if;
  if old.role = 'admin' and old.active and old.approval_status = 'approved'
     and (new.role <> 'admin' or not new.active or new.approval_status <> 'approved') then
    select count(*) into others from public.app_users
     where role = 'admin' and active and approval_status = 'approved'
       and email <> old.email;
    if others = 0 then raise exception 'لا يمكن إلغاء صلاحية المدير الوحيد'; end if;
  end if;
  return new;
end $$;

-- Link an invited email to the auth account that accepts it.
create or replace function public.link_app_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.app_users set user_id = new.id
   where email = lower(new.email) and (user_id is null or user_id <> new.id);
  return new;
end $$;


-- Audit redaction: never store receipt/data-URL images, secrets, signatures
-- or full phone numbers in audit_log, and cap long values / total size.
create or replace function public._audit_redact(p_value jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  v_key text;
  v_val jsonb;
  v_out jsonb;
  v_text text;
begin
  if p_value is null then
    return null;
  end if;
  if jsonb_typeof(p_value) = 'object' then
    v_out := '{}'::jsonb;
    for v_key, v_val in select * from jsonb_each(p_value) loop
      if v_key ~* '(receipt|image|photo|signature|token|password|secret|api[_-]?key|authorization|watermark|id[_-]?card|document)' then
        v_out := v_out || jsonb_build_object(v_key, '[redacted]');
      elsif v_key ~* 'phone' and jsonb_typeof(v_val) = 'string' then
        v_text := v_val #>> '{}';
        v_out := v_out || jsonb_build_object(v_key,
          case when length(v_text) > 4
               then '***' || right(v_text, 4) else '***' end);
      else
        v_out := v_out || jsonb_build_object(v_key, public._audit_redact(v_val));
      end if;
    end loop;
    if length(v_out::text) > 16000 then
      return jsonb_build_object(
        '_truncated', true,
        'id', v_out -> 'id',
        'email', v_out -> 'email');
    end if;
    return v_out;
  elsif jsonb_typeof(p_value) = 'array' then
    select coalesce(jsonb_agg(public._audit_redact(elem)), '[]'::jsonb)
      into v_out
      from jsonb_array_elements(p_value) elem;
    return v_out;
  elsif jsonb_typeof(p_value) = 'string' then
    v_text := p_value #>> '{}';
    if v_text like 'data:%' then
      return to_jsonb('[redacted data-url]'::text);
    elsif length(v_text) > 500 then
      return to_jsonb(left(v_text, 500) || '…[truncated]');
    end if;
    return p_value;
  end if;
  return p_value;
end $$;

-- Audit trigger: UPDATE/DELETE only (ordinary INSERTs are not logged, by
-- owner decision 2026-12-19; security-relevant events such as account
-- activation and settlement approval are UPDATEs on existing rows, so they
-- stay logged). Trigger-written only, actor from JWT, group/reason via
-- GUCs set by settle_driver_week. No direct INSERT policy exists.
create or replace function public.audit_row_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_before jsonb;
  v_after jsonb;
  v_changed text[];
  v_row_id text;
begin
  if tg_op = 'UPDATE' then
    v_before := to_jsonb(old); v_after := to_jsonb(new);
    if v_before = v_after then return new; end if;
    select array_agg(k order by k) into v_changed
      from jsonb_object_keys(v_after) k
     where v_before -> k is distinct from v_after -> k;
    v_row_id := coalesce(v_after ->> 'id', v_after ->> 'email', '');
  elsif tg_op = 'DELETE' then
    v_before := to_jsonb(old); v_after := null;
    v_row_id := coalesce(v_before ->> 'id', v_before ->> 'email', '');
  else
    return new;
  end if;
  insert into public.audit_log
    (actor_email, table_name, row_id, action, before_row, after_row,
     changed_columns, reason, group_id)
  values
    (coalesce(public.current_email(), ''), tg_table_name, v_row_id,
     lower(tg_op), public._audit_redact(v_before),
     public._audit_redact(v_after), v_changed,
     coalesce(nullif(current_setting('marsille.audit_reason', true), ''), ''),
     coalesce(nullif(current_setting('marsille.audit_group', true), ''), ''));
  return coalesce(new, old);
end $$;

-- Triggers (the reset already dropped every old table/trigger; these are
-- recreated fresh on the rebuilt tables).
do $$
declare
  r record;
  audited text[] := array['universities','drivers','vehicles',
    'operations','driver_expenses','driver_payments',
    'weekly_settlements','wallet_transactions','maintenance','vehicle_oil_changes','hotel_work',
    'hotel_fuel','hotel_vehicle_expenses','hotel_driver_advances',
    'fuel_station_payments','fuel_station_oil_entries',
    'fuel_station_settings','external_weekly_settlements','trip_bookings',
    'trip_external_fleet','student_subscriptions','academic_terms',
    'student_withdrawals','university_expenses','external_debts',
    'university_expense_items','post_cheque_withdrawals',
    'form_registrations','student_cards','app_users'];
  t text;
begin
  foreach t in array audited loop
    execute format('drop trigger if exists audit_%s on public.%I', t, t);
    execute format('create trigger audit_%s after update or delete on public.%I '
                   'for each row execute function public.audit_row_change()', t, t);
  end loop;
end $$;

drop trigger if exists protect_app_users_trigger on public.app_users;
create trigger protect_app_users_trigger
  before insert or update or delete on public.app_users
  for each row execute function public.protect_app_users();

do $$ begin
  if to_regclass('auth.users') is not null then
    drop trigger if exists on_auth_user_created_link_app_user on auth.users;
    create trigger on_auth_user_created_link_app_user
      after insert or update of email on auth.users
      for each row execute function public.link_app_user();
  end if;
end $$;

-- normalize_empty_refs + required-driver triggers
do $$
declare spec record;
begin
  for spec in
    select * from (values
      ('drivers', array['default_vehicle_id']),
      ('vehicles', array['driver_id','university_id']),
      ('operations', array['driver_id','vehicle_id','university_id']),
      ('driver_expenses', array['driver_id','vehicle_id']),
      ('maintenance', array['vehicle_id']),
      ('vehicle_oil_changes', array['vehicle_id']),
      ('wallet_transactions', array['driver_id']),
      ('driver_payments', array['driver_id','wallet_transaction_id','settlement_id']),
      ('hotel_work', array['driver_id']),
      ('hotel_fuel', array['driver_id']),
      ('hotel_vehicle_expenses', array['vehicle_id','driver_id']),
      ('hotel_driver_advances', array['work_record_id']),
      ('fuel_station_oil_entries', array['vehicle_id','driver_id'])
    ) as s(tbl, cols)
  loop
    execute format('drop trigger if exists normalize_refs_%s on public.%I', spec.tbl, spec.tbl);
    execute format('create trigger normalize_refs_%s before insert or update on public.%I '
                   'for each row execute function public.normalize_empty_refs(%s)',
                   spec.tbl, spec.tbl,
                   (select string_agg(quote_literal(c), ',') from unnest(spec.cols) c));
  end loop;
  for spec in select unnest(array['operations','driver_expenses','driver_payments']) as tbl loop
    execute format('drop trigger if exists required_driver_%s on public.%I', spec.tbl, spec.tbl);
    execute format('create trigger required_driver_%s before insert on public.%I '
                   'for each row execute function public.enforce_required_driver()',
                   spec.tbl, spec.tbl);
  end loop;
end $$;

-- Seed the owner (bootstrap) on the freshly reset app_users table.
-- Seed the second academic term; later terms are added from the section and
-- never touch this term's rows.
insert into public.academic_terms (id, name, academic_year, is_active, sort_order)
values ('term-2-2026-2027', 'الترم الثاني', '2026/2027', true, 2)
on conflict (id) do nothing;

insert into public.app_users (email, role, sections, active, approval_status)
values ('marseilletravel.a@gmail.com', 'admin', '{}', true, 'approved')
on conflict (email) do update
  set role = 'admin', active = true, approval_status = 'approved';

-- 6) RLS: policies on the freshly rebuilt tables only. The reset already
-- dropped every old table and policy; this loop is a belt-and-braces
-- sweep before creating only the intended section-scoped set.
do $$
declare p record;
begin
  for p in
    select schemaname, tablename, policyname from pg_policies
     where schemaname = 'public'
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

do $$
declare t text;
begin
  foreach t in array array['universities','drivers','vehicles','operations',
    'driver_expenses','maintenance','vehicle_oil_changes','oil_route_distances','wallet_transactions','driver_payments',
    'weekly_settlements','hotel_work','hotel_fuel','hotel_vehicle_expenses',
    'hotel_driver_advances','fuel_station_settings','fuel_station_payments',
    'fuel_station_oil_entries','external_weekly_settlements','trip_bookings',
    'trip_external_fleet','student_subscriptions','academic_terms',
    'student_withdrawals','university_expenses','external_debts',
    'university_expense_items','post_cheque_withdrawals',
    'form_registrations','student_cards','card_scans','sync_logs','app_users',
    'supervisor_activation_codes','audit_log','registration_settings']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- Section-scoped policies. can() already includes admin; 'reports' grants
-- read-only visibility across operational/financial tables, never writes.
-- Cross-section SELECT allowances exist only where a screen genuinely reads
-- reference data (e.g. weekly settlements read operations/expenses/payments).
do $$
declare spec record;
begin
  for spec in
    select * from (values
      ('universities',
       'public.can(''universities'') or public.can(''drivers'') or public.can(''reports'') or public.can(''weekly_settlements'')',
       'public.can(''universities'')'),
      ('drivers',
       'public.can(''drivers'') or public.can(''universities'') or public.can(''driver_expenses'') or public.can(''weekly_settlements'') or public.can(''hotels'') or public.can(''maintenance'') or public.can(''external_weekly'') or public.can(''reports'')',
       'public.can(''drivers'')'),
      ('vehicles',
       'public.can(''drivers'') or public.can(''universities'') or public.can(''driver_expenses'') or public.can(''weekly_settlements'') or public.can(''hotels'') or public.can(''maintenance'') or public.can(''external_weekly'') or public.can(''reports'')',
       'public.can(''drivers'')'),
      ('operations',
       'public.can(''universities'') or public.can(''weekly_settlements'') or public.can(''reports'')',
       'public.can(''universities'')'),
      ('driver_expenses',
       'public.can(''driver_expenses'') or public.can(''weekly_settlements'') or public.can(''reports'')',
       'public.can(''driver_expenses'')'),
      ('driver_payments',
       'public.can(''driver_expenses'') or public.can(''weekly_settlements'') or public.can(''reports'')',
       'public.can(''driver_expenses'') or public.can(''weekly_settlements'')'),
      ('maintenance',
       'public.can(''maintenance'') or public.can(''drivers'') or public.can(''reports'')',
       'public.can(''maintenance'')'),
      ('vehicle_oil_changes',
       'public.can(''maintenance'') or public.can(''drivers'') or public.can(''reports'')',
       'public.can(''maintenance'')'),
      ('oil_route_distances',
       'public.can(''maintenance'') or public.can(''drivers'') or public.can(''reports'')',
       'public.can(''maintenance'')'),
      ('wallet_transactions',
       'public.can(''wallet'') or public.can(''reports'')',
       'public.can(''wallet'')'),
      ('hotel_work',
       'public.can(''hotels'') or public.can(''reports'')', 'public.can(''hotels'')'),
      ('hotel_fuel',
       'public.can(''hotels'') or public.can(''reports'')', 'public.can(''hotels'')'),
      ('hotel_vehicle_expenses',
       'public.can(''hotels'') or public.can(''reports'')', 'public.can(''hotels'')'),
      ('hotel_driver_advances',
       'public.can(''hotels'') or public.can(''reports'')', 'public.can(''hotels'')'),
      ('fuel_station_settings',
       'public.can(''fuel_station'') or public.can(''settings'') or public.can(''universities'') or public.can(''hotels'') or public.can(''reports'')',
       'public.can(''fuel_station'') or public.can(''settings'')'),
      ('fuel_station_payments',
       'public.can(''fuel_station'') or public.can(''reports'')', 'public.can(''fuel_station'')'),
      ('fuel_station_oil_entries',
       'public.can(''fuel_station'') or public.can(''universities'') or public.can(''reports'')',
       'public.can(''fuel_station'')'),
      ('external_weekly_settlements',
       'public.can(''external_weekly'') or public.can(''reports'')', 'public.can(''external_weekly'')'),
      ('trip_bookings',
       'public.can(''trip_booking'') or public.can(''reports'')', 'public.can(''trip_booking'')'),
      ('trip_external_fleet',
       'public.can(''trip_booking'') or public.can(''reports'')', 'public.can(''trip_booking'')')
    ) as s(tbl, sel, wr)
  loop
    execute format('create policy %I on public.%I for select to authenticated using (%s)',
                   spec.tbl || '_select', spec.tbl, spec.sel);
    execute format('create policy %I on public.%I for insert to authenticated with check (%s)',
                   spec.tbl || '_insert', spec.tbl, spec.wr);
    execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)',
                   spec.tbl || '_update', spec.tbl, spec.wr, spec.wr);
    execute format('create policy %I on public.%I for delete to authenticated using (%s)',
                   spec.tbl || '_delete', spec.tbl, spec.wr);
  end loop;
end $$;

-- Weekly settlements: read by section, direct writes admin-only. The normal
-- write path is settle_driver_week() (security definer, admin-checked).
create policy weekly_settlements_select on public.weekly_settlements
  for select to authenticated
  using (public.can('weekly_settlements') or public.can('reports'));
create policy weekly_settlements_insert on public.weekly_settlements
  for insert to authenticated with check (public.is_admin());
create policy weekly_settlements_update on public.weekly_settlements
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy weekly_settlements_delete on public.weekly_settlements
  for delete to authenticated using (public.is_admin());

-- Student ledger: owner writes; the manager (مدير) reads for his dedicated
-- whole-company reports. Nobody else, not even other admins.
create policy student_subscriptions_select on public.student_subscriptions
  for select to authenticated using (public.is_owner() or public.is_manager());
create policy student_subscriptions_insert on public.student_subscriptions
  for insert to authenticated with check (public.is_owner());
create policy student_subscriptions_update on public.student_subscriptions
  for update to authenticated using (public.is_owner()) with check (public.is_owner());
create policy student_subscriptions_delete on public.student_subscriptions
  for delete to authenticated using (public.is_owner());

-- University subscriptions section: same rule on every table.
do $$
declare t text;
begin
  foreach t in array array['academic_terms','student_withdrawals',
    'university_expenses','external_debts','university_expense_items',
    'post_cheque_withdrawals','form_registrations','student_cards']
  loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_owner() or public.is_manager())', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_owner())', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_owner()) with check (public.is_owner())', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_owner())', t || '_delete', t);
  end loop;
end $$;

-- Scans are written only by the security-definer verify RPC; owner reads.
create policy card_scans_owner_select on public.card_scans
  for select to authenticated
  using (public.is_owner() or supervisor_email = public.current_email());

-- Sync logs: settings section may append, admin reads, nobody edits history.
create policy sync_logs_select on public.sync_logs
  for select to authenticated using (public.is_admin());
create policy sync_logs_insert on public.sync_logs
  for insert to authenticated with check (public.can('settings'));

-- People table: own row or admin reads; admin-only writes (no self-promotion).
create policy app_users_select on public.app_users
  for select to authenticated
  using (email = public.current_email() or public.is_admin());
create policy app_users_insert on public.app_users
  for insert to authenticated with check (public.is_admin());
create policy app_users_update on public.app_users
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy app_users_delete on public.app_users
  for delete to authenticated using (public.is_admin());

-- Audit log: owner read only (it contains university-subscription rows, an
-- owner-only section, so a non-owner admin must not read it). No
-- insert/update/delete policy for anyone; rows are written solely by the
-- security-definer audit trigger.
create policy audit_log_select on public.audit_log
  for select to authenticated using (public.is_owner());

-- 7) Grants -------------------------------------------------------------------
-- anon/public: nothing on any public table/view/sequence/function.
-- authenticated: table CRUD gated by RLS above (audit_log select-only,
-- sync_logs select+insert), execute only on the named helper/RPC functions.
revoke all on all tables in schema public from public, anon;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon;

grant select, insert, update, delete on
  public.universities, public.drivers, public.vehicles, public.operations,
  public.driver_expenses, public.maintenance, public.vehicle_oil_changes,
  public.oil_route_distances, public.wallet_transactions,
  public.driver_payments, public.weekly_settlements, public.hotel_work,
  public.hotel_fuel, public.hotel_vehicle_expenses, public.hotel_driver_advances,
  public.fuel_station_settings, public.fuel_station_payments,
  public.fuel_station_oil_entries, public.external_weekly_settlements,
  public.trip_bookings, public.trip_external_fleet, public.student_subscriptions,
  public.academic_terms, public.student_withdrawals, public.university_expenses,
  public.external_debts, public.university_expense_items,
  public.post_cheque_withdrawals, public.form_registrations,
  public.student_cards, public.app_users
to authenticated;
grant select, insert on public.sync_logs to authenticated;
grant select on public.audit_log to authenticated;
grant select on public.card_scans to authenticated;
-- Registration form link: public read of this single row only, admin writes.
create policy registration_settings_select on public.registration_settings
  for select to anon, authenticated using (id = 'default');
create policy registration_settings_insert on public.registration_settings
  for insert to authenticated with check (public.is_admin());
create policy registration_settings_update on public.registration_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.registration_settings from public, anon, authenticated;
grant select on public.registration_settings to anon, authenticated;
grant insert, update on public.registration_settings to authenticated;

revoke execute on function public._add_constraint(text,text,text) from public, anon, authenticated;
revoke execute on function public.audit_row_change() from public, anon, authenticated;
revoke execute on function public._audit_redact(jsonb) from public, anon, authenticated;
revoke execute on function public.protect_app_users() from public, anon, authenticated;
revoke execute on function public.link_app_user() from public, anon, authenticated;
revoke execute on function public.normalize_empty_refs() from public, anon, authenticated;
revoke execute on function public.enforce_required_driver() from public, anon, authenticated;
grant execute on function public.current_email() to authenticated;
grant execute on function public.is_owner() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_manager() to authenticated;
grant execute on function public.is_active_user() to authenticated;
grant execute on function public.can(text) to authenticated;
grant execute on function public.touch_last_seen() to authenticated;
revoke execute on function public.issue_student_card(text, text) from public, anon;
revoke execute on function public.revoke_student_card(text) from public, anon;
grant execute on function public.issue_student_card(text, text) to authenticated;
grant execute on function public.revoke_student_card(text) to authenticated;
-- The one public call: a supervisor scans a card signed out. It returns
-- name/photo/university/term/status only and logs valid scans only
-- (invalid tokens write nothing; same-card repeats within 2 minutes are
-- not re-logged).
grant execute on function public.verify_student_card(text) to anon, authenticated;
-- Supervisor scan page: signed-in supervisors only, never anon.
revoke execute on function public.supervisor_verify_student_card(text) from public, anon;
revoke execute on function public.supervisor_recent_card_scans() from public, anon;
grant execute on function public.supervisor_verify_student_card(text) to authenticated;
grant execute on function public.supervisor_recent_card_scans() to authenticated;
revoke all on public.supervisor_activation_codes from public, anon, authenticated;
revoke execute on function public._supervisor_activation_code() from public, anon, authenticated;
revoke execute on function public.supervisor_username_available(text, boolean) from public;
grant execute on function public.supervisor_username_available(text, boolean) to anon, authenticated;
revoke execute on function public.request_supervisor_access() from public, anon;
revoke execute on function public.request_user_access(text) from public, anon;
revoke execute on function public.owner_set_pending_sections(text, text[]) from public, anon;
revoke execute on function public.owner_set_username(text, text) from public, anon;
revoke execute on function public.resolve_username_login(text) from public;
revoke execute on function public.verify_supervisor_activation_code(text) from public, anon;
revoke execute on function public.renew_supervisor_activation_code(text) from public, anon;
revoke execute on function public.owner_supervisor_activation_codes() from public, anon;
revoke execute on function public.reject_supervisor_request(text) from public, anon;
revoke execute on function public.supervisor_scan_log(date) from public, anon;
revoke execute on function public.clear_audit_log() from public, anon;
revoke execute on function public.clear_supervisor_scan_log() from public, anon;
grant execute on function public.request_supervisor_access() to authenticated;
grant execute on function public.request_user_access(text) to authenticated;
grant execute on function public.owner_set_pending_sections(text, text[]) to authenticated;
grant execute on function public.owner_set_username(text, text) to authenticated;
grant execute on function public.resolve_username_login(text) to anon, authenticated;
grant execute on function public.verify_supervisor_activation_code(text) to authenticated;
grant execute on function public.renew_supervisor_activation_code(text) to authenticated;
grant execute on function public.owner_supervisor_activation_codes() to authenticated;
grant execute on function public.reject_supervisor_request(text) to authenticated;
grant execute on function public.supervisor_scan_log(date) to authenticated;
grant execute on function public.clear_audit_log() to authenticated;
grant execute on function public.clear_supervisor_scan_log() to authenticated;

-- Oil tracking: trips after the recorded change date count from zero at
-- their route distance. The oil section updates only the interval/origin
-- columns on a vehicle, without opening the whole vehicles table to it.
drop function if exists public.set_vehicle_oil_state(text, numeric, numeric, text);
create or replace function public.set_vehicle_oil_state(
  p_vehicle_id text,
  p_oil_interval_km numeric,
  p_oil_origin text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.can('maintenance') or public.can('drivers')) then
    raise exception 'not allowed';
  end if;
  update public.vehicles
     set oil_interval_km = p_oil_interval_km,
         oil_origin = coalesce(p_oil_origin, oil_origin)
   where id = p_vehicle_id;
end $$;
revoke execute on function public.set_vehicle_oil_state(text, numeric, text) from public, anon;
grant execute on function public.set_vehicle_oil_state(text, numeric, text) to authenticated;

-- Future objects: no anon/public access by default; authenticated table
-- access still passes through RLS; future functions are not executable
-- until explicitly granted. Applied for the role running this file and,
-- when present, the Supabase postgres role.
do $$
declare r text;
begin
  foreach r in array array[current_user, 'postgres'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('alter default privileges for role %I in schema public '
                     'revoke all on tables from public, anon', r);
      execute format('alter default privileges for role %I in schema public '
                     'grant select, insert, update, delete on tables to authenticated', r);
      execute format('alter default privileges for role %I in schema public '
                     'revoke all on sequences from public, anon, authenticated', r);
      execute format('alter default privileges for role %I in schema public '
                     'revoke execute on functions from public, anon, authenticated', r);
    end if;
  end loop;
end $$;

-- Realtime: the reports screen subscribes to these four tables.
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['operations','maintenance','driver_expenses','vehicles'] loop
      if not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public'
                        and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- 8) settle_driver_week: admin-only, server-recalculated ----------------------
-- Same call signature the app already uses, but client amounts
-- (p_gross_due/p_advances_deducted/p_carried_over/p_net_paid) are IGNORED:
--   gross    = sum(driver_amount + toll_amount) over the driver's
--              operations in [start,end]
--            + sum(amount) over non-rejected driver_expenses in range
--   advances = sum of outstanding (not repaid) driver_payments dated up to
--              p_end_date, whenever taken: an unpaid advance from an
--              earlier week carries over and is deducted here, then marked
--              repaid with deducted_settlement_id so it never deducts twice
--   net      = gross - advances        (stored as net_paid, may be negative)
--   carried  = max(-net, 0)            (positive = driver owes the company;
--              inserted as a next-week advance so it is deducted then)
create or replace function public.settle_driver_week(
  p_driver_id text,
  p_start_date date,
  p_end_date date,
  p_operation_ids text[] default '{}',
  p_expense_ids text[] default '{}',
  p_payment_updates jsonb default '[]'::jsonb,
  p_gross_due numeric default 0,
  p_advances_deducted numeric default 0,
  p_carried_over numeric default 0,
  p_net_paid numeric default 0,
  p_notes text default '',
  p_next_week_date date default null,
  p_settled_at text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settlement_id text;
  v_carried_payment_id text := '';
  v_ops_updated int := 0;
  v_expenses_updated int := 0;
  v_payments_updated int := 0;
  v_gross numeric := 0;
  v_advances numeric := 0;
  v_net numeric := 0;
  v_carried numeric := 0;
  v_next date;
  v_row jsonb;
  v_bad int;
begin
  if not public.is_admin() then
    raise exception 'الموافقة على تصفية الأسبوع مسموحة للمدير بس.';
  end if;
  if p_driver_id is null or btrim(p_driver_id) = '' then
    raise exception 'السواق مش محدد.';
  end if;
  if p_start_date is null or p_end_date is null or p_end_date < p_start_date
     or p_end_date - p_start_date > 31 then
    raise exception 'تواريخ الأسبوع مش مظبوطة.';
  end if;
  if not exists (select 1 from public.drivers where id = p_driver_id) then
    raise exception 'السواق ده مش موجود.';
  end if;
  v_next := coalesce(p_next_week_date, p_end_date + 1);
  if v_next <= p_end_date or v_next > p_end_date + 14 then
    raise exception 'تاريخ الأسبوع اللي بعده مش مظبوط.';
  end if;

  -- Serialize approvals for this driver; unique constraint is the backstop.
  perform pg_advisory_xact_lock(hashtext('settle_driver_week:' || p_driver_id));

  if exists (select 1 from public.weekly_settlements
              where driver_id = p_driver_id
                and start_date <= p_end_date and end_date >= p_start_date) then
    raise exception 'الأسبوع ده متصفّى قبل كده. التعديل بيتم بتسوية معاكسة، مش بتصفية تانية.';
  end if;

  -- Every id the client named must belong to this driver/week/state.
  select count(*) into v_bad
    from unnest(coalesce(p_operation_ids, '{}')) as id
   where not exists (select 1 from public.operations o
                      where o.id = id and o.driver_id = p_driver_id
                        and o.date between p_start_date and p_end_date
                        and coalesce(o.is_settled, false) = false);
  if v_bad > 0 then
    raise exception 'في عمليات مش بتاعة السواق أو الأسبوع ده، أو متصفّية قبل كده.';
  end if;
  select count(*) into v_bad
    from unnest(coalesce(p_expense_ids, '{}')) as id
   where not exists (select 1 from public.driver_expenses e
                      where e.id = id and e.driver_id = p_driver_id
                        and e.date between p_start_date and p_end_date
                        and coalesce(e.status,'') <> 'rejected'
                        and (coalesce(e.is_paid,false) = false
                             or coalesce(e.status,'') <> 'paid'));
  if v_bad > 0 then
    raise exception 'في مصاريف مش بتاعة السواق أو الأسبوع ده، أو مدفوعة/مرفوضة قبل كده.';
  end if;
  if p_payment_updates is not null and jsonb_typeof(p_payment_updates) <> 'array' then
    raise exception 'تعديلات الدفعات مش مظبوطة.';
  end if;
  select count(*) into v_bad
    from jsonb_array_elements(coalesce(p_payment_updates, '[]'::jsonb)) as u(value)
   where coalesce((u.value ->> 'amount')::numeric, -1) < 0
      or not exists (select 1 from public.driver_payments p
                      where p.id = u.value ->> 'id'
                        and p.driver_id = p_driver_id
                        and p.date <= p_end_date
                        and coalesce(p.is_repaid, false) = false);
  if v_bad > 0 then
    raise exception 'في دفعات مش بتاعة السواق أو الأسبوع ده، أو مبلغها سالب.';
  end if;

  v_settlement_id := 'settle_' || p_driver_id || '_' || p_start_date || '_' || p_end_date;
  perform set_config('marsille.audit_reason', 'settlement', true);
  perform set_config('marsille.audit_group', v_settlement_id, true);

  update public.driver_payments p
     set amount = (u.value ->> 'amount')::numeric,
         notes = coalesce(u.value ->> 'notes', p.notes)
    from jsonb_array_elements(coalesce(p_payment_updates, '[]'::jsonb)) as u(value)
   where p.id = u.value ->> 'id';
  get diagnostics v_payments_updated = row_count;

  select coalesce(sum(driver_amount + toll_amount), 0) into v_gross
    from public.operations
   where driver_id = p_driver_id and date between p_start_date and p_end_date;
  select v_gross + coalesce(sum(amount), 0) into v_gross
    from public.driver_expenses
   where driver_id = p_driver_id and date between p_start_date and p_end_date
     and coalesce(status,'') <> 'rejected';
  select coalesce(sum(amount), 0) into v_advances
    from public.driver_payments
   where driver_id = p_driver_id and date <= p_end_date
     and coalesce(is_repaid, false) = false;
  v_net := v_gross - v_advances;
  v_carried := greatest(-v_net, 0);

  update public.operations set is_settled = true
   where id = any(coalesce(p_operation_ids, '{}'))
     and coalesce(is_settled, false) = false;
  get diagnostics v_ops_updated = row_count;

  update public.driver_expenses set is_paid = true, status = 'paid'
   where id = any(coalesce(p_expense_ids, '{}'))
     and (coalesce(is_paid,false) = false or coalesce(status,'') <> 'paid');
  get diagnostics v_expenses_updated = row_count;

  if v_carried > 0 then
    v_carried_payment_id := gen_random_uuid()::text;
  end if;

  -- Settlement row first: the carried payment's settlement_id FK points at it.
  insert into public.weekly_settlements
    (id, driver_id, start_date, end_date, settled_at, gross_due,
     advances_deducted, advances_carried_over, net_paid, notes, settled_by,
     carried_payment_id, approved_at, created_at)
  values
    (v_settlement_id, p_driver_id, p_start_date, p_end_date,
     to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI'),
     v_gross, v_advances, v_carried, v_net, coalesce(p_notes,''),
     coalesce(public.current_email(),''), nullif(v_carried_payment_id,''),
     now(), now());

  -- The advances just deducted are repaid by this settlement; marking them
  -- keeps them out of every later week.
  update public.driver_payments
     set is_repaid = true, deducted_settlement_id = v_settlement_id
   where driver_id = p_driver_id and date <= p_end_date
     and coalesce(is_repaid, false) = false;

  if v_carried > 0 then
    insert into public.driver_payments
      (id, date, driver_id, amount, payment_method, description, notes,
       settlement_id, is_repaid, created_at)
    values
      (v_carried_payment_id, v_next, p_driver_id, v_carried, 'نقدي',
       'رصيد مرحّل من أسبوع ' || to_char(p_start_date,'DD/MM') || ' - ' || to_char(p_end_date,'DD/MM'),
       coalesce(p_notes,''), v_settlement_id, false, now());
  end if;

  select to_jsonb(s) into v_row from public.weekly_settlements s
   where s.id = v_settlement_id;
  return jsonb_build_object(
    'settlement', v_row,
    'operations_updated', v_ops_updated,
    'expenses_updated', v_expenses_updated,
    'payments_updated', v_payments_updated,
    'carried_payment_id', v_carried_payment_id);
end $$;

comment on function public.settle_driver_week(text,date,date,text[],text[],jsonb,numeric,numeric,numeric,numeric,text,date,text) is
  'Admin-only weekly settlement. Client amounts are ignored; gross/advances/net/carried are recalculated from source rows in one transaction.';

revoke execute on function public.settle_driver_week(text,date,date,text[],text[],jsonb,numeric,numeric,numeric,numeric,text,date,text)
  from public, anon;
grant execute on function public.settle_driver_week(text,date,date,text[],text[],jsonb,numeric,numeric,numeric,numeric,text,date,text)
  to authenticated;

commit;

-- Verification (read-only; run after the commit if you want proof):
--   select tablename, rowsecurity from pg_tables where schemaname='public';
--   select tablename, policyname, cmd, roles from pg_policies
--    where schemaname='public' order by tablename, policyname;
--   select email, role, active from public.app_users order by email;
