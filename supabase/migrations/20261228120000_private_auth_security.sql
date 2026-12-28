-- ===========================================================================
-- IELTS LAB — PRIVATE EDITION
-- Stage 2 migration: private authentication, allowlist & data security
--
-- File:    supabase/migrations/20261228120000_private_auth_security.sql
-- Applied: with the Supabase CLI, e.g. `supabase db push` (version-controlled
--          migration). Never applied by hand-editing the remote schema in
--          the SQL Editor — see docs/STAGE-2-SUPABASE-SETUP.md, Step 2.
--
-- SIGN-UP GATE ARCHITECTURE (corrected design)
--   * Supabase's NATIVE "Before User Created" auth hook
--     (private.hook_before_user_created) rejects every new registration
--     whose normalized email is not an allowlisted ACTIVE/INVITED entry.
--     Rejection happens BEFORE the auth.users row exists.
--   * NO trigger on auth.users rejects anything. The AFTER INSERT trigger
--     trg_ielts_lab_on_auth_user_created is purely constructive: it creates
--     the application profile + default preferences for an approved user
--     (idempotent) and never grants privileges or invents roles.
--   * Allowlist status and ownership continue to be enforced by Row Level
--     Security on every private table — independent of the hook and of the
--     React route guards.
--
-- What it creates
--   schema  private                        -- SECURITY DEFINER helpers, not API-exposed
--   table   public.allowed_users           -- owner-managed private email allowlist
--   table   public.profiles                -- one row per approved member
--   table   public.user_preferences        -- per-user settings (UI arrives in Stage 3)
--   function private.hook_before_user_created
--                                          -- the native Supabase auth hook body
--   trigger trg_ielts_lab_on_auth_user_created on auth.users
--                                          -- creates member rows AFTER signup
--   functions
--     private.accept_invitation()          -- invited -> active on first approval
--     private.ensure_member_rows()         -- idempotent profile + preferences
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
--     supabase/owner-bootstrap.sql (a DATA change) with the owner's own
--     Google address.
--   * After this migration, direct client access to allowed_users is fully
--     revoked: RLS is enabled with no policies AND all table privileges are
--     revoked from anon/authenticated.
--   * The auth hook fails CLOSED: if anything unexpected happens, sign-up is
--     refused rather than allowed.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Private helper schema (never exposed through the Data API)
--
-- PostgREST only exposes the "public" schema. SECURITY DEFINER helpers and
-- the auth hook live here so they cannot be called as RPC endpoints by the
-- browser. supabase_auth_admin needs USAGE to execute the auth hook.
-- ---------------------------------------------------------------------------
create schema if not exists private;

revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant usage on schema private to supabase_auth_admin;

-- ---------------------------------------------------------------------------
-- 2. public.allowed_users — the owner-managed private access list
--
-- The authoritative record of WHO may enter the platform and with which
-- role. Clients (anon/authenticated) have ZERO privileges on this table:
-- no reads, no inserts, no updates, no deletes. The owner manages rows via
-- data-only SQL (see supabase/owner-bootstrap.sql), which runs as the
-- postgres role; schema changes happen only through CLI migrations.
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

-- Status lookups (used by the auth hook, the RLS helper and later stages).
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

revoke all on function private.normalize_allowed_user_email()
  from public, anon, authenticated;

drop trigger if exists trg_allowed_users_normalize_email
  on public.allowed_users;
create trigger trg_allowed_users_normalize_email
  before insert or update of email on public.allowed_users
  for each row
  execute function private.normalize_allowed_user_email();

-- ---------------------------------------------------------------------------
-- 3. public.profiles — one row per approved member
--
-- Rows are created ONLY by the constructive auth.users trigger and by the
-- idempotent self-heal inside get_my_access() (for accounts that existed
-- before the trigger was installed). Clients have no INSERT privilege.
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

revoke all on function private.set_updated_at()
  from public, anon, authenticated;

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
-- 6. Invitation acceptance — invited -> active, exactly once.
--
-- SECURITY DEFINER because clients have no privileges on allowed_users.
-- Called by the constructive auth.users trigger and by get_my_access().
-- ---------------------------------------------------------------------------
create or replace function private.accept_invitation(p_email text)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.allowed_users au
     set status      = 'active',
         accepted_at = coalesce(au.accepted_at, now()),
         updated_at  = now()
   where au.email = p_email
     and au.status = 'invited';
$$;

