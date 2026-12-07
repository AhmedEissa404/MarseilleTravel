-- ============================================================================
-- 05_required_driver.sql
--
-- A row with no driver never appears in anyone's settlement: it counts in the
-- company's totals and disappears from the driver's account. The app refuses to
-- save one (requireDriverId), but anything that writes to these tables directly
-- could still do it, so the rule goes where it cannot be skipped.
--
-- `not valid` on purpose: the rule applies to every new row and every update
-- from now on, and it does not fail on rows saved before the rule existed. Rows
-- that are already wrong stay exactly as they are, in plain sight, until he
-- fixes them himself.
--
-- Paste this whole file into Supabase -> SQL Editor -> New query -> Run.
-- ============================================================================

do $$
declare
  t text;
  c text;
begin
  foreach t in array array['operations', 'driver_expenses', 'driver_payments']
  loop
    if to_regclass(format('public.%I', t)) is null then
      raise notice '% is not in this database; skipped.', t;
      continue;
    end if;

    c := t || '_driver_required';
    execute format('alter table public.%I drop constraint if exists %I', t, c);
    execute format(
      'alter table public.%I add constraint %I check (driver_id is not null and btrim(driver_id) <> '''') not valid',
      t, c
    );
  end loop;
end $$;
