-- ===========================================================================
-- IELTS LAB — PRIVATE EDITION
-- Stage 2 database tests: public.profiles RLS + access check function
--
-- How to run (preferred — Supabase CLI, fully local, needs Docker):
--   1. supabase start        (local dev stack)
--   2. supabase db reset     (applies supabase/migrations/*)
--   3. supabase test db      (runs every file in supabase/tests/)
--
-- Fallback (read-only against a linked project, no schema changes):
--   run this file with pg_prove, or paste it into the SQL Editor after a
--   one-time `create extension if not exists pgtap with schema extensions;`
--   — see supabase/tests/README.md.
--
-- SAFETY: everything runs inside ONE transaction that is rolled back at the
-- end. Nothing is created, changed or destroyed in your real data. The only
-- rows touched are fixtures with @rls-test.example addresses.
--
-- These tests cover: own-row-only reads, no cross-student reads, no client
-- inserts/deletes, column-level protection of email/id, suspended and
-- "existing but unapproved" accounts receiving NO private data, the
-- app-facing get_my_access() answers, and the idempotent profile
-- self-heal for accounts that were allowlisted only AFTER they existed.
-- ===========================================================================

begin;

select plan(24);

-- pgTAP + impersonation pre-check (same as in allowed_users_rls.test.sql)
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pgtap') then
    raise exception
      'pgTAP is not installed. First run:  create extension if not exists pgtap with schema extensions;  then re-run this test file.';
  end if;
  begin
    execute 'set local role authenticated';
    execute 'reset role';
  exception when others then
    raise exception
      'This test needs to impersonate the anon/authenticated roles. Connect with the postgres role (the default in the Supabase SQL Editor) and re-run.';
  end;
end $$;

create or replace function pg_temp.probe_scalar(
  run_as text,
  sub    uuid,
  email  text,
  stmt   text
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  result_text text;
  err_state   text;
  failed      boolean := false;
begin
  execute format('set local role %I', run_as);
  if sub is not null then
    execute format('set local request.jwt.claim.sub = %L', sub::text);
    execute format('set local request.jwt.claim.email = %L', coalesce(email, ''));
    execute format(
      'set local request.jwt.claims = %L',
      jsonb_build_object('sub', sub::text, 'email', coalesce(email, ''), 'role', run_as)::text
    );
  end if;
  begin
    execute stmt into result_text;
  exception when others then
    failed    := true;
    err_state := SQLSTATE;
  end;
  execute 'reset role';
  execute 'reset request.jwt.claim.sub';
  execute 'reset request.jwt.claim.email';
  execute 'reset request.jwt.claims';
  if failed then
    return '!' || err_state;
  end if;
  if result_text is null then
    return '<null>';
  end if;
  return result_text;
end;
$$;

-- Test identities (used below)
--   owner       a0000000-0000-0000-0000-000000000001
--   studentA    a0000000-0000-0000-0000-000000000002
--   studentB    a0000000-0000-0000-0000-000000000003
--   legacy      a0000000-0000-0000-0000-000000000004  (allowlist row removed
--                after creation -> simulates an account that existed before
--                the trigger was installed and is no longer approved)
--   suspendable a0000000-0000-0000-0000-000000000005  (flipped to suspended
--                after creation -> simulates a later suspension)

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres, bypassing RLS)
-- ---------------------------------------------------------------------------
insert into public.allowed_users (email, role, status) values
  ('rls-owner@rls-test.example',       'owner',   'active'),
  ('rls-student-a@rls-test.example',   'student', 'active'),
  ('rls-student-b@rls-test.example',   'student', 'active'),
  ('rls-legacy@rls-test.example',      'student', 'active'),
  ('rls-suspendable@rls-test.example', 'student', 'active');

insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'rls-owner@rls-test.example',
   '{"full_name":"RLS Owner"}'),
  ('a0000000-0000-0000-0000-000000000002', 'rls-student-a@rls-test.example',
   '{"full_name":"Student A"}'),
  ('a0000000-0000-0000-0000-000000000003', 'rls-student-b@rls-test.example', '{}'),
  ('a0000000-0000-0000-0000-000000000004', 'rls-legacy@rls-test.example', '{}'),
  ('a0000000-0000-0000-0000-000000000005', 'rls-suspendable@rls-test.example', '{}');

-- Legacy account: its allowlist entry is removed after the account exists,
-- exactly like an account created before the trigger was installed.
delete from public.allowed_users where email = 'rls-legacy@rls-test.example';

-- Existing account later suspended by the owner.
update public.allowed_users
   set status = 'suspended'
 where email = 'rls-suspendable@rls-test.example';

-- ---------------------------------------------------------------------------
-- 1. Trigger + fixture sanity
-- ---------------------------------------------------------------------------
select is(
  (select count(*) from public.profiles)::text,
  '5',
  'the trigger created one profile per approved auth account'
);

select is(
  (select full_name from public.profiles where id = 'a0000000-0000-0000-0000-000000000002'),
  'Student A',
  'profile full_name comes from the Google auth metadata'
);

-- ---------------------------------------------------------------------------
-- 2. Reads: own row only, approved + active only
-- ---------------------------------------------------------------------------
select is(
  pg_temp.probe_scalar('anon', null, null,
    'select count(*) from public.profiles'),
  '!42501',
  'anon cannot read profiles at all (privileges revoked)'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000004',
    'rls-legacy@rls-test.example',
    'select count(*) from public.profiles'),
  '0',
  'an existing but unapproved account receives NO private data (RLS, not just the UI)'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select count(*) from public.profiles'),
  '1',
  'an approved student sees exactly their own profile'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select count(*) from public.profiles where id = ''a0000000-0000-0000-0000-000000000003'''),
  '0',
  'a student cannot read another student''s profile'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select email from public.profiles where id = ''a0000000-0000-0000-0000-000000000002'''),
  'rls-student-a@rls-test.example',
  'a student can read their own profile fields'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000005',
    'rls-suspendable@rls-test.example',
    'select count(*) from public.profiles'),
  '0',
  'a suspended account receives NO private data even though the profile row exists'
);

-- ---------------------------------------------------------------------------
-- 3. Writes: no client inserts/deletes, own-row updates for display fields
-- ---------------------------------------------------------------------------
select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'insert into public.profiles (id, email) values (''a0000000-0000-0000-0000-000000000099'', ''forged@rls-test.example'')'),
  '!42501',
  'a client cannot create profiles (profile creation is trigger-only)'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'delete from public.profiles where id = ''a0000000-0000-0000-0000-000000000002'''),
  '!42501',
  'a client cannot delete their profile'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'with u as (update public.profiles set full_name = ''Renamed A'' where id = ''a0000000-0000-0000-0000-000000000002'' returning 1) select count(*) from u'),
  '1',
  'an approved student can update their own display name'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select full_name from public.profiles where id = ''a0000000-0000-0000-0000-000000000002'''),
  'Renamed A',
  'the display-name update was actually applied'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'with u as (update public.profiles set email = ''forged@rls-test.example'' where id = ''a0000000-0000-0000-0000-000000000002'' returning 1) select count(*) from u'),
  '!42501',
  'a student cannot edit their own email (column privilege denied)'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'with u as (update public.profiles set id = ''a0000000-0000-0000-0000-000000000003'' where id = ''a0000000-0000-0000-0000-000000000002'' returning 1) select count(*) from u'),
  '!42501',
  'a student cannot re-point their profile to another user id'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000005',
    'rls-suspendable@rls-test.example',
    'with u as (update public.profiles set full_name = ''Nope'' where id = ''a0000000-0000-0000-0000-000000000005'' returning 1) select count(*) from u'),
  '0',
  'a suspended account cannot update anything (row invisible to the policy)'
);

-- ---------------------------------------------------------------------------
-- 4. get_my_access() — the app-facing authorization check
-- ---------------------------------------------------------------------------
select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select role from public.get_my_access()'),
  'student',
  'get_my_access reports the role from the protected allowlist'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select approved::text from public.get_my_access()'),
  'true',
  'get_my_access marks approved members'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000004',
    'rls-legacy@rls-test.example',
    'select role from public.get_my_access()'),
  '<null>',
  'get_my_access returns NO row for an unapproved email (empty = denied)'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000005',
    'rls-suspendable@rls-test.example',
    'select status from public.get_my_access()'),
  'suspended',
  'get_my_access surfaces the suspended status so the app can deny access'
);

-- ---------------------------------------------------------------------------
-- 5. Profile self-heal for accounts allowlisted only AFTER they existed
--    (e.g. the owner's account created before the migration was applied)
-- ---------------------------------------------------------------------------
-- Account created BEFORE any allowlist entry existed: the constructive
-- trigger correctly created nothing for it.
insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000007', 'rls-selfheal@rls-test.example',
   '{"full_name":"Self Heal"}');

select is(
  (select count(*) from public.profiles where id = 'a0000000-0000-0000-0000-000000000007')::text,
  '0',
  'a pre-existing account that is not yet allowlisted has NO profile row'
);

-- The owner later approves the email as 'invited' (a pure DATA change).
insert into public.allowed_users (email, role, status) values
  ('rls-selfheal@rls-test.example', 'student', 'invited');

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000007',
    'rls-selfheal@rls-test.example',
    'select approved::text || ''/'' || role || ''/'' || status from public.get_my_access()'),
  'true/student/active',
  'get_my_access approves the newly allowlisted pre-existing account and promotes it'
);

select is(
  (select count(*) from public.profiles where id = 'a0000000-0000-0000-0000-000000000007')::text,
  '1',
  'get_my_access self-healed the missing profile row (idempotent, no roles invented)'
);

select is(
  (select full_name from public.profiles where id = 'a0000000-0000-0000-0000-000000000007'),
  'Self Heal',
  'the self-healed profile copied full_name from the auth metadata'
);

select is(
  (select status from public.allowed_users where email = 'rls-selfheal@rls-test.example'),
  'active',
  'the pending invitation was completed by the promotion'
);

select * from finish();
rollback;
