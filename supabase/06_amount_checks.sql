-- ============================================================================
-- 06_amount_checks.sql
--
-- Money amounts are checked in the browser today. Anything that writes to these
-- tables directly skips those checks, so a negative or absurd amount can still
-- land and then be counted in every total that reads the table.
--
-- These are rules on the table itself: every insert and every update is checked
-- by the database, whoever is writing and whatever the browser sent.
--
-- `not valid` on purpose: rows saved before the rule keep their values and are
-- not touched. Only new writes and edits are held to it.
--
-- Paste this whole file into Supabase -> SQL Editor -> New query -> Run.
-- ============================================================================

do $$
declare
  pair record;
  cname text;
begin
  for pair in
    select * from (values
      ('wallet_transactions', 'amount'),
      ('driver_expenses',     'amount'),
      ('driver_payments',     'amount'),
      ('operations',          'driver_amount'),
      ('operations',          'toll_amount'),
      ('operations',          'operation_amount')
    ) as v(tbl, col)
  loop
    if to_regclass(format('public.%I', pair.tbl)) is null then
      raise notice '% is not in this database; skipped.', pair.tbl;
      continue;
    end if;

    cname := pair.tbl || '_' || pair.col || '_not_negative';
    execute format('alter table public.%I drop constraint if exists %I', pair.tbl, cname);
    execute format(
      'alter table public.%I add constraint %I check (%I is null or %I >= 0) not valid',
      pair.tbl, cname, pair.col, pair.col
    );
  end loop;
end $$;
