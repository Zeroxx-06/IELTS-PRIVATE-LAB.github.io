-- ===========================================================================
-- IELTS LAB — PRIVATE EDITION
-- Stage 2 database tests: public.user_preferences RLS + band validation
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
-- These tests cover: trigger-created defaults, own-row-only CRUD, cross-user
-- denial, IELTS band validation (0.0-9.0 in 0.5 steps), immutable ownership
-- (user_id), suspended-account denial and the invited->active promotion
-- performed by get_my_access().
-- ===========================================================================

begin;

select plan(26);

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
--   studentA    a0000000-0000-0000-0000-000000000002
--   studentB    a0000000-0000-0000-0000-000000000003
--   suspendable a0000000-0000-0000-0000-000000000005
--   invitedF    a0000000-0000-0000-0000-000000000006

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres, bypassing RLS)
-- ---------------------------------------------------------------------------
insert into public.allowed_users (email, role, status) values
  ('rls-owner@rls-test.example',       'owner',   'active'),
  ('rls-student-a@rls-test.example',   'student', 'active'),
  ('rls-student-b@rls-test.example',   'student', 'active'),
  ('rls-suspendable@rls-test.example', 'student', 'active'),
  ('rls-invited@rls-test.example',     'student', 'invited');

insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'rls-owner@rls-test.example', '{}'),
  ('a0000000-0000-0000-0000-000000000002', 'rls-student-a@rls-test.example', '{}'),
  ('a0000000-0000-0000-0000-000000000003', 'rls-student-b@rls-test.example', '{}'),
  ('a0000000-0000-0000-0000-000000000005', 'rls-suspendable@rls-test.example', '{}'),
  ('a0000000-0000-0000-0000-000000000006', 'rls-invited@rls-test.example', '{}');

-- Existing account later suspended by the owner.
update public.allowed_users
   set status = 'suspended'
 where email = 'rls-suspendable@rls-test.example';

-- Simulate an account created BEFORE the trigger was installed with an
-- 'invited' allowlist entry, so get_my_access()'s promotion path can be
-- tested (for new accounts the trigger already promotes at sign-up).
update public.allowed_users
   set status      = 'invited',
       accepted_at = null
 where email = 'rls-invited@rls-test.example';

-- ---------------------------------------------------------------------------
-- 1. Trigger-created defaults
-- ---------------------------------------------------------------------------
select is(
  (select test_type from public.user_preferences where user_id = 'a0000000-0000-0000-0000-000000000002'),
  'academic',
  'default test_type is academic'
);

select is(
  (select target_band::text from public.user_preferences where user_id = 'a0000000-0000-0000-0000-000000000002'),
  '7.5',
  'default target band is 7.5'
);

select is(
  (select timezone from public.user_preferences where user_id = 'a0000000-0000-0000-0000-000000000002'),
  'UTC',
  'default timezone is UTC'
);

