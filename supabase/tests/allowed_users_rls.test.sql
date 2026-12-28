-- ===========================================================================
-- IELTS LAB — PRIVATE EDITION
-- Stage 2 database tests: public.allowed_users (allowlist), the native
-- Before User Created auth hook, and the constructive auth.users trigger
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
-- Architecture under test (corrected design):
--   * The NATIVE Supabase "Before User Created" hook
--     (private.hook_before_user_created) REJECTS signups for emails that are
--     not allowlisted or are suspended. It is NOT a trigger: Supabase Auth
--     calls it before the auth.users row exists.
--   * trg_ielts_lab_on_auth_user_created on auth.users is purely
--     CONSTRUCTIVE: it never rejects, never grants, never invents roles. It
--     creates the profile + default preferences and completes invitations.
--   * The allowlist itself is completely sealed for clients.
-- ===========================================================================

begin;

select plan(31);

-- pgTAP must be installed, and the session must be allowed to impersonate
-- the anon/authenticated roles (the SQL Editor's postgres role can).
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pgtap') then
    raise exception
      'pgTAP is not installed. With the Supabase CLI run: supabase test db. In the SQL Editor run first: create extension if not exists pgtap with schema extensions;';
  end if;
  begin
    execute 'set local role authenticated';
    execute 'reset role';
  exception when others then
    raise exception
      'This test needs to impersonate the anon/authenticated roles. Connect with the postgres role (the default in the Supabase SQL Editor) and re-run.';
  end;
end $$;

-- ---------------------------------------------------------------------------
-- Probe helper: runs a statement AS another role with simulated JWT claims
-- and returns one of:
--   '<null>'        — statement returned no rows (or NULL)
--   '!<SQLSTATE>'   — statement failed (e.g. '!42501' = insufficient privilege)
--   otherwise       — first column of the first row, cast to text
-- Exists only inside this test transaction; ROLLBACK removes it.
-- ---------------------------------------------------------------------------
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
--   owner    a0000000-0000-0000-0000-000000000001
--   studentA a0000000-0000-0000-0000-000000000002
--   studentB a0000000-0000-0000-0000-000000000003
--   invitedE a0000000-0000-0000-0000-000000000006
--   rejected a0000000-0000-0000-0000-000000000009 (never allowlisted)
--   blocked  a0000000-0000-0000-0000-000000000008 (suspended entry)

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres, bypassing RLS)
-- ---------------------------------------------------------------------------
insert into public.allowed_users (email, role, status) values
  ('rls-owner@rls-test.example',         'owner',   'active'),
  ('rls-student-a@rls-test.example',     'student', 'active'),
  ('rls-student-b@rls-test.example',     'student', 'active'),
  ('rls-invited@rls-test.example',       'student', 'invited'),
  ('rls-suspended-new@rls-test.example', 'student', 'suspended');

-- Creating auth.users rows fires trg_ielts_lab_on_auth_user_created: this
-- doubles as a live test of the CONSTRUCTIVE trigger (profile + preferences
-- creation and the invited -> active promotion). Rejection happens in the
-- Before User Created hook, BEFORE any auth.users row exists.
insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'rls-owner@rls-test.example',
   '{"full_name":"RLS Owner","avatar_url":"https://example.com/avatar-owner.png"}'),
  ('a0000000-0000-0000-0000-000000000002', 'rls-student-a@rls-test.example',
   '{"full_name":"Student A"}'),
  ('a0000000-0000-0000-0000-000000000003', 'rls-student-b@rls-test.example', '{}'),
  ('a0000000-0000-0000-0000-000000000006', 'rls-invited@rls-test.example', '{}');

-- ---------------------------------------------------------------------------
-- 1. Email normalization
-- ---------------------------------------------------------------------------
insert into public.allowed_users (email) values ('  Mixed@Case.Example ');

select is(
  (select email from public.allowed_users where email = 'mixed@case.example'),
  'mixed@case.example',
  'emails are normalized to lowercase and trimmed on insert'
);

