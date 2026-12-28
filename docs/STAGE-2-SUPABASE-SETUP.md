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
- Nobody can sign in until their email is on the private access list —
  that is the product working as intended.

---

## Step 1 — Confirm the Supabase project and environment variables

1. Open https://supabase.com/dashboard and open your IELTS LAB project
   (the same project you configured for Stage 1).
2. Open **Project Settings → API Data → API Keys** (some dashboards label it
   **Project Settings → API**).
   - Note the **Project URL** — it looks like `https://abcdefgh.supabase.co`.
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

## Step 2 — Run the Stage 2 migration

The migration creates the allowlist table, profiles, preferences, the
sign-up gate trigger, the authorization functions and all Row Level
Security policies. It is version-controlled at
`supabase/migrations/20261228120000_private_auth_security.sql`.

1. Open the project folder and open
   `supabase/migrations/20261228120000_private_auth_security.sql` in your
   editor. Select and **copy the entire file**.
2. In Supabase Dashboard, open **SQL Editor** → **New query**.
3. Paste the migration. **Read it once** — it is commented section by
   section. It creates objects; it drops nothing and touches no existing
   data.
4. Press **Run** once. It finishes in a couple of seconds.
5. Verify the result:
   - Open **Table Editor**: you should see `allowed_users`,
     `profiles` and `user_preferences` (all empty for now).
   - In **SQL Editor**, run this check — it must return
     `trg_ielts_lab_on_auth_user_created`:

     ```sql
     select tgname from pg_trigger
     where tgrelid = 'auth.users'::regclass and not tgisinternal;
     ```

If you run the migration twice by accident, it is safe: every statement is
written to be re-runnable (IF NOT EXISTS / OR REPLACE / drop-before-create).

---

## Step 3 — Owner bootstrap: add YOUR Google email

You must add your own Google address to the allowlist **before** your first
sign-in, because the sign-up trigger rejects any account whose email is not
on the list.

1. Open `supabase/owner-bootstrap.sql` in the project.
2. Replace `YOUR_GOOGLE_EMAIL` (it appears in the INSERT value) with your
   real Google address — exactly the address you will use for
   "Sign in with Google".
3. Copy the whole file into **SQL Editor → New query** and run it.
4. The verification query at the bottom of the file returns your row with
   `role = owner` and `status = active`.

Notes:

- Never add anyone else's email here. Friends are invited later (Step 8).
- If you ever sign in with a different Google address than the one you
  entered, sign-in will be refused — the list matches emails exactly
  (case and spacing are normalized automatically).

---

## Step 4 — Configure Google sign-in (Google Cloud + Supabase)

This is the only part that cannot be automated: it happens in two external
consoles that only you control.

### 4a. Google Cloud: create the OAuth client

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
   from Supabase (next sub-step 4b); it always has this shape:

   ```
   https://abcdefgh.supabase.co/auth/v1/callback
   ```

   (replace `abcdefgh` with your project ref — the middle part of your
   Project URL). It must match EXACTLY, no trailing slash.
7. Press **Create**. Copy the **Client ID** and the **Client Secret**.

### 4b. Supabase: enable the Google provider

1. In Supabase Dashboard, open **Authentication → Sign In / Up** and find
   **Auth Providers** (some dashboards: **Authentication → Providers →
   Google**).
2. Enable **Google**. The dashboard shows the **Callback URL (for OAuth)** —
   copy it and make sure it is the one registered in Google Cloud (4a.6).
3. Paste the **Client ID** and **Client Secret** from Google Cloud.
4. Press **Save**.

SECURITY: the client secret lives here and ONLY here. Never put it in
`.env.local`, `.env.example`, React code, VITE_ variables, Git or docs. The
frontend never sees it — Supabase's servers use it during the OAuth exchange.

---

## Step 5 — Supabase URL configuration

1. Open **Authentication → URL Configuration**.
2. **Site URL**: `http://localhost:5173` (the Vite dev origin — if your dev
   server runs on another port, use that origin instead).
3. **Redirect URLs**: add `http://localhost:5173`. Keep the list short —
   these are the only places sign-in may return to.

Do not confuse this with Step 4's redirect URI: Google's "Authorized
redirect URI" points to Supabase (`/auth/v1/callback`); the Site URL /
Redirect URLs here point to the app itself after sign-in.

---

## Step 6 — Environment variables (recap)

Only two variables exist, both safe for the browser:

| Variable | Contains | Secret? |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Project URL | no |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable key (`sb_publishable_…`) | public-facing by design |

Never introduce `VITE_SUPABASE_SECRET_KEY`, `VITE_SUPABASE_SERVICE_ROLE_KEY`,
database passwords or OAuth client secrets anywhere in the frontend. The
app's validation rejects secret-style keys on purpose.

---

## Step 7 — Test the whole flow

Start the dev server (`npm run dev`) and open http://localhost:5173.

1. **Approved account (you)**: press "Continue with Google", choose your
   owner Google account. You should return to the app and see the dashboard;
   the top-bar avatar menu shows your name, email and the Owner role.
   Sign out works and returns you to the login page.
2. **Unapproved account**: use a Google account that is NOT on the list
   (or ask a friend with a spare account). Expected result: sign-in is
   refused — the login page shows an honest message that the account is not
   approved. No dashboard data is reachable.
3. **Suspended account**: set a friend's row to `status = 'suspended'` in
   the SQL Editor, then let them try again — access is refused everywhere,
   including for accounts that already existed.
4. **Session persistence**: reload the page while signed in — you stay
   signed in (the session is restored and re-checked against the allowlist).
5. **Database tests**: run the pgTAP suite in `supabase/tests/` (see the
   README there) to verify the RLS policies from the database side.

## Step 8 — Invite friends (until the administration stage)

Run in **SQL Editor → New query** (also included commented in
`supabase/owner-bootstrap.sql`):

```sql
INSERT INTO public.allowed_users (email, role, status, invited_at)
VALUES (lower(trim('friend.google.email@example.com')), 'student', 'invited', now())
ON CONFLICT (email) DO UPDATE SET status = 'invited', updated_at = now();
```

Their first approved Google sign-in flips them to `active` automatically.
Only the owner (you, via the SQL Editor) can change this list — the app and
the database make client-side edits impossible. A proper invitation screen
is planned for the administration stage.

---

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Google shows `redirect_uri_mismatch` | The callback URI in Google Cloud (4a.6) does not match the one shown in Supabase (4b.2). Copy it again, exactly. |
| Login page says the account is not approved | The allowlist has no `active`/`invited` row for that email. Run the bootstrap/invitation SQL with the exact Google address. |
| `Database error saving new user` | Same cause as above seen from the OAuth side: the sign-up trigger rejected the email because it is not on the allowlist. |
| The app says the key was rejected | `VITE_SUPABASE_PUBLISHABLE_KEY` must start with `sb_publishable_`. A `sb_secret_` or `eyJ` key is rejected by design — use the publishable key and rotate the secret if it was ever pasted somewhere public. |
| After sign-in you land back on login with a provider error | Google provider disabled in Supabase, or client ID/secret mismatch. Re-check Step 4. |
| Session lost on every reload | Site URL / Redirect URLs (Step 5) do not include the current origin. |
| Health check says the project is unreachable | Free-tier Supabase projects pause after inactivity — restore the project in the dashboard. |

## What Stage 2 deliberately does NOT include

- No invitation management UI (administration stage), no admin dashboard.
- No password login, no other OAuth providers, no public registration.
- No practice engines, no scoring, no storage buckets — later stages.
- The Settings page stays an honest "arrives in Stage 3" screen; the
  `user_preferences` table it will use is already created and protected.
