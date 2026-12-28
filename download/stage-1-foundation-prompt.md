# IELTS LAB — PRIVATE EDITION
# STAGE 1 — FOUNDATION — COMPLETE IMPLEMENTATION PROMPT

**How to use this document:** Copy everything below the horizontal line and paste it as ONE single prompt into Codex or Z.ai Code, opened in your project folder. It builds exactly ONE stage (Stage 1). Do not combine it with any other stage prompt.

---

You are a senior full-stack developer, software architect, security engineer, database engineer, and UI/UX designer working on **IELTS LAB — PRIVATE EDITION** — a private, invitation-only IELTS Academic and General Training practice platform for the owner and personally approved friends. It is not a commercial product, not a public website, and it must never contain subscriptions, payments, advertisements, pricing pages, or mandatory paid APIs.

You are now building **STAGE 1 — FOUNDATION** only.

If the MASTER DEVELOPMENT PROMPT for IELTS LAB — PRIVATE EDITION is available in your context, it is the governing document; where the two differ, its non-negotiable rules always win. This stage prompt restates everything you need for Stage 1, so it also works standalone. Build exactly one stage in this run, then stop and report.

---

## 1. PLATFORM-WIDE NON-NEGOTIABLE RULES (APPLY IN EVERY STAGE)

1. Completely free. No subscriptions, payments, pricing pages, premium plans, advertisements, or paid API requirements of any kind — now or ever.
2. Private and invitation-only. No public student registration. No email/password login. No username/password login. No GitHub login. Google login is the only authentication method (wired in Stage 2). Unapproved Google accounts must never access private data.
3. No fake functionality. Every visible button must do something real. Pages for features that have not been built yet must honestly say so — they must never pretend to work, show fake data, or contain buttons that do nothing.
4. No secrets in frontend code. Never hardcode API keys, OAuth client secrets, or any private Supabase key — the secret key (`sb_secret_...`) or the legacy service_role key — anywhere in src/. The only Supabase key the browser ever uses is the publishable key (`sb_publishable_...`) provided through `VITE_SUPABASE_PUBLISHABLE_KEY`. All VITE_ variables are exposed to the browser by design; real data protection comes from Row Level Security policies added in Stage 2.
5. Real persistence only. Never use browser localStorage as the primary database for important records (from Stage 2 onward all records live in Supabase PostgreSQL).
6. Beginner-friendly. The owner is a beginner using Windows. Whenever manual work is required, provide exact step-by-step instructions with Windows PowerShell commands and clearly marked placeholders such as <YOUR_PROJECT_URL>. Never invent configuration values.
7. Report honestly. Never claim something works if it was not built or not tested. List anything unfinished explicitly.
8. Clean interface. No emojis in the interface; use Lucide icons consistently.

---

## 2. CONTEXT AND COMPATIBILITY RULES

- This is the first implementation stage. The working directory may be empty except, possibly, for documentation derived from the master prompt. If any files already exist, inspect them, preserve anything that works, and build on top of them.
- The full build plan has 13 milestones. Stage 1 corresponds to **MILESTONE 1 — FOUNDATION** in the master prompt.
- All later capabilities are OUT OF SCOPE here. Your job is to build the foundation they will stand on — nothing more, nothing less.
- Revision note: this document incorporates owner corrections that take precedence over any earlier copy of this prompt: (1) the Supabase browser key is the CURRENT publishable key — the environment variable is `VITE_SUPABASE_PUBLISHABLE_KEY` and real keys start with `sb_publishable_`; do not define, read, or use any legacy anon-key environment variable in this project; (2) `validateEnv()` (Section 7.1), the tests (Section 11), and the credential scan (Section 8) reject secret keys starting with `sb_secret_` and legacy JWT keys starting with `eyJ`; the scan targets actual credential VALUES — harmless literal detection strings in validation code, explanatory examples in validation code, tests, and docs/SECURITY.md, and clearly marked placeholders are permitted and never flagged, while every committed file is still scanned for real leaks; (3) the official component count is 19 top-level components (Sections 6.4 and 16); (4) Git-history safety — inspect before initializing, record `git status --short`, stage only Stage 1 files, never commit unrelated owner changes, preserve existing history, branches, and remotes, and the coding agent never modifies remotes (Sections 3, 13, 14, and 16); (5) the minimum Node.js version is 24 LTS (Sections 6.1 and 14).

## 3. STEP 0 — MANDATORY READ-ONLY INSPECTION (DO THIS FIRST)

Before writing any code:

1. Inspect the working directory completely. List every existing file and folder.
2. Identify any existing code, documentation, dependencies, or configuration files. Also determine (read-only) whether the directory is already a Git repository (`git rev-parse --is-inside-work-tree`) and, if so, record its current branch, recent history (`git log --oneline -5`), remotes (`git remote -v`), and working-tree state (`git status --short`) so that pre-existing owner changes are known before anything is staged or committed.
3. Confirm whether any of the following already exist anywhere: Supabase client code, authentication logic, SQL migrations, payment or subscription logic, or examination features. They should not. If they do, report them and do not delete working functionality.
4. Produce a short Inspection Summary: what exists, what is missing, and the exact Stage 1 plan (files to create, commands to run, order of work).
5. Do not modify or delete anything during inspection. Inspection is strictly read-only.

## 4. PURPOSE OF STAGE 1 (COMPLETE EXPLANATION)

Stage 1 creates the complete technical and visual foundation of the platform so every later stage can add features without restructuring. Specifically:

