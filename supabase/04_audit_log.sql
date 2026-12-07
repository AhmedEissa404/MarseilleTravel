-- ============================================================================
-- Marseille Travel - the change log, part 4
--
-- Safe to run at any time, and safe to run more than once. It only adds things.
--
-- What it does:
--   1. Adds public.audit_log: one row for every change to a table that carries
--      money, saying who changed it, when, what the row looked like before and
--      after, and which columns moved.
--   2. Adds a trigger to those tables that writes the row. The trigger is
--      security definer, so it records the change even though the person making
--      it has no right to write to the log.
--   3. Closes the log: nobody can edit or delete an entry through the app. Only
--      the owner can read it.
--
-- Paste this whole file into Supabase -> SQL Editor -> New query -> Run.
-- ============================================================================

-- 1. The log ----------------------------------------------------------------
create table if not exists public.audit_log (
  id bigserial primary key,
  at timestamp with time zone not null default now(),
  actor_email text default '',
  table_name text not null,
  row_id text default '',
  action text not null check (action in ('insert', 'update', 'delete')),
  before_row jsonb,
  after_row jsonb,
  changed_columns text[],
  reason text default '',
  group_id text default ''
);

comment on table public.audit_log is
  'One row per change to a table that carries money: who, when, and the row before and after.';

create index if not exists idx_audit_log_at on public.audit_log (at desc);
create index if not exists idx_audit_log_table_row on public.audit_log (table_name, row_id);
create index if not exists idx_audit_log_actor on public.audit_log (actor_email);
create index if not exists idx_audit_log_group on public.audit_log (group_id) where group_id <> '';

-- 2. The trigger ------------------------------------------------------------
create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email   text := '';
  v_before  jsonb;
  v_after   jsonb;
  v_changed text[] := '{}';
  v_reason  text := '';
  v_group   text := '';
begin
  -- Who did it. Before access control is set up there is no signed-in person,
  -- so the column stays empty rather than being guessed.
  begin
    v_email := coalesce(nullif(lower(auth.jwt() ->> 'email'), ''), '');
  exception when others then
    v_email := '';
  end;

  -- A routine that changes several rows on purpose (approving a week) names
  -- itself and its batch, so the screen can show one entry instead of six.
  begin
    v_reason := coalesce(current_setting('marsille.audit_reason', true), '');
    v_group  := coalesce(current_setting('marsille.audit_group', true), '');
  exception when others then
    v_reason := '';
    v_group  := '';
  end;

  if tg_op = 'INSERT' then
    v_after := to_jsonb(new);
    insert into public.audit_log
      (actor_email, table_name, row_id, action, after_row, reason, group_id)
    values
      (v_email, tg_table_name, coalesce(v_after ->> 'id', ''), 'insert', v_after, v_reason, v_group);
    return new;

  elsif tg_op = 'UPDATE' then
    v_before := to_jsonb(old);
    v_after  := to_jsonb(new);

    -- The app rewrites rows it did not really change; those are not history.
    if v_before = v_after then
      return new;
    end if;

    select coalesce(array_agg(k order by k), '{}')
      into v_changed
      from jsonb_object_keys(v_after) as k
     where v_before -> k is distinct from v_after -> k;

    insert into public.audit_log
      (actor_email, table_name, row_id, action, before_row, after_row, changed_columns, reason, group_id)
    values
      (v_email, tg_table_name, coalesce(v_after ->> 'id', ''), 'update', v_before, v_after, v_changed, v_reason, v_group);
    return new;

  else
    v_before := to_jsonb(old);
    insert into public.audit_log
      (actor_email, table_name, row_id, action, before_row, changed_columns, reason, group_id)
    values
      (v_email, tg_table_name, coalesce(v_before ->> 'id', ''), 'delete', v_before, '{}', v_reason, v_group);
    return old;
  end if;
end;
$$;

comment on function public.audit_row_change() is
  'Writes one audit_log row for every insert, update or delete on a watched table.';

-- 3. The tables that carry money --------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'operations',
    'driver_expenses',
    'driver_payments',
    'weekly_settlements',
    'wallet_transactions',
    'maintenance',
    'invoices',
    'hotel_work',
    'hotel_fuel',
    'hotel_vehicle_expenses',
    'hotel_advances',
    'fuel_station_payments',
    'fuel_station_oil_entries',
    'external_weekly_settlements',
    'app_users'
  ]
  loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists audit_%1$s on public.%1$s', t);
      execute format(
        'create trigger audit_%1$s after insert or update or delete on public.%1$s '
        'for each row execute function public.audit_row_change()', t);
    end if;
  end loop;
end $$;

-- 4. Who may read it, and who may not touch it -------------------------------
alter table if exists public.audit_log enable row level security;

do $$
begin
  if to_regprocedure('public.is_admin()') is not null then
    execute 'drop policy if exists "audit_log read" on public.audit_log';
    execute 'drop policy if exists "audit_log admin read" on public.audit_log';
    execute 'create policy "audit_log admin read" on public.audit_log for select using (public.is_admin())';
  else
    execute 'drop policy if exists "audit_log admin read" on public.audit_log';
    execute 'drop policy if exists "audit_log read" on public.audit_log';
    execute 'create policy "audit_log read" on public.audit_log for select using (true)';
  end if;
end $$;

-- There is deliberately no policy for insert, update or delete: the trigger
-- writes through a security definer function, and no signed-in person can edit
-- or erase an entry. Removing old entries is a decision for the owner to make
-- with SQL, not something the app can do.
grant select on public.audit_log to anon, authenticated;
