# DATABASE — IELTS LAB — PRIVATE EDITION

> **Status: Stage 4 delivered.** Two version-controlled migrations are
> applied in order: Stage 2 (auth, allowlist, profiles, preferences) and
> Stage 4 (the question bank). Stage 3 added NO schema — the dashboard,
> profile and preferences features run on the Stage 2 objects. Practice
> attempt/result tables arrive with Stages 5-9 and will follow the same
> patterns.

## Where the schema lives

- Migrations (ordered, re-runnable; applied with the Supabase CLI — review
  with `supabase db push --dry-run`, apply with `supabase db push`; see
  `docs/STAGE-2-SUPABASE-SETUP.md`, Step 2 and
  `docs/STAGE-4-QUESTION-BANK.md`, §10. Never applied by pasting into the
  SQL Editor, which would bypass the version-controlled history):
  - `supabase/migrations/20261228120000_private_auth_security.sql` (Stage 2)
  - `supabase/migrations/20261229120000_stage4_question_bank.sql` (Stage 4)
- Owner bootstrap: `supabase/owner-bootstrap.sql` (adds the owner's Google
  email to the allowlist — placeholder included, never a real address; a
  pure DATA change, not a migration).
- Database tests: `supabase/tests/` (pgTAP; run locally with
  `supabase test db`).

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

Created ONLY by the constructive sign-up trigger and the idempotent
self-heal in `get_my_access()`. Clients get SELECT + UPDATE on
`full_name`/`avatar_url` for their own row (column-level grants; `email`
and `id` are immutable). No role column — the authoritative role lives in
`allowed_users`.

### `public.user_preferences` — per-user settings (edited in the app since Stage 3)

| Column | Type | Notes |
| --- | --- | --- |
| `user_id` | uuid PK | → `auth.users(id)` ON DELETE CASCADE; insert-only for clients |
| `test_type` | text NOT NULL | `academic` \| `general_training`, default `academic` |
| `target_band` | numeric(3,1) NOT NULL | 0.0–9.0, 0.5 steps — enforced by CHECK constraints |
| `timezone` | text NOT NULL | default `UTC` |
| `created_at` / `updated_at` | timestamptz | auto-maintained |

Clients get full CRUD on their own row via RLS; `user_id` is never
updatable (column grants), so ownership cannot be moved.