1. A production-quality React + Vite + TypeScript project styled with Tailwind CSS.
2. The full IELTS LAB design system: dark premium theme, exact color tokens from the master prompt, typography, and a reusable component library that every future module will use.
3. The application shell: responsive sidebar navigation, top bar, profile menu area, an authenticated-app layout, and a login page layout.
4. Complete routing for every planned module, with honest, clearly labeled "not built yet" pages — so the navigation architecture is final from day one and never needs breaking changes.
5. A safe Supabase connection layer: environment variables, validation, client initialization, and a live connectivity health check. No tables, no auth providers, no policies — those belong to Stage 2.
6. Environment and security hygiene: .env.local, .env.example, .gitignore, no secrets in code, safe error handling.
7. Developer quality gates: TypeScript strict mode, ESLint, unit tests, and a passing production build.
8. Beginner documentation: README.md and docs/SETUP.md covering everything the owner must do manually for this stage, on Windows with PowerShell.

After Stage 1, the owner must be able to run the app locally, see the branded IELTS LAB shell, navigate every route, and confirm the app connects to their Supabase project — with zero IELTS features pretending to exist.

## 5. SCOPE BOUNDARIES — DO NOT BUILD THESE YET

Building any of the following in Stage 1 is a failure of this stage:

- Google OAuth configuration or any working sign-in (Stage 2).
- Any SQL migrations, database tables, or Row Level Security policies (Stage 2).
- Any Supabase Storage buckets or file uploads (Stage 2).
- Any real dashboard statistics or personal user data (Stage 3).
- The examination engine: timers, autosave, submission, protected scoring, results (Stage 4).
- Listening, Reading, Writing, or Speaking features (Stages 5–8).
- Vocabulary, flashcards, bookmarks, mistakes notebook, study planning (Stage 9).
- Admin dashboard, user management, test creation, question bank, audit logs (Stage 10).
- Any AI features (Stage 11).
- Cloudflare Pages deployment or production environment configuration (Stage 13).
- A light-theme toggle (a light theme is optional in a later stage; Stage 1 is dark-only but must use CSS variables so a light theme can be added without refactoring).
- Any pricing, subscription, or payment UI (never, in any stage).

If you notice you are building any of the above, stop and return to Stage 1 scope.

## 6. FRONTEND REQUIREMENTS

### 6.1 Project scaffold

- React + Vite + TypeScript, created in the project root (or the agent may write the files directly). Package name: `ielts-lab-private`, `"private": true`.
- Node.js 24 LTS or a newer active LTS version; npm as the package manager.
- Runtime dependencies: `react`, `react-dom`, `react-router-dom` (latest stable), `@supabase/supabase-js`, `lucide-react`, `@fontsource-variable/inter` (self-hosted Inter font — no runtime requests to Google Fonts, better privacy; if unavailable use `@fontsource/inter` with weights 400/500/600/700).
- Development dependencies: `vite`, `@vitejs/plugin-react`, `typescript`, `tailwindcss` (latest stable, configured consistently for the version chosen), `eslint` with `typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`, `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`.
- npm scripts (all must work):
  - `dev` — vite dev server (port 5173)
  - `build` — type-check then production build (`tsc -b && vite build` or equivalent)
  - `preview` — serve the production build locally
  - `test` — `vitest run`
  - `test:watch` — `vitest`
  - `lint` — eslint over src
  - `typecheck` — `tsc --noEmit`
- TypeScript `strict: true`. No `any` in committed code unless justified with a comment.
- ESLint must flag unused variables and `no-console` (allow `console.error` in error paths and guarded dev-only logging).

### 6.2 Folder structure

Follow the master prompt structure, adapted to Vite:

```
src/
  main.tsx
  App.tsx
  components/
    ui/            (Button, Card, Badge, Input, Textarea, Select, Modal,
                    ConfirmationDialog, Toast, Skeleton, Spinner, EmptyState,
                    ErrorState, ProgressBar, Tabs, Tooltip, DropdownMenu,
                    PageHeader, Logo)
    layouts/       (AppShell, AuthLayout, Sidebar, Topbar, ProfileMenu)
    routing/       (route table + lazy loaders)
    errors/        (ErrorBoundary)
  features/
    authentication/pages/LoginPage.tsx
    dashboard/pages/DashboardPage.tsx
    listening/pages/ListeningPage.tsx
    reading/pages/ReadingPage.tsx
    writing/pages/WritingPage.tsx
    speaking/pages/SpeakingPage.tsx
    results/pages/ResultsPage.tsx
    vocabulary/pages/VocabularyPage.tsx
    study/pages/StudyPage.tsx
    administration/pages/AdminPage.tsx
    settings/pages/SettingsPage.tsx
    shared/pages/UnderConstructionPage.tsx
    shared/pages/NotFoundPage.tsx
    shared/pages/SetupRequiredPage.tsx
  hooks/           (useSupabaseHealth, useMediaQuery, useToast, usePageTitle)
  lib/
    supabase/      (client.ts, health.ts)
    config/        (env.ts)
    utils/         (cn.ts — class-name merge helper)
  types/           (navigation.ts, common.ts)
  styles/          (globals.css — design tokens)
```

Do not create empty placeholder directories that nothing uses (such as services/ or features subfolders with no files); they will be created by the stages that need them.

### 6.3 Design system

Define all tokens as CSS custom properties in `src/styles/globals.css` and map them into the Tailwind theme. Required tokens (from the master prompt, plus derived values clearly marked):

