# SECURITY — IELTS LAB — PRIVATE EDITION

> **Status: Stage 2 delivered.** The full architecture (authentication flow, allowlist, RLS policies, trigger behavior, secret rules, known limitations) now lives in **[docs/STAGE-2-SECURITY.md](docs/STAGE-2-SECURITY.md)**. The rules below remain active and binding.

## Key handling (active since Stage 1, unchanged)

The browser uses only the **publishable key** (`sb_publishable_...`) provided through the `VITE_SUPABASE_PUBLISHABLE_KEY` environment variable. It is designed to be exposed in browser code; real data protection comes from Row Level Security policies, which Stage 2 adds.

The **secret key** (`sb_secret_...`) and any legacy **service-role credential** are private and must never enter frontend code, any `VITE_` variable, `.env.local`, or Git. The application's environment validator rejects both shapes at startup (it reports the variable name only — never a value), and `npm run scan:credentials` fails any commit that contains a real credential value in any file. If a secret key or service-role credential is ever pasted into the app or committed by mistake, treat it as compromised: rotate it immediately in the Supabase dashboard (Project Settings → API Keys) and remove it from the repository history.

Legacy JWT-style anon keys (`eyJ...`) are not used in this project at all — the validator rejects them and asks for the current publishable key instead.

## Stage 2 security model (delivered)

- Authorization is enforced in PostgreSQL: the `allowed_users` allowlist is sealed for clients, all private tables are protected by RLS that requires an approved and active member, and the native Supabase "Before User Created" auth hook rejects unapproved/suspended accounts before they become usable.
- The frontend gate (`ProtectedRoute`) shapes the experience only — it is never the security boundary.
- Storage buckets, audit logging and admin-role powers are NOT part of Stage 2; they arrive with the stages that need them and will follow the same RLS/least-privilege patterns documented in `docs/STAGE-2-SECURITY.md`.
