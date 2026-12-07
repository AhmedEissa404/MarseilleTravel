-- ============================================================================
-- Marseille Travel - approving a driver's week, part 3
--
-- Safe to run at any time, and safe to run more than once. It only adds things.
--
-- What it does:
--   1. Makes sure the weekly_settlements table exists (same shape as before).
--   2. Adds three columns the approval needs: who approved, when, and which
--      payment row carries the balance over to the next week.
--   3. Adds one column to driver_payments so a carried-over advance can name
--      the week that created it. Without it, next week's opening balance is a
--      payment that appeared from nowhere.
--   4. Adds one function, settle_driver_week(), that does the whole approval in
--      a single transaction: mark the week's operations settled, mark its
--      expenses paid, apply the payment corrections, create the carried-over
--      advance, and write the settlement row. Either all of it lands or none
--      of it does.
--
-- Paste this whole file into Supabase -> SQL Editor -> New query -> Run.
-- Until it is run, the settlement screen will refuse to approve and say so.
-- ============================================================================

-- 1. The table ---------------------------------------------------------------
create table if not exists public.weekly_settlements (
  id text primary key default gen_random_uuid()::text,
  driver_id text not null,
  start_date date not null,
  end_date date not null,
  settled_at text default '',
  gross_due numeric default 0,
  advances_deducted numeric default 0,
  advances_carried_over numeric default 0,
  net_paid numeric default 0,
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

create index if not exists idx_weekly_settlements_driver on public.weekly_settlements(driver_id);
create index if not exists idx_weekly_settlements_range on public.weekly_settlements(start_date, end_date);

alter table if exists public.weekly_settlements enable row level security;

-- 2. The columns the approval needs -----------------------------------------
alter table if exists public.weekly_settlements
  add column if not exists settled_by text default '',
  add column if not exists carried_payment_id text default '',
  add column if not exists approved_at timestamp with time zone;

comment on column public.weekly_settlements.settled_by is
  'Email of the person who approved the settlement (empty when access control is not set up yet).';
comment on column public.weekly_settlements.carried_payment_id is
  'The driver_payments row that carries this week''s remaining balance into the next week.';
comment on column public.weekly_settlements.approved_at is
  'When the approval was recorded on the server, as opposed to settled_at which is the week it covers.';

-- 3. Link a carried-over advance back to its week ---------------------------
alter table if exists public.driver_payments
  add column if not exists settlement_id text default '';

comment on column public.driver_payments.settlement_id is
  'For a balance carried over from a settled week: the weekly_settlements row that created it. Empty on ordinary advances.';

create index if not exists idx_driver_payments_settlement on public.driver_payments(settlement_id);

-- 4. The approval function ---------------------------------------------------
create or replace function public.settle_driver_week(
  p_driver_id         text,
  p_start_date        date,
  p_end_date          date,
  p_operation_ids     text[]  default '{}',
  p_expense_ids       text[]  default '{}',
  p_payment_updates   jsonb   default '[]'::jsonb,
  p_gross_due         numeric default 0,
  p_advances_deducted numeric default 0,
  p_carried_over      numeric default 0,
  p_net_paid          numeric default 0,
  p_notes             text    default '',
  p_next_week_date    date    default null,
  p_settled_at        text    default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_is_admin            boolean;
  v_settlement_id       text;
  v_carried_payment_id  text := '';
  v_ops_updated         int := 0;
  v_expenses_updated    int := 0;
  v_payments_updated    int := 0;
  v_email               text := '';
  v_existing_at         text;
  v_row                 jsonb;
begin
  -- Only the owner approves a week, and only once the access-control files are
  -- in place. Before they are, there is no notion of who is asking, which is
  -- the state the app is in today.
  if to_regprocedure('public.is_admin()') is not null then
    execute 'select public.is_admin()' into v_is_admin;
    if not coalesce(v_is_admin, false) then
      raise exception 'الموافقة على تصفية الأسبوع مسموحة للمدير بس.';
    end if;
  end if;

  begin
    v_email := coalesce(nullif(lower(auth.jwt() ->> 'email'), ''), '');
  exception when others then
    v_email := '';
  end;

  if p_driver_id is null or p_driver_id = '' then
    raise exception 'السواق مش محدد.';
  end if;

  if p_start_date is null or p_end_date is null or p_end_date < p_start_date then
    raise exception 'تواريخ الأسبوع مش مظبوطة.';
  end if;

  -- One approval per week. A second one would silently rewrite money that was
  -- already paid out, so it is refused and the first approval is named.
  select nullif(settled_at, '') into v_existing_at
    from public.weekly_settlements
   where driver_id = p_driver_id
     and start_date = p_start_date
     and end_date = p_end_date
   limit 1;

  if found then
    raise exception 'الأسبوع ده متصفّى قبل كده (%). التعديل بيتم بتسوية معاكسة، مش بتصفية تانية.',
      coalesce(v_existing_at, 'التاريخ مش متسجل');
  end if;

  v_settlement_id := gen_random_uuid()::text;

  -- Everything this approval writes carries the settlement's id, so the change
  -- log can show it as one approval instead of a handful of loose row edits.
  perform set_config('marsille.audit_reason', 'settlement', true);
  perform set_config('marsille.audit_group', v_settlement_id, true);

  -- Mark the week's operations as settled.
  if coalesce(array_length(p_operation_ids, 1), 0) > 0 then
    update public.operations
       set is_settled = true
     where id = any(p_operation_ids)
       and coalesce(is_settled, false) = false;
    get diagnostics v_ops_updated = row_count;
  end if;

  -- Mark the week's expenses as paid.
  if coalesce(array_length(p_expense_ids, 1), 0) > 0 then
    update public.driver_expenses
       set is_paid = true,
           status = 'paid'
     where id = any(p_expense_ids)
       and (coalesce(is_paid, false) = false or coalesce(status, '') <> 'paid');
    get diagnostics v_expenses_updated = row_count;
  end if;

  -- Apply corrections the screen made to this week's payments.
  if p_payment_updates is not null and jsonb_typeof(p_payment_updates) = 'array' then
    update public.driver_payments as p
       set amount = coalesce((u.value ->> 'amount')::numeric, p.amount),
           notes  = coalesce(nullif(u.value ->> 'notes', ''), p.notes)
      from jsonb_array_elements(p_payment_updates) as u(value)
     where p.id = (u.value ->> 'id');
    get diagnostics v_payments_updated = row_count;
  end if;

  -- Carry what is left into the next week as a real advance, named after the
  -- week that created it.
  if coalesce(p_carried_over, 0) <> 0 then
    v_carried_payment_id := gen_random_uuid()::text;
    insert into public.driver_payments
      (id, date, driver_id, amount, payment_method, description, notes, settlement_id, created_at)
    values
      (v_carried_payment_id,
       coalesce(p_next_week_date, p_end_date + 1),
       p_driver_id,
       abs(p_carried_over),
       'نقدي',
       'رصيد مرحّل من أسبوع ' || to_char(p_start_date, 'DD/MM') || ' - ' || to_char(p_end_date, 'DD/MM'),
       coalesce(p_notes, ''),
       v_settlement_id,
       now());
  end if;

  insert into public.weekly_settlements
    (id, driver_id, start_date, end_date, settled_at, gross_due, advances_deducted,
     advances_carried_over, net_paid, notes, settled_by, carried_payment_id, approved_at, created_at)
  values
    (v_settlement_id,
     p_driver_id,
     p_start_date,
     p_end_date,
     coalesce(nullif(p_settled_at, ''), to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI')),
     coalesce(p_gross_due, 0),
     coalesce(p_advances_deducted, 0),
     coalesce(p_carried_over, 0),
     coalesce(p_net_paid, 0),
     coalesce(p_notes, ''),
     v_email,
     v_carried_payment_id,
     now(),
     now());

  select to_jsonb(s) into v_row
    from public.weekly_settlements s
   where s.id = v_settlement_id;

  return jsonb_build_object(
    'settlement', v_row,
    'operations_updated', v_ops_updated,
    'expenses_updated', v_expenses_updated,
    'payments_updated', v_payments_updated,
    'carried_payment_id', v_carried_payment_id
  );
end;
$$;

comment on function public.settle_driver_week is
  'Approves one driver-week in a single transaction: settles its operations, pays its expenses, applies payment corrections, carries the remaining balance into the next week, and records the settlement.';

-- The app talks to the database with the public key, so the function has to be
-- callable with it. It is security definer on purpose: the writes it makes span
-- tables the caller may only be allowed to read. The admin check above is what
-- decides who may approve.
grant execute on function public.settle_driver_week(
  text, date, date, text[], text[], jsonb, numeric, numeric, numeric, numeric, text, date, text
) to anon, authenticated;
