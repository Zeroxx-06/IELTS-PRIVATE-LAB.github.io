-- ===========================================================================
-- IELTS LAB — PRIVATE EDITION
-- Stage 2 migration: private authentication, allowlist & data security
--
-- File:    supabase/migrations/20261228120000_private_auth_security.sql
-- Run in:  Supabase Dashboard -> SQL Editor -> New query
--          (paste this ENTIRE file, review it, run it ONCE)
-- Guide:   docs/STAGE-2-SUPABASE-SETUP.md, Step 2
--
-- What it creates
--   schema  private                        -- SECURITY DEFINER helpers, not API-exposed
--   table   public.allowed_users           -- owner-managed private email allowlist
--   table   public.profiles                -- one row per approved member
--   table   public.user_preferences        -- per-user settings (UI arrives in Stage 3)
--   trigger trg_ielts_lab_on_auth_user_created on auth.users
--                                          -- gates sign-up behind the allowlist
--   functions
--     private.is_active_approved()         -- RLS helper: caller is approved AND active
--     public.get_my_access()               -- app-facing access check (RPC)
--   RLS policies + least-privilege grants  -- on every table above
--
-- Safety properties
--   * Drops nothing. Resets nothing. Touches no existing table's data.
--   * Safe to re-run: objects use IF NOT EXISTS / OR REPLACE and policies are
--     dropped before they are re-created.
--   * No personal email address and no credential is hardcoded anywhere in
--     this file. The owner email is added afterwards via
--     supabase/owner-bootstrap.sql with the owner's own Google address.
--   * After this migration, direct client access to allowed_users is fully
--     revoked: RLS is enabled with no policies AND all table privileges are
--     revoked from anon/authenticated.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Private helper schema (never exposed through the Data API)
--
-- PostgREST only exposes the "public" schema. SECURITY DEFINER helpers live
-- here so they cannot be called as RPC endpoints by the browser.
-- ---------------------------------------------------------------------------
create schema if not exists private;

revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- 2. public.allowed_users — the owner-managed private access list
--
-- The authoritative record of WHO may enter the platform and with which
-- role. Clients (anon/authenticated) have ZERO privileges on this table:
-- no reads, no inserts, no updates, no deletes. The owner manages rows via
-- the Supabase SQL Editor, which runs as the postgres role.
-- ---------------------------------------------------------------------------
create table if not exists public.allowed_users (
  id          uuid primary key default gen_random_uuid(),
  email       text not null,
  role        text not null default 'student'
              constraint allowed_users_role_check
              check (role in ('owner', 'admin', 'student')),
  status      text not null default 'invited'
              constraint allowed_users_status_check
              check (status in ('invited', 'active', 'suspended')),
  invited_at  timestamptz,
  accepted_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- Lightweight format sanity check (a real address check happens when
  -- Google authenticates the user and the email is matched exactly).
  constraint allowed_users_email_format_check
    check (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
);

-- Emails are stored normalized (lowercase, trimmed) by the trigger below,
-- so a plain unique index on email is the case-insensitive uniqueness rule.
create unique index if not exists allowed_users_email_unique
  on public.allowed_users (email);

-- Status lookups (used by helpers and by the later administration stage).
create index if not exists allowed_users_status_idx
  on public.allowed_users (status);

-- Normalize emails on write: lowercase + trim, reject empty values.
create or replace function private.normalize_allowed_user_email()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.email := lower(trim(coalesce(new.email, '')));
  if new.email = '' or position('@' in new.email) < 2 then
    raise exception 'IELTS LAB: allowed_users.email must be a non-empty email address';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_allowed_users_normalize_email
  on public.allowed_users;
create trigger trg_allowed_users_normalize_email
  before insert or update of email on public.allowed_users
  for each row
  execute function private.normalize_allowed_user_email();

-- ---------------------------------------------------------------------------
-- 3. public.profiles — one row per approved member
--
-- Created ONLY by the auth.users trigger (clients have no INSERT privilege).
-- The role is deliberately NOT stored here — the authoritative role always
-- lives in public.allowed_users, which clients cannot read or write.
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id         uuid primary key
             references auth.users (id) on delete cascade,
  email      text not null,
  full_name  text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_email_idx on public.profiles (email);

-- ---------------------------------------------------------------------------
-- 4. public.user_preferences — basic per-user settings
--
-- target_band must be a valid IELTS band: 0.0-9.0 in half-band steps.
-- The editing UI arrives with Stage 3; the table is ready now.
-- ---------------------------------------------------------------------------
create table if not exists public.user_preferences (
  user_id     uuid primary key
              references auth.users (id) on delete cascade,
  test_type   text not null default 'academic'
              constraint user_preferences_test_type_check
              check (test_type in ('academic', 'general_training')),
  target_band numeric(3, 1) not null default 7.5
              constraint user_preferences_target_band_range_check
              check (target_band >= 0 and target_band <= 9),
  -- IELTS bands come in 0.5 steps only (0.0, 0.5, ... 9.0).
  constraint user_preferences_target_band_step_check
    check (target_band * 2 = floor(target_band * 2)),
  timezone    text not null default 'UTC',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 5. Shared updated_at trigger (keeps updated_at truthful on every UPDATE)
-- ---------------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_allowed_users_updated_at on public.allowed_users;
create trigger trg_allowed_users_updated_at
  before update on public.allowed_users
  for each row
  execute function private.set_updated_at();

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row
  execute function private.set_updated_at();

drop trigger if exists trg_user_preferences_updated_at on public.user_preferences;
create trigger trg_user_preferences_updated_at
  before update on public.user_preferences
  for each row
  execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- 6. RLS helper — is the CALLER an approved, ACTIVE member?
--
-- SECURITY DEFINER: reads public.allowed_users on behalf of RLS policies,
-- because clients have no privileges on that table (by design).
-- Identity comes ONLY from the signed JWT (auth.jwt() -> 'email'), never
-- from anything the browser could send as a parameter.
--
-- pinned search_path = '' + fully qualified names: the function cannot be
-- hijacked by search_path manipulation.
-- ---------------------------------------------------------------------------
create or replace function private.is_active_approved()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.allowed_users au
    where au.email = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
      and au.status = 'active'
  );
$$;

revoke all on function private.is_active_approved() from public;
grant execute on function private.is_active_approved() to authenticated;

-- ---------------------------------------------------------------------------
-- 7. auth.users trigger — gate account creation behind the allowlist
--
-- Fires whenever Supabase Auth creates a user row (any provider, including
-- Google). Behaviour:
--   * missing email            -> account creation REJECTED
--   * email not in allowlist   -> account creation REJECTED
--   * status = 'suspended'     -> account creation REJECTED
--   * status = 'invited'       -> allowed; the row becomes 'active' and
--                                 accepted_at is stamped (first approved
--                                 sign-in completes the invitation)
--   * status = 'active'        -> allowed
--   * creates the profile (idempotent, never duplicated)
--   * creates default preferences (idempotent)
--
-- NOTE: this trigger only guards accounts created AFTER it is installed.
-- Accounts that already existed keep existing; the application AND RLS
-- independently re-check current authorization for them (see
-- private.is_active_approved(), which only honours active status).
-- ---------------------------------------------------------------------------
create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  normalized_email text;
  allowed_role     text;
  allowed_status   text;
  user_metadata    jsonb;
begin
  normalized_email := lower(trim(coalesce(new.email, '')));

  if normalized_email = '' then
    raise exception 'IELTS LAB: account has no email address — sign-up denied';
  end if;

  select au.role, au.status
    into allowed_role, allowed_status
  from public.allowed_users au
  where au.email = normalized_email;

  if not found then
    raise exception
      'IELTS LAB: email % is not approved for this private platform',
      normalized_email;
  end if;

  if allowed_status = 'suspended' then
    raise exception 'IELTS LAB: this account is suspended — sign-up denied';
  end if;

  user_metadata := coalesce(new.raw_user_meta_data, '{}'::jsonb);

  -- Profile: created once, never duplicated (PK on auth.users id).
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    normalized_email,
    nullif(user_metadata ->> 'full_name', ''),
    nullif(user_metadata ->> 'avatar_url', '')
  )
  on conflict (id) do nothing;

  -- An invited email becomes active on the first successful authentication.
  if allowed_status = 'invited' then
    update public.allowed_users au
       set status      = 'active',
           accepted_at = coalesce(au.accepted_at, now()),
           updated_at  = now()
     where au.email = normalized_email
       and au.status = 'invited';
  end if;

  -- Default preferences (the Stage 3 settings UI edits this row).
  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists trg_ielts_lab_on_auth_user_created on auth.users;
create trigger trg_ielts_lab_on_auth_user_created
  after insert on auth.users
  for each row
  execute function private.handle_new_auth_user();

