# STAGE 5 COMPLETION REPORT — IELTS Listening Examination Module

Date: 2026-12-29 · Branch: `main` — synced to GitHub 2026-12-30 (merge commit
a06f91f: full Stage 1–5 history fast-forwarded over the remote lineage; all
19 pre-existing remote commits preserved, no force-push; remote tree verified
byte-identical, matching git tree SHA 60b3e733).

Every claim below maps to a check that was ACTUALLY EXECUTED. Nothing is
claimed as passed without the evidence listed in §7.

## 1. Implemented features

| Feature | Where |
| --- | --- |
| Listening home: published tests, resume card, attempt history | `src/pages/Listening.tsx` |
| Instructions screen with real structure + mode choice (practice / exam) | `src/pages/listening/TestInstructionsPage.tsx` |
| Examination runner: header (branding, part, mode, timer, audio + save status), audio player, question area, previous/next part, navigator, mark-for-review, clear answer, submit confirmation with unanswered warning | `src/pages/listening/ExamRunnerPage.tsx` |
| Audio player: practice (pause/resume/replay/speed) vs exam (configurable replay budget), loading/error/unsupported states, honest playback states | `src/components/listening/AudioPlayer.tsx` |
| All 9 listening question types | `src/components/listening/QuestionRenderers.tsx` |
| Question navigator (answered/unanswered/marked/current + jump) | `src/components/listening/QuestionNavigator.tsx` |
| Server-authoritative attempt lifecycle + autosave + offline buffer + resume | runner + `listening_attempts`/`_answers` RLS/RPCs |
| Server-side scoring: per-unit marks, multi-accepted answers, case/whitespace/punctuation normalization, multi-select scoring, matching scoring | `public.listening_submit_attempt()` + client mirror `src/lib/listening/scoring.ts` |
| Configurable, versioned band conversion — nothing invented; "band unavailable" without a table | `listening_band_conversions` + lookup |
| Results & review (part-wise, per-unit, explanations gated by policy) | `src/pages/listening/AttemptResultsPage.tsx` + `listening_attempt_review()` |
| Admin: test create/duplicate/validate/publish/unpublish/archive/delete-draft | `src/pages/admin/ListeningTestsPage.tsx` |
| Admin builder: settings, parts, audio upload/replace/preview, question assembly with numbering, map-image upload, validation panel | `src/pages/admin/ListeningTestBuilderPage.tsx` |
| Private audio storage: bucket + storage RLS + signed URLs (also hosts map images) | migration §2 + `getListeningAudioSignedUrl` |
| Test validation system with meaningful messages (publish gate) | `listening_validate_test()` + `listening_set_test_status()` |

## 2. Files created (18 code/test files + 9 docs)

Code/tests: see STAGE-5-IMPLEMENTATION.md §2 for the complete list.
Docs: STAGE-5-{AUDIT,IMPLEMENTATION,DATABASE,SECURITY,TESTING,SUPABASE-SETUP,
USER-GUIDE,MANUAL-SETUP,COMPLETION-REPORT}.md.

## 3. Files modified (6)

`src/routes/AppRoutes.tsx`, `src/types/navigation.ts`,
`src/types/questionBank.ts` (additive mcq multi types),
`src/lib/data/errors.ts`, `src/routes/AppRoutes.test.tsx` (one smoke test
updated for the live Listening page — strengthened, not weakened), `README.md`.

## 4. Database migration

`supabase/migrations/20261230120000_stage5_listening_module.sql` (~1,840 lines):
8 tables, 11 SECURITY DEFINER functions (incl. the additive
`qb_answer_shape_ok` extension), RLS on every table with the Stage 2/4
privilege pattern, response-shape trigger, updated_at triggers, 14 indexes
(incl. the one-in-progress partial unique index), storage bucket + 4 storage
policies, full inline COMMENT documentation. Additive only; no existing
Stage 1–4 object is altered destructively.

## 5. RLS / security changes (summary)

- Students: SELECT published tests/parts/assembly/questions; own attempts +
  answers (answers only while the attempt is live within grace); append-only
  events. NO write path to attempts (except resume columns), NO access to keys.
- Managers: full management of tests/parts/assembly/assets; attempts visible
  for inspection; status changes only via the validation-gated RPC.
