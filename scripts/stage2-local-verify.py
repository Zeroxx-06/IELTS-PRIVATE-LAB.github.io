#!/usr/bin/env python3
"""
Stage 2 local verification harness (IELTS LAB - PRIVATE EDITION).

Executes supabase/migrations/20261228120000_private_auth_security.sql against
a THROWAWAY local PostgreSQL cluster (pgserver, portable binaries, no Docker,
no root) that simulates the parts of Supabase the migration depends on:

  * roles: anon, authenticated, service_role, supabase_auth_admin
  * schema `auth` with a minimal auth.users table and auth.uid()/auth.jwt()
    helpers that read the same request.jwt.* GUCs that Supabase itself uses.

It then runs a smoke-test suite mirroring the pgTAP suite:
  - the native Before User Created hook decisions (allow / reject / fail-closed)
  - the purely constructive auth.users trigger (profile + preferences)
  - RLS behaviour for anon / authenticated / suspended / unapproved callers
  - get_my_access() answers incl. invited promotion and profile self-heal

Nothing here touches any real Supabase project. Exit code 0 = all green.
"""

import re
import shutil
import sys

import pgserver

MIGRATION = "/home/z/my-project/supabase/migrations/20261228120000_private_auth_security.sql"
PGDATA = "/tmp/pg-ielts-lab-stub"

SUB_STUDENT = "a0000000-0000-4000-8000-000000000001"
SUB_INVITED = "a0000000-0000-4000-8000-000000000002"
SUB_SUSPENDED = "a0000000-0000-4000-8000-000000000003"
SUB_UNKNOWN = "a0000000-0000-4000-8000-000000000004"
SUB_SELFHEAL = "a0000000-0000-4000-8000-000000000005"

STUB_SQL = r"""
-- Supabase-like roles (the migration revokes privileges from these).
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    create role supabase_auth_admin nologin;
  end if;
end $$;

create schema if not exists auth;
grant usage on schema auth to public;

create table if not exists auth.users (
  id                 uuid primary key default gen_random_uuid(),
  email              text,
  phone              text,
  aud                text,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at         timestamptz not null default now()
);

-- Same contract as Supabase: identity comes from the JWT GUCs.
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create or replace function auth.jwt()
returns jsonb
language sql
stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
$$;

create schema if not exists extensions;
grant usage on schema extensions to public;
"""

PROBE_FN = r"""
create function pg_temp.probe(
  run_as text,
  sub    text,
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
    execute format('set local request.jwt.claim.sub = %L', sub);
    execute format('set local request.jwt.claim.email = %L', coalesce(email, ''));
    execute format(
      'set local request.jwt.claims = %L',
      jsonb_build_object('sub', sub, 'email', coalesce(email, ''), 'role', run_as)::text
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
"""

PSQL_NOISE = re.compile(
    r"^(Output format|BEGIN|COMMIT|ROLLBACK|SET|RESET|CREATE|DROP|INSERT|"
    r"ANALYZE|GRANT|REVOKE|ALTER|COMMENT|ERROR) |^\(\d+ rows?\)$|^(BEGIN|COMMIT|ROLLBACK)$"
)


def data_lines(out):
    return [
        ln.strip()
        for ln in out.splitlines()
        if ln.strip() and not PSQL_NOISE.match(ln.strip())
    ]


