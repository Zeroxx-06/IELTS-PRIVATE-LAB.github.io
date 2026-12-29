# USER GUIDE — IELTS LAB — PRIVATE EDITION

> **Status: Stage 3.** This guide covers only what actually exists. Each
> stage that ships user-facing functionality extends it.

## Sign in

- Open the app and press **Continue with Google**. Only accounts the owner
  has put on the private access list can get in — everyone else sees an
  honest "not approved" screen. No password is ever entered here.

## The dashboard (Overview)

- You are greeted by your **real first name** (from your profile), with
  today's date shown in **your saved timezone** and your real avatar.
- Chips under the greeting show your role, IELTS test type and target
  band. If something is not set yet, a link takes you straight to the
  fix.
- **Preparation overview** lists your test type, target band, timezone and
  membership date. Missing values say "Not set" — nothing is invented.
- **Learning progress** and **Recent activity** are honest: until the
  examination engine is built there are no scores, so these sections say
  "No completed tests yet" instead of showing fake numbers.
- **Quick access** jumps to Listening, Reading, Writing, Speaking, Mock
  Exams, Vocabulary, Flashcards and the Study Plan. Cards for modules
  that are not built yet carry their stage badge and say "Coming in a
  future stage".
- **Study tools** link to the planner, bookmarks, progress, your profile,
  preferences and settings.
- The **System status** card at the bottom shows a live reachability check
  of your Supabase project.

## My profile (sidebar → Workspace → My profile)

- Shows your account exactly as the database sees it: name, email, role
  (granted by the owner's private access list), sign-in method and the
  date you became a member.
- You can edit **your name** and **avatar image URL** and press Save —
  changes are stored in Supabase and survive a refresh. There is
  deliberately no way to edit your email or role anywhere in the app.

## Learning preferences (sidebar → Insights → Preferences)

- **IELTS test type** — Academic or General Training.
- **Target band score** — every valid IELTS band from 0.0 to 9.0 in 0.5
  steps.
- **Timezone** — pick yours from the grouped list; the whole app then
  shows dates in this timezone.
- Press **Save preferences** — you get a confirmation toast, and the
  values persist in your private database row (reload to verify).

## Settings (sidebar → Insights → Settings)

- **Profile tab** — the same name/avatar editor as the profile page.
- **Preferences tab** — the same preferences editor.
- **Account tab** — read-only facts (email, sign-in method, role, member
  since, user id), the appearance note (dark theme only for now) and the
  **Sign out** button. Sign out really ends your Supabase session after a
  confirmation; if it cannot be completed you stay signed in and see why.
- Owners and admins see a note that administration tools arrive in Stage
  10 — no admin area exists yet, and none is faked.

## What you cannot do yet (honestly)

- Practice Listening, Reading, Writing or Speaking, take mock exams, or
  build vocabulary/flashcards (Stages 4-9) — those pages explain which
  stage will build them.
- See real scores, trends or streaks — they will appear after your first
  completed test (the examination engine arrives in Stage 4).
- Manage other users (Stage 10).
