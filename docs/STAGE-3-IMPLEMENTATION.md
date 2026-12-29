# Stage 3 — Implementation report
## Student dashboard, user profiles & learning preferences

This document describes exactly what Stage 3 changed, how it is tested, and
every manual task. It is written for the owner running Windows PowerShell.
No Supabase schema changed in this stage — the dashboard, profile and
preferences features run entirely on the tables created by the Stage 2
migration.

---

## 1. What was implemented

- **Real student dashboard** (`/`, the Overview page). The welcome section
  greets the user by their real first name (graceful fallback when no name
  is stored), shows the current date in the user's **stored timezone**, the
  real Google avatar (or initials fallback), the account role, the IELTS
  test type and the target band score — all read from Supabase.
- **Preparation overview**: test type, target band, timezone and membership
  date as real facts. A missing preferences row shows "Not set" plus a
  working link to the preferences page — never a made-up value.
- **Learning progress + recent activity**: honest empty states ("No
  completed tests yet. Your examination history will appear here after your
  first test."). No fake scores, streaks, minutes or percentages anywhere.
- **Quick access**: eight module shortcuts (Listening, Reading, Writing,
  Speaking, Full Mock Test, Vocabulary, Flashcards, Study Plan). Every card
  that is not built yet carries a "Stage N" badge and a "Coming in a future
  stage" note, and navigates to the existing (honest) under-construction
  page for that module.
- **Study tools grid**: Study Plan, Bookmarks, Progress, My profile,
  Preferences and Settings shortcuts, including the account-settings
  shortcut.
- **Dedicated profile page** (`/profile`): the real account summary (name,
  email, avatar, role, sign-in method, member since) plus an edit form for
  the ONLY fields the schema and RLS permit — `full_name` and
  `avatar_url`. Email and role are deliberately not editable (see §5).
- **Learning preferences page** (`/preferences`): a full editor over the
  real `public.user_preferences` row — IELTS test type (Academic / General
  Training), target band (0.0-9.0 in 0.5 steps, mirroring the database
  CHECK constraints) and timezone (IANA name, grouped select). Loading,
  validation, saving, success toast and error recovery states are all real.
- **Settings page** (`/settings`) rebuilt with three tabs — Profile,
  Preferences, Account — plus a **real sign-out** (Supabase `signOut()`,
  confirmation dialog, failure-safe: if the server call fails the user
  stays signed in and a toast explains it).
- **Progress page** (`/progress`) rebuilt with the honest empty state and a
  "what will appear here" list; it no longer claims to be under
  construction in a later stage.
- **Post-login connection diagnostics** (see §6): the historical
  "Google login succeeds, then 'Unable to connect to the server'" failure
  class is now precisely diagnosed by the error mapper.

## 2. New components

| File | Purpose |
| --- | --- |
| `src/components/dashboard/WelcomeHeader.tsx` | Personalised greeting, date in the user's timezone, avatar, role/test-type/target-band chips |
| `src/components/dashboard/PreparationOverview.tsx` | Real study-settings cards with skeletons and "Not set" states |
| `src/components/dashboard/QuickAccess.tsx` | The eight module shortcuts with future-stage badges |
| `src/components/dashboard/StudyTools.tsx` | Study tools + account shortcuts |
| `src/components/dashboard/RecentActivity.tsx` | One real activity entry (account activation) + honest history empty state |
| `src/components/dashboard/LearningProgress.tsx` | Real goal + honest "nothing to chart yet" state |
| `src/components/dashboard/DashboardLinkCard.tsx` | Shared link card (live vs future-stage variants) |
| `src/components/profile/ProfileForm.tsx` | Edits `full_name`/`avatar_url` only; syncs auth state after save |
| `src/components/preferences/PreferencesForm.tsx` | Edits the real preferences row with DB-mirroring validation |
| `src/hooks/usePreferences.ts` | Load/save state machine over `user_preferences` (loading / error / ready, missing-row as a normal state) |

## 3. New routes and pages

| Route | Page | Status |
| --- | --- | --- |
| `/` | `src/pages/Overview.tsx` (rewritten) | Real dashboard |
| `/profile` | `src/pages/Profile.tsx` (new) | Dedicated profile page |
| `/preferences` | `src/pages/Preferences.tsx` (new) | Dedicated preferences page |
| `/settings` | `src/pages/Settings.tsx` (rewritten) | Tabs: Profile / Preferences / Account + sign out |
| `/progress` | `src/pages/Progress.tsx` (rewritten) | Honest empty state |

Navigation (`src/types/navigation.ts`) gained "My profile" (Workspace) and
"Preferences" (Insights); Progress and Settings no longer carry a future
stage badge because they are live now.

## 4. Database changes

**None.** The Stage 2 migration already provides everything:

- `public.profiles` — SELECT on the whole row, UPDATE on
  (`full_name`, `avatar_url`) only, for the caller's own row.
- `public.user_preferences` — SELECT, INSERT (`user_id`, `test_type`,
  `target_band`, `timezone`), UPDATE (`test_type`, `target_band`,
  `timezone`) for the caller's own row; `user_id` can never be moved.

The data layer (`src/lib/data/profile.ts`, `src/lib/data/preferences.ts`)
was written against these exact grants. A missing preferences row (accounts
created before the preferences UI existed) is handled as a normal state:
the first save INSERTs the row; every later save UPDATEs the three
permitted columns.

## 5. Security changes

- **No new privileges, no new tables, no weakened policy.** Stage 3 ships
  application code only.
- The profile form sends `full_name` and `avatar_url` (and nothing else) —
  the database would refuse `id`/`email` changes anyway because they are
  not in the UPDATE grant. There is **no role column** on `profiles` and
  **no UI path** to the sealed `allowed_users` table: roles cannot be
  edited, displayed as editable, or self-promoted.
- The identity used for every read/write comes from the server session
  (`auth.getSession()`), never from form input; every query filters by the
  session user id, and RLS would refuse anything else (defence in depth).
- Role display comes exclusively from the Stage 2 `get_my_access()` RPC
  result held in `AuthContext`. Nothing is trusted from localStorage or
  client forms.
- New error mapping (`src/lib/data/errors.ts` and extended
  `src/auth/authErrors.ts`) translates PostgREST failures into safe,
  actionable messages. Raw messages pass through only when no rule matches
  (PostgREST messages contain no credentials); nothing is silently hidden.
- `npm run scan:credentials` passes across all files; no secret key
  appears anywhere.

## 6. The post-login "Unable to connect to the server" issue — diagnosis

The exact string no longer exists in the codebase: it came from the
pre-correction Stage 2 build (git history: "Stage 2 correction: frontend
auth messaging aligned with hook architecture"). The current pipeline was
audited end-to-end and matches the migration:

1. Google OAuth initiation (`signInWithOAuth`, PKCE, `redirectTo` origin).
2. Google callback → Supabase session creation (`detectSessionInUrl`).
3. Session retrieval (`getSession`) + `onAuthStateChange` (synchronous-only
   callback, evaluation de-duplicated by user id + nonce).
4. `rpc("get_my_access")` — name, return shape and grants verified against
   the migration.
5. Owner/student role resolution from the allowlist row.
6. Own profile row loaded through RLS-checked SELECT.
7. Protected route navigation → dashboard.

Remaining failure modes were traced and now produce **precise** messages:

| Failure after Google sign-in | Old behaviour | Stage 3 behaviour |
| --- | --- | --- |
| Migration never applied (`Could not find the function public.get_my_access...`, `relation ... does not exist`) | raw/unclear message | "The Stage 2 migration has not been applied yet — run `supabase db push` (see docs/STAGE-2-SUPABASE-SETUP.md, Step 2)" |
| Migration incomplete (`permission denied for ...`) | raw/unclear | "required permissions are missing... compare `supabase migration list`, re-run `supabase db push`" |
| Expired JWT (`JWT expired...`) | misclassified as a bad key | "Your session has expired. Sign in again" |
| Network failure | already correct | unchanged |

Authorization is never bypassed: an empty RPC result still results in the
access-denied state, and no error path redirects to the dashboard.

**If you still see a connection error after Google login, work through
this checklist in order** (each step is safe, read-only):

1. `.env.local` contains `VITE_SUPABASE_URL`
   (`https://<ref>.supabase.co`) and
   `VITE_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_...`), then restart
   `npm.cmd run dev`.
2. `supabase migration list` shows `20261228120000_private_auth_security`
   applied on the remote (if not: `supabase db push`).
3. The Supabase project is not paused (free-tier projects pause after
   inactivity — restore from the dashboard).
4. Google provider is enabled and the Google Cloud OAuth client lists your
   origin (`http://localhost:5173`) as an Authorised JavaScript origin.
5. Your Google email is on the allowlist with status `active`
   (`owner-bootstrap.sql` step of Stage 2).

If the external Supabase configuration is missing, the app says exactly
which step is incomplete — it never pretends to be fixed, and it never
grants access without the database allowlist approving it.

## 7. Tests performed

`npm.cmd run test` — **24 files, 175 tests, all passing** (baseline was 13
files / 79 tests; nothing was deleted or weakened). New coverage:

- **Auth**: `src/auth/authErrors.test.ts` — migration-missing, migration-
  incomplete, JWT-expired, bad-key, network and pass-through mappings;
  callback-error branches.
- **Data layer**: `src/lib/data/errors.test.ts`,
  `src/lib/data/profile.test.ts` (patches only the two permitted columns,
  filtered by the SESSION user id, no role/id/email in the patch, no
  session → refuse, error mapping),
  `src/lib/data/preferences.test.ts` (own-row filter, missing row, insert
  vs update paths, `user_id` never updatable, validation refusal, safe
  error mapping).
- **Hook**: `src/hooks/usePreferences.test.tsx` — load ok/missing/error,
  reload, save success/failure, saving flag.
- **Utils**: `src/utils/preferences.test.ts` (band range + 0.5 steps, test
  types, options), `src/utils/timezone.test.ts` (IANA validity, fixed
  instants across UTC/Kathmandu/New York, grouped options, greetings).
- **Dashboard**: `src/pages/Overview.test.tsx` — real name/avatar/goal,
  loading skeletons (no numbers), missing-row "Not set" + real fix,
  load-failure alert + retry, honest empty states, future-stage labels,
  settings shortcut.
- **Profile**: `src/components/profile/ProfileForm.test.tsx` — dirty
  tracking, success flow (saves + refreshes auth state + toast), failure
  flow (error, no auth-state change), **no email/role input exists**.
- **Preferences**: `src/components/preferences/PreferencesForm.test.tsx` —
  saved values render, skeletons, error + retry, missing-row defaults,
  save values, failure alert, all 19 band options.
- **Settings**: `src/pages/Settings.test.tsx` — tabs, account facts, real
  sign-out via confirmation, sign-out failure toast, preferences summary.
- **Routing**: `src/routes/AppRoutes.test.tsx` extended for /, /profile,
  /preferences, /settings, /progress, plus the existing
  unauthenticated/denied/404 smoke tests.

All previous Stage 1/2 tests still pass unchanged.

## 8. Known limitations

- Practice modules (Listening, Reading, Writing, Speaking, mock exams,
  vocabulary/flashcards, planner) are not built — their cards say so and
  show the delivering stage. The dashboard correctly shows no progress.
- The dashboard's Recent activity has exactly one real entry (account
  activation); richer history arrives with the examination engine (Stage
  4) and its result tables.