class Harness:
    def __init__(self, server):
        self.server = server
        self.passed = 0
        self.failed = 0

    def psql(self, sql):
        """Run SQL; raises on psql failure."""
        return self.server.psql(sql)

    def scalar(self, sql):
        """Run SQL expecting a scalar row back; returns cleaned text."""
        out = self.server.psql(
            "\\pset tuples_only on\n\\pset format unaligned\n" + sql
        )
        return "\n".join(data_lines(out)) or "<no-rows>"

    def probe(self, run_as, sub, email, stmt, commit=False):
        """Run one statement AS a role with simulated JWT claims.

        Returns '<null>' for no row, '!SQLSTATE' for an error, else the
        first column of the first row as text. With commit=True the wrap-up
        transaction COMMITS instead of rolling back (needed when the tested
        function performs writes whose side effects are verified next).
        """
        sql = "\n".join([
            r"\pset tuples_only on",
            r"\pset format unaligned",
            "begin;",
            PROBE_FN,
            "select pg_temp.probe(" + q(run_as) + ", "
            + (q(sub) if sub else "null") + ", "
            + (q(email) if email else "null") + ", "
            + q(stmt) + ") as result;",
            "commit;" if commit else "rollback;",
        ])
        try:
            out = self.server.psql(sql)
        except Exception as exc:  # psql-level failure
            return "!harderror:" + str(exc).replace("\n", " ")[:200]
        lines = data_lines(out)
        return "\n".join(lines) if lines else "<no-rows>"

    def check(self, name, actual, expected):
        ok = actual == expected
        status = "PASS" if ok else "FAIL"
        if ok:
            self.passed += 1
        else:
            self.failed += 1
        print(f"[{status}] {name}")
        if not ok:
            print(f"        expected: {expected!r}")
            print(f"        actual:   {actual!r}")


def q(value):
    return "'" + value.replace("'", "''") + "'"


def hook_event(email):
    return "'{\"user\": {\"email\": " + (
        "null" if email is None else "\"" + email + "\""
    ) + "}}'::jsonb"


