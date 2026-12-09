-- ============================================================================
-- Marseille Travel - undo part 2, in one step.
--
-- This does NOT touch a single row of data. It drops the per-person policies,
-- puts back the open ones the app shipped with, and turns row level security
-- off again, which returns the database to exactly how it behaves today.
--
-- The app_users table stays; it is harmless and you will want it when the door
-- is closed again (just re-run 09_access_control_run.sql).
--
-- Note: if 09 was the file that was run, it also took the public anon key off
-- every table. This undo does NOT give that key back: the app never needs it
-- (it always reads and writes as the signed-in person), so leaving it off is
-- strictly safer and changes nothing about how the app behaves.
--
-- Paste this whole file into Supabase -> SQL Editor -> New query -> Run.
-- If the app itself is the problem, the faster undo is Netlify: Deploys ->
-- the previous deploy -> Publish deploy.
-- ============================================================================

do $$
declare
  t text;
begin
  foreach t in array array[
    'operations',
    'universities',
    'driver_expenses',
    'driver_payments',
    'maintenance',
    'fuel_station_payments',
    'fuel_station_oil_entries',
    'fuel_station_settings',
    'vehicles',
    'drivers',
    'weekly_settlements',
    'app_settings',
    'invoices',
    'wallet_transactions',
    'hotel_work',
    'hotel_fuel',
    'hotel_fuel_records',
    'hotel_vehicle_expenses',
    'external_weekly_settlements',
    'sync_logs',
    'hotel_driver_advances',
    'trip_bookings',
    'trip_external_fleet'
  ]
  loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format('drop policy if exists %I on public.%I', t || ' by section', t);
      execute format('drop policy if exists %I on public.%I', t || ' admin only', t);
      execute format('drop policy if exists %I on public.%I', t || ' read', t);
      execute format('drop policy if exists %I on public.%I', t || ' write', t);
      execute format('drop policy if exists %I on public.%I', t || ' admin write', t);
      execute format('drop policy if exists %I on public.%I', t || ' insert', t);
      execute format('drop policy if exists %I on public.%I', t || ' update', t);
      execute format('drop policy if exists %I on public.%I', t || ' delete', t);
      execute format('drop policy if exists %I on public.%I', 'Allow all for ' || t, t);
      execute format('alter table public.%I disable row level security', t);
      execute format(
        'create policy %I on public.%I for all using (true) with check (true)',
        'Allow all for ' || t, t
      );
    end if;
  end loop;
end $$;

-- Check: back to one open policy per table.
select tablename, policyname from pg_policies where schemaname = 'public' order by tablename;