- Only `full_name` and `avatar_url` are editable; the Google-provided
  avatar URL can be replaced or cleared by the user.
- The timezone catalogue uses the runtime's IANA list (with a curated
  fallback and legacy-name canonicalisation such as `Asia/Katmandu` →
  `Asia/Kathmandu`); `UTC` is always selectable because it is the database
  default.
- The dark theme is the only theme; the Settings "Appearance" card says so
  honestly (tokens make a light theme possible later).
- The production bundle's main chunk exceeds 500 kB (supabase-js) — a
  pre-existing warning from Stage 1, unchanged by Stage 3.

## 9. Manual Supabase steps

**No new migration exists.** If Stage 2 was completed, do nothing.

If this is a fresh machine or a fresh Supabase project:

1. `supabase login`
2. `supabase link --project-ref <your project ref>`
3. `supabase migration list` — confirm nothing is pending
4. `supabase db push --dry-run` (review) then `supabase db push`
5. Enable the native **Before User Created** hook
   (`Authentication → Hooks → Postgres function
   `private.hook_before_user_created`).
6. Run `supabase/owner-bootstrap.sql` in the SQL Editor with YOUR Google
   email replacing the placeholder (a pure data change).
7. Confirm the Google provider + redirect/origin settings (Step 5 of
   docs/STAGE-2-SUPABASE-SETUP.md).

Detailed Windows PowerShell commands for every step are in
docs/STAGE-2-SUPABASE-SETUP.md — they are unchanged.

## 10. How to test locally (Windows PowerShell)

```powershell
cd $HOME\Documents\ielts-lab-private
npm.cmd install                 # once per clone
npm.cmd run dev                 # open http://localhost:5173
npm.cmd run test                # 175 tests, all should pass
npm.cmd run typecheck           # strict TypeScript check
npm.cmd run lint                # ESLint, should be silent
npm.cmd run build               # tsc --noEmit && vite build
npm.cmd run scan:credentials    # must pass before every commit
```

### Step-by-step feature check

1. **Dashboard**: sign in with an approved Google account → you land on `/`
   with your real first name, today's date, your avatar and your role
   badge.
2. **Preferences**: sidebar → Preferences → choose test type, target band
   and timezone → "Save preferences" → green toast. Refresh the page (F5)
   — the values are still there (stored in Supabase, not locally).
3. **Timezone**: set the timezone to something far away (for example
   `Pacific/Auckland`) and save → the dashboard date line immediately
   shows the date in that timezone. Set it back afterwards.
4. **Profile**: sidebar → My profile → change your name → Save → toast →
   the dashboard greeting uses the new first name (it re-reads the
   database). Refresh — the name persists.
5. **Role is not editable**: on the profile page there is no role or email
   input anywhere; the role badge comes from the owner's allowlist.
6. **Honest empty states**: Overview → Learning progress and Recent
   activity show "No completed tests yet" with no invented numbers;
   Progress page explains what will appear there.
7. **Quick access**: click Listening (or any practice card) → the honest
   "not built yet — arrives in Stage N" page opens; the card itself
   already says "Coming in a future stage".
8. **Settings**: sidebar → Settings → Account tab → "Sign out" → confirm →
   you land on the login page and the session is really gone (reload →
   still logged out).
9. **Responsive**: resize the browser to phone width — the sidebar becomes
   a drawer, cards stack in one column, nothing overflows horizontally.
10. **Protected routes**: sign out, then try to open
    `http://localhost:5173/settings` directly → you are redirected to
    `/login`, never to the dashboard.

## 11. Deployment readiness

- `npm.cmd run build` succeeds (typecheck included).
- No environment variable was added or renamed; deployment still needs
  exactly `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
- Supabase URL allow-list for production origins is a Stage 13 task
  (docs/DEPLOYMENT.md); Google OAuth must then include the production
  origin.
