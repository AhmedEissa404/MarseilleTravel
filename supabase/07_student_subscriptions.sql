-- ============================================================================
-- Marseille Travel - اشتراكات الطلبة (الصف الكامل زي كشوف التحصيل)
-- ملف واحد، آمن، بيضيف جدول واحد بس ومش بيلمس أي جدول تاني.
-- Supabase -> SQL Editor -> New query -> الصق الملف كله -> Run
--
-- الصف الواحد = اشتراك طالب واحد، زي ما هو مكتوب في كشوف التحصيل:
-- الاسم، رقم الطالب، الموبايل، الجامعة، نوع الاشتراك، البلد، الميعاد،
-- سعر الاشتراك، المدفوع، الباقي، طريقة الدفع، المستلم، الكارنيه، التاريخ.
--
-- الباقي مش عمود بيتكتب: قاعدة البيانات بتحسبه = سعر الاشتراك - المدفوع،
-- فمستحيل يتخالف عن الرقمين اللي جنبه.
-- ============================================================================

create table if not exists public.student_subscriptions (
  id                 text primary key,
  student_name       text not null,
  student_number     text default '',
  phone              text default '',
  university         text default '',
  subscription_type  text default 'جامعي',
  town               text default '',
  time_slot          text default '',
  amount             numeric(12,2) not null default 0 check (amount >= 0),
  paid_amount        numeric(12,2) not null default 0 check (paid_amount >= 0),
  remaining_amount   numeric(12,2) generated always as (amount - paid_amount) stored,
  payment_method     text default '',
  collected_by       text default '',
  id_card_delivered  boolean not null default false,
  date               date not null,
  description        text default '',
  notes              text default '',
  created_at         timestamptz not null default now()
);

-- لو الجدول كان اتعمل قبل كده بشكل أقدم، السطور دي بتكمّل الأعمدة الناقصة
-- بدل ما تعمل جدول تاني. كلها آمنة ومش بتمسح أي بيانات.
alter table public.student_subscriptions add column if not exists student_number    text default '';
alter table public.student_subscriptions add column if not exists phone             text default '';
alter table public.student_subscriptions add column if not exists university        text default '';
alter table public.student_subscriptions add column if not exists subscription_type text default 'جامعي';
alter table public.student_subscriptions add column if not exists town              text default '';
alter table public.student_subscriptions add column if not exists time_slot         text default '';
alter table public.student_subscriptions add column if not exists paid_amount       numeric(12,2) not null default 0;
alter table public.student_subscriptions add column if not exists payment_method    text default '';
alter table public.student_subscriptions add column if not exists id_card_delivered boolean not null default false;
alter table public.student_subscriptions add column if not exists notes             text default '';

-- الباقي: عمود محسوب. لو الجدول قديم، بنضيفه بنفس الطريقة.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'student_subscriptions'
       and column_name = 'remaining_amount'
  ) then
    alter table public.student_subscriptions
      add column remaining_amount numeric(12,2)
      generated always as (amount - paid_amount) stored;
  end if;
end $$;

comment on table public.student_subscriptions is
  'اشتراكات الطلبة: كل صف اشتراك طالب، بالفلوس اللي دفعها واللي عليه، ومع مين اتحصّلت.';
comment on column public.student_subscriptions.student_name is
  'The name exactly as it appears on the collector sheet.';
comment on column public.student_subscriptions.amount is
  'سعر الاشتراك (اللي المفروض يدفعه).';
comment on column public.student_subscriptions.paid_amount is
  'المبلغ المدفوع بالفعل.';
comment on column public.student_subscriptions.remaining_amount is
  'محسوب في قاعدة البيانات: amount - paid_amount. مش بيتكتب.';
comment on column public.student_subscriptions.town is
  'البلد / مكان الركوب زي ما هو مكتوب في الكشف.';
comment on column public.student_subscriptions.id_card_delivered is
  'الكارنيه اتسلّم ولا لأ.';
comment on column public.student_subscriptions.collected_by is
  'مين استلم الفلوس، عشان أي سطر يرجع لصاحبه بعدين.';

create index if not exists student_subscriptions_date_idx
  on public.student_subscriptions (date);
create index if not exists student_subscriptions_name_idx
  on public.student_subscriptions (student_name);
create index if not exists student_subscriptions_phone_idx
  on public.student_subscriptions (phone);
create index if not exists student_subscriptions_town_idx
  on public.student_subscriptions (town);

alter table public.student_subscriptions enable row level security;

grant select, insert, update, delete on public.student_subscriptions to authenticated;

-- The rules. Access control (file 01) may not have been run yet on this
-- database, so the policy is written to work either way: owner-only once the
-- access-control functions exist, and signed-in-only before that, exactly like
-- the other tables behave at that point.
do $$
begin
  if to_regprocedure('public.is_admin()') is not null then
    execute 'create policy "student_subscriptions admin only" on public.student_subscriptions
               for all to authenticated
               using (public.is_admin()) with check (public.is_admin())';
  else
    execute 'create policy "student_subscriptions signed in" on public.student_subscriptions
               for all to authenticated
               using (true) with check (true)';
  end if;
exception
  when duplicate_object then null;
end $$;
