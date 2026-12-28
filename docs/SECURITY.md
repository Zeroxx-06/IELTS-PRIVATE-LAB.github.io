# SECURITY — IELTS LAB — PRIVATE EDITION

> **Status: stub.** This document is completed in **Stage 2 (Database & Security)**, which adds Row Level Security policies, Google-only authentication with the approved-email allowlist, private storage buckets and protected answer keys. Nothing below is placeholder speculation — it describes rules that are already active in Stage 1.

## Key handling (active now, Stage 1)

The browser uses only the **publishable key** (`sb_publishable_...`) provided through the `VITE_SUPABASE_PUBLISHABLE_KEY` environment variable. It is designed to be exposed in browser code; real data protection comes from Row Level Security policies, which Stage 2 adds.

The **secret key** (`sb_secret_...`) and any legacy **service-role credential** are private and must never enter frontend code, any `VITE_` variable, `.env.local`, or Git. The application's environment validator rejects both shapes at startup (it reports the variable name only — never a value), and `npm run scan:credentials` fails any commit that contains a real credential value in any file. If a secret key or service-role credential is ever pasted into the app or committed by mistake, treat it as compromised: rotate it immediately in the Supabase dashboard (Project Settings → API Keys) and remove it from the repository history.

Legacy JWT-style anon keys (`eyJ...`) are not used in this project at all — the validator rejects them and asks for the current publishable key instead.

## What Stage 2 will document

- Row Level Security policies for every table (owner and invited-friends access model).
- Google-only sign-in configuration and the approved-email allowlist (authentication alone never grants access).
- Private storage buckets and upload rules.
- Session handling, redirect rules and audit considerations for admin actions.
