-- ============================================================================
-- Marseille Travel - access control, part 1 of 2
-- Safe to run at any time. It only adds things.
--
-- After this runs, nothing about the app changes: the old policies are still in
-- place and every screen works exactly as before. Part 2 is the one that closes
-- the door, and it is a separate file on purpose.
--
-- Paste this whole file into Supabase -> SQL Editor -> New query -> Run.
-- ============================================================================

-- 1. The people table --------------------------------------------------------
-- One row per person, keyed by email, so a person can be added (and invited)
-- before they have ever signed in. user_id fills itself on first sign-in.
create table if not exists public.app_users (
  email        text primary key,
  role         text not null default 'staff' check (role in ('admin', 'staff')),
  sections     text[] not null default '{}',
  active       boolean not null default true,
  user_id      uuid unique,
  display_name text,
  note         text,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz
);

comment on table public.app_users is
  'People who may sign in, and the app sections each one may open.';

alter table public.app_users enable row level security;

-- 2. The rules, written once -------------------------------------------------
-- The owner's email is written into the rule itself, so no mistake in the table
-- can lock him out. Changing the owner later is a one-line edit here.
create or replace function public.current_email()
returns text
language sql
stable
as $$
  select nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '')
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.current_email() = 'marseilliatravel.a@gmail.com'
    or exists (
      select 1
      from public.app_users u
      where u.email = public.current_email()
        and u.active
        and u.role = 'admin'
    )
$$;

create or replace function public.can(section text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin() or exists (
    select 1
    from public.app_users u
    where u.email = public.current_email()
      and u.active
      and section = any (u.sections)
  )
$$;

-- 3. Link an invited email to the account that accepts it --------------------
create or replace function public.link_app_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.app_users
     set user_id = new.id
   where email = lower(new.email)
     and (user_id is null or user_id <> new.id);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_link_app_user on auth.users;
create trigger on_auth_user_created_link_app_user
  after insert or update of email on auth.users
  for each row execute function public.link_app_user();

-- 4. The last admin cannot be removed by accident ---------------------------
create or replace function public.protect_app_users()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  others int;
begin
  if tg_op = 'DELETE' then
    if old.role = 'admin' and old.active then
      select count(*) into others
        from public.app_users
       where role = 'admin' and active and email <> old.email;
      if others = 0 then
        raise exception 'لا يمكن حذف حساب المدير الوحيد';
      end if;
    end if;
    return old;
  end if;

  if old.role = 'admin' and old.active
     and (new.role <> 'admin' or new.active = false) then
    select count(*) into others
      from public.app_users
     where role = 'admin' and active and email <> old.email;
    if others = 0 then
      raise exception 'لا يمكن إلغاء صلاحية المدير الوحيد';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists protect_app_users_trigger on public.app_users;
create trigger protect_app_users_trigger
  before update or delete on public.app_users
  for each row execute function public.protect_app_users();

-- 5. Who may see and change the people table --------------------------------
drop policy if exists "app_users read own or admin" on public.app_users;
create policy "app_users read own or admin" on public.app_users
  for select using (email = public.current_email() or public.is_admin());

drop policy if exists "app_users admin insert" on public.app_users;
create policy "app_users admin insert" on public.app_users
  for insert with check (public.is_admin());

drop policy if exists "app_users admin update" on public.app_users;
create policy "app_users admin update" on public.app_users
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "app_users admin delete" on public.app_users;
create policy "app_users admin delete" on public.app_users
  for delete using (public.is_admin());

-- 5b. The table has to be usable by a signed-in person ---------------------
-- Supabase normally grants this on new tables by itself, but the app cannot read
-- the permissions it is meant to obey without it, so it is written out here.
grant select, insert, update, delete on public.app_users to authenticated;

-- 6. His row ---------------------------------------------------------------
-- An admin does not need sections listed; is_admin() short-circuits.
insert into public.app_users (email, role, sections, active, display_name)
values ('marseilliatravel.a@gmail.com', 'admin', '{}', true, null)
on conflict (email) do update
  set role = 'admin',
      active = true;

-- 7. Check ----------------------------------------------------------------
-- Should return one row with role = admin.
select email, role, active, sections from public.app_users;

-- 8. «آخر مرة دخل» -----------------------------------------------------------
-- A person may not write the people table (only an admin may), but the app
-- still needs to stamp the last time they used it. This function can only ever
-- touch the caller's own row.
create or replace function public.touch_last_seen()
returns void
language sql
security definer
set search_path = public
as $$
  update public.app_users
     set last_seen_at = now()
   where email = public.current_email();
$$;

grant execute on function public.touch_last_seen() to authenticated;
