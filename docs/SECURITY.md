# SECURITY — IELTS LAB — PRIVATE EDITION

> **Status: Stage 4 delivered.** The full architecture (authentication flow, allowlist, RLS policies, trigger behavior, secret rules, known limitations) lives in **[docs/STAGE-2-SECURITY.md](docs/STAGE-2-SECURITY.md)**. Stage 3's additions are documented in **[docs/STAGE-3-IMPLEMENTATION.md](docs/STAGE-3-IMPLEMENTATION.md)**, §5, and Stage 4's in **[docs/STAGE-4-QUESTION-BANK.md](docs/STAGE-4-QUESTION-BANK.md)**, §6-§7. The rules below remain active and binding.

## Key handling (active since Stage 1, unchanged)

The browser uses only the **publishable key** (`sb_publishable_...`) provided through the `VITE_SUPABASE_PUBLISHABLE_KEY` environment variable. It is designed to be exposed in browser code; real data protection comes from Row Level Security policies, which Stage 2 adds.

The **secret key** (`sb_secret_...`) and any legacy **service-role credential** are private and must never enter frontend code, any `VITE_` variable, `.env.local`, or Git. The application's environment validator rejects both shapes at startup (it reports the variable name only — never a value), and `npm run scan:credentials` fails any commit that contains a real credential value in any file. If a secret key or service-role credential is ever pasted into the app or committed by mistake, treat it as compromised: rotate it immediately in the Supabase dashboard (Project Settings → API Keys) and remove it from the repository history.

Legacy JWT-style anon keys (`eyJ...`) are not used in this project at all — the validator rejects them and asks for the current publishable key instead.

## Stage 2 security model (delivered)

- Authorization is enforced in PostgreSQL: the `allowed_users` allowlist is sealed for clients, all private tables are protected by RLS that requires an approved and active member, and the native Supabase "Before User Created" auth hook rejects unapproved/suspended accounts before they become usable.
- The frontend gate (`ProtectedRoute`) shapes the experience only — it is never the security boundary.
- Storage buckets, audit logging and admin-role powers are NOT part of Stage 2; they arrive with the stages that need them and will follow the same RLS/least-privilege patterns documented in `docs/STAGE-2-SECURITY.md`.

## Stage 3 additions (delivered)

- **No new privileges, tables or policies.** Stage 3 is application code only; the database is exactly as Stage 2 left it.
- **Profile edits** (`src/lib/data/profile.ts`) send only `full_name`/`avatar_url`, filtered by the session user id. The database grants no UPDATE on `id`/`email` and `profiles` has no role column, so neither email nor role can be changed from the app — there is no code path that even attempts it, and tests assert the patch shape.
- **Preferences edits** (`src/lib/data/preferences.ts`) INSERT/UPDATE the caller's own row only; `user_id` comes exclusively from the server session and is never part of an UPDATE, so ownership cannot be moved. Client validation mirrors the database CHECK constraints; the database stays authoritative.
- **Role resolution** still comes exclusively from the Stage 2 `get_my_access()` RPC held in `AuthContext`. Nothing is read from localStorage or client-controlled forms, and students never see owner-only functionality (Stage 10 builds the real admin area; Settings only says it does not exist yet).
- **Error surfaces** (`src/auth/authErrors.ts`, `src/lib/data/errors.ts`) translate PostgREST failures into safe, actionable messages without exposing tokens or configuration values; unknown messages pass through trimmed because PostgREST messages contain no credentials — nothing is silently hidden.
- A student still cannot read another member's profile, change another member's preferences, change their own role, read the allowlist, or bypass protected routes: every one of those is refused by RLS independent of the UI.

## Stage 4 additions (delivered)

- **Correct answers are a separate, sealed-to-students table.** `public.qb_answers` (and the answer-bearing `qb_question_versions` history) have NO student RLS policy at all: a student calling the REST API directly receives zero rows — this is tested by pgTAP, independent of the React interface.
- **Students are read-only consumers of published content.** They can SELECT published questions/passages (and groups derived from published usage); they cannot INSERT, UPDATE or DELETE anything, cannot read drafts or archived content, and cannot call `qb_bank_stats()`.
- **The management gate is database-defined.** The new `private.is_content_manager()` SECURITY DEFINER helper (pinned `search_path`, fully qualified names) resolves the JWT email against the sealed allowlist and is true only for ACTIVE `owner`/`admin` entries. The React `RequireRole` gate shapes the experience only; it is never the boundary.
- **Publication cannot be forged.** `status` is not in the INSERT column grant (records are born drafts), the versioning trigger refuses publishing a listening/reading question without its answer key, publishing/editing writes immutable snapshots through a SECURITY DEFINER trigger, and DELETE is restricted to drafts by policy.
- **Structure is enforced server-side.** CHECK constraints (`qb_questions_content_shape_check`, module/type, passage and answer equivalents) plus the `qb_validate_answer` trigger reject invalid question bodies and mismatched answer keys even if a compromised client tried to write them. No SECURITY DEFINER function trusts client input; every one pins `search_path` and uses fully qualified names.
- **Import/export respects authorization.** Export (including answer keys) is owner/admin-only by RLS and labelled as sensitive in the UI; import creates drafts only, validates every item, and reports duplicates before anything is saved.
- No storage bucket was created in this stage; media are inert string references until the stages that render them introduce a private bucket with RLS-backed policies.