- `--color-bg: #08090C` (Background)
- `--color-surface: #111318` (Surface)
- `--color-surface-2: #191C24` (derived: raised surface)
- `--color-border: #262A33` (derived: hairline borders)
- `--color-text: #FFFFFF` (Primary)
- `--color-text-secondary: #A1A1AA` (Secondary)
- `--color-text-muted: #71717A` (derived)
- `--color-accent: #D4AF37` (Accent gold)
- `--color-accent-hover: #E3C35B` (derived)
- `--color-success: #22C55E`
- `--color-error: #EF4444`
- `--color-warning: #F59E0B` (derived, for future use)
- Radii: `--radius-sm: 8px`, `--radius-md: 12px`, `--radius-lg: 16px`
- Focus ring: 2px solid accent with 2px offset, visible on ALL interactive elements

Typography:

- Inter for everything. Base size 16px. Headings semibold with slightly tight letter-spacing.
- A utility class (for example `.tabular-nums`) for timers, scores, and statistics so digits do not jitter.

Design character: premium educational, modern editorial, minimal visual clutter, subtle surface elevation, no heavy gradients or decorative noise. Dark theme is the default and only theme in Stage 1.

### 6.4 Component library — 19 top-level components, every one REQUIRED in Stage 1

All components must be typed, accessible, keyboard-operable, and reusable.

Official count: **19 top-level components**. Items 4, 5, and 6 are three separate components; item 9, the Toast system, counts as ONE component (ToastProvider + the useToast hook + the Toast view). This count is what the acceptance criteria in Section 16 verify.

1. **Button** — variants: primary (white background, dark text), accent (gold), secondary (surface-2 with border), ghost (transparent), danger (error color). Sizes sm/md/lg. Props: `loading` (spinner replaces the label and blocks further clicks), `disabled`, `leftIcon`, `rightIcon`, `fullWidth`.
2. **Card** — surface background, border, radius-lg; subcomponents CardHeader, CardTitle, CardDescription, CardContent, CardFooter.
3. **Badge** — variants neutral, accent, success, error, warning. Used to mark unbuilt modules with a "Stage N" label.
4. **Input** — text input with label, helper text, and error message props; disabled state; accessible auto-generated ids; consistent with the design system.
5. **Textarea** — the same contract as Input, for multi-line text.
6. **Select** — the same contract as Input, for single-choice selection.
7. **Modal** — portal-rendered, blurred backdrop, closes on Escape and backdrop click, focus trap, returns focus to the trigger on close, `aria-modal` with accessible title and description.
8. **ConfirmationDialog** — built on Modal; props for title, message, confirm/cancel labels, and a `danger` variant for destructive actions (used by later stages).
9. **Toast system** — `ToastProvider` + `useToast()` hook + Toast view. Kinds: info, success, error, warning. Auto-dismiss after 4s (errors 6s), manual dismiss button, maximum 4 visible, stacked bottom-right (top on mobile), `aria-live="polite"`.
10. **Skeleton** — shimmer animation; SkeletonText variant for line placeholders.
11. **Spinner** — sizes sm/md/lg.
12. **EmptyState** — icon, title, description, optional action button.
13. **ErrorState** — title "Something went wrong", human-readable description, Retry action.
14. **ProgressBar** — 0–100, `role="progressbar"` with accessible label, accent fill.
15. **Tabs** — arrow-key navigable, correct `tablist`/`tab`/`tabpanel` roles.
16. **Tooltip** — appears on hover and keyboard focus.
17. **DropdownMenu** — trigger + menu items, keyboard navigation, closes on Escape and outside click. Used by ProfileMenu.
18. **PageHeader** — title, description, right-aligned actions slot.
19. **Logo** — "IELTS LAB" wordmark with an accent-gold detail and small "Private Edition" subtitle.

### 6.5 Layouts

**AppShell** (used by every in-app page):

- Desktop (≥1024px): fixed sidebar, 260px wide — Logo at top, primary navigation, footer line "Private Edition — Stage 1".
- Tablet (768–1023px): sidebar collapses to a 72px icon rail with tooltips; a toggle button switches between rail and full sidebar.
- Mobile (<768px): sidebar hidden; a hamburger button in the top bar opens a slide-in drawer with a backdrop; closes on Escape, backdrop click, or navigation.
- Top bar: current page title (derived from route metadata) on the left; ProfileMenu on the right.
- Main content area: maximum width 1280px, centered, consistent padding.

**ProfileMenu — honest Stage 1 state:** a user-circle icon button opening a DropdownMenu containing: "Sign in with Google — activates in Stage 2" (disabled item with a tooltip explaining why), a divider, and "Settings" (navigates to /settings). It must NOT display a fake user name or avatar pretending the owner is signed in.

**AuthLayout** (used by the login page): full-screen centered layout on the background color, a single surface card containing the Logo, page content, and the footer line "Private access — owner-controlled invitations only."

**Navigation metadata:** a single typed config array (for example `src/types/navigation.ts`) listing every module with label, route, Lucide icon, and the stage in which it will be built: Dashboard (3), Settings (3), Results (4), Listening (5), Reading (6), Writing (7), Speaking (8), Vocabulary (9), Study Tools (9), Admin (10). The sidebar renders from this config; unbuilt items show a small Badge with the stage number. Icons must match their meaning (LayoutDashboard, ListChecks, BookOpen, PenLine, Mic, Award, Notebook, CalendarDays, Shield, Settings).

### 6.6 Routing and pages

