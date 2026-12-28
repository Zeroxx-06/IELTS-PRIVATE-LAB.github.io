# Stage 2 Setup — Supabase, the allowlist and Google sign-in

This guide takes you from "Stage 1 works" to "I can sign in with Google and
only approved accounts get in". Every step is done once. If a screen in your
dashboard looks slightly different from the wording here (the dashboards
change now and then), look for the same feature — the names below are the
current, stable labels.

Read once before starting:

- The only thing that goes into the app's environment files is the
  **publishable key** (`sb_publishable_…`). It is designed to be public.
- The Google **client secret** is entered ONLY in the Supabase dashboard.
  It never goes into `.env.local`, `.env.example`, code, GitHub or docs.
- **All database schema changes happen through version-controlled
  migrations applied with the Supabase CLI** — never by hand-editing the
  remote schema in the SQL Editor. The SQL Editor is used only for data
  (adding people to the allowlist) and read-only checks.
- Nobody can sign in until their email is on the private access list —
  that is the product working as intended.

---

## Step 1 — Confirm the Supabase project and environment variables

1. Open https://supabase.com/dashboard and open your IELTS LAB project
   (the same project you configured for Stage 1).
2. Open **Project Settings → API Data → API Keys** (some dashboards label it
   **Project Settings → API**).
   - Note the **Project URL** — it looks like `https://abcdefgh.supabase.co`.
     The middle part (`abcdefgh`) is your **project ref** — you need it for
     the CLI in Step 2.
   - Copy the **Publishable key** — it starts with `sb_publishable_`.
     Do NOT use a key that starts with `sb_secret_` or `eyJ`.
3. In the project folder on your machine, make sure `.env.local` contains
   exactly these two lines with your real values:

   ```env
   VITE_SUPABASE_URL=https://abcdefgh.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_yourkeyhere
   ```

   (Copy `.env.example` to `.env.local` first if the file does not exist.)
4. If you changed `.env.local`, restart the dev server
   (`Ctrl+C`, then `npm run dev`). The app shows its safe "Setup required"
   page until both values are correct.

Why this is safe: the publishable key is public-facing by design. All data
protection happens in the database through Row Level Security (Stage 2's
migration), not by hiding this key.

---

## Step 2 — Apply the Stage 2 migration with the Supabase CLI

The migration creates the allowlist table, profiles, preferences, the
**Before User Created auth hook function**, the constructive profile
trigger, the authorization functions and all Row Level Security policies.
It is version-controlled at
`supabase/migrations/20261228120000_private_auth_security.sql`, and
`supabase/config.toml` (committed, no secrets) tells the CLI where
migrations and tests live.

One-time CLI setup (requires Node 18+ and, for local testing, Docker):

```bash
npm install -g supabase      # or: brew install supabase/tap/supabase
supabase login               # opens the browser, stores an access token locally
supabase link --project-ref abcdefgh       # older CLI: supabase link abcdefgh
```

Review before applying (read-only):

```bash
supabase migration list      # local files vs. what the project has applied
supabase db push --dry-run   # prints exactly what WOULD run, changes nothing
```

Apply:

```bash
supabase db push
```

The CLI records the applied migration in the project's migration history —
run `supabase migration list` again afterwards; the local file and the
remote entry must both show the same timestamp.

If you have the Supabase CLI v3 or newer, the same commands take
`--remote=abcdefgh` instead of relying on the link (`supabase db push
--remote=abcdefgh --dry-run` first, then without `--dry-run`).

Verify the result (read-only checks — safe to run in the SQL Editor):

- **Table Editor**: you should see `allowed_users`, `profiles` and
  `user_preferences` (all empty for now).
- **SQL Editor**: this must return `hook_before_user_created` and
  `trg_ielts_lab_on_auth_user_created`:

  ```sql
  select proname from pg_proc
  where proname in ('hook_before_user_created', 'handle_new_auth_user');

  select tgname from pg_trigger
  where tgrelid = 'auth.users'::regclass and not tgisinternal;
  ```

- **SQL Editor**: this must list `private` with zero functions exposed to
  clients being callable (the hook is reserved for `supabase_auth_admin`):

  ```sql
  select has_function_privilege('authenticated', 'private.hook_before_user_created(jsonb)') as callable_by_clients,
         has_function_privilege('supabase_auth_admin', 'private.hook_before_user_created(jsonb)') as callable_by_auth_server;
  ```

  Expected: `false` / `true`.

Never apply schema changes by pasting migration files into the SQL Editor:
that bypasses the version-controlled history the CLI maintains, and future
`supabase db push` runs would then see the migration as pending.

---

## Step 3 — Enable the "Before User Created" hook in the Dashboard

This is the actual sign-up gate: Supabase Auth calls the hook before any
new account is created, and the hook rejects emails that are not on the
allowlist (or that are suspended). The hook's function body lives in the
database (created by the migration); *enabling* it is project configuration
that only the Dashboard (or the API) can set — it is not part of the
migration itself.

