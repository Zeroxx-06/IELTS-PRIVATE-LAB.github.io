-- ===========================================================================
-- IELTS LAB — PRIVATE EDITION
-- Stage 2: OWNER BOOTSTRAP — add the owner's own Google email
--
-- File:    supabase/owner-bootstrap.sql
-- Run in:  Supabase Dashboard -> SQL Editor -> New query
--          (AFTER the Stage 2 migration has been applied — see
--           docs/STAGE-2-SUPABASE-SETUP.md, Step 3)
--
-- WHY THIS MUST RUN BEFORE THE FIRST SIGN-IN
--   The Stage 2 trigger on auth.users REJECTS any account whose email is
--   not on this allowlist, and the application denies every account that
--   is not an active allowlist entry. If you try to sign in before running
--   this file with YOUR real Google email, sign-in will be refused — that
--   is the security working as intended, not a bug.
--
-- WHAT TO CHANGE
--   Replace YOUR_GOOGLE_EMAIL (two occurrences: the INSERT value and the
--   conflict guard) with your actual Google address, exactly as you use it
--   for "Sign in with Google". Do NOT add anyone else's address here.
--
-- HOW FRIENDS ARE ADDED LATER
--   Insert their email with role 'student' and status 'invited' (see the
--   commented statement at the bottom). Their first approved Google
--   sign-in flips them to 'active' automatically. An invitation
--   management screen is planned for the administration stage — until
--   then, the SQL Editor is the only way in, by design.
--
-- SECURITY NOTES
--   * Never run SQL from untrusted sources; this file is the only
--     bootstrap statement the project needs.
--   * The frontend can never execute this operation: the
--     public.allowed_users table has no client privileges at all.
--   * If you ever need to remove someone's access entirely, set their row
--     to status 'suspended' (they will be denied everywhere, including
--     existing sessions at the next check) or delete the row (existing
--     accounts lose all data access immediately via RLS).
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Owner bootstrap — replace YOUR_GOOGLE_EMAIL with your real Google email.
-- ---------------------------------------------------------------------------
INSERT INTO public.allowed_users (
  email,
  role,
  status,
  invited_at
)
VALUES (
  lower(trim('YOUR_GOOGLE_EMAIL')),
  'owner',
  'active',
  now()
)
ON CONFLICT (email)
DO UPDATE SET
  role      = 'owner',
  status    = 'active',
  updated_at = now();

-- Verify it worked (the address below must show YOUR email, lowercased):
SELECT email, role, status, accepted_at
FROM public.allowed_users
ORDER BY created_at ASC;

-- ---------------------------------------------------------------------------
-- OPTIONAL — invite a friend later (one row per approved person).
-- Replace friend.google.email@example.com with their REAL Google address,
-- exactly as they will use it for "Sign in with Google".
-- ---------------------------------------------------------------------------
-- INSERT INTO public.allowed_users (
--   email,
--   role,
--   status,
--   invited_at
-- )
-- VALUES (
--   lower(trim('friend.google.email@example.com')),
--   'student',
--   'invited',
--   now()
-- )
-- ON CONFLICT (email)
-- DO UPDATE SET
--   status     = 'invited',
--   updated_at = now();
