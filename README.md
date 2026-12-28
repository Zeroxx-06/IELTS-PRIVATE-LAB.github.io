# IELTS LAB — PRIVATE EDITION

**Private — invitation only.** This is the owner's personal IELTS practice platform, built exclusively for the owner and personally approved friends. It is not a commercial product, and it is not affiliated with IELTS(tm) or Cambridge Assessment in any way. All practice content is original or properly licensed.

**Current stage: Stage 2 — Database, Google Authentication & Security.** This stage adds the private email allowlist (`allowed_users`), user profiles and preferences tables, the native Supabase "Before User Created" auth hook as the sign-up gate, Row Level Security on every table, real Google-only sign-in with database-backed authorization, protected routes, an honest access-denied state and working sign-out. Practice features arrive in later stages.

## What is this?

IELTS LAB is a private study and mock-examination workspace for IELTS Academic and General Training preparation. Stage 1 shipped the premium dark interface, the full navigation architecture, a reusable component library, and a live Supabase connectivity check. Stage 2 turned the app into a genuinely private platform: Google sign-in is real, and access is decided by the owner-managed database allowlist — enforced in PostgreSQL with Row Level Security, not just in the UI. Wherever a module is not built yet, the app says so honestly and shows the stage that will build it.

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

## Quick start (Stage 2 — first-time setup)

1. Install Node.js 24 LTS and verify with `node -v` (expect v24.x or v26.x).
2. Copy `.env.example` to `.env.local` and fill in your Supabase **Project URL** and **Publishable key** (starts with `sb_publishable_`).
3. Apply the Stage 2 migration with the Supabase CLI (all schema changes are version-controlled migrations — never hand-edited SQL):
   `supabase login` → `supabase link --project-ref <ref>` → `supabase db push --dry-run` → `supabase db push`.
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
| 2 | Database & Security (migrations, RLS, Google-only sign-in) | **Current** |
| 3 | Dashboard & Personal Data (real statistics, settings) | Pending |
| 4 | Examination Engine (timers, autosave, scoring, results) | Pending |
| 5 | Listening | Pending |
| 6 | Reading | Pending |
| 7 | Writing | Pending |
| 8 | Speaking | Pending |
| 9 | Vocabulary & Study Tools (flashcards, bookmarks, planner) | Pending |
| 10 | Administration | Pending |
| 11 | AI Features | Pending |
| 12 | Master-Plan Milestone (defined in the master development plan) | Pending |
| 13 | Deployment (Cloudflare Pages) | Pending |

## Security notes

- The browser uses **only** the current-format publishable key (`sb_publishable_...`) via `VITE_SUPABASE_PUBLISHABLE_KEY`. Private secret keys (`sb_secret_...`) and legacy JWT-style keys (`eyJ...`) are rejected by validation and never belong in frontend code.
- Authorization is enforced **in PostgreSQL**: the `allowed_users` allowlist is completely sealed for clients (no privileges, no RLS policies), every private table is protected by RLS that requires an approved, active member, and the native Supabase "Before User Created" auth hook rejects unapproved and suspended accounts before an account is created. A separate constructive trigger only creates profile/preferences rows and never grants anything.
- Frontend route protection shapes the experience only — it is never the security boundary. Database protection relies on RLS and least-privilege grants.
- `.env.local` (and `.env`) are Git-ignored and must never be committed or pushed. `.env.example` is the committed template and contains placeholders only.
- Run `npm run scan:credentials` before every commit — it fails loudly if a real credential value appears in any file.
- Full security architecture, known limitations and future hardening: **[docs/STAGE-2-SECURITY.md](docs/STAGE-2-SECURITY.md)**.

## Documentation

- [docs/SETUP.md](docs/SETUP.md) — Stage 1 walkthrough (Node, Supabase project, environment)
- [docs/STAGE-2-SUPABASE-SETUP.md](docs/STAGE-2-SUPABASE-SETUP.md) — Stage 2 walkthrough (migration, owner bootstrap, Google provider, testing)
- [docs/STAGE-2-SECURITY.md](docs/STAGE-2-SECURITY.md) — Stage 2 security architecture
- [docs/DATABASE.md](docs/DATABASE.md) — database objects reference
- [supabase/tests/README.md](supabase/tests/README.md) — how to run the pgTAP RLS test suite
- [docs/USER_GUIDE.md](docs/USER_GUIDE.md) — completed from Stage 3 onward
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — completed in Stage 13

## Stage 1 design decision (documented)

Two visual directions existed for Stage 1. This implementation follows the current owner direction: background `#090B10`, sidebar `#0D1017`, panel `#10131B`, panel-secondary `#141823`, border `#242936`, text `#F2F3F6` / `#858B9B`, accent `#C9F36A` (see `src/styles.css`). All tokens are CSS custom properties, so the palette can be adjusted later without refactoring components.