1. In the Supabase Dashboard, open **Authentication → Hooks** (the page at
   `/dashboard/project/_/auth/hooks`). The card is titled
   **"Before User Created hook"** — "Will be called by Supabase Auth before
   creating a new user. Returning an error will prevent the user from being
   created."
2. Enable the hook and choose **Postgres function** as the method.
3. In the function selection, pick schema **`private`** and function
   **`hook_before_user_created`**. (The picker filters for functions that
   take a single JSON/JSONB argument and return JSON/JSONB — exactly the
   migration's signature.) Behind the scenes this stores the URI
   `pg-functions://postgres/private/hook_before_user_created`.
4. Save. When you configure a Postgres function as a hook, Supabase
   automatically applies the grants the migration already set:
   `supabase_auth_admin` may execute it; `anon`, `authenticated` and
   `public` may not.

Notes and limits (all from Supabase's auth-hook documentation):

- The hook runs **before** the user row is inserted, so it cannot look up
  `auth.users` — it only sees the incoming signup payload (email at
  `event->'user'->>'email'`).
- Postgres hooks have about **2 seconds** to finish; this one does a single
  indexed lookup, so it is comfortably fast.
- Auth hooks are available on **Free and Pro** plans.
- Fail-closed by design: if the hook errors out, sign-up is refused, not
  allowed.

Verify it is enabled: the Hooks page shows the hook pointing at
`private.hook_before_user_created`. If you ever disable it, unapproved
people could CREATE accounts — but they would still get zero private data
(RLS refuses everything) and the app would deny them at
`get_my_access()`. Never leave it disabled; the hook is what keeps
unapproved accounts from existing at all.

---

## Step 4 — Owner bootstrap: add YOUR Google email (a DATA change)

You must add your own Google address to the allowlist **before** your first
sign-in, because the hook refuses any account whose email is not on the
list.

1. Open `supabase/owner-bootstrap.sql` in the project.
2. Replace `YOUR_GOOGLE_EMAIL` (it appears in the INSERT value) with your
   real Google address — exactly the address you will use for
   "Sign in with Google".
3. Run it. Either paste it into **SQL Editor → New query** (this file is a
   pure DATA change — INSERT/SELECT only — so it is safe to run there; it
   is NOT a schema change and never needs to become a migration), or run it
   from the CLI:
   `supabase db query --remote=abcdefgh --file supabase/owner-bootstrap.sql`
   (older CLI: `supabase db query --project-ref abcdefgh --file …`).
4. The verification query at the bottom of the file returns your row with
   `role = owner` and `status = active`.

Notes:

- Never add anyone else's email here. Friends are invited later (Step 9).
- If you ever sign in with a different Google address than the one you
  entered, sign-in will be refused — the list matches emails exactly
  (case and spacing are normalized automatically).

---

## Step 5 — Configure Google sign-in (Google Cloud + Supabase)

This is the only part that cannot be automated: it happens in two external
consoles that only you control.

### 5a. Google Cloud: create the OAuth client

1. Open https://console.cloud.google.com and sign in with the Google
   account you want to administer the project (this can be your owner
   account).
2. Create (or select) a project for IELTS LAB, e.g. "IELTS LAB Private".
3. Open **Google Auth Platform** (older consoles: **APIs & Services →
   OAuth consent screen**).
   - Configure the consent screen: **User type = External**, fill in an app
     name ("IELTS LAB — Private Edition"), your support email and a developer
     contact. Scopes: keep the defaults (`openid`, `email`, `profile` —
     nothing sensitive). Add yourself as a **test user** while the app is
     unverified; your friends' emails must be added as test users too, or
     publish the app ("In production") after review.
4. Open **Clients** (older consoles: **Credentials**) → **Create Client** →
   application type **Web application**. Name it e.g. "IELTS LAB local dev".
5. **Authorized JavaScript origins** — add:
   - `http://localhost:5173`
6. **Authorized redirect URIs** — add the Supabase callback URI. You get it
   from Supabase (next sub-step 5b); it always has this shape:

   ```
   https://abcdefgh.supabase.co/auth/v1/callback
   ```

   (replace `abcdefgh` with your project ref). It must match EXACTLY, no
   trailing slash.
7. Press **Create**. Copy the **Client ID** and the **Client Secret**.

### 5b. Supabase: enable the Google provider

1. In Supabase Dashboard, open **Authentication → Sign In / Up** and find
   **Auth Providers** (some dashboards: **Authentication → Providers →
   Google**).
2. Enable **Google**. The dashboard shows the **Callback URL (for OAuth)** —
   copy it and make sure it is the one registered in Google Cloud (5a.6).
3. Paste the **Client ID** and **Client Secret** from Google Cloud.
4. Press **Save**.

SECURITY: the client secret lives here and ONLY here. Never put it in
`.env.local`, `.env.example`, React code, VITE_ variables, Git or docs. The
frontend never sees it — Supabase's servers use it during the OAuth exchange.

---

## Step 6 — Supabase URL configuration

1. Open **Authentication → URL Configuration**.
2. **Site URL**: `http://localhost:5173` (the Vite dev origin — if your dev
   server runs on another port, use that origin instead).
3. **Redirect URLs**: add `http://localhost:5173`. Keep the list short —
   these are the only places sign-in may return to.

Do not confuse this with Step 5's redirect URI: Google's "Authorized
redirect URI" points to Supabase (`/auth/v1/callback`); the Site URL /
Redirect URLs here point to the app itself after sign-in.

---

## Step 7 — Environment variables (recap)

Only two variables exist, both safe for the browser:

| Variable | Contains | Secret? |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Project URL | no |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable key (`sb_publishable_…`) | public-facing by design |

Never introduce `VITE_SUPABASE_SECRET_KEY`, `VITE_SUPABASE_SERVICE_ROLE_KEY`,
database passwords or OAuth client secrets anywhere in the frontend. The
app's validation rejects secret-style keys on purpose.

---

## Step 8 — Test the whole flow

Start the dev server (`npm run dev`) and open http://localhost:5173.

1. **Approved account (you)**: press "Continue with Google", choose your
   owner Google account. You should return to the app and see the dashboard;
   the top-bar avatar menu shows your name, email and the Owner role.
   Sign out works and returns you to the login page.
2. **Unapproved account**: use a Google account that is NOT on the list
   (or ask a friend with a spare account). Expected result: Supabase Auth
   runs the hook, the hook refuses the account, and the login page shows an
   honest "not approved" message. No account is created and no dashboard
   data is reachable.
3. **Suspended account**: set a friend's row to `status = 'suspended'` in
   the SQL Editor (a data change, like the bootstrap), then let them try
   again — a new signup is refused by the hook, and an EXISTING account
   loses all data access immediately (RLS re-checks on every request).
4. **Session persistence**: reload the page while signed in — you stay
   signed in (the session is restored and re-checked against the allowlist).
5. **Database tests**: run the pgTAP suite locally with the CLI
   (`supabase start`, `supabase db reset`, `supabase test db` — see
   `supabase/tests/README.md`) to verify the RLS policies from the database
   side.

## Step 9 — Invite friends (until the administration stage)

Run in **SQL Editor → New query** (also included commented in
`supabase/owner-bootstrap.sql`):

```sql
INSERT INTO public.allowed_users (email, role, status, invited_at)
VALUES (lower(trim('friend.google.email@example.com')), 'student', 'invited', now())
ON CONFLICT (email) DO UPDATE SET status = 'invited', updated_at = now();
```

Their first approved Google sign-in flips them to `active` automatically.
Only the owner (you) can change this list — the app and the database make
client-side edits impossible. A proper invitation screen is planned for the
administration stage.

---

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Google shows `redirect_uri_mismatch` | The callback URI in Google Cloud (5a.6) does not match the one shown in Supabase (5b.2). Copy it again, exactly. |
| Login page says the account is not approved | Either the hook refused the signup (email not allowlisted) or the allowlist has no `active`/`invited` row for that email. Run the bootstrap/invitation SQL with the exact Google address. |
| Unapproved account still creates an account (then gets denied in-app) | The Before User Created hook is not enabled — repeat Step 3 and make sure the Hooks page shows `private.hook_before_user_created`. The app still refuses data access (RLS + `get_my_access()`), so nothing leaked. |
| `Database error saving new user` | A database-side failure during account creation — often the allowlist lookup failing. Check that the migration ran (Step 2 verification queries) and the hook is enabled (Step 3). |
| The app says the key was rejected | `VITE_SUPABASE_PUBLISHABLE_KEY` must start with `sb_publishable_`. A `sb_secret_` or `eyJ` key is rejected by design — use the publishable key and rotate the secret if it was ever pasted somewhere public. |
| After sign-in you land back on login with a provider error | Google provider disabled in Supabase, or client ID/secret mismatch. Re-check Step 5. |
| Session lost on every reload | Site URL / Redirect URLs (Step 6) do not include the current origin. |
| Health check says the project is unreachable | Free-tier Supabase projects pause after inactivity — restore the project in the dashboard. |
| `supabase db push` refuses or warns about history drift | Run `supabase migration list`. Never hand-apply migrations in the SQL Editor; if something was applied manually, ask the CLI to reconcile (`supabase migration repair`) after reviewing — or reset the project's migration history deliberately. |

## What Stage 2 deliberately does NOT include

- No invitation management UI (administration stage), no admin dashboard.
- No password login, no other OAuth providers, no public registration.
- No practice engines, no scoring, no storage buckets — later stages.
- The Settings page stays an honest "arrives in Stage 3" screen; the
  `user_preferences` table it will use is already created and protected.
