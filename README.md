# IELTS LAB — PRIVATE EDITION

**Private — invitation only.** This is the owner's personal IELTS practice platform, built exclusively for the owner and personally approved friends. It is not a commercial product, and it is not affiliated with IELTS(tm) or Cambridge Assessment in any way. All practice content is original or properly licensed.

**Current stage: Stage 5 — IELTS Listening Examination Module.** This stage builds the content infrastructure the examination stages will run on: a normalized question bank (Academic + General Training × Listening/Reading/Writing/Speaking, 21 question types) with owner/admin-only management, a draft → published → archived workflow, immutable publish-time versioning, a protected answer-key table students can never read, database-side search/filtering/pagination and a validated JSON import/export. The private email allowlist (`allowed_users`), the native "Before User Created" auth hook, Row Level Security and Google-only sign-in from Stage 2, and the real dashboard/profile/preferences from Stage 3, are all unchanged.

## What is this?

IELTS LAB is a private study and mock-examination workspace for IELTS Academic and General Training preparation. Stage 1 shipped the premium dark interface, the full navigation architecture, a reusable component library, and a live Supabase connectivity check. Stage 2 turned the app into a genuinely private platform: Google sign-in is real, and access is decided by the owner-managed database allowlist — enforced in PostgreSQL with Row Level Security, not just in the UI. Stage 3 made the signed-in area personal: a real dashboard (name, avatar, test type, target band, timezone — all from the database), a profile page, learning preferences and honest empty states wherever the examination modules have not been built yet. Stage 4 added the owner/admin question bank: creation, editing, publication, archiving and import/export of examination content, with correct answers stored in a separate, student-invisible table. Stage 5 turned the bank into a working Listening module: practice sessions and simulated examinations assembled from bank questions, private-bucket audio, a server-timed attempt lifecycle with autosave, server-side scoring against protected keys, a validation-gated publish flow for tests, and results with configurable (never invented) band conversion.

## Tech stack

| Layer | Choice |
| --- | --- |
| UI framework | React 19 + TypeScript (strict) |
| Build tool | Vite |
| Styling | Tailwind CSS 4 with CSS-variable design tokens (dark theme) |
| Routing | React Router 7 (BrowserRouter, lazy routes) |
| Icons | lucide-react (no emojis anywhere) |
| Font | Inter, self-hosted via @fontsource-variable/inter |
| Backend | @supabase/supabase-js v2 — Auth (Google, PKCE), PostgreSQL with RLS |
| Testing | Vitest + React Testing Library + jsdom |
| Linting | ESLint 10 + typescript-eslint |

## Prerequisites

- **Node.js 24 LTS** (or a newer active LTS such as 26) — Node 20 is no longer supported and must not be used. Download from https://nodejs.org.
- npm 11 or newer (bundled with Node 24).
- A free Supabase project (created during setup — see docs/SETUP.md, Step 3).

## Quick start (Stage 3 — first-time setup)

1. Install Node.js 24 LTS and verify with `node -v` (expect v24.x or v26.x).
2. Copy `.env.example` to `.env.local` and fill in your Supabase **Project URL** and **Publishable key** (starts with `sb_publishable_`).
3. Apply the migrations with the Supabase CLI (all schema changes are version-controlled migrations — never hand-edited SQL):
   `supabase login` → `supabase link --project-ref <ref>` → `supabase db push --dry-run` → `supabase db push` (this applies the Stage 2 security migration AND the Stage 4 question bank migration in order).
4. Enable the native **"Before User Created"** hook in the Supabase Dashboard
   (Authentication → Hooks → Postgres function `private.hook_before_user_created`) —
   this is what rejects unapproved sign-ups before an account is created.
5. Run the owner bootstrap with YOUR Google email:
   `supabase/owner-bootstrap.sql` (replace the placeholder first; a pure data change).
6. Enable the Google provider (Supabase dashboard) and create the Google
   Cloud OAuth client — the exact click-by-click walkthrough, including
   testing an approved and an unapproved account, is in
   **[docs/STAGE-2-SUPABASE-SETUP.md](docs/STAGE-2-SUPABASE-SETUP.md)**.
7. `npm install`, then `npm run dev`, then open http://localhost:5173.
8. Sign in with an approved Google account, open **Preferences** and save
   your test type, target band and timezone — the dashboard adapts to them.

If the environment variables are missing or invalid, the app shows a safe Setup page listing the variable names (never values) instead of crashing — fix `.env.local` and press "Check again".

## npm scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Starts the dev server at http://localhost:5173 |
| `npm run build` | Type-checks (`tsc --noEmit`) then builds the production bundle into `dist/` |
| `npm run preview` | Serves the production build locally |
| `npm run test` | Runs the Vitest suite once |
| `npm run test:watch` | Runs Vitest in watch mode |
| `npm run typecheck` | TypeScript strict check, no emit |
| `npm run lint` | ESLint over the source |
| `npm run scan:credentials` | Scans every file for real credential values (run before every commit) |