**Stage 3 usage.** The app reads this table through
`src/lib/data/preferences.ts` (identity from the session only, every query
filtered by the caller's own `user_id`) and edits it through
`src/components/preferences/PreferencesForm.tsx`:

- `test_type` — offered as Academic / General Training (exactly the two
  CHECK values).
- `target_band` — offered as 0.0–9.0 in 0.5 steps (all 19 CHECK-valid
  values), displayed as "7.5" / "9.0".
- `timezone` — an IANA name chosen from a grouped select; `UTC` (the
  database default) is always selectable. All personal dates in the app
  are rendered in this timezone. Legacy runtime spellings are
  canonicalised on save (for example `Asia/Katmandu` → `Asia/Kathmandu`).
- A missing row (accounts created before this UI existed) is a normal
  state: the first save INSERTs the row with `user_id` from the session;
  later saves UPDATE only the three permitted columns.

The client mirrors the CHECK constraints in
`src/utils/preferences.ts` and `validatePreferenceValues()`; the database
remains the authoritative enforcement.

## Tables (Stage 4 — the question bank)

Full column-by-column reference: `docs/STAGE-4-QUESTION-BANK.md`, §1.
Summary:

| Table | Purpose | Client access |
| --- | --- | --- |
| `public.qb_passages` | Shared Reading/Listening passage content (labelled paragraphs or plain text). | owner/admin: manage; students: SELECT published only |
| `public.qb_passage_versions` | Immutable publish-time passage snapshots. | owner/admin: SELECT; nobody writes (SECURITY DEFINER trigger only) |
| `public.qb_question_groups` | Instruction groups ("Questions 1-5"); student visibility derived from referenced published questions. | owner/admin: manage; students: SELECT derived |
| `public.qb_questions` | Question records: metadata columns + CHECK-guarded type-specific `content` JSONB + generated `search_text` for database-side search. | owner/admin: INSERT drafts / UPDATE / DELETE drafts only; students: SELECT published only |
| `public.qb_question_versions` | Immutable publish-time question snapshots INCLUDING the answer key. | owner/admin: SELECT; nobody writes |
| `public.qb_answers` | **PROTECTED answer keys + explanations** (one row per question). | owner/admin: full CRUD; students: NO policy — zero rows, always |

Stage 4 constraints worth knowing:

- `qb_questions_module_type_check` — only legal module/type combinations.
- `qb_questions_content_shape_check` (+ the passage/answer equivalents) —
  an invalid structure is rejected by the DATABASE, not just the UI.
- `status` is NOT insertable: every record starts as a draft.
- `test_type`/`module`/`question_type` are NOT updatable: type identity is
  fixed after creation.
- DELETE is allowed for drafts only (`..._delete_draft` policies).
- `private.is_content_manager()` — new SECURITY DEFINER RLS helper: true
  only for ACTIVE owner/admin allowlist entries (JWT email only).
- `public.qb_bank_stats()` — SECURITY DEFINER RPC returning the real
  overview counts; raises an exception for anyone who is not an active
  owner/admin.
- `trg_qb_questions_versioning` / `trg_qb_passages_versioning` — SECURITY
  DEFINER triggers that version publications and keep history immutable;
  the question trigger also REFUSES to publish a listening/reading
  question without its answer key.

## Functions, triggers and policies

- `private.hook_before_user_created(event jsonb)` — the body of Supabase's
  **native "Before User Created" auth hook**: rejects new signups whose
  normalized email is missing, not allowlisted or suspended (returns
  `{"error": {"message", "http_code": 403}}`), allows invited/active emails
  (returns `{}`). Fails closed. Enabled afterwards in the Dashboard
  (Authentication → Hooks — see `docs/STAGE-2-SUPABASE-SETUP.md`, Step 3);
  `EXECUTE` is revoked from all client roles and granted only to
  `supabase_auth_admin`.
- `private.is_active_approved()` — SECURITY DEFINER helper (pinned empty
  `search_path`, executed only by `authenticated`): true when the JWT's
  email is allowlisted with status `active`. Used by every RLS policy.
- `public.get_my_access()` — app-facing authorization RPC: identity from
  the JWT only; empty result = not approved; promotes `invited → active`
  and self-heals a missing profile row on the first authenticated call.
- `private.handle_new_auth_user()` + `trg_ielts_lab_on_auth_user_created`
  on `auth.users` — purely CONSTRUCTIVE (never rejects): creates the
  profile and default preferences for approved accounts, completes
  invitations; does nothing for unapproved/suspended emails. Grants no
  privileges, invents no roles.
- `private.ensure_member_rows(...)` — the shared idempotent member-row
  creation used by the trigger and the self-heal.
- `private.accept_invitation(email)` — invited → active exactly once.
- `private.normalize_allowed_user_email()` — lowercases/trims allowlist
  emails on write.
- `private.set_updated_at()` — keeps `updated_at` truthful on every update.

RLS policies: `profiles_select_own`, `profiles_update_own`,
`user_preferences_select_own`, `user_preferences_insert_own`,
`user_preferences_update_own`, `user_preferences_delete_own` — every one
requires ownership (`auth.uid()`) AND active approval. Full rationale:
`docs/STAGE-2-SECURITY.md`.

## Indexes

- `allowed_users_email_unique` (unique) — identity lookups + uniqueness
  (including the auth hook's per-signup lookup).
- `allowed_users_status_idx` — status filtering (administration stage).
- `profiles_email_idx` — email lookups for maintenance queries.
- Primary keys cover the `auth.uid()`-based policy lookups.

## What later stages will add

- Stages 5-9: the examination experience on top of the Stage 4 bank —
  attempts, timing, scoring and result tables that reference
  `(question_id, version)`; each new table ships with RLS,
  least-privilege grants and pgTAP tests from day one. The dashboard's
  empty states (progress, recent activity) are designed to be filled by
  those tables.
- Storage buckets (listening audio, writing uploads, speaking recordings)
  with private policies arrive with the stages that need them; Stage 4
  content already carries `audio_ref`/`visual_ref` string placeholders.