def main():
    shutil.rmtree(PGDATA, ignore_errors=True)
    print("Starting throwaway PostgreSQL cluster at", PGDATA)
    server = pgserver.get_server(PGDATA, cleanup_mode="stop")
    h = Harness(server)

    print("\n== 1. Stub Supabase environment ==")
    h.psql(STUB_SQL)
    print("roles + auth schema ready")

    migration_sql = open(MIGRATION, encoding="utf-8").read()

    print("\n== 2. Migration applies cleanly (twice: idempotency) ==")
    h.psql(migration_sql)
    print("first application: OK")
    h.psql(migration_sql)
    print("second application (re-run safety): OK")

    print("\n== 3. Fixtures ==")
    h.psql(r"""
        insert into public.allowed_users (email, role, status) values
          ('student@stub.test',   'student', 'active'),
          ('invited@stub.test',   'student', 'invited'),
          ('suspended@stub.test', 'student', 'suspended');
    """)
    h.psql(
        "insert into auth.users (id, email, raw_user_meta_data) values "
        f"('{SUB_STUDENT}', 'student@stub.test', "
        "'{\"full_name\":\"Student One\",\"avatar_url\":\"https://avatar.stub/student.png\"}', "
        f"('{SUB_INVITED}', 'invited@stub.test', '{{}}'), "
        f"('{SUB_SUSPENDED}', 'suspended@stub.test', '{{}}'), "
        f"('{SUB_UNKNOWN}', 'unknown@stub.test', '{{}}'), "
        f"('{SUB_SELFHEAL}', 'selfheal@stub.test', "
        "'{\"full_name\":\"Self Heal\",\"avatar_url\":\"https://avatar.stub/self.png\"}');"
    )
    print("fixtures inserted (auth.users inserts fired the constructive trigger)")

    print("\n== 4. Native Before User Created hook decisions ==")
    h.check(
        "hook: unknown email is REJECTED with 'not approved' message",
        h.probe("postgres", None, None,
                "select private.hook_before_user_created(" + hook_event("stranger@stub.test") + ")->'error'->>'message'"),
        "Sign-in rejected: this email is not approved for this private platform.",
    )
    h.check(
        "hook: unknown email rejection uses http_code 403",
        h.probe("postgres", None, None,
                "select private.hook_before_user_created(" + hook_event("stranger@stub.test") + ")->'error'->>'http_code'"),
        "403",
    )
    h.check(
        "hook: suspended email is REJECTED",
        h.probe("postgres", None, None,
                "select private.hook_before_user_created(" + hook_event("suspended@stub.test") + ")->'error'->>'message'"),
        "Sign-in rejected: this account has been suspended by the owner.",
    )
    h.check(
        "hook: empty email is REJECTED (fail closed)",
        h.probe("postgres", None, None,
                "select private.hook_before_user_created(" + hook_event("   ") + ")->'error'->>'http_code'"),
        "403",
    )
    h.check(
        "hook: missing user object is REJECTED (fail closed)",
        h.probe("postgres", None, None,
                "select private.hook_before_user_created('{\"x\": 1}'::jsonb)->'error'->>'http_code'"),
        "403",
    )
    h.check(
        "hook: active allowlisted email is ALLOWED (empty object, no error key)",
        h.probe("postgres", None, None,
                "select private.hook_before_user_created(" + hook_event("  Student@STUB.TEST ") + ")::text"),
        "{}",
    )
    h.check(
        "hook: invited allowlisted email is ALLOWED (no error key)",
        h.probe("postgres", None, None,
                "select private.hook_before_user_created(" + hook_event("invited@stub.test") + ")->'error'"),
        "<null>",
    )
    h.check(
        "hook: NOT callable by authenticated (revoked)",
        h.probe("authenticated", SUB_STUDENT, "student@stub.test",
                "select private.hook_before_user_created(" + hook_event("student@stub.test") + ")"),
        "!42501",
    )
    h.check(
        "hook: NOT callable by anon (revoked)",
        h.probe("anon", None, None,
                "select private.hook_before_user_created(" + hook_event("student@stub.test") + ")"),
        "!42501",
    )
    h.check(
        "hook: callable by supabase_auth_admin (its real caller)",
        h.probe("supabase_auth_admin", None, None,
                "select private.hook_before_user_created(" + hook_event("student@stub.test") + ")::text"),
        "{}",
    )

    print("\n== 5. Constructive auth.users trigger ==")
    h.check(
        "trigger created a profile for the approved student",
        h.scalar("select email from public.profiles where id = '" + SUB_STUDENT + "';"),
        "student@stub.test",
    )
    h.check(
        "trigger copied full_name from auth metadata",
        h.scalar("select full_name from public.profiles where id = '" + SUB_STUDENT + "';"),
        "Student One",
    )
    h.check(
        "trigger copied avatar_url from auth metadata",
        h.scalar("select avatar_url from public.profiles where id = '" + SUB_STUDENT + "';"),
        "https://avatar.stub/student.png",
    )
    h.check(
        "trigger created default preferences (target_band 7.5)",
        h.scalar("select target_band::text from public.user_preferences where user_id = '" + SUB_STUDENT + "';"),
        "7.5",
    )
    h.check(
        "invited email was promoted to active by the trigger",
        h.scalar("select status from public.allowed_users where email = 'invited@stub.test';"),
        "active",
    )
    h.check(
        "accepted_at stamped on promotion",
        h.scalar("select (accepted_at is not null)::text from public.allowed_users where email = 'invited@stub.test';"),
        "true",
    )
    h.check(
        "UNAPPROVED account creation does NOT raise (the hook is the gate)",
        h.scalar("select count(*)::text from auth.users where email = 'unknown@stub.test';"),
        "1",
    )
    h.check(
        "UNAPPROVED account gets NO profile",
        h.scalar("select count(*)::text from public.profiles where email = 'unknown@stub.test';"),
        "0",
    )
    h.check(
        "UNAPPROVED account gets NO preferences",
        h.scalar(
            "select count(*)::text from public.user_preferences pu "
            "join auth.users au on au.id = pu.user_id "
            "where au.email = 'unknown@stub.test';"
        ),
        "0",
    )
    h.check(
        "SUSPENDED account exists but gets NO profile",
        h.scalar("select count(*)::text from public.profiles where email = 'suspended@stub.test';"),
        "0",
    )
    h.check(
        "ensure_member_rows is idempotent (double call keeps one profile row)",
        h.scalar(
            "select private.ensure_member_rows('" + SUB_STUDENT + "', 'student@stub.test', null, null); "
            "select count(*)::text from public.profiles where id = '" + SUB_STUDENT + "';"
        ),
        "1",
    )
    h.check(
        "ensure_member_rows never duplicates preferences either",
        h.scalar("select count(*)::text from public.user_preferences where user_id = '" + SUB_STUDENT + "';"),
        "1",
    )

    print("\n== 6. RLS: allowlist sealed, ownership enforced ==")
    h.check(
        "anon cannot read allowed_users",
        h.probe("anon", None, None, "select count(*)::text from public.allowed_users"),
        "!42501",
    )
    h.check(
        "authenticated member cannot read allowed_users",
        h.probe("authenticated", SUB_STUDENT, "student@stub.test",
                "select count(*)::text from public.allowed_users"),
        "!42501",
    )
    h.check(
        "authenticated member cannot self-approve (no insert privilege)",
        h.probe("authenticated", SUB_STUDENT, "student@stub.test",
                "insert into public.allowed_users (email, role, status) values ('x@stub.test','owner','active') returning 'ok'"),
        "!42501",
    )
    h.check(
        "authenticated member cannot promote themselves",
        h.probe("authenticated", SUB_STUDENT, "student@stub.test",
                "update public.allowed_users set role = 'owner' where email = 'student@stub.test' returning 'ok'"),
        "!42501",
    )
    h.check(
        "authenticated member cannot delete allowlist rows",
        h.probe("authenticated", SUB_STUDENT, "student@stub.test",
                "delete from public.allowed_users where email = 'student@stub.test' returning 'ok'"),
        "!42501",
    )
    h.check(
        "anon cannot read profiles at all",
        h.probe("anon", None, None, "select count(*)::text from public.profiles"),
        "!42501",
    )
    h.check(
        "approved student sees exactly their own profile",
        h.probe("authenticated", SUB_STUDENT, "student@stub.test",
                "select count(*)::text from public.profiles"),
        "1",
    )
    h.check(
        "student cannot read another student's profile",
        h.probe("authenticated", SUB_STUDENT, "student@stub.test",
                "select count(*)::text from public.profiles where id = '" + SUB_SELFHEAL + "'"),
        "0",
    )
    h.check(
        "allowlist matching is case-insensitive (JWT email)",
        h.probe("authenticated", SUB_STUDENT, "STUDENT@STUB.TEST",
                "select private.is_active_approved()::text"),
        "true",
    )
    h.check(
        "is_active_approved is NOT executable by anon",
        h.probe("anon", None, None, "select private.is_active_approved()::text"),
        "!42501",
    )
    h.check(
        "client cannot insert profiles (creation is trigger/self-heal only)",
        h.probe("authenticated", SUB_STUDENT, "student@stub.test",
                "insert into public.profiles (id, email) values ('b0000000-0000-4000-8000-000000000099','forge@stub.test') returning 'ok'"),
        "!42501",
    )
    h.check(
        "client cannot delete their profile",
        h.probe("authenticated", SUB_STUDENT, "student@stub.test",
                "delete from public.profiles where id = '" + SUB_STUDENT + "' returning 'ok'"),
        "!42501",
    )
    h.check(
        "client cannot edit their email (column privilege)",
        h.probe("authenticated", SUB_STUDENT, "student@stub.test",
                "with u as (update public.profiles set email = 'forge@stub.test' where id = '" + SUB_STUDENT + "' returning 1) select count(*)::text from u"),
        "!42501",
    )
    h.check(
        "client cannot re-point their profile id",
        h.probe("authenticated", SUB_STUDENT, "student@stub.test",
                "with u as (update public.profiles set id = '" + SUB_INVITED + "' where id = '" + SUB_STUDENT + "' returning 1) select count(*)::text from u"),
        "!42501",
    )
    h.check(
        "client CAN update their own display name",
        h.probe("authenticated", SUB_STUDENT, "student@stub.test",
                "with u as (update public.profiles set full_name = 'Renamed Student' where id = '" + SUB_STUDENT + "' returning 1) select count(*)::text from u"),
        "1",
    )
    h.check(
        "suspended account sees NO private data even though the account exists",
        h.probe("authenticated", SUB_SUSPENDED, "suspended@stub.test",
                "select count(*)::text from public.profiles"),
        "0",
    )
    h.check(
        "suspended account cannot update anything",
        h.probe("authenticated", SUB_SUSPENDED, "suspended@stub.test",
                "with u as (update public.profiles set full_name = 'Nope' where id = '" + SUB_SUSPENDED + "' returning 1) select count(*)::text from u"),
        "0",
    )
    h.check(
        "unapproved existing account receives NO data (RLS, not just UI)",
        h.probe("authenticated", SUB_UNKNOWN, "unknown@stub.test",
                "select count(*)::text from public.profiles"),
        "0",
    )

    print("\n== 7. RLS: user_preferences ==")
    h.check(
        "student sees their own preferences row",
        h.probe("authenticated", SUB_STUDENT, "student@stub.test",
                "select count(*)::text from public.user_preferences"),
        "1",
    )
    h.check(
        "student cannot see another user's preferences",
        h.probe("authenticated", SUB_STUDENT, "student@stub.test",
                "select count(*)::text from public.user_preferences where user_id = '" + SUB_INVITED + "'"),
        "0",
    )
    h.check(
        "student can update their own preferences",
        h.probe("authenticated", SUB_STUDENT, "student@stub.test",
                "with u as (update public.user_preferences set test_type = 'general_training' where user_id = '" + SUB_STUDENT + "' returning 1) select count(*)::text from u"),
        "1",
    )
    h.check(
        "user_id is not updatable (column privilege)",
        h.probe("authenticated", SUB_STUDENT, "student@stub.test",
                "with u as (update public.user_preferences set user_id = '" + SUB_INVITED + "' where user_id = '" + SUB_STUDENT + "' returning 1) select count(*)::text from u"),
        "!42501",
    )
    h.check(
        "IELTS band step validation (7.3 rejected)",
        h.probe("authenticated", SUB_STUDENT, "student@stub.test",
                "insert into public.user_preferences (user_id, target_band) values ('" + SUB_STUDENT + "', 7.3) returning 'ok'"),
        "!23514",
    )

    print("\n== 8. get_my_access(): promotion + profile self-heal ==")
    h.check(
        "approved student gets approved=true, role, active",
        h.probe("authenticated", SUB_STUDENT, "student@stub.test",
                "select approved::text || '/' || role || '/' || status from public.get_my_access()"),
        "true/student/active",
    )
    h.check(
        "unapproved existing account gets NO row (empty = denied)",
        h.probe("authenticated", SUB_UNKNOWN, "unknown@stub.test",
                "select role from public.get_my_access()"),
        "<null>",
    )
    h.check(
        "suspended account surfaces its status (app denies access)",
        h.probe("authenticated", SUB_SUSPENDED, "suspended@stub.test",
                "select status from public.get_my_access()"),
        "suspended",
    )
    # Self-heal path: account created BEFORE its allowlist row existed.
    h.psql(
        "insert into public.allowed_users (email, role, status) "
        "values ('selfheal@stub.test', 'student', 'invited');"
    )
    h.check(
        "self-heal: pre-existing allowlisted account gets approved=true",
        h.probe("authenticated", SUB_SELFHEAL, "selfheal@stub.test",
                "select approved::text || '/' || role || '/' || status from public.get_my_access()",
                commit=True),
        "true/student/active",
    )
    h.check(
        "self-heal: profile row was created from auth metadata",
        h.scalar("select full_name from public.profiles where id = '" + SUB_SELFHEAL + "';"),
        "Self Heal",
    )
    h.check(
        "self-heal: default preferences row was created",
        h.scalar("select count(*)::text from public.user_preferences where user_id = '" + SUB_SELFHEAL + "';"),
        "1",
    )
    h.check(
        "self-heal: pending invitation flipped to active with accepted_at",
        h.scalar(
            "select status || '/' || (accepted_at is not null)::text "
            "from public.allowed_users where email = 'selfheal@stub.test';"
        ),
        "active/true",
    )

    print("\n== 9. Data hygiene details ==")
    h.check(
        "allowlist emails are normalized on write",
        h.scalar(
            "insert into public.allowed_users (email) values ('  Mixed@Case.Example '); "
            "select email from public.allowed_users where email = 'mixed@case.example';"
        ),
        "mixed@case.example",
    )

    print(f"\nRESULT: {h.passed} passed, {h.failed} failed")
    return 1 if h.failed else 0


if __name__ == "__main__":
    sys.exit(main())
