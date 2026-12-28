# Stage 2 — Security architecture

This document describes exactly how IELTS LAB — PRIVATE EDITION protects
access and data in Stage 2, what is enforced where, and what the known
limitations are. It is written for the owner (and any future maintainer) to
be able to audit the system without reading every line of code.

---

## 1. Authentication flow (Google-only)

```
Browser                    Supabase Auth              Google
   │  Continue with Google     │                         │
   │──────────────────────────>│  redirect to Google     │
   │                           │────────────────────────>│
   │                           │   account chosen        │
   │                           │<────────────────────────│
   │                           │  1. BEFORE USER CREATED HOOK
   │                           │     (native auth hook, calls
   │                           │      private.hook_before_user_created)
   │                           │     - not allowlisted -> REJECT 403,
   │                           │       NO account is created
   │                           │     - suspended -> REJECT 403
   │                           │     - invited/active -> allow
   │                           │  2. auth.users row created; the
   │                           │     CONSTRUCTIVE trigger creates the
   │                           │     profile + default preferences and
   │                           │     completes pending invitations
   │                           │     (it NEVER rejects or grants)
   │<──────────────────────────│  3. session (PKCE) returned to app
   │
   │  4. app calls get_my_access()  (identity from the JWT only)
   │     - no row      -> access-denied screen
   │     - suspended   -> access-denied screen
   │     - invited/active -> load OWN profile -> dashboard
```

Properties:

- Only Google sign-in exists. No email/password, no magic links, no other
  providers, no public registration — by product decision and by absence of
  any code path for them.
- The OAuth flow uses **authorization code + PKCE**
  (`flowType: "pkce"`), so no tokens travel through URLs.
- Session persistence is on (`persistSession`, `autoRefreshToken`); a reload
  restores the session and the app re-checks authorization against the
  database.
- The frontend never stores or displays tokens; no token values are logged.

## 2. The private email allowlist

`public.allowed_users` is the single authoritative list of who may enter:

| Column | Meaning |
| --- | --- |
| `email` | normalized (lowercase, trimmed), unique |
| `role` | `owner` \| `admin` \| `student` (default `student`) |
| `status` | `invited` \| `active` \| `suspended` (default `invited`) |
| `invited_at` / `accepted_at` | invitation and first-approval timestamps |

Semantics:

- `invited` — approved email, first Google sign-in still pending. The first
  successful authentication marks it `active` and stamps `accepted_at`.
- `active` — full access.
- `suspended` — no access anywhere: the hook rejects new sign-ups for
  suspended emails, and RLS hides all private data from existing accounts.

The table is **fully sealed for clients**: RLS is enabled with **no
policies** AND all table privileges are revoked from `anon` and
`authenticated`. Even a compromised frontend cannot read, insert, update or
delete allowlist rows. The owner manages rows exclusively through **data
changes** (`supabase/owner-bootstrap.sql`) run in the Supabase SQL Editor
or via `supabase db query` — both run as the `postgres` role. Schema
changes never happen there: they are version-controlled migrations applied
with the Supabase CLI (see section 12).

Nobody can approve or promote themselves: there is no frontend code path
and no database privilege to do it (verified by
`supabase/tests/allowed_users_rls.test.sql`).

## 3. Roles

| Role | Meaning in Stage 2 |
| --- | --- |
| `owner` | The platform owner. Same access as members today; administration powers arrive in the administration stage. |
| `admin` | Reserved for trusted helpers; no additional Stage 2 privileges are granted yet. |
| `student` | Approved friends. Access to their own data only. |

- The role lives ONLY in `allowed_users`. `profiles` deliberately has no
  role column, so there is nothing to escalate there.
- Roles are never read from user-editable metadata and never accepted from
  the frontend. The app receives its role from the database function
  `get_my_access()`.

## 4. Authorization flow (independent layers)

**Layer 1 — account gate (native "Before User Created" auth hook).**
Supabase Auth calls `private.hook_before_user_created(event jsonb)` before
a new user row is created, for every signup path — including Google OAuth
sign-ins that would create a new account. It rejects (HTTP 403, user is
NEVER created) when the normalized email is missing, not on the allowlist,
or suspended; it returns `{}` (allow) for `invited`/`active` emails. The
rejection happens BEFORE an account exists — this is Supabase's preferred
signup-restriction mechanism, not a trigger on `auth.users`.