-- ---------------------------------------------------------------------------
-- 8. App-facing access check — get_my_access()
--
-- Called by the application after sign-in via supabase.rpc('get_my_access').
-- Identity comes ONLY from the JWT. Returns an empty result when the caller
-- is not on the allowlist, so "no row" means "not approved".
--
-- Also promotes an allowlisted account from 'invited' to 'active' on the
-- first authenticated call. This covers accounts that were created before
-- this migration existed (the trigger handles all NEW accounts).
--
-- VOLATILE because it may write (the promotion); SECURITY DEFINER because
-- clients have no privileges on public.allowed_users.
-- ---------------------------------------------------------------------------
create or replace function public.get_my_access()
returns table (approved boolean, role text, status text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller_email text;
  allow_row    public.allowed_users%rowtype;
begin
  caller_email := lower(trim(coalesce(auth.jwt() ->> 'email', '')));

  if caller_email = '' then
    return;  -- no authenticated identity -> not approved
  end if;

  select * into allow_row
  from public.allowed_users au
  where au.email = caller_email
  limit 1;

  if not found then
    return;  -- email not on the private access list
  end if;

  if allow_row.status = 'invited' then
    update public.allowed_users au
       set status      = 'active',
           accepted_at = coalesce(au.accepted_at, now()),
           updated_at  = now()
     where au.email = caller_email
       and au.status = 'invited';
    allow_row.status := 'active';
  end if;

  return query
    select true::boolean, allow_row.role::text, allow_row.status::text;
end;
$$;

revoke all on function public.get_my_access() from public, anon;
grant execute on function public.get_my_access() to authenticated;

-- ---------------------------------------------------------------------------
-- 9. Row Level Security — enable on every table, then least-privilege grants
-- ---------------------------------------------------------------------------

-- 9.1 public.allowed_users — fully sealed for API roles.
--     RLS is enabled and there are intentionally NO policies: combined with
--     the revoked table privileges, no anon or authenticated request can
--     read or modify the allowlist in any way.
alter table public.allowed_users enable row level security;
revoke all on public.allowed_users from public, anon, authenticated;

-- 9.2 public.profiles — own row only, and only while approved + active.
--     Column-level grants mean email and id can never be edited by a user
--     (attempts fail with a privilege error before policies even run).
alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own
  on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
    and (select private.is_active_approved())
  );

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own
  on public.profiles
  for update to authenticated
  using (
    id = auth.uid()
    and (select private.is_active_approved())
  )
  with check (
    id = auth.uid()
    and (select private.is_active_approved())
  );

-- 9.3 public.user_preferences — own row only, approved + active only.
--     user_id is insert-only and never updatable by clients (column grants),
--     so ownership cannot be moved after creation.
alter table public.user_preferences enable row level security;
revoke all on public.user_preferences from public, anon, authenticated;
grant select on public.user_preferences to authenticated;
grant insert (user_id, test_type, target_band, timezone)
  on public.user_preferences to authenticated;
grant update (test_type, target_band, timezone)
  on public.user_preferences to authenticated;
grant delete on public.user_preferences to authenticated;

drop policy if exists user_preferences_select_own on public.user_preferences;
create policy user_preferences_select_own
  on public.user_preferences
  for select to authenticated
  using (
    user_id = auth.uid()
    and (select private.is_active_approved())
  );

drop policy if exists user_preferences_insert_own on public.user_preferences;
create policy user_preferences_insert_own
  on public.user_preferences
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and (select private.is_active_approved())
  );

drop policy if exists user_preferences_update_own on public.user_preferences;
create policy user_preferences_update_own
  on public.user_preferences
  for update to authenticated
  using (
    user_id = auth.uid()
    and (select private.is_active_approved())
  )
  with check (
    user_id = auth.uid()
    and (select private.is_active_approved())
  );

drop policy if exists user_preferences_delete_own on public.user_preferences;
create policy user_preferences_delete_own
  on public.user_preferences
  for delete to authenticated
  using (
    user_id = auth.uid()
    and (select private.is_active_approved())
  );

-- ---------------------------------------------------------------------------
-- 10. Inline documentation for future maintainers
-- ---------------------------------------------------------------------------
comment on schema private is
  'IELTS LAB Stage 2: SECURITY DEFINER helpers. Never expose this schema through the Data API.';

comment on table public.allowed_users is
  'Owner-managed private email allowlist. Roles: owner/admin/student. Statuses: invited/active/suspended. Clients have zero privileges; manage rows only via the SQL Editor.';

comment on table public.profiles is
  'One row per approved member, created by trg_ielts_lab_on_auth_user_created. No role column: the authoritative role lives in allowed_users.';

comment on table public.user_preferences is
  'Per-user settings (test_type, target_band 0.0-9.0 in 0.5 steps, timezone). Editing UI arrives in Stage 3.';

comment on function public.get_my_access() is
  'App-facing authorization check. Identity comes from the JWT only. Empty result = not approved. Promotes invited to active on first authenticated call.';

commit;
