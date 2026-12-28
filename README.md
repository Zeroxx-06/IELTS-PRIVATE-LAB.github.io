# IELTS LAB — PRIVATE EDITION

**Private — invitation only.** This is the owner's personal IELTS practice platform, built exclusively for the owner and personally approved friends. It is not a commercial product, and it is not affiliated with IELTS(tm) or Cambridge Assessment in any way. All practice content is original or properly licensed.

**Current stage: Stage 1 — Foundation.** This stage delivers the complete visual and technical foundation: design system, layouts, navigation, routing, the Supabase connection layer, environment security and documentation. Sign-in, database tables and real practice features arrive in later stages.

## What is this?

IELTS LAB is a private study and mock-examination workspace for IELTS Academic and General Training preparation. Stage 1 ships the premium dark interface, the full navigation architecture, a reusable component library, and a live Supabase connectivity check — everything later stages build on, and nothing that pretends to exist. Wherever a module is not built yet, the app says so honestly and shows the stage that will build it.

## Tech stack

| Layer | Choice |
| --- | --- |
| UI framework | React 19 + TypeScript (strict) |
| Build tool | Vite |
| Styling | Tailwind CSS 4 with CSS-variable design tokens (dark theme) |
| Routing | React Router 7 (BrowserRouter, lazy routes) |
| Icons | lucide-react (no emojis anywhere) |
| Font | Inter, self-hosted via @fontsource-variable/inter |
| Backend (connection layer only) | @supabase/supabase-js v2 |
| Testing | Vitest + React Testing Library + jsdom |
| Linting | ESLint 10 + typescript-eslint |

## Prerequisites

- **Node.js 24 LTS** (or a newer active LTS such as 26) — Node 20 is no longer supported and must not be used. Download from https://nodejs.org.
- npm 11 or newer (bundled with Node 24).
- A free Supabase project (created during setup — see docs/SETUP.md, Step 3).

## Quick start (5 steps)

1. Install Node.js 24 LTS and verify with `node -v` (expect v24.x or v26.x).
2. Copy `.env.example` to `.env.local` and fill in your Supabase **Project URL** and **Publishable key** (starts with `sb_publishable_`). Full walkthrough: docs/SETUP.md, Steps 3-5.
3. `npm install`
4. `npm run dev`
5. Open http://localhost:5173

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
| 1 | Foundation (design system, layouts, routing, Supabase connection) | **Current** |
| 2 | Database & Security (migrations, RLS, Google-only sign-in, storage) | Pending |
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
- `.env.local` is Git-ignored and must never be committed or pushed. `.env.example` is the committed template and contains placeholders only.
- Run `npm run scan:credentials` before every commit — it fails loudly if a real credential value appears in any file.
- Full security design (Row Level Security, private buckets, protected answer keys) is documented and implemented in Stage 2.

## Documentation

- [docs/SETUP.md](docs/SETUP.md) — full beginner walkthrough for Stage 1 (Windows PowerShell)
- [docs/SECURITY.md](docs/SECURITY.md) — completed in Stage 2; already contains the active "Key handling" rules
- [docs/DATABASE.md](docs/DATABASE.md) — completed in Stage 2
- [docs/USER_GUIDE.md](docs/USER_GUIDE.md) — completed from Stage 3 onward
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — completed in Stage 13

## Stage 1 design decision (documented)

Two visual directions existed for Stage 1. This implementation follows the current owner direction: background `#090B10`, sidebar `#0D1017`, panel `#10131B`, panel-secondary `#141823`, border `#242936`, text `#F2F3F6` / `#858B9B`, accent `#C9F36A` (see `src/styles.css`). All tokens are CSS custom properties, so the palette can be adjusted later without refactoring components.
