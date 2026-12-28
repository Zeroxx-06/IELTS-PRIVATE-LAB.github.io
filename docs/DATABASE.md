# DATABASE — IELTS LAB — PRIVATE EDITION

> **Status: Stage 2 delivered.** The migration below is real and
> version-controlled. Practice-stage tables (questions, attempts, results)
> arrive with Stages 4–9 and will follow the same patterns.

## Where the schema lives

- Migration: `supabase/migrations/20261228120000_private_auth_security.sql`
  (single, ordered, re-runnable; apply via the Supabase SQL Editor — see
  `docs/STAGE-2-SUPABASE-SETUP.md`, Step 2).
- Owner bootstrap: `supabase/owner-bootstrap.sql` (adds the owner's Google
  email to the allowlist — placeholder included, never a real address).
- Database tests: `supabase/tests/` (pgTAP; run in the SQL Editor).

## Tables (Stage 2)

### `public.allowed_users` — the private access list

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | default `gen_random_uuid()` |
| `email` | text NOT NULL | unique index; normalized (lowercase, trimmed) by trigger |
| `role` | text NOT NULL | `owner` \| `admin` \| `student`, default `student` |
| `status` | text NOT NULL | `invited` \| `active` \| `suspended`, default `invited` |
| `invited_at` / `accepted_at` | timestamptz | invitation / first-approval stamps |
| `created_at` / `updated_at` | timestamptz | auto-maintained |

Client access: **none** — RLS enabled with no policies and all privileges
revoked from `anon`/`authenticated`. The owner manages rows via the SQL
Editor only. Invitations from the app arrive in the administration stage.

### `public.profiles` — one row per approved member

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid PK | → `auth.users(id)` ON DELETE CASCADE |
| `email` | text NOT NULL | copied from the authenticated account |
| `full_name` / `avatar_url` | text | from Google profile metadata |
| `created_at` / `updated_at` | timestamptz | auto-maintained |

Created ONLY by the sign-up trigger. Clients get SELECT + UPDATE on
`full_name`/`avatar_url` for their own row (column-level grants; `email`
and `id` are immutable). No role column — the authoritative role lives in
`allowed_users`.

### `public.user_preferences` — per-user settings (UI arrives Stage 3)

| Column | Type | Notes |
| --- | --- | --- |
| `user_id` | uuid PK | → `auth.users(id)` ON DELETE CASCADE; insert-only for clients |
| `test_type` | text NOT NULL | `academic` \| `general_training`, default `academic` |
| `target_band` | numeric(3,1) NOT NULL | 0.0–9.0, 0.5 steps — enforced by CHECK constraints |
| `timezone` | text NOT NULL | default `UTC` |
| `created_at` / `updated_at` | timestamptz | auto-maintained |

Clients get full CRUD on their own row via RLS; `user_id` is never
updatable (column grants), so ownership cannot be moved.

## Functions, triggers and policies

- `private.is_active_approved()` — SECURITY DEFINER helper (pinned empty
  `search_path`, executed only by `authenticated`): true when the JWT's
  email is allowlisted with status `active`. Used by every RLS policy.
- `public.get_my_access()` — app-facing authorization RPC: identity from
  the JWT only; empty result = not approved; promotes `invited → active`
  on the first authenticated call.
- `private.handle_new_auth_user()` + `trg_ielts_lab_on_auth_user_created`
  on `auth.users` — rejects missing/unapproved/suspended emails at account
  creation, creates the profile and default preferences, completes
  invitations.
- `private.normalize_allowed_user_email()` — lowercases/trims allowlist
  emails on write.
- `private.set_updated_at()` — keeps `updated_at` truthful on every update.

RLS policies: `profiles_select_own`, `profiles_update_own`,
`user_preferences_select_own`, `user_preferences_insert_own`,
`user_preferences_update_own`, `user_preferences_delete_own` — every one
requires ownership (`auth.uid()`) AND active approval. Full rationale:
`docs/STAGE-2-SECURITY.md`.

## Indexes

- `allowed_users_email_unique` (unique) — identity lookups + uniqueness.
- `allowed_users_status_idx` — status filtering (administration stage).
- `profiles_email_idx` — email lookups for maintenance queries.
- Primary keys cover the `auth.uid()`-based policy lookups.

## What later stages will add

- Stage 3: settings UI over `user_preferences`; real statistics tables.
- Stages 4–9: practice/question/attempt/result tables — each new table
  ships with RLS, least-privilege grants and pgTAP tests from day one.
- Storage buckets (writing uploads, speaking recordings) with private
  policies arrive with the stages that need them.