-- ---------------------------------------------------------------------------
-- 2. The native Before User Created hook — the actual sign-up gate
--
-- The hook receives ONE jsonb argument; the incoming user is at 'user'.
-- Allow = '{}'::jsonb. Reject = {"error": {"message", "http_code"}}.
-- ---------------------------------------------------------------------------
select is(
  (select private.hook_before_user_created(
     $h${"user": {"email": "rls-not-approved@rls-test.example"}}$h$::jsonb
   ) -> 'error' ->> 'message'),
  'Sign-in rejected: this email is not approved for this private platform.',
  'the hook REJECTS an email that is not on the allowlist'
);

select is(
  (select private.hook_before_user_created(
     $h${"user": {"email": "rls-not-approved@rls-test.example"}}$h$::jsonb
   ) -> 'error' ->> 'http_code'),
  '403',
  'the unapproved rejection uses http_code 403'
);

select is(
  (select private.hook_before_user_created(
     $h${"user": {"email": "rls-suspended-new@rls-test.example"}}$h$::jsonb
   ) -> 'error' ->> 'message'),
  'Sign-in rejected: this account has been suspended by the owner.',
  'the hook REJECTS a suspended allowlist entry'
);

select is(
  (select private.hook_before_user_created(
     $h${"user": {"email": "   "}}$h$::jsonb
   ) -> 'error' ->> 'http_code'),
  '403',
  'the hook REJECTS a blank email (fail closed)'
);

select is(
  (select private.hook_before_user_created(
     $h${"no_user_here": true}$h$::jsonb
   ) -> 'error' ->> 'http_code'),
  '403',
  'the hook REJECTS a malformed event (fail closed)'
);

select is(
  (select private.hook_before_user_created(
     $h${"user": {"email": "  RLS-STUDENT-A@RLS-TEST.EXAMPLE  "}}$h$::jsonb
   )::text),
  '{}',
  'the hook ALLOWS an active allowlisted email (case/whitespace normalized)'
);

select ok(
  (select private.hook_before_user_created(
     $h${"user": {"email": "rls-invited@rls-test.example"}}$h$::jsonb
  ) -> 'error') is null,
  'the hook ALLOWS an invited email (first sign-in completes the invitation later)'
);

select is(
  pg_temp.probe_scalar('authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select private.hook_before_user_created($h${"user": {"email": "x@y.example"}}$h$::jsonb)::text'),
  '!42501',
  'the auth hook is NOT callable by authenticated clients (EXECUTE revoked)'
);

select is(
  pg_temp.probe_scalar('anon', null, null,
    'select private.hook_before_user_created($h${"user": {"email": "x@y.example"}}$h$::jsonb)::text'),
  '!42501',
  'the auth hook is NOT callable by anon clients'
);

select is(
  pg_temp.probe_scalar('supabase_auth_admin', null, null,
    'select private.hook_before_user_created($h${"user": {"email": "rls-student-a@rls-test.example"}}$h$::jsonb)::text'),
  '{}',
  'supabase_auth_admin (the auth server role) can execute the hook'
);

-- ---------------------------------------------------------------------------
-- 3. The constructive auth.users trigger: no rejection, only creation
-- ---------------------------------------------------------------------------
select is(
  (select email from public.profiles where id = 'a0000000-0000-0000-0000-000000000001'),
  'rls-owner@rls-test.example',
  'trigger created a profile for the approved account'
);

select is(
  (select full_name from public.profiles where id = 'a0000000-0000-0000-0000-000000000001'),
  'RLS Owner',
  'trigger copied full_name from the auth metadata'
);

select is(
  (select avatar_url from public.profiles where id = 'a0000000-0000-0000-0000-000000000001'),
  'https://example.com/avatar-owner.png',
  'trigger copied avatar_url from the auth metadata'
);

