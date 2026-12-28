# Stage 2 — Database (RLS) test suite

PostgreSQL tests for the Stage 2 security model, written with
[pgTAP](https://pgtap.org). They verify the Row Level Security policies, the
`auth.users` sign-up gate and the `get_my_access()` authorization function
**at the database level** — independent of the React frontend.

## What is tested

| File | Covers |
| --- | --- |
| `allowed_users_rls.test.sql` | Email normalization, the `auth.users` trigger (approved / invited / unapproved / suspended sign-ups, profile + preferences creation), and the total client lockdown of `public.allowed_users` (no read/insert/update/delete for anon or authenticated, i.e. no self-approval and no self-promotion). |
| `profiles_rls.test.sql` | Own-row-only profile reads, no cross-student reads, no client inserts/deletes, `email`/`id` immutability via column privileges, suspended and "existing but unapproved" accounts receiving no data, `get_my_access()` answers. |
| `user_preferences_rls.test.sql` | Trigger-created defaults, own-row-only CRUD, cross-user denial, IELTS band validation (0.0–9.0 in 0.5 steps), immutable `user_id`, suspended-account denial, `invited → active` promotion. |

## How to run

These tests run **inside your Supabase project** (they need the `auth`
schema, the real JWT helpers and your migrated tables). Nothing is installed
on your machine and nothing destructive happens: every test file runs inside
a single transaction that is **rolled back completely**, and all fixtures use
fake `@rls-test.example` addresses.

1. Open the Supabase Dashboard → **SQL Editor** → **New query**.
2. Run this once per project to install pgTAP:
   ```sql
   create extension if not exists pgtap with schema extensions;
   ```
3. Open `allowed_users_rls.test.sql` in your editor, copy the **entire file**,
   paste it into the SQL Editor query, and run it.
   Repeat for `profiles_rls.test.sql` and `user_preferences_rls.test.sql`.
4. Read the result: pgTAP prints a TAP-style summary. You want to see
   `ok` for every numbered line and no `not ok`. A failure message names the
   exact assertion and its description.

## Why the tests look the way they do

- Each file impersonates `anon` / `authenticated` via `SET LOCAL ROLE` plus
  simulated JWT claims (`request.jwt.claims`), which is how Supabase itself
  identifies users for RLS. All pgTAP assertions run as `postgres`, so the
  test harness itself is never affected by the policies it is checking.
- The transaction is rolled back at the end (`rollback;`), so fixtures can
  never leak into real data. **Never remove that final `rollback;`.**
- Only `@rls-test.example` addresses are used. Your real rows (including the
  owner bootstrap row) are never read, modified or deleted by these tests.
- "Destructive tests against production data" are therefore impossible by
  construction: the tests cannot even see your real rows (all statements run
  against fixture rows only, and everything is rolled back).

## Status

These tests are **not executed automatically by the build** (there is no
Supabase database in the development sandbox). They must be run once by the
owner after applying the Stage 2 migration — see
`docs/STAGE-2-SUPABASE-SETUP.md`, Step 7. The frontend Vitest suite
(`npm run test`) runs automatically and covers the application layer.