- Everyone: `is_active_approved()` gates every student-facing policy.
- Storage: private bucket; SELECT = approved member; writes = manager.
- Verified by the 44-check behavioral suite (direct DB sessions — §7.2).

## 6. Manual setup required (owner)

1. `npx.cmd supabase db push` (REQUIRED) — applies the migration.
2. Verify the private `listening-audio` bucket exists (30 seconds).
3. Build + run locally; create and publish one test; student smoke test.
4. OPTIONAL: insert a band-conversion table version via the SQL editor
   (nothing invented — see STAGE-5-MANUAL-SETUP.md §3/§6).

## 7. Tests executed — ACTUAL results

### 7.1 Project checks (this workspace)
| Check | Command | Result |
| --- | --- | --- |
| TypeScript | `npx tsc --noEmit` | PASS (0 errors) |
| ESLint | `npm run lint` | PASS (0 errors, 0 warnings) |
| Unit/UI tests | `npm run test -- --no-file-parallelism` | **273/273 PASS (30 files)** — 231 pre-existing (one routing smoke test updated: Listening is live) + 30 scoring unit + 12 listening UI |
| Production build | `npm run build` | PASS (✓ built in ~570 ms; pre-existing chunk-size warning only) |
| Credential scan | `npm run scan:credentials` | PASS — "no real credential values found across 203 files" |

### 7.2 Database behavioral suite — `scripts/stage5-db-validate.mjs`
Real PostgreSQL 17 (embedded, user-space) + faithful Supabase mock; three
migrations applied in order; sessions simulated with `SET LOCAL ROLE` +
JWT claims. **Result: 44/44 PASS.** Highlights:
- migrations apply cleanly; bucket created; storage policies enforced;
- students see only published tests; drafts and non-allowlisted users invisible;
- students cannot read `qb_answers` (0 rows) — managers can (44);
- students cannot create tests/assets or upload audio; managers can;
- mcq multi keys: `{selected_indices:[0,2]}` accepted, duplicates rejected;
- malformed responses rejected by the shape trigger; well-formed accepted;
- start/resume: expiry math exact (1800 s), grace snapshot, one-in-progress
  unique index enforced;
- scoring: 8/8 perfect run with normalization (" smith ", "7.30 pm" vs
  "7:30 pm"), 1/8 partial run with exact correct/incorrect/unanswered counts,
  part-wise summaries correct, band NULL for the non-40-mark test;
- score/status writes by students: privilege-denied;
- duplicate submit: idempotent (same result, `duplicate: true`);
- events: created + submitted logged;
- cross-student: attempt invisible, answers unmodifiable (0 rows), review refused;
- expiry: late submit → status expired, further writes refused;
- review: locked before submission; after submission returns correct answers,
  correctness flags and explanations;
- band: 40/40 → 9.0 (v1), 34/40 → 8.0;
- publish gate: numbering gap + missing audio + draft question + missing key
  detected; publish refused while errors exist; students cannot change status;
  outsiders cannot start attempts.

### 7.3 Not executed (and therefore not claimed)
- Browser pixel-level responsive screenshots (jsdom cannot render) — the
  layouts are built from the existing responsive design system; verify
  visually per STAGE-5-TESTING.md §5 checklist.
- pgTAP for Stage 5 (the behavioral suite covers the same ground on a real
  server; porting guide in STAGE-5-TESTING.md §3).

## 8. Known issues / limitations
1. Audio is streamed via 1-hour signed URLs; a very long exam (> 1 h in one
   part view) could need a page refresh to renew — reload recovers everything.
2. Map/diagram markers are listed beside the image (responsive-safe);
   click-to-position on the image arrives later.
3. Band conversion requires a configured table; without one the raw score
   shows (by design, never invented).
4. The admin builder's "next number" is a manual field; the validator catches
   mistakes at publish time.
5. RESOLVED 2026-12-30: GitHub sync completed — remote history preserved
   (fast-forward merge, tip d5b7aae); the bundle fallback was never needed.
   Remaining owner-side steps are the live-database items in §6.

## 9. Is Stage 5 ready for real use?
Yes for private, invitation-only use **after** the owner performs the
required manual steps in §6 (live-database migration, bucket check, one
published test, student smoke test). Security boundaries are enforced and tested in
PostgreSQL; the examination behaviour (timer, autosave, expiry, idempotent
submit) is server-authoritative.

Stage 6 (Reading) has NOT been started, per the stage boundary. STOP here.