select is(
  (select count(*) from public.user_preferences where user_id = 'a0000000-0000-0000-0000-000000000001')::text,
  '1',
  'trigger created default preferences for the approved account'
);

select is(
  (select status from public.allowed_users where email = 'rls-invited@rls-test.example'),
  'active',
  'an invited email becomes active after the first approved sign-in'
);

select is(
  (select (accepted_at is not null)::text from public.allowed_users where email = 'rls-invited@rls-test.example'),
  'true',
  'accepted_at is stamped when the invitation is completed'
);

-- The trigger itself NEVER rejects: at the raw database level an unapproved
-- email CAN be inserted into auth.users (only possible when the hook is not
-- configured or for owner-created accounts). No rejection trigger exists —
-- and crucially NO member rows are created for such an account.
select lives_ok(
  'insert into auth.users (id, email) values (''a0000000-0000-0000-0000-000000000009'', ''rls-not-approved@rls-test.example'')',
  'an unapproved email is NOT rejected by any trigger (the hook is the gate, before this insert)'
);

select is(
  (select count(*) from public.profiles where email like '%not-approved%')::text,
  '0',
  'no profile exists for the unapproved email'
);

select is(
  (select count(*) from public.user_preferences pu
     join auth.users au on au.id = pu.user_id
    where au.email = 'rls-not-approved@rls-test.example')::text,
  '0',
  'no preferences exist for the unapproved email'
);

select lives_ok(
  'insert into auth.users (id, email) values (''a0000000-0000-0000-0000-000000000008'', ''rls-suspended-new@rls-test.example'')',
  'a suspended email is NOT rejected by any trigger (the hook is the gate)'
);

select is(
  (select count(*) from public.profiles where email like '%suspended-new%')::text,
  '0',
  'no profile exists for the suspended email'
);

select lives_ok(
  'select private.ensure_member_rows(''a0000000-0000-0000-0000-000000000001'', ''rls-owner@rls-test.example'', null, null)',  'member rows can be re-created safely (ON CONFLICT DO NOTHING)'
);

select is(
  (select count(*) from public.profiles where id = 'a0000000-0000-0000-0000-000000000001')::text
  || '/' ||
  (select count(*) from public.user_preferences where user_id = 'a0000000-0000-0000-0000-000000000001')::text,
  '1/1',
  'a repeated ensure_member_rows call duplicates nothing (idempotent member creation)'
);

-- ---------------------------------------------------------------------------
-- 4. The allowlist is completely sealed for clients
-- ---------------------------------------------------------------------------
select is(
  pg_temp.probe_scalar('anon', null, null,
    'select count(*) from public.allowed_users'),
  '!42501',
  'anon cannot read the allowlist (privileges revoked)'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select count(*) from public.allowed_users'),
  '!42501',
  'an authenticated member cannot read the allowlist'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'insert into public.allowed_users (email, role, status) values (''self-approved@rls-test.example'', ''owner'', ''active'')'),
  '!42501',
  'a student cannot approve themselves (no insert privilege)'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'update public.allowed_users set role = ''owner'' where email = ''rls-student-a@rls-test.example'''),
  '!42501',
  'a student cannot promote themselves to owner (no update privilege)'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'delete from public.allowed_users where email = ''rls-student-b@rls-test.example'''),
  '!42501',
  'a student cannot remove another member from the allowlist (no delete privilege)'
);

-- ---------------------------------------------------------------------------
-- 5. private.is_active_approved() honours status and matches emails
--    case-insensitively (identity always comes from the JWT)
-- ---------------------------------------------------------------------------
select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select private.is_active_approved()'),
  'true',
  'an active approved member is recognized'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000009',
    'rls-unknown@rls-test.example',
    'select private.is_active_approved()'),
  'false',
  'an email that is not on the allowlist is not approved'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'RLS-STUDENT-A@RLS-TEST.EXAMPLE',
    'select private.is_active_approved()'),
  'true',
  'allowlist matching is case-insensitive (normalized emails)'
);

select * from finish();
rollback;