revoke all on function private.accept_invitation(text)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. Member-row creation — idempotent, constructive, NEVER a gate.
--
-- Creates the application profile and the default preferences row for an
-- approved user. It creates NO roles (profiles has no role column at all)
-- and GRANTS nothing: it only inserts two plain rows. Both inserts are
-- ON CONFLICT DO NOTHING, so calling it twice is always safe.
--
-- SECURITY DEFINER because clients have no INSERT privileges on either
-- table (profile creation cannot be forged from the browser).
-- ---------------------------------------------------------------------------
create or replace function private.ensure_member_rows(
  p_user_id    uuid,
  p_email      text,
  p_full_name  text,
  p_avatar_url text
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (p_user_id, p_email, nullif(p_full_name, ''), nullif(p_avatar_url, ''))
  on conflict (id) do nothing;

  insert into public.user_preferences (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;
end;
$$;

revoke all on function private.ensure_member_rows(uuid, text, text, text)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 8. THE SIGN-UP GATE — Supabase native "Before User Created" auth hook.
--
-- Configured afterwards in the Supabase Dashboard
-- (Authentication -> Hooks -> "Before User Created hook", Postgres function
-- pg-functions://postgres/private/hook_before_user_created). Supabase Auth
-- calls this function BEFORE a new user row is created, for every signup
-- path (including Google OAuth sign-ins that would create a new account).
--
-- Contract (Supabase docs, "Before User Created Hook"):
--   * input:  a single `event jsonb` argument; the user is at
--             event->'user' (email at event->'user'->>'email').
--   * allow:  return an empty object '{}'::jsonb.
--   * reject: return {"error": {"message": "...", "http_code": 4xx}};
--             the user is NOT created and the message reaches the client.
--
-- Behaviour:
--   * missing/empty email          -> REJECT (403)
--   * email not on the allowlist   -> REJECT (403)
--   * allowlist status 'suspended' -> REJECT (403)
--   * status 'invited' or 'active' -> ALLOW ('{}')
--   * any unexpected error         -> REJECT (fail closed)
--
-- SECURITY DEFINER (runs as the schema owner) because supabase_auth_admin
-- has no privileges on public.allowed_users. search_path pinned to '' with
-- fully qualified names so it cannot be hijacked. The rejection message for
-- unapproved emails contains the words "not approved" — the frontend maps
-- that phrase to its friendly explanation.
-- ---------------------------------------------------------------------------
create or replace function private.hook_before_user_created(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  normalized_email text;
  allowed_status   text;
begin
  normalized_email := lower(trim(coalesce(event -> 'user' ->> 'email', '')));

  if normalized_email <> '' then
    select au.status
      into allowed_status
    from public.allowed_users au
    where au.email = normalized_email
    limit 1;
  end if;

  if allowed_status is null then
    -- Empty email or not on the private access list.
    return jsonb_build_object(
      'error',
      jsonb_build_object(
        'message',
        'Sign-in rejected: this email is not approved for this private platform.',
        'http_code', 403
      )
    );
  end if;

  if allowed_status = 'suspended' then
    return jsonb_build_object(
      'error',
      jsonb_build_object(
        'message',
        'Sign-in rejected: this account has been suspended by the owner.',
        'http_code', 403
      )
    );
  end if;

  if allowed_status in ('active', 'invited') then
    return '{}'::jsonb;
  end if;

  -- Unreachable while the status CHECK constraint exists; fail closed anyway.
  return jsonb_build_object(
    'error',
    jsonb_build_object(
      'message',
      'Sign-in rejected: this email is not approved for this private platform.',
      'http_code', 403
    )
  );
exception
  when others then
    -- Fail closed: a broken lookup must never open the platform.
    return jsonb_build_object(
      'error',
      jsonb_build_object(
        'message',
        'Sign-in could not be verified. Please try again later or contact the platform owner.',
        'http_code', 403
      )
    );
end;
$$;

-- Exactly the grants Supabase's own security model requires: the auth
-- server may execute the hook; no client role may ever call it.
revoke all on function private.hook_before_user_created(jsonb)
  from public, anon, authenticated;
grant execute on function private.hook_before_user_created(jsonb)
  to supabase_auth_admin;

-- ---------------------------------------------------------------------------
-- 9. auth.users trigger — purely CONSTRUCTIVE (profile + default rows).
--
-- Fires AFTER INSERT on auth.users for every new account. It NEVER rejects
-- anything (rejection is the hook's job, before this row can exist) and it
-- never grants privileges or invents roles:
--   * allowlisted active/invited email -> accept invitation if pending,
--     create the profile + default preferences (idempotent)
--   * unapproved or suspended email    -> do NOTHING, no error
--
-- NOTE: this trigger only sees NEW accounts. Accounts that already existed
-- keep existing; the application AND RLS independently re-check current
-- authorization for them (see private.is_active_approved() and the
-- self-heal inside public.get_my_access()).
-- ---------------------------------------------------------------------------
create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  normalized_email text;
  allowed_status   text;
  user_metadata    jsonb;
begin
  normalized_email := lower(trim(coalesce(new.email, '')));

  if normalized_email = '' then
    -- The hook already rejects email-less signups; nothing constructive to
    -- do here either.
    return new;
  end if;

  select au.status
    into allowed_status
  from public.allowed_users au
  where au.email = normalized_email
  limit 1;

  -- NOT a gate: exit silently for anything the hook would have rejected.
  if allowed_status is null or allowed_status = 'suspended' then
    return new;
  end if;

  user_metadata := coalesce(new.raw_user_meta_data, '{}'::jsonb);

  -- An invited email becomes active on the first approved sign-in.
  perform private.accept_invitation(normalized_email);

  -- Profile + default preferences (idempotent, no roles, no grants).
  perform private.ensure_member_rows(
    new.id,
    normalized_email,
    user_metadata ->> 'full_name',
    user_metadata ->> 'avatar_url'
  );

  return new;
end;
$$;

revoke all on function private.handle_new_auth_user()
  from public, anon, authenticated;

drop trigger if exists trg_ielts_lab_on_auth_user_created on auth.users;
create trigger trg_ielts_lab_on_auth_user_created
  after insert on auth.users
  for each row
  execute function private.handle_new_auth_user();

-- ---------------------------------------------------------------------------
-- 10. RLS helper — is the CALLER an approved, ACTIVE member?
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

revoke all on function private.is_active_approved() from public, anon;
grant execute on function private.is_active_approved() to authenticated;

-- ---------------------------------------------------------------------------
-- 11. App-facing access check — get_my_access()
--
-- Called by the application after sign-in via supabase.rpc('get_my_access').
-- Identity comes ONLY from the JWT. Returns an empty result when the caller
-- is not on the allowlist, so "no row" means "not approved".
--
-- Also self-heals accounts that existed before the migration: an allowlisted
-- ACTIVE account with no profile row gets the same idempotent member rows
-- the constructive trigger would have created (again: no roles, no grants).
-- Covers the owner's own pre-existing account after the first bootstrap.
--
-- VOLATILE because it may write; SECURITY DEFINER because clients have no
-- privileges on public.allowed_users (or on auth.users).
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
  member_meta  jsonb;
  needs_rows   boolean;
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
    perform private.accept_invitation(caller_email);
    allow_row.status := 'active';
  end if;

  if allow_row.status = 'active' and auth.uid() is not null then
    select not exists (
      select 1 from public.profiles pr where pr.id = auth.uid()
    ) into needs_rows;

    if needs_rows then
      select coalesce(u.raw_user_meta_data, '{}'::jsonb)
        into member_meta
      from auth.users u
      where u.id = auth.uid();

      perform private.ensure_member_rows(
        auth.uid(),
        caller_email,
        member_meta ->> 'full_name',
        member_meta ->> 'avatar_url'
      );
    end if;
  end if;

  return query
    select true::boolean, allow_row.role::text, allow_row.status::text;
end;
$$;

revoke all on function public.get_my_access() from public, anon;
grant execute on function public.get_my_access() to authenticated;

-- ---------------------------------------------------------------------------
-- 12. Row Level Security — enable on every table, then least-privilege grants
-- ---------------------------------------------------------------------------

-- 12.1 public.allowed_users — fully sealed for API roles.
--     RLS is enabled and there are intentionally NO policies: combined with
--     the revoked table privileges, no anon or authenticated request can
--     read or modify the allowlist in any way.
alter table public.allowed_users enable row level security;
revoke all on public.allowed_users from public, anon, authenticated;

-- 12.2 public.profiles — own row only, and only while approved + active.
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

-- 12.3 public.user_preferences — own row only, approved + active only.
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
-- 13. Inline documentation for future maintainers
-- ---------------------------------------------------------------------------
comment on schema private is
  'IELTS LAB Stage 2: SECURITY DEFINER helpers + the native Before User Created auth hook. Never expose this schema through the Data API.';

comment on table public.allowed_users is
  'Owner-managed private email allowlist. Roles: owner/admin/student. Statuses: invited/active/suspended. Clients have zero privileges; rows are managed as DATA changes only (supabase/owner-bootstrap.sql); schema changes arrive only via CLI migrations.';

comment on table public.profiles is
  'One row per approved member, created by trg_ielts_lab_on_auth_user_created and by the idempotent self-heal in get_my_access(). No role column: the authoritative role lives in allowed_users.';

comment on table public.user_preferences is
  'Per-user settings (test_type, target_band 0.0-9.0 in 0.5 steps, timezone). Editing UI arrives in Stage 3.';

comment on function private.hook_before_user_created(jsonb) is
  'Body of the native Supabase "Before User Created" auth hook (enabled in the Dashboard). Rejects signups whose normalized email is missing, not allowlisted, or suspended; allows invited/active emails. Fails closed. Returns {} to allow, or {"error": {"message", "http_code"}} to reject.';

comment on function private.handle_new_auth_user() is
  'CONSTRUCTIVE ONLY: creates the profile + default preferences for approved new accounts (idempotent) and completes pending invitations. Never rejects signups (that is the Before User Created hook), never grants privileges, never invents roles.';

comment on function public.get_my_access() is
  'App-facing authorization check. Identity comes from the JWT only. Empty result = not approved. Promotes invited to active and self-heals missing profile rows for active accounts on first authenticated call.';

commit;
