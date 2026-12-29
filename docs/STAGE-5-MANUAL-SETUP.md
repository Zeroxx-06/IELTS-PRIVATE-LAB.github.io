# STAGE 5 MANUAL SETUP — every action YOU need to perform

I am the coding agent; everything below marked **[AGENT — DONE]** was already
done by me and verified. You only perform the **[YOU]** steps. Total time:
about 10 minutes (plus a one-time Supabase CLI login if you have not done it
for earlier stages).

---

## 0. Already done for you [AGENT — DONE]

| Action | Where |
| --- | --- |
| Stage 5 audit | `docs/STAGE-5-AUDIT.md` |
| Database migration (tables, RLS, RPCs, storage bucket + policies) | `supabase/migrations/20261230120000_stage5_listening_module.sql` |
| All frontend code + tests | `src/` (see STAGE-5-IMPLEMENTATION.md) |
| Full verification (typecheck, lint, 273 tests, build, credential scan, 44 DB behavior checks) | see STAGE-5-COMPLETION-REPORT.md |
| Optional example band table | step 3 below (you choose whether to run it) |

No passwords, no OAuth secrets, no service-role keys are needed in chat —
everything below uses the Supabase Dashboard and the CLI with your own login.

---

## 1. [YOU — REQUIRED] Apply the Stage 5 migration

**Why:** the listening tables, security rules and functions do not exist in
your Supabase project until the migration is applied. Without it the app
shows "The listening tables or functions are missing…".

**Where:** PowerShell, in the project folder.

**Commands:**
```powershell
cd C:\path\to\IELTS-PRIVATE-LAB.github.io   # your local clone
npx.cmd supabase link --project-ref YOUR_PROJECT_REF   # skip if already linked
npx.cmd supabase db push
```
(YOUR_PROJECT_REF is the 20-character string in your Supabase Dashboard URL:
https://supabase.com/dashboard/project/`ref`.)

**Success looks like:** the output lists
`20261230120000_stage5_listening_module` and ends with
`Finished supabase db push.`

**Fix common errors:**
- `Access token not provided` → run `npx.cmd supabase login` first (browser opens).
- `remote migration missing` style errors → you skipped an earlier stage's
  migration; run `npx.cmd supabase migration list` and push again — migrations
  apply in order, never by hand in the SQL editor.

## 2. [YOU — REQUIRED] Verify the storage bucket exists

**Why:** audio uploads go to the private `listening-audio` bucket (created by
the migration, but worth a 30-second check).

**Where:** Supabase Dashboard → **Storage** (left sidebar).

**Success looks like:** a bucket named `listening-audio` marked **Private**
(no public badge). If you click it you should NOT see a public URL anywhere.

**Fix:** if it is missing, re-run step 1 (`npx.cmd supabase db push`). Do NOT
create the bucket by hand — the migration sets its limits and mime types.

## 3. [YOU — REQUIRED] Smoke-test the build locally

**Where:** PowerShell, project folder.

**Commands:**
```powershell
npm.cmd install          # only needed after pulling new code
npm.cmd run build
npm.cmd run dev
```

**Success looks like:** the build ends with `✓ built`; `npm run dev` prints a
local URL; opening it shows your dashboard after Google sign-in.

## 4. [YOU — REQUIRED] Create a first listening test (as owner)

**Where:** your app → sidebar **Listening tests** (visible only to owner/admin).

**Steps:**
1. Type a title → **Create draft** → **Open builder**.
2. Add a part ("Part 1 — Conversation").
3. **Upload audio** — any MP3/M4A you own the rights to, max 50 MiB.
   (Use your own file. Never upload copyrighted IELTS recordings.)
4. **Add questions** — pick from your published listening questions (create
   them first in **Question bank** if the list is empty; each needs an answer
   key or it cannot be published).
5. Click **Validate** — the panel must end with "Ready to publish — no issues
   found." (It lists exactly what is missing otherwise: audio, numbering
   gaps, missing keys.)
6. **Publish**.

**Success looks like:** the badge on the test flips to `published`.

**Fix common errors:**
- "Cannot publish: Part 1 … has no audio attached" → step 4.3 not done.
- "numbering_gap" → your first question's number is not 1; fix the
  "Next number" field.
- "answer_key_missing" → open that question in the Question bank and add its
  key.

## 5. [YOU — REQUIRED] Take the test as a student

**Where:** the app (any student account, or your own).

**Steps:** Listening → open the test → **Start practice session** → answer
something → watch for "all answers saved" → submit → read the results page.

**Success looks like:** a raw score, part-wise table, and (after submission)
review items. A `band` line appears ONLY if you configured step 6 — otherwise
it says "Band unavailable", which is correct behaviour.

## 6. [YOU — OPTIONAL] Configure the Listening band conversion

**Why:** the app never invents a band. Bands appear only with a configured
table (40-mark tests only).

**Where:** Supabase Dashboard → **SQL Editor** → New query → paste the SQL
from `docs/STAGE-5-SUPABASE-SETUP.md` §3 → **RUN**.

**Success looks like:** `INSERT 0 15`. Submissions of 40-mark tests now show
a band + "conversion table v1".

**Fix:** if you later want different boundaries, INSERT a new version
(`table_version = 2`, …) — never edit v1, so historical results keep their
original conversion.

## 7. [YOU — OPTIONAL] Enable exam replay rules you want
Each test's builder → Settings → "Examination replay limit (per part)".
Default 0 = standard IELTS (no replay). Practice replays are configured in
the same panel.

---

## Status summary

| Step | Required | Owner |
| --- | --- | --- |
| 1 Migration push | REQUIRED | you |
| 2 Bucket check | REQUIRED (30 s) | you |
| 3 Local build/dev | REQUIRED | you |
| 4 Create + publish a test | REQUIRED | you |
| 5 Student smoke test | REQUIRED | you |
| 6 Band table | optional | you |
| 7 Replay configuration | optional | you |
| Everything else (code, tests, docs, DB objects) | — | agent (done) |

Do NOT paste service-role keys, OAuth secrets or passwords anywhere in chat.
Nothing in Stage 5 needs them.