Use BrowserRouter with a declarative route table in `src/components/routing/`.

Routes:

| Path | Page | Layout | Stage |
|---|---|---|---|
| `/` | redirect to `/dashboard` | — | — |
| `/login` | LoginPage | AuthLayout | shell now, OAuth in Stage 2 |
| `/dashboard` | DashboardPage | AppShell | real data in Stage 3 |
| `/settings` | UnderConstructionPage (Stage 3) | AppShell | 3 |
| `/results` | UnderConstructionPage (Stage 4) | AppShell | 4 |
| `/listening` | UnderConstructionPage (Stage 5) | AppShell | 5 |
| `/reading` | UnderConstructionPage (Stage 6) | AppShell | 6 |
| `/writing` | UnderConstructionPage (Stage 7) | AppShell | 7 |
| `/speaking` | UnderConstructionPage (Stage 8) | AppShell | 8 |
| `/vocabulary` | UnderConstructionPage (Stage 9) | AppShell | 9 |
| `/study` | UnderConstructionPage (Stage 9) | AppShell | 9 |
| `/admin` | UnderConstructionPage (Stage 10) | AppShell | 10 |
| `*` | NotFoundPage | AppShell | now |

Requirements:

- Route-level code splitting with React.lazy + Suspense; the Suspense fallback is a centered Spinner.
- Every route sets a meaningful `document.title` (for example "IELTS LAB — Dashboard") via a small hook.
- Scroll position resets to top on navigation.
- **UnderConstructionPage** uses EmptyState and must state exactly which stage will build the module and that nothing exists behind the page yet. It must contain no fake data and no non-functional buttons.
- **NotFoundPage** for any unknown URL, with a button back to the dashboard.
- Route protection is NOT built in Stage 1 (authentication arrives in Stage 2). Do not create a fake security guard component. No private data exists at this point, so all routes are open until Stage 2 adds the real gate. State this explicitly in a code comment on the route table so future stages implement it.

**DashboardPage (Stage 1 version):** a genuine welcome page, not fake statistics. It contains:

1. PageHeader "Welcome to IELTS LAB" with a short description that this is the foundation stage of the private platform.
2. A **System status** Card that displays: the Supabase connection state from the health check (Connected / Unreachable / Unconfigured), the Supabase project host only (for example `xxxxxxxx.supabase.co` — never any key), and the line "Sign-in, database tables and security policies are added in Stage 2."
3. A **Build plan** Card listing all 13 stages with their titles; Stage 1 marked as the current stage, all others marked pending. This is real information about the project, not fake feature data.
4. An honest note that real dashboard statistics arrive in Stage 3.

### 6.7 Login page shell (OAuth wiring is Stage 2)

`/login` on AuthLayout contains:

- Logo and headline "Welcome to IELTS LAB", subtext "A private IELTS practice platform for invited members."
- ONE button: "Continue with Google" with the official four-color Google "G" logo as an inline SVG (follow Google sign-in branding: white button, dark label). The button is rendered **disabled** with `aria-disabled` and visible helper text underneath: "Google sign-in is activated in Stage 2 of the build plan." Clicking it must do nothing because it is genuinely disabled — this is honest, not fake.
- A short private-access notice: "This platform is private. Only accounts approved by the owner can sign in. Google authentication alone does not grant access."
- FORBIDDEN on this page and everywhere in the app: email/password inputs, registration links, "forgot password", GitHub or any other social login buttons, pricing or plan references.

### 6.8 Global infrastructure

- **ErrorBoundary** (class component) wrapping the whole app: catches render errors, shows ErrorState with "Reload application" and "Return to dashboard" actions, logs the error to the console only.
- **SetupRequiredPage**: when environment validation fails, App renders this page INSTEAD of crashing. It lists which variable names are missing (names only — never values), quotes the exact .env.local lines to add, and has a "Check again" button that re-runs validation.
- **ToastProvider** mounted at the root.
- **404 handling** as specified above.

## 7. SUPABASE CONNECTION LAYER (CLIENT ONLY — NO TABLES, NO AUTH, NO POLICIES)

### 7.1 Environment variables

- `src/lib/config/env.ts` reads `import.meta.env.VITE_SUPABASE_URL` and `import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY`. Do not define, read, or use any legacy anon-key environment variable in this project.
- `validateEnv()` returns `{ ok, missing: string[], invalid: string[] }`. Validation rules:
  - Both `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` are required and must be non-empty.
  - The URL must be a valid HTTPS Supabase project URL: it must parse, must start with `https://`, and its host must end with `.supabase.co`.
  - The key must use the CURRENT publishable-key format: it must start with `sb_publishable_`.
  - Reject a key starting with `sb_secret_` — that is the PRIVATE secret key and must never be placed in frontend code or in any `VITE_` variable; show a clear message explaining this.
  - Reject a legacy JWT-style key starting with `eyJ` — show a clear message explaining that this project uses the current `sb_publishable_` publishable key instead of the legacy anon/JWT key.
  - Do NOT rely on searching for the literal word `service_role` to identify a secret key — the modern secret key uses the `sb_secret_` prefix. (The literal strings `service_role` and `sb_secret_` inside this validation code and its tests are allowed as explanatory examples — see Section 8.)
- The app must NEVER log, display, store, or expose any environment VALUE — including any key value or any recognizable part of one — in logs, error messages, or the UI. Error messages refer to variables by NAME only.

### 7.2 Supabase client

