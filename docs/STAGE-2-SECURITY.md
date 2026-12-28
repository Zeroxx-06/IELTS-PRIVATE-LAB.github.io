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
   │                           │  1. auth.users row created
   │                           │  2. TRIGGER checks the allowlist
   │                           │     - not listed   -> REJECT
   │                           │     - suspended    -> REJECT
   │                           │     - invited/active -> create profile,
   │                           │       default preferences, mark active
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
- `suspended` — no access anywhere: sign-up is rejected for new accounts,
  and RLS hides all private data from existing accounts.

The table is **fully sealed for clients**: RLS is enabled with **no
policies** AND all table privileges are revoked from `anon` and
`authenticated`. Even a compromised frontend cannot read, insert, update or
delete allowlist rows. The owner manages rows exclusively through the
Supabase SQL Editor (which runs as the `postgres` role), via
`supabase/owner-bootstrap.sql` until the administration stage ships an
invitation interface.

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

## 4. Authorization flow (two independent layers)

**Layer 1 — account gate (database trigger).** `trg_ielts_lab_on_auth_user_created`
fires on every new `auth.users` row and rejects accounts whose normalized
email is missing, not allowlisted, or suspended. Unapproved Google accounts
never become usable app accounts at all.

**Layer 2 — data gate (RLS).** Every private read/write in PostgreSQL goes
through `private.is_active_approved()`, a `SECURITY DEFINER` helper that
matches the JWT's email against the allowlist and requires `status =
'active'`. Even for accounts that existed before the trigger was installed
(or whose allowlist entry was later removed/suspended), the database itself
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
- Profile rows are created ONLY by the sign-up trigger; there is no INSERT
  privilege for clients, so profile creation cannot be bypassed or forged.
- Both tables reference `auth.users(id) ON DELETE CASCADE`.
- All three tables live in the exposed `public` schema and therefore have
  RLS enabled with explicit `to authenticated` policies; nothing relies on
  a broad `USING (true)`.

## 6. Row Level Security policies

| Table | Policy | Rule |
| --- | --- | --- |
| `profiles` | `profiles_select_own` | `id = auth.uid() AND is_active_approved()` |
| `profiles` | `profiles_update_own` | same for USING and WITH CHECK |
| `user_preferences` | `user_preferences_select_own` | `user_id = auth.uid() AND is_active_approved()` |
| `user_preferences` | `user_preferences_insert_own` | same (WITH CHECK) |
| `user_preferences` | `user_preferences_update_own` | same (USING + WITH CHECK) |
| `user_preferences` | `user_preferences_delete_own` | same |
| `allowed_users` | (no policies — table sealed) | — |

- Policies call the helper as `(select private.is_active_approved())` so it
  is evaluated once per statement (initplan), not per row.
- `private.is_active_approved()` is `SECURITY DEFINER`, `STABLE`, with
  `search_path = ''` pinned and all names schema-qualified; EXECUTE is
  revoked from `public`/`anon` and granted only to `authenticated`.
- It lives in the non-exposed `private` schema, so PostgREST cannot call it
  as an RPC endpoint.
- `public.get_my_access()` is the ONE intentionally exposed function: it
  derives identity from the JWT only, returns nothing for unapproved
  emails, and promotes `invited → active` on the first authenticated call
  (covering accounts created before the migration).

## 7. Trigger behavior summary

`private.handle_new_auth_user()` on `auth.users` (AFTER INSERT):

1. Normalizes the incoming email (lowercase, trim).
2. Rejects accounts with no email.
3. Rejects emails not on the allowlist (`P0001`, message contains
   "not approved" — surfaced by the app as a friendly explanation).
4. Rejects suspended emails.
5. Permits invited/active emails.
6. Creates the profile (idempotent — PK conflict does nothing).
7. Marks invited emails active and stamps `accepted_at`.
8. Creates default preferences (idempotent).

Known boundary: the trigger only sees NEW accounts. Accounts that already
existed when the migration ran are handled by layer 2 (RLS) and by the
`get_my_access()` promotion/denial logic — an old unapproved account can
authenticate but receives zero private data.

## 8. Protected routes

Public: `/login`, `/access-denied`.
Everything else (dashboard, listening, reading, writing, speaking, mock
exams, study plan, vocabulary, bookmarks, progress, settings) requires an
authorized session. While the initial lookup or the access check runs, a
neutral gate is shown — protected content never flashes. Unauthenticated
requests are redirected to `/login`; refused sessions see the access-denied
page in place (no redirect loops); sign-out returns to `/login`.

## 9. Secret-handling rules

- The **publishable key** (`VITE_SUPABASE_PUBLISHABLE_KEY`,
  `sb_publishable_…`) is public-facing by design; safety comes from RLS and
  least-privilege grants, not from hiding this key.
- A **secret key** (`sb_secret_…`) and **legacy JWT-style keys** (`eyJ…`)
  are rejected by the app's environment validation and must never enter any
  `VITE_` variable, `.env.local`, `.env.example`, source code or Git.
- The **Google client secret** is entered only in the Supabase dashboard's
  Google provider settings.
- `.env.local` is Git-ignored (verified); `.env` is additionally ignored and
  untracked so tooling values on the developer machine can never leak into
  the repository. Run `npm run scan:credentials` before every commit — it
  fails the commit if a real credential value appears in any file.
- No access tokens are written to the browser console anywhere in the
  codebase.

## 10. Unauthorized access handling

| Situation | Behaviour |
| --- | --- |
| Visitor with no session | Redirected to `/login`; protected content never renders. |
| Google account not on the allowlist | Sign-up rejected by the trigger; the login page explains it honestly. |
| Authenticated but not allowlisted (legacy account) | `get_my_access()` returns nothing → access-denied page; RLS independently returns zero private rows. |
| Suspended account | Access-denied page with the suspension explanation; all RLS policies deny. |
| Supabase unreachable | Neutral error gate with a real retry; no crash, no fake data. |
| Supabase not configured | The app stays on the safe SetupRequired page (Stage 1 behaviour); the login page explains required setup if reached directly. |

## 11. Known limitations (honest list)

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
4. **SQL tests require a live database.** The pgTAP suite runs in the
   owner's project (see `supabase/tests/`); it is not wired into CI.
5. **Owner SQL access is powerful by design.** The SQL Editor runs as
   `postgres`; the migration uses `SECURITY DEFINER` helpers with pinned
   `search_path` so client-facing paths stay safe regardless.
6. **Sessions live in browser storage.** Standard Supabase behaviour
   (localStorage). XSS remains the threat to defend against; React escapes
   output by default and no `dangerouslySetInnerHTML` is used.

## 12. Future security considerations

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