## Build-stage roadmap

| Stage | Title | Status |
| --- | --- | --- |
| 1 | Foundation (design system, layouts, routing, Supabase connection) | Shipped |
| 2 | Database & Security (migrations, RLS, Google-only sign-in) | Shipped |
| 3 | Dashboard & Personal Data (real dashboard, profile, preferences) | Shipped |
| 4 | Question Bank & Content Management (question bank, owner/admin CMS, publication workflow, import/export) | Shipped |
| 5 | Listening (practice + simulated examinations, private audio, server scoring, publish gate) | **Current** |
| 6 | Reading | Pending |
| 7 | Writing | Pending |
| 8 | Speaking | Pending |
| 9 | Mock Exams & Study Tools (timers, scoring, flashcards, planner) | Pending |
| 10 | Administration | Pending |
| 11 | AI Features | Pending |
| 12 | Master-Plan Milestone (defined in the master development plan) | Pending |
| 13 | Deployment (Cloudflare Pages) | Pending |

## Security notes

- The browser uses **only** the current-format publishable key (`sb_publishable_...`) via `VITE_SUPABASE_PUBLISHABLE_KEY`. Private secret keys (`sb_secret_...`) and legacy JWT-style keys (`eyJ...`) are rejected by validation and never belong in frontend code.
- Authorization is enforced **in PostgreSQL**: the `allowed_users` allowlist is completely sealed for clients (no privileges, no RLS policies), every private table is protected by RLS that requires an approved, active member, and the native Supabase "Before User Created" auth hook rejects unapproved and suspended accounts before an account is created. A separate constructive trigger only creates profile/preferences rows and never grants anything.
- Frontend route protection shapes the experience only — it is never the security boundary. Database protection relies on RLS and least-privilege grants.
- Stage 3 adds no privileges: profile edits are limited by the database to `full_name`/`avatar_url` on the caller's own row, preferences edits to the three settings columns, and the role always comes from the sealed allowlist via `get_my_access()`. See **[docs/STAGE-3-IMPLEMENTATION.md](docs/STAGE-3-IMPLEMENTATION.md)**, §5.
- Stage 4 protects the answer keys with a separate table (`public.qb_answers`) that has NO student RLS policy: students cannot read correct answers even by calling the REST API directly, cannot read drafts or version history, cannot create/edit/publish anything, and the management area additionally requires an active owner/admin role. See **[docs/STAGE-4-QUESTION-BANK.md](docs/STAGE-4-QUESTION-BANK.md)**, §6-§7.
- `.env.local` (and `.env`) are Git-ignored and must never be committed or pushed. `.env.example` is the committed template and contains placeholders only.
- Run `npm run scan:credentials` before every commit — it fails loudly if a real credential value appears in any file.
- Full security architecture, known limitations and future hardening: **[docs/STAGE-2-SECURITY.md](docs/STAGE-2-SECURITY.md)**.

## Documentation

- [docs/SETUP.md](docs/SETUP.md) — Stage 1 walkthrough (Node, Supabase project, environment)
- [docs/STAGE-2-SUPABASE-SETUP.md](docs/STAGE-2-SUPABASE-SETUP.md) — Stage 2 walkthrough (migration, owner bootstrap, Google provider, testing)
- [docs/STAGE-2-SECURITY.md](docs/STAGE-2-SECURITY.md) — Stage 2 security architecture
- [docs/STAGE-3-IMPLEMENTATION.md](docs/STAGE-3-IMPLEMENTATION.md) — Stage 3 walkthrough (dashboard, profile, preferences, tests, manual steps)
- [docs/STAGE-4-QUESTION-BANK.md](docs/STAGE-4-QUESTION-BANK.md) — Stage 4 walkthrough (schema, editor, publication workflow, versioning, import/export, manual steps)
- [docs/STAGE-5-IMPLEMENTATION.md](docs/STAGE-5-IMPLEMENTATION.md) — Stage 5 walkthrough (exam runner, scoring, audio, test builder)
- [docs/STAGE-5-MANUAL-SETUP.md](docs/STAGE-5-MANUAL-SETUP.md) — Stage 5: every manual step for the owner
- [docs/DATABASE.md](docs/DATABASE.md) — database objects reference
- [supabase/tests/README.md](supabase/tests/README.md) — how to run the pgTAP RLS test suite
- [docs/USER_GUIDE.md](docs/USER_GUIDE.md) — what users can do today
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — completed in Stage 13

## Stage 1 design decision (documented)

Two visual directions existed for Stage 1. This implementation follows the current owner direction: background `#090B10`, sidebar `#0D1017`, panel `#10131B`, panel-secondary `#141823`, border `#242936`, text `#F2F3F6` / `#858B9B`, accent `#C9F36A` (see `src/styles.css`). All tokens are CSS custom properties, so the palette can be adjusted later without refactoring components.
