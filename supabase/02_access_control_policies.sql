-- ============================================================================
-- Marseille Travel - access control, part 2 of 2
-- THIS IS THE FILE THAT CLOSES THE DOOR.
--
-- Run it only after:
--   1. part 1 has been run,
--   2. both accounts exist and can sign in,
--   3. the new app code is deployed.
--
-- Until this runs, every table is still open to anyone with the site's public
-- key. After it runs, each table answers only the signed-in person.
--
-- Paste this whole file into Supabase -> SQL Editor -> New query -> Run.
-- To undo it: supabase/99_access_control_rollback.sql
-- ============================================================================

-- Sections used below are the app's own ids:
--   universities  = تشغيل مارسيليا
--   drivers       = السائقين والسيارات
--   fuel_station  = حساب البنزينة
--   driver_expenses = مصاريف السائقين
--   maintenance   = الصيانة
--   weekly_settlements = الحسابات الأسبوعية
--
-- Note: the «تشغيل مارسيليا» screen writes to the `operations` table, so that
-- table follows the universities section, not a section of its own.

-- 1. Screens she can enter and save in --------------------------------------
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
    'fuel_station_settings'
  ]
  loop
    -- A table that is not there yet is skipped, not an error: this file has to be
    -- runnable on a project that has not created every table.
    if to_regclass(format('public.%I', t)) is null then
      continue;
    end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', 'Allow all for ' || t, t);
    execute format('drop policy if exists %I on public.%I', t || ' by section', t);
    execute format(
      'create policy %I on public.%I for all using (public.can(%L)) with check (public.can(%L))',
      t || ' by section', t, case t
        when 'operations' then 'universities'
        when 'driver_payments' then 'driver_expenses'
        when 'fuel_station_payments' then 'fuel_station'
        when 'fuel_station_oil_entries' then 'fuel_station'
        when 'fuel_station_settings' then 'fuel_station'
        else t
      end,
      case t
        when 'operations' then 'universities'
        when 'driver_payments' then 'driver_expenses'
        when 'fuel_station_payments' then 'fuel_station'
        when 'fuel_station_oil_entries' then 'fuel_station'
        when 'fuel_station_settings' then 'fuel_station'
        else t
      end
    );
  end loop;
end $$;

-- 2. The car and driver registry -------------------------------------------
-- Her screens print car and driver names, so reading the registry is allowed to
-- the sections that show those names. Editing it stays with the registry screen.
do $$
begin
  if to_regclass('public.vehicles') is null then
    raise notice 'vehicles is not in this database; skipped.';
  else
    execute 'alter table public.vehicles enable row level security';
    execute 'drop policy if exists "Allow all for vehicles" on public.vehicles';
    execute 'drop policy if exists "vehicles read" on public.vehicles';
    execute 'drop policy if exists "vehicles write" on public.vehicles';
    execute 'create policy "vehicles read" on public.vehicles for select using (
      public.can(''universities'') or public.can(''drivers'')
      or public.can(''fuel_station'') or public.can(''maintenance'')
      or public.can(''driver_expenses'') or public.can(''weekly_settlements'')
    )';
    execute 'create policy "vehicles write" on public.vehicles for all using (public.can(''drivers'')) with check (public.can(''drivers''))';
  end if;

  if to_regclass('public.drivers') is null then
    raise notice 'drivers is not in this database; skipped.';
  else
    execute 'alter table public.drivers enable row level security';
    execute 'drop policy if exists "Allow all for drivers" on public.drivers';
    execute 'drop policy if exists "drivers read" on public.drivers';
    execute 'drop policy if exists "drivers write" on public.drivers';
    execute 'create policy "drivers read" on public.drivers for select using (
      public.can(''universities'') or public.can(''drivers'') or public.can(''driver_expenses'')
      or public.can(''maintenance'') or public.can(''weekly_settlements'')
      or public.can(''fuel_station'')
    )';
    execute 'create policy "drivers write" on public.drivers for all using (public.can(''drivers'')) with check (public.can(''drivers''))';
  end if;
end $$;

-- 3. Weekly settlements: she reads, only an admin writes --------------------
-- Nothing writes here today. When closing a week is built, that is a money
-- commitment and it stays with the admin unless he decides otherwise.
-- This table is not in every database yet (the weekly screen reads operations
-- and payments, not this table), so it is skipped when absent instead of
-- stopping the file here.
do $$
begin
  if to_regclass('public.weekly_settlements') is null then
    raise notice 'weekly_settlements is not in this database; skipped.';
    return;
  end if;

  execute 'alter table public.weekly_settlements enable row level security';
  execute 'drop policy if exists "Allow all for weekly_settlements" on public.weekly_settlements';
  execute 'drop policy if exists "weekly_settlements read" on public.weekly_settlements';
  execute 'drop policy if exists "weekly_settlements admin write" on public.weekly_settlements';
  execute 'create policy "weekly_settlements read" on public.weekly_settlements for select using (public.can(''weekly_settlements''))';
  execute 'create policy "weekly_settlements admin write" on public.weekly_settlements for all using (public.is_admin()) with check (public.is_admin())';
end $$;

-- 4. Everything else: admin only -------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'app_settings',
    'invoices',
    'wallet_transactions',
    'hotel_work',
    'hotel_fuel',
    'hotel_vehicle_expenses',
    'external_weekly_settlements',
    'sync_logs'
  ]
  loop
    if to_regclass(format('public.%I', t)) is null then
      continue;
    end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', 'Allow all for ' || t, t);
    execute format('drop policy if exists %I on public.%I', t || ' admin only', t);
    execute format(
      'create policy %I on public.%I for all using (public.is_admin()) with check (public.is_admin())',
      t || ' admin only', t
    );
  end loop;
end $$;

-- 5. Tables the code uses that may not exist yet ---------------------------
-- If they are not there, this does nothing; the app already copes without them.
do $$
declare
  t text;
begin
  foreach t in array array['hotel_driver_advances', 'trip_bookings', 'trip_external_fleet']
  loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format('alter table public.%I enable row level security', t);
      execute format('drop policy if exists %I on public.%I', 'Allow all for ' || t, t);
      execute format('drop policy if exists %I on public.%I', t || ' admin only', t);
      execute format(
        'create policy %I on public.%I for all using (public.is_admin()) with check (public.is_admin())',
        t || ' admin only', t
      );
    end if;
  end loop;
end $$;

-- 6. Check: every table should now have a policy that is not "Allow all ..."
select tablename, policyname, cmd
  from pg_policies
 where schemaname = 'public'
 order by tablename, policyname;