- `src/lib/supabase/client.ts`: creates and exports a single `createClient(url, publishableKey)` instance with default session persistence, where `publishableKey` comes from `VITE_SUPABASE_PUBLISHABLE_KEY` — never a secret key. Export a `getSupabaseClient()` accessor that throws a descriptive error if configuration is missing — but the UI must never reach that error because SetupRequiredPage intercepts first.
- Do NOT configure any auth provider, do NOT run any SQL, do NOT create any table, bucket, or policy in this stage.

### 7.3 Health check

- `src/hooks/useSupabaseHealth.ts` performs a real connectivity check: `GET {supabaseUrl}/auth/v1/health` with the publishable key from `VITE_SUPABASE_PUBLISHABLE_KEY` sent in the `apikey` request header. Never send a secret key.
- States: `checking` → `connected` | `unreachable` (network error) | `error` (non-OK HTTP response) | `unconfigured` (missing env).
- The System status card on the dashboard consumes this hook. Handle all failure states gracefully — the app must never crash because Supabase is down, paused, or misconfigured.

## 8. SECURITY REQUIREMENTS FOR STAGE 1

- `.gitignore` must exclude: `node_modules/`, `dist/`, `.env.local`, `.env*.local`, `coverage/`, `.DS_Store`, log files, `.vite/`, editor folders — and must NOT exclude `.env.example` (use a negation rule if needed).
- `.env.example` contains ONLY placeholders (for example `sb_publishable_YOUR_KEY`) and explanatory comments (see Section 14, Step 5 for the exact template). Real values never go into `.env.example` — not even the real publishable key value.
- Credential scan (must pass before every commit): NO actual credential VALUE may appear in ANY committed file — source code, documentation, configuration, or build files. The scan must detect:
  - Any actual `sb_secret_` secret key value (a real key following the prefix — never the bare prefix itself).
  - Any JWT-shaped credential value beginning with `eyJ`.
  - Any actual service-role credential or any other private API secret value.
  - Any real credential accidentally committed anywhere, in any file type.
  The scan inspects credential VALUES — not bare prefixes, not legitimate code, not clearly marked placeholders. It must therefore NOT flag the harmless literal `sb_secret_` and `eyJ` prefix checks inside the validator `src/lib/config/env.ts` (Section 7.1 requires those literal checks), the explanatory examples in the validation tests (Section 11, test 1) and in docs/SECURITY.md, or the clearly marked placeholder strings in `.env.example` (for example `sb_publishable_YOUR_KEY`). Explanatory examples are permitted in exactly those places and must never be accompanied by, or contain, a real credential value. Do NOT create broad file exclusions (for example skipping whole directories or file types) that could hide a real secret: every committed file is scanned, and only the specific harmless patterns listed above are exempt. A publishable key (`sb_publishable_...`) is designed to be exposed in browser code, but its real value must still stay out of every committed file and out of `.env.example`. If an actual secret, service-role, or other private credential VALUE is ever found in a committed file, stop and report it to the owner in the completion report so it can be treated as compromised and rotated.