-- ---------------------------------------------------------------------------
-- 2. Reads: own row only, approved + active only
-- ---------------------------------------------------------------------------
select is(
  pg_temp.probe_scalar('anon', null, null,
    'select count(*) from public.user_preferences'),
  '!42501',
  'anon cannot read preferences at all (privileges revoked)'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000009',
    'rls-unknown@rls-test.example',
    'select count(*) from public.user_preferences'),
  '0',
  'an unapproved authenticated account sees no preferences'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select count(*) from public.user_preferences'),
  '1',
  'an approved student sees exactly their own preferences'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select count(*) from public.user_preferences where user_id = ''a0000000-0000-0000-0000-000000000003'''),
  '0',
  'a student cannot read another student''s preferences'
);

-- ---------------------------------------------------------------------------
-- 3. Updates: own row only, valid IELTS values only, ownership immutable
-- ---------------------------------------------------------------------------
select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'with u as (update public.user_preferences set test_type = ''general_training'' where user_id = ''a0000000-0000-0000-0000-000000000002'' returning 1) select count(*) from u'),
  '1',
  'a student can update their own test type'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select test_type from public.user_preferences where user_id = ''a0000000-0000-0000-0000-000000000002'''),
  'general_training',
  'the test-type update was actually applied'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'with u as (update public.user_preferences set target_band = 8.5 where user_id = ''a0000000-0000-0000-0000-000000000002'' returning 1) select count(*) from u'),
  '1',
  'a student can set a valid IELTS target band (8.5)'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select target_band::text from public.user_preferences where user_id = ''a0000000-0000-0000-0000-000000000002'''),
  '8.5',
  'the target-band update was actually applied'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'with u as (update public.user_preferences set target_band = 9.5 where user_id = ''a0000000-0000-0000-0000-000000000002'' returning 1) select count(*) from u'),
  '!23514',
  'a band above 9.0 is rejected by the database constraint'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'with u as (update public.user_preferences set target_band = 7.3 where user_id = ''a0000000-0000-0000-0000-000000000002'' returning 1) select count(*) from u'),
  '!23514',
  'a band outside the 0.5-step scale is rejected'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'with u as (update public.user_preferences set test_type = ''ielts'' where user_id = ''a0000000-0000-0000-0000-000000000002'' returning 1) select count(*) from u'),
  '!23514',
  'an unsupported test type is rejected'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'with u as (update public.user_preferences set user_id = ''a0000000-0000-0000-0000-000000000003'' where user_id = ''a0000000-0000-0000-0000-000000000002'' returning 1) select count(*) from u'),
  '!42501',
  'a student cannot move preferences to another user id (column privilege denied)'
);

-- ---------------------------------------------------------------------------
-- 4. Insert + delete: own row only
-- ---------------------------------------------------------------------------
select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'with d as (delete from public.user_preferences where user_id = ''a0000000-0000-0000-0000-000000000002'' returning 1) select count(*) from d'),
  '1',
  'a student can delete their own preferences row'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'insert into public.user_preferences (user_id, test_type, target_band, timezone) values (''a0000000-0000-0000-0000-000000000002'', ''academic'', 7.0, ''UTC'')'),
  '<null>',
  'a student can re-insert their own preferences row'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select count(*) from public.user_preferences where user_id = ''a0000000-0000-0000-0000-000000000002'''),
  '1',
  'the re-inserted preferences row is readable again'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'insert into public.user_preferences (user_id) values (''a0000000-0000-0000-0000-000000000003'')'),
  '!42501',
  'a student cannot insert preferences for another user (RLS with-check denied)'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'with d as (delete from public.user_preferences where user_id = ''a0000000-0000-0000-0000-000000000003'' returning 1) select count(*) from d'),
  '0',
  'a student cannot delete another student''s preferences (row invisible)'
);

-- ---------------------------------------------------------------------------
-- 5. Suspended account: no access at all
-- ---------------------------------------------------------------------------
select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000005',
    'rls-suspendable@rls-test.example',
    'select count(*) from public.user_preferences'),
  '0',
  'a suspended account sees no preferences even though the row exists'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000005',
    'rls-suspendable@rls-test.example',
    'with u as (update public.user_preferences set timezone = ''Asia/Kathmandu'' where user_id = ''a0000000-0000-0000-0000-000000000005'' returning 1) select count(*) from u'),
  '0',
  'a suspended account cannot update its preferences'
);

-- ---------------------------------------------------------------------------
-- 6. get_my_access(): role reporting and invited -> active promotion
-- ---------------------------------------------------------------------------
select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select role from public.get_my_access()'),
  'student',
  'get_my_access reports the protected role'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000006',
    'rls-invited@rls-test.example',
    'select status from public.get_my_access()'),
  'active',
  'an invited account becomes active on its first authenticated access check'
);

select is(
  (select status from public.allowed_users where email = 'rls-invited@rls-test.example'),
  'active',
  'the promotion was written to the allowlist'
);

select is(
  (select (accepted_at is not null)::text from public.allowed_users where email = 'rls-invited@rls-test.example'),
  'true',
  'accepted_at was stamped by the promotion'
);

select * from finish();
rollback;
