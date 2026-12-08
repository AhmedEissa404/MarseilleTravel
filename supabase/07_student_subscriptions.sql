-- ============================================================================
-- Marseille Travel - student subscriptions
-- Safe to run at any time. It only adds one table and its rules.
--
-- This is the table Hisham's statement prints: who paid a subscription, how
-- much, and on which day. Until now those lines lived only in his head and in
-- the weekly sheet as a daily total, with no names.
--
-- Paste this whole file into Supabase -> SQL Editor -> New query -> Run.
-- It does not touch any existing table, and it deletes nothing.
-- ============================================================================

create table if not exists public.student_subscriptions (
  id           text primary key,
  student_name text not null,
  amount       numeric(12,2) not null check (amount > 0),
  date         date not null,
  description  text,
  collected_by text,
  created_at   timestamptz not null default now()
);

comment on table public.student_subscriptions is
  'اشتراكات الطلبة: الاسم زي ما هو مكتوب في الكشف، المبلغ، التاريخ، ومع مين اتحصّلت.';

comment on column public.student_subscriptions.student_name is
  'The name exactly as it appears on the statement.';
comment on column public.student_subscriptions.collected_by is
  'Who collected the money, so a line can be traced back later.';

create index if not exists student_subscriptions_date_idx
  on public.student_subscriptions (date);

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
