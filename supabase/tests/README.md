# Stage 2 — Database (RLS) test suite

PostgreSQL tests for the Stage 2 security model, written with
[pgTAP](https://pgtap.org). They verify the native "Before User Created"
auth hook, the constructive `auth.users` trigger, the Row Level Security
policies and the `get_my_access()` authorization function **at the database
level** — independent of the React frontend.

## What is tested

| File | Covers |
| --- | --- |
| `allowed_users_rls.test.sql` | Email normalization; every decision of the native **Before User Created hook** (unapproved / suspended / blank / malformed events rejected with 403, invited + active emails allowed, hook not callable by anon or authenticated but callable by `supabase_auth_admin`); the **constructive** `auth.users` trigger (approved + invited accounts get profile + default preferences, invited → active promotion, unapproved and suspended accounts get NO member rows and NO trigger rejection); and the total client lockdown of `public.allowed_users` (no read/insert/update/delete for anon or authenticated, i.e. no self-approval and no self-promotion). |
| `profiles_rls.test.sql` | Own-row-only profile reads, no cross-student reads, no client inserts/deletes, `email`/`id` immutability via column privileges, suspended and "existing but unapproved" accounts receiving no data, `get_my_access()` answers, and the idempotent profile **self-heal** for accounts that were allowlisted only after they existed. |
| `user_preferences_rls.test.sql` | Trigger-created defaults, own-row-only CRUD, cross-user denial, IELTS band validation (0.0–9.0 in 0.5 steps), immutable `user_id`, suspended-account denial, `invited → active` promotion. |

## How to run (preferred: Supabase CLI, fully local)

The tests run against a **local** development database — nothing is executed
on the real Supabase project and no schema change happens there.

Prerequisites: the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started)
and Docker Desktop (or the Docker engine) running.

```bash
supabase start       # boots the local stack (first time downloads images)
supabase db reset    # recreates the local DB and applies supabase/migrations/*
supabase test db     # runs every *.test.sql in supabase/tests/ with pgTAP
```

You want to see `ok` for every numbered plan line and no `not ok`. A failure
message names the exact assertion and its description. Because this runs on
the disposable local database, the migration itself is exercised end to end
(`supabase db reset`) every time.

## Fallback: run against the linked remote project

Useful if you want to verify the **real, linked** project after `supabase db
push`. This does NOT change the schema — pgTAP is an extension install, the
tests create only temporary functions and fixture rows, and every test file
runs inside a single transaction that is **rolled back completely**. All
fixtures use fake `@rls-test.example` addresses.

```bash
# pgtap must exist once in the project (an extension install, not a table):
#   Dashboard -> Database -> Extensions -> pgTAP -> enable
#   or: supabase db execute --file <(echo "create extension if not exists pgtap with schema extensions;")
pg_prove -d "postgresql://postgres:[YOUR-PASSWORD]@db.[YOUR-PROJECT-REF].supabase.co:5432/postgres" \
  supabase/tests/allowed_users_rls.test.sql \
  supabase/tests/profiles_rls.test.sql \
  supabase/tests/user_preferences_rls.test.sql
```

(In the SQL Editor the same files can be pasted and run one at a time — the
editor's `postgres` role is what the impersonation pre-check requires. This
is a read-only test run, never a way to change the schema: schema changes
belong in version-controlled migrations applied with `supabase db push`.)

## Why the tests look the way they do

- Each file impersonates `anon` / `authenticated` / `supabase_auth_admin`
  via `SET LOCAL ROLE` plus simulated JWT claims (`request.jwt.claims`),
  which is how Supabase itself identifies users for RLS. All pgTAP
  assertions run as `postgres`, so the test harness itself is never affected
  by the policies it is checking.
- The transaction is rolled back at the end (`rollback;`), so fixtures can
  never leak into real data. **Never remove that final `rollback;`.**
- Only `@rls-test.example` addresses are used. Your real rows (including the
  owner bootstrap row) are never read, modified or deleted by these tests.
- "Destructive tests against production data" are therefore impossible by
  construction: the tests cannot even see your real rows (all statements run
  against fixture rows only, and everything is rolled back).

## Status

- These pgTAP files have **not** been executed in this development sandbox
  (no Supabase stack here). What WAS executed locally, in a throwaway
  PostgreSQL cluster simulating the Supabase roles, `auth.users` table and
  JWT helpers, is an equivalent 53-assertion smoke suite
  (`scripts/stage2-local-verify.py`) — see the report that shipped with this
  stage. Running `supabase test db` remains a required owner step after
  `supabase db push`.
- The frontend Vitest suite (`npm run test`) runs automatically and covers
  the application layer.