**Layer 2 — data gate (RLS).** Every private read/write in PostgreSQL goes
through `private.is_active_approved()`, a `SECURITY DEFINER` helper that
matches the JWT's email against the allowlist and requires `status =
'active'`. Even for accounts that existed before the hook was enabled (or
whose allowlist entry was later removed/suspended), the database itself
refuses to return private data.

**User-experience layer (frontend).** `ProtectedRoute` renders protected
routes only for sessions that `get_my_access()` approves, shows neutral
gates while loading/checking, redirects unauthenticated visitors to
`/login`, and renders an honest access-denied page otherwise. The frontend
gate shapes the experience; it is explicitly NOT the security boundary.

## 5. Database schema

| Table | Purpose | Client privileges |
| --- | --- | --- |
| `public.allowed_users` | The allowlist (see above) | NONE (revoked + no RLS policies) |
| `public.profiles` | One row per approved member: id → auth.users, email, full_name, avatar_url, timestamps | SELECT own row; UPDATE `full_name`, `avatar_url` only |
| `public.user_preferences` | test_type (`academic`/`general_training`), target_band (0.0–9.0 in 0.5 steps, DB-checked), timezone | SELECT/INSERT/UPDATE/DELETE own row only; `user_id` never updatable |

- `profiles.email` and `profiles.id` are immutable for users through
  **column-level grants** — a forbidden UPDATE fails with a privilege error
  before any policy is even evaluated.
- Profile rows are created ONLY by the constructive auth.users trigger and
  the idempotent self-heal inside `get_my_access()`; there is no INSERT
  privilege for clients, so profile creation cannot be bypassed or forged.
- Both tables reference `auth.users(id) ON DELETE CASCADE`.
- All three tables live in the exposed `public` schema and therefore have
  RLS enabled with explicit `to authenticated` policies; nothing relies on
  a broad `USING (true)`.

## 6. SECURITY DEFINER helpers in the private schema

All helpers live in the **`private` schema**, which PostgREST does not
expose (the Data API publishes `public` only) and whose USAGE is revoked
from client roles. Every helper:

- is `SECURITY DEFINER` (or an invoker trigger function) with
  **`search_path = ''` pinned** and all object names fully qualified, so
  search_path manipulation cannot hijack anything;
- has `EXECUTE` explicitly revoked from `public`/`anon`/`authenticated`
  (Postgres grants EXECUTE to PUBLIC by default), except
  `private.is_active_approved()`, which RLS needs under `authenticated`.

| Function | Purpose |
| --- | --- |
| `private.hook_before_user_created(jsonb)` | The native auth hook body (section 4). Executable ONLY by `supabase_auth_admin`. |
| `private.handle_new_auth_user()` | The constructive `auth.users` trigger body (section 7). |
| `private.accept_invitation(text)` | Flips an `invited` allowlist row to `active`, stamps `accepted_at` once. |
| `private.ensure_member_rows(uuid, text, text, text)` | Idempotent profile + default-preferences creation. Creates rows only — never grants privileges, never invents roles. |
| `private.is_active_approved()` | RLS predicate: JWT email is allowlisted AND `active`. |
| `public.get_my_access()` | The ONE intentionally exposed RPC: app-facing access check (section 8). |

## 7. Sign-up gate (hook) vs constructive trigger

`private.hook_before_user_created(event jsonb)` — called by Supabase Auth
BEFORE a new user row exists:

1. Normalizes the incoming email (`event->'user'->>'email'`, lower + trim).
2. Rejects blank emails (fail closed, 403).
3. Rejects emails not on the allowlist (403, message contains
   "not approved" — the app maps that phrase to a friendly explanation).
4. Rejects suspended emails (403, "suspended by the owner").
5. Allows `invited` and `active` emails with `{}`.
6. Any unexpected error → reject (fail closed).

`private.handle_new_auth_user()` — the trigger on `auth.users`
(AFTER INSERT) is purely constructive and NEVER rejects:

1. Normalizes the email; exits silently for unapproved/suspended emails
   (defense in depth — the hook is the gate).
2. Completes a pending invitation (`invited → active`, `accepted_at`).
3. Creates the profile + default preferences (idempotent via
   `private.ensure_member_rows`). It grants nothing and invents no roles —
   `profiles` has no role column at all.

Known boundary: the trigger only sees NEW accounts, and the hook only runs
on sign-up attempts. Accounts that already existed when the migration ran
are handled by layer 2 (RLS) and by the `get_my_access()` self-heal — an
old unapproved account can authenticate but receives zero private data.

## 8. get_my_access() — the app-facing check

Called by the app after sign-in via `supabase.rpc('get_my_access')`.
Identity comes ONLY from the JWT. Returns an empty result when the caller
is not on the allowlist ("no row" = "not approved"). On the first
authenticated call it also:

- promotes an `invited` email to `active` (invitation acceptance), and
- self-heals a missing profile row for active accounts that predate the
  constructive trigger (same idempotent member rows, no roles, no grants).

This covers exactly one real scenario: an account created before the
migration was applied, which the owner later allowlists.

## 9. Protected routes

Public: `/login`, `/access-denied`.
Everything else (dashboard, listening, reading, writing, speaking, mock
exams, study plan, vocabulary, bookmarks, progress, settings) requires an
authorized session. While the initial lookup or the access check runs, a
neutral gate is shown — protected content never flashes. Unauthenticated
requests are redirected to `/login`; refused sessions see the access-denied
page in place (no redirect loops); sign-out returns to `/login`.

## 10. Secret-handling rules

- The **publishable key** (`VITE_SUPABASE_PUBLISHABLE_KEY`,
  `sb_publishable_…`) is public-facing by design; safety comes from RLS and
  least-privilege grants, not from hiding this key.
- A **secret key** (`sb_secret_…`) and **legacy JWT-style keys** (`eyJ…`)
  are rejected by the app's environment validation and must never enter any
  `VITE_` variable, `.env.local`, `.env.example`, source code or Git.
- The **Google client secret** is entered only in the Supabase dashboard's
  Google provider settings.
- `supabase/config.toml` is committed and contains **no secrets** — it only
  tells the CLI where migrations/tests live and how the local stack boots.
  The CLI's local artifacts (`supabase/.temp`, `supabase/.branches`,
  `supabase/.env`) are git-ignored.
- `.env.local` is Git-ignored (verified); `.env` is additionally ignored and
  untracked so tooling values on the developer machine can never leak into
  the repository. Run `npm run scan:credentials` before every commit — it
  fails the commit if a real credential value appears in any file.
- No access tokens are written to the browser console anywhere in the
  codebase.

## 11. Unauthorized access handling

| Situation | Behaviour |
| --- | --- |
| Visitor with no session | Redirected to `/login`; protected content never renders. |
| Google account not on the allowlist | Sign-up rejected by the Before User Created hook BEFORE any account exists; the login page explains it honestly. |
| Hook disabled or misconfigured (misconfiguration) | An unapproved account could be created by Supabase Auth, but `get_my_access()` returns nothing and RLS refuses every private row — the app stays fail-closed. Re-enable the hook (setup guide, Step 3). |
| Authenticated but not allowlisted (legacy account) | `get_my_access()` returns nothing → access-denied page; RLS independently returns zero private rows. |
| Suspended account | Access-denied page with the suspension explanation; all RLS policies deny. |
| Supabase unreachable | Neutral error gate with a real retry; no crash, no fake data. |
| Supabase not configured | The app stays on the safe SetupRequired page (Stage 1 behaviour); the login page explains required setup if reached directly. |

## 12. Migration & schema-change discipline

- Every schema change is a file in `supabase/migrations/`, committed to Git
  and applied with the Supabase CLI (`supabase db push`; review with
  `--dry-run` and `supabase migration list` first).
- The SQL Editor is used for **data only** (allowlist bootstrap,
  invitations, suspensions) and read-only verification queries — never for
  schema changes, so the CLI-tracked migration history stays truthful.
- The hook *enablement* is Dashboard configuration (Authentication →
  Hooks), documented step by step in `docs/STAGE-2-SUPABASE-SETUP.md`,
  Step 3. The function body it points to is version-controlled in the
  migration.
- Migrations are never applied automatically to the real project by this
  repo's tooling; the owner reviews and runs `supabase db push`.

## 13. Known limitations (honest list)

1. **JWT email identity.** Authorization matches the JWT's `email` claim.
   If an allowlisted person ever transfers their Google address to someone
   else (via Google account email change), that someone would inherit access
   — a real-world edge case outside our control. A later hardening can bind
   `allowed_users` to the immutable Supabase user id at first sign-in.
2. **Roles are declared but not yet used for features.** `admin` grants no
   extra privileges in Stage 2 (least privilege by default).
3. **No rate limiting / brute-force protection of our own.** Supabase Auth
   provides baseline protection; advanced throttling arrives with the
   administration stage if ever needed.
4. **SQL tests need a database.** The pgTAP suite runs locally via
   `supabase test db` (Docker + CLI) or against the linked project; it is
   not wired into CI. A 53-assertion equivalent smoke suite was executed
   locally in a sandbox Postgres stub during development — the pgTAP suite
   itself still needs one owner run (see `supabase/tests/README.md`).
5. **Auth hook platform limits.** Postgres hooks have ~2 seconds to run
   (single indexed lookup here — fine) and auth hooks are available on Free
   and Pro plans. The hook only fires for sign-ups that would CREATE an
   account; it does not re-run on later sign-ins — current authorization is
   always re-checked by RLS and `get_my_access()` instead.
6. **Owner SQL access is powerful by design.** The SQL Editor runs as
   `postgres`; the migration uses `SECURITY DEFINER` helpers with pinned
   `search_path` so client-facing paths stay safe regardless.
7. **Sessions live in browser storage.** Standard Supabase behaviour
   (localStorage). XSS remains the threat to defend against; React escapes
   output by default and no `dangerouslySetInnerHTML` is used.

## 14. Future security considerations

- Bind allowlist rows to `auth.users.id` after first sign-in (id-based
  identity instead of email).
- Add an audit table (who invited/changed what, when) in the administration
  stage.
- Consider Supabase custom access token claims for role materialization if
  future stages need role checks inside RLS without extra joins.
- Rotate the publishable key if it is ever pasted into a public place (it
  is safe, but rotation is cheap).
- Re-verify RLS after every new table (Stage 3+): enable RLS, revoke broad
  grants, add explicit policies — same patterns as this stage.
