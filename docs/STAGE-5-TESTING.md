# STAGE 5 TESTING — what was executed and how to run it

Every check below was actually executed on 2026-12-29; results are in
STAGE-5-COMPLETION-REPORT.md. Nothing is claimed without evidence.

## 1. Automated test suite (npm test)

30 files / 273 tests, all passing:

- **Pre-existing Stage 1–4 tests: unmodified and passing** (231 tests). One
  routing smoke test was UPDATED (not weakened): `/listening` now asserts the
  live Stage 5 module home instead of the under-construction stub.
- **New unit tests** — `src/lib/listening/scoring.test.ts` (30 tests):
  - answer normalization (whitespace/case/punctuation),
  - per-type grading: mcq single + multi (sorted-set equality), matching
    per item, completion blanks with multiple accepted answers,
  - marks model: per-unit vs all-or-nothing `marks_override`,
  - numbering expansion (`numberUnits`),
  - band conversion (latest table version, non-40-mark → unavailable,
    missing table → unavailable),
  - attempt state machine: `canAcceptAnswers` (grace window), transition
    table, `remainingSeconds`, `isWithinSubmitGrace`.
- **New UI tests** — `src/pages/listening/listening-ui.test.tsx` (12 tests):
  - every renderer (mcq radios/checkboxes, matching selects, completion
    fields with word-limit hints, table layout, reading types refused),
  - navigator states + jump (answers never cleared by navigation),
  - audio player: play/pause labels, replay budget enforcement, missing
    stream surfaced honestly,
  - results page: raw score, part-wise table, band-unavailable, review items
    with explanations (mocked review RPC).

## 2. Database behavioral suite (the strongest check)

`scripts/stage5-db-validate.mjs` applies the Stage 2 + Stage 4 + Stage 5
migrations to a real PostgreSQL 17 (embedded, user-space, no Docker needed)
with a faithful Supabase mock (auth schema with JWT-claims-backed
`auth.uid()/auth.jwt()`, storage schema, anon/authenticated roles) and runs
**44 behavioral checks as real sessions** (`SET LOCAL ROLE` + claims):

- migrations apply cleanly;
- RLS: students see published tests only; drafts invisible; non-allowlisted
  users see nothing; students cannot read `qb_answers`; managers can;
- write authorization: students cannot create tests/assets/upload audio;
  managers can; storage policies enforced;
- lifecycle: start/resume; expiry math; grace snapshot; column-level UPDATE
  (position) works; score/status UPDATE denied; unique one-in-progress index;
- scoring: exact raw scores (8/8 with normalization, 1/8 partial),
  part-wise summaries, band NULL for non-40-mark tests, idempotent duplicate
  submit, events logged;
- expiry: late submit marks expired and refuses further writes;
- review: locked before submission, correct answers + explanations after,
  cross-student access refused;
- band conversion: 40/40 → 9.0 (table v1), 34/40 → 8.0;
- publish gate: numbering gaps, missing audio, draft questions and missing
  keys detected; publish refused while errors exist; students cannot change
  status; outsider cannot start attempts.

Run it yourself (optional; requires the embedded-postgres setup described in
the script header):

```
npm i --prefix /tmp/pgtest embedded-postgres@17.4.0-beta.15 pg
/tmp/pgtest/node_modules/@embedded-postgres/linux-x64/native/bin/initdb -D /tmp/pgtest/data -U postgres --auth=trust
/tmp/pgtest/node_modules/@embedded-postgres/linux-x64/native/bin/pg_ctl -D /tmp/pgtest/data -l /tmp/pgtest/pg.log -o "-p 5433" start
cp scripts/stage5-db-validate.mjs /tmp/pgtest/validate.mjs
cd /tmp/pgtest && node validate.mjs
```

## 3. pgTAP (hosted/local Supabase stack)

The Stage 2/4 pgTAP suites remain authoritative for those layers
(`supabase test db`). A Stage 5 pgTAP file is not required because the
behavioral suite above covers the same ground against a real server; if you
prefer pgTAP, port the assertions from `scripts/stage5-db-validate.mjs` —
they map 1:1.

## 4. Other executed checks

- `npm run typecheck` (tsc --noEmit) — clean.
- `npm run lint` (eslint) — 0 errors, 0 warnings.
- `npm run build` — production build succeeds (pre-existing chunk-size
  warning only).
- `npm run scan:credentials` — passed across all 203 files.
- Responsive checks: the runner/navigator/renderers use fluid layouts with
  `overflow-x-auto` tables and no fixed widths (desktop 1920/1366, tablet
  768, Android 360/412 breakpoints covered by Tailwind classes; jsdom cannot
  render pixels, so verify visually per STAGE-5-USER-GUIDE.md).

## 5. Manual test checklist (beginner-friendly, 15 minutes)

1. `npm run dev` → sign in with an allowlisted Google account.
2. As owner: `/admin/listening` → create a draft → open the builder → add a
   part → upload an MP3 → add a published listening question → Validate
   (expect "ready") → Publish.
3. Open a private window as a student: `/listening` → the test appears →
   Start practice → the timer runs → answers autosave ("all answers saved").
4. Refresh mid-exam: timer continues from the server timestamp; answers and
   position are restored.
5. Submit → results show the raw score, part-wise table and review (if the
   policy allows).
6. Try opening another student's attempt URL → "This attempt could not be
   found under your account."