- No `dangerouslySetInnerHTML` anywhere (React's default escaping is your XSS baseline for this stage).
- Error messages shown to users are human-readable and never include stack traces, URLs with keys, or environment values.
- Do not store anything meaningful in localStorage in this stage.
- Run `npm audit` and report the result; fix high/critical vulnerabilities or explain why they are acceptable.
- docs/SECURITY.md (stub) also contains one honest "Key handling" paragraph NOW: it explains that the browser uses only the publishable key (`sb_publishable_...`) via `VITE_SUPABASE_PUBLISHABLE_KEY`, that `sb_secret_...` and any service-role credential are private and must never enter frontend code, `.env.local`, or Git, and that full Supabase security (RLS policies, private buckets, protected answer keys) is documented and implemented in Stage 2.

## 9. RESPONSIVE DESIGN AND ACCESSIBILITY

- Breakpoints: mobile <768px, tablet 768–1023px, desktop ≥1024px, wide ≥1440px. Test at 375, 768, 1024, 1280, and 1920 px widths. No horizontal overflow at any width.
- Touch targets at least 40x40px on touch screens.
- Full keyboard navigation: sidebar, drawer, buttons, modal, dropdown, tabs, toasts. Visible focus ring everywhere.
- Semantic HTML (`nav`, `main`, `header`, `button`), aria-labels on all icon-only controls, WCAG AA contrast for text.
- Respect `prefers-reduced-motion`: disable shimmer and transitions when set.
- The interface language is English; no emojis; Lucide icons only.

## 10. ERROR HANDLING REQUIREMENTS

- Every async operation has three visible states: loading, error, and (where relevant) empty. In Stage 1 this applies to the Supabase health check.
- Network failures produce human-readable messages (for example "Could not reach Supabase — check your internet connection or whether the project is paused"). Raw errors go to the console only.
- No silent catches: every caught error is either logged with context or surfaced to the user.
- Unknown errors show a generic message without internal details.
- The app never shows a blank white screen: missing config renders SetupRequiredPage, render errors render the ErrorBoundary fallback, unknown routes render NotFoundPage.

## 11. TESTING REQUIREMENTS

Configure Vitest + React Testing Library + jsdom (setup file registers jest-dom matchers). Tests are colocated as `*.test.tsx` / `*.test.ts`. All of the following are REQUIRED:

1. **env validation** — missing variables are reported; a key starting with `sb_publishable_` passes; a key starting with `sb_secret_` is rejected with a clear message; a legacy JWT-style key starting with `eyJ` is rejected with the explanation that this project uses the current publishable key; a URL that is not a valid HTTPS Supabase project URL is rejected. Key values are never exposed in any error message. (The literal strings `sb_secret_` and `service_role` may appear in these tests only as explanatory example values — never as real credentials.)
2. **Button** — renders its label; `disabled` blocks clicks; `loading` shows a spinner and blocks clicks.
3. **Badge** — renders each variant.
4. **Modal** — opens; closes on Escape; closes on backdrop click; focus is trapped.
5. **Toast** — appears; auto-dismisses (use fake timers); can be dismissed manually.
6. **Routing smoke tests** (MemoryRouter): `/login` renders the Google button and contains no password input; an unknown route renders NotFoundPage; `/listening` renders UnderConstructionPage mentioning Stage 5; `/` lands on the dashboard welcome.
7. **SetupRequiredPage** — with mocked missing env it lists variable NAMES and never shows any value.
8. **useSupabaseHealth** — mocked fetch success returns `connected`; mocked network rejection returns `unreachable`.

Quality gates — run ALL of them and fix every failure (do not hide problems with eslint-disable unless a comment justifies it):

- `npm run typecheck` — zero errors.
- `npm run lint` — zero errors.
- `npm run test` — all tests pass.
- `npm run build` — production build succeeds.
- `npm audit` — no unexplained high/critical issues.

## 12. DOCUMENTATION REQUIREMENTS

- **README.md** (root): project name and "Private — invitation only" note; one-paragraph description; explicit line that this is a private practice platform, not affiliated with IELTS(tm) or Cambridge Assessment, and that all practice content is original or properly licensed; tech stack table; prerequisites; quick start (5 steps); npm scripts table; a build-stage roadmap table listing Stages 1–13 with Stage 1 as the current stage; links to docs/.
- **docs/SETUP.md**: the full beginner walkthrough for Stage 1 on Windows PowerShell (a tutorial-style expansion of Section 14, including troubleshooting such as "Supabase free-tier projects pause after inactivity — restore the project from the dashboard if the health check says Unreachable"). Sections for Stage 2 onward are clearly marked "Will be added in Stage 2".
- **docs/SECURITY.md**, **docs/DATABASE.md**, **docs/DEPLOYMENT.md**, **docs/USER_GUIDE.md**: created as explicit stubs, each stating in its first line which stage will complete it (2, 2, 13, and 3+ respectively). No half-written fake content. docs/SECURITY.md additionally carries the real "Key handling" paragraph required by Section 8.
- Code comments where behavior is non-obvious; no unexplained TODO/FIXME left behind.

## 13. GIT REQUIREMENTS

- **Inspect before touching Git.** During Step 0 you already determined whether the directory is already a Git repository, and you recorded `git status --short`. Apply the matching case below.
- **If a repository already exists:** do NOT run `git init`, do not add, delete, rename, or modify any remote, do not rewrite, squash, or force-push existing history, and do not create duplicate repositories or branches. Preserve all existing history, branches, and remote names and URLs exactly as they are, and commit the Stage 1 changes on top of the existing history, on the repository's current branch (use `main` only if that is already the current branch or the repository has no commits yet).
- **Stage selectively — never `git add .` blindly in an existing repository.** Stage only the files this Stage 1 implementation created or changed (`git add <specific-path>` for each one). Do not stage pre-existing owner changes or unrelated untracked files. If the working tree already contains unrelated changes and the Stage 1 changes cannot be safely separated from them, do NOT commit anything — report the situation in the completion report and leave every existing change untouched.
- **If no repository exists:** initialize Git on the `main` branch and make the Stage 1 commit. Even here, review `git status` before committing and confirm `.env.local` is not staged. The agent still does not add any remote — adding `origin` remains the owner's manual Step 9.
- Keep commits minimal and purposeful: one coherent Stage 1 commit (for example "Stage 1: Foundation — scaffold, design system, layouts, routing, Supabase client"), or the smallest reviewable set — no unnecessary incremental commits.
- Verify `git check-ignore .env.local` outputs the file path, `git ls-files .env.local` outputs nothing, and `git status` does not list `.env.local`.
- **The coding agent never changes remotes.** The agent must not add, delete, rename, or modify any Git remote during Stage 1; every pre-existing remote name and URL stays exactly as it is. Pushing to GitHub, and adding a new `origin` when no suitable origin exists, are manual owner steps (Section 14, Step 9) because they need the owner's GitHub account. If a remote already points to the owner's repository, the owner reuses it; never add a duplicate remote.

## 14. MANUAL OWNER STEPS — BEGINNER, WINDOWS POWERSHELL (ALSO REPRODUCE IN docs/SETUP.md)

Perform these in order. The AI coding agent does all file creation, installation, and testing; you do the account setup, keys, and verification.

**Step 1 — Install Node.js**
1. Open https://nodejs.org in your browser and download the Windows installer (.msi) for Node 24 LTS (or Node 26 LTS) — both are active LTS versions. Node 20 is no longer supported and must not be used.
2. Run the installer and click Next through every screen with the default options.
3. Open PowerShell and verify:
```powershell
node -v    # expect v24.x or v26.x
npm -v     # expect 11.x or newer
```

**Step 2 — Create the project folder**
```powershell
Set-Location $HOME\Documents
New-Item -ItemType Directory -Force -Path ielts-lab-private
Set-Location ielts-lab-private
```
`New-Item -ItemType Directory -Force` creates the folder if it is missing and changes nothing if it already exists, so this sequence is safe to run again at any time.
Open this folder in your AI coding tool (Codex or Z.ai Code) and paste this entire Stage 1 prompt.

**Step 3 — Create the free Supabase project**
1. Go to https://supabase.com, click "Start your project", and sign up (using your Google account is fine).
2. Click "New project". Name: `ielts-lab-private`.
3. Database Password: click "Generate a password", then COPY it and save it in a private note on your computer. You will not put it in the app, but you may need it later for direct database access.
4. Region: choose the one closest to you, for example Mumbai (ap-south-1) or Singapore (ap-southeast-1).
5. Plan: Free. Click "Create new project" and wait 1–3 minutes while it provisions.

**Step 4 — Copy your two browser-safe values**
1. In the Supabase dashboard, open the **Connect** button at the top of the project page, or go to Project Settings (gear icon) → API Keys → "Publishable and secret API keys".
2. Copy the **Project URL** — it looks like `https://YOUR_PROJECT_REF.supabase.co`.
3. Copy the **Publishable key** — it starts with `sb_publishable_`.
   - `sb_publishable_...` is the browser-safe key. It is designed to be used in browser code. It is not your private secret; real protection comes from Row Level Security, which is added in Stage 2.
   - `sb_secret_...` is the PRIVATE secret key. NEVER put it in frontend code, NEVER put it in `.env.local` with a `VITE_` prefix, and NEVER commit it to GitHub. If a secret key is ever pasted into the app or committed by mistake, treat it as compromised and rotate it in the Supabase dashboard.
   - Do NOT copy the legacy "anon public" JWT key (the long key starting with `eyJ`). If you see a legacy `service_role` key listed, ignore it — never copy it into the app either. NEVER commit any key to GitHub.
4. Do NOT configure Google OAuth yet — that belongs to Stage 2.

**Step 5 — Create .env.local in the project folder**
Create a file named exactly `.env.local` containing exactly these two lines with your own values pasted in:
```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_YOUR_KEY
```
Optional PowerShell helper:
```powershell
New-Item -ItemType File -Path .env.local -Force
notepad .env.local
```
Save and close. `.env.example` (created by the coding agent) carries the same two lines with placeholders instead of your real values — it is the template and must never contain real values.

**Step 6 — Let the coding agent build, then run the app**
After the agent finishes Stage 1, run:
```powershell
npm install
npm run dev
```
Open http://localhost:5173 in your browser.

**Step 7 — Visual verification (about 2 minutes)**
- The dark IELTS LAB shell appears with the sidebar and the welcome page.
- Sidebar links navigate; unbuilt modules show "coming in Stage N" pages; an unknown URL shows Not Found.
- The System status card says Supabase: Connected (green). If it says Unreachable, re-check Step 5 values and make sure the Supabase project is not paused (free-tier projects pause after inactivity — restore from the dashboard). If it says Unconfigured, `.env.local` is missing or misspelled.
- Press F12 — the browser console must show no red errors.
- Shrink the window to phone width: the sidebar becomes a hamburger drawer.

**Step 8 — Verify the agent's Git work (the coding agent performs the commit; you only verify)**
The coding agent has already made the Stage 1 commit and must have preserved any existing history and remotes. Verify its work in PowerShell:
```powershell
git rev-parse --is-inside-work-tree    # must print: true
git log --oneline -5
git status
git check-ignore .env.local
git ls-files .env.local
```
What each check must show:
- `git rev-parse --is-inside-work-tree` prints `true` — the folder is a Git repository (the agent initialized it only if none existed).
- `git log --oneline -5` lists the Stage 1 commit (for example "Stage 1: Foundation — scaffold, design system, layouts, routing, Supabase client") as the most recent one. If the folder was already a Git repository before Stage 1, your pre-existing commits must still appear below it.
- `git status` must NOT list `.env.local` anywhere. It may show your own pre-existing uncommitted changes — those belong to you, must remain untouched, and must not be staged or committed by anyone.
- `git check-ignore .env.local` prints `.env.local` — proof that the file is ignored.
- `git ls-files .env.local` prints NOTHING — proof that the file is not tracked.
If any check fails — especially if `.env.local` is listed by `git status` or printed by `git ls-files` — STOP. Do not push anything to GitHub. Tell the coding agent to fix `.gitignore` and untrack the file before you continue with Step 9.

**Step 9 — Private GitHub repository (needed for deployment in Stage 13)**
1. Go to https://github.com, sign in, click "New repository", name it `ielts-lab-private`, select **Private**, do NOT add a README, .gitignore, or license, then click "Create repository".
2. Back in PowerShell:
```powershell
# Only if git remote -v shows no suitable origin yet (a manual owner step; the agent never changes remotes):
git remote add origin https://github.com/<YOUR_GITHUB_USERNAME>/ielts-lab-private.git
# Only for a freshly initialized repository (skip if the repo already had a branch with history):
git branch -M main
git push -u origin main
```
If the folder already was a Git repository, keep its existing remote (never rename or delete it) and its current branch name, and push that branch instead (`git push -u origin <CURRENT_BRANCH_NAME>`).
3. Open the repository page on GitHub and confirm `.env.local` is NOT in the file list. If it is, do not share the repository and tell the coding agent at the start of Stage 2 to purge it from history.

**Step 10 — Stop here.** Do not run any SQL, do not enable any auth provider, do not deploy. When every acceptance criterion in Section 16 passes, request the Stage 2 prompt.

## 15. MILESTONE COMPLETION REPORT (REQUIRED OUTPUT FORMAT)

At the end of Stage 1 the agent must output a report with exactly these sections:

1. **Inspection summary** from Step 0.
2. **What was implemented**, mapped to the sections of this prompt.
3. **Full list of files created or changed.**
4. **Commands run and their results** — typecheck, lint, test, build, npm audit.
5. **Test results table** — every test name with pass/fail.
6. **Errors encountered and how they were fixed**; anything left unfinished (there should be nothing unfinished, or it must be listed with a reason).
7. **Manual steps the owner performed or must perform**, and confirmation of which are done.
8. **Any deviation from this prompt**, with justification.
9. **Exact next step**: "Request the Stage 2 — Database & Security prompt."

Then STOP. Do not begin any Stage 2 work.

## 16. ACCEPTANCE CRITERIA — STAGE 1 IS COMPLETE ONLY WHEN EVERY ITEM PASSES

**Foundation and stack**
- [ ] A clean `npm install && npm run build` succeeds from scratch.
- [ ] `npm run dev` serves the app at http://localhost:5173.
- [ ] `npm run typecheck`, `npm run lint`, and `npm run test` all pass; every required test from Section 11 exists and passes.
- [ ] TypeScript strict mode is enabled; no unjustified `any`.

**Design and interface**
- [ ] The dark premium theme uses the exact master-prompt palette tokens plus the derived tokens defined in Section 6.3.
- [ ] All 19 top-level components from Section 6.4 exist and behave as specified (Input, Textarea, and Select counted individually; the Toast system counted as one).
- [ ] Sidebar, icon rail, and mobile drawer all work; no horizontal overflow at 375/768/1024/1280/1920 px.
- [ ] Keyboard navigation and visible focus rings work across sidebar, drawer, buttons, modal, dropdown, tabs, and toasts.
- [ ] No emojis in the interface; Lucide icons throughout.

**Routing and honesty**
- [ ] Every route in the Section 6.6 table renders; unknown URLs show the 404 page.
- [ ] Unbuilt modules show honest Under-Construction pages with the correct stage numbers; there is no fake data and no non-functional button anywhere in the app.
- [ ] The login page has exactly one disabled Continue with Google button, the private-access notice, and zero email/password, registration, forgot-password, GitHub, or pricing elements.
- [ ] The dashboard welcome page shows real system information (health check state, project host, build plan) and explicitly says real statistics arrive in Stage 3.

**Supabase and environment**
- [ ] The app uses `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`; no legacy anon-key environment variable is defined, read, or referenced in application code or environment configuration (`.env.local`, `.env.example`).
- [ ] A current publishable key (starting with `sb_publishable_`) connects successfully: with valid variables the System status card shows Supabase: Connected; with wrong values it shows a friendly Unreachable state, no crash.
- [ ] A key starting with `sb_secret_` and a legacy JWT-style key starting with `eyJ` are both rejected by validation with a clear explanation, and no key value is ever logged or displayed.
- [ ] With missing environment variables the app shows SetupRequiredPage (variable names only, no values, no crash).
- [ ] `git check-ignore .env.local` passes; `.env.local` is ignored, not tracked by Git, and not committed.
- [ ] `.env.example` contains placeholders only (no real publishable key value).
- [ ] The credential scan passes: no actual `sb_secret_` key value, no JWT-shaped credential (`eyJ...`), no actual service-role credential, and no other real API secret value exists in any committed file (source, documentation, configuration, or build files). The scan targets credential VALUES — the harmless literal prefix checks in the validation code, the explanatory examples in validation tests and docs/SECURITY.md, and the clearly marked placeholders in `.env.example` are permitted and never flagged; no explanatory example is ever accompanied by a real credential value.

**Security and policy**
- [ ] No pricing, subscription, payment, advertisement, or public-registration UI exists anywhere.
- [ ] No `dangerouslySetInnerHTML`; localStorage is not used as a database.
- [ ] `npm audit` was run; high/critical findings are fixed or explicitly explained.

**Documentation and Git**
- [ ] README.md and docs/SETUP.md fully cover Stage 1 including Windows PowerShell steps and troubleshooting; the four stub docs state their completion stages.
- [ ] Git state is safe and correct: any pre-existing repository kept its history, branches, and remotes untouched (no `git init` over an existing repository, no history rewrites or branch renames of existing history, and no remote added, removed, renamed, or modified by the coding agent); if no repository existed, Git was initialized on `main`; a new `origin` was added only by the owner in Step 9 and only when no suitable origin existed; only files created or changed by Stage 1 were committed, and any unrelated pre-existing owner changes remain preserved and untouched in the working tree; the Stage 1 commit exists; `.env.local` is absent from the commit and from GitHub.

**Scope discipline**
- [ ] No Stage 2+ work has started: no SQL migrations, no tables, no RLS, no OAuth configuration, no storage buckets, no dashboard statistics, no examination features, no AI features, no deployment configuration.

## 17. FINAL INSTRUCTION

Work in this order: inspect (Step 0) → short plan → implement → test → document → report. Wherever a technical detail is unspecified, choose the simplest secure and maintainable option that satisfies the master prompt. Do not remove requirements to make the work easier. Do not invent completed functionality. Do not skip tests. Do not start any later stage.

When every acceptance criterion passes, output the Milestone Completion Report and STOP, waiting for the owner to request **Stage 2 — Database and Security** (SQL migrations for all 24 tables, Row Level Security policies, Google-only authentication with the approved-email allowlist, private storage buckets, and security documentation).
