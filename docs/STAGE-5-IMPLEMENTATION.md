# STAGE 5 IMPLEMENTATION — IELTS Listening Examination Module

Date: 2026-12-29 · Status: implemented, tested, verified (see
STAGE-5-COMPLETION-REPORT.md for the full evidence list).

## 1. What Stage 5 adds

Stage 5 turns the Stage 4 question bank into a working Listening
examination module. It does NOT create a parallel question system: every
listening question is an existing `qb_questions` record assembled into a
test. Students get practice sessions and simulated examinations; owner/admin
get a test builder with a validation-gated publish flow.

### Student experience

| Route | Purpose |
| --- | --- |
| `/listening` | Home: published tests, resume-in-progress card, full attempt history |
| `/listening/:testId` | Instructions screen: real structure (parts, audio, numbering) + start Practice or Examination |
| `/listening/attempt/:id/run` | The examination runner (parts, audio, questions, navigator, timer, autosave) |
| `/listening/attempt/:id` | Results: raw score, part-wise performance, band (only if configured), review per policy |

### Owner/admin experience

| Route | Purpose |
| --- | --- |
| `/admin/listening` | Test list: create, duplicate, validate, publish/unpublish, archive, delete draft |
| `/admin/listening/:id` | Builder: settings, parts, audio upload, question assembly, validation panel |

The admin area sits behind the same `RequireRole` gate as the Stage 4 CMS;
RLS remains the real boundary.

## 2. Files created

- `supabase/migrations/20261230120000_stage5_listening_module.sql`
- `src/types/listening.ts`
- `src/lib/listening/constants.ts`
- `src/lib/listening/scoring.ts` (client mirror of the server scoring; server is authoritative)
- `src/lib/listening/api.ts`
- `src/components/listening/AudioPlayer.tsx`
- `src/components/listening/QuestionRenderers.tsx` (mcq single/multi, matching, plan/map + image, completion family incl. table + flow-chart layouts)
- `src/components/listening/QuestionNavigator.tsx`
- `src/pages/Listening.tsx` (replaced the Stage 1 stub)
- `src/pages/listening/TestInstructionsPage.tsx`
- `src/pages/listening/ExamRunnerPage.tsx`
- `src/pages/listening/AttemptResultsPage.tsx`
- `src/pages/admin/ListeningTestsPage.tsx`
- `src/pages/admin/ListeningTestBuilderPage.tsx`
- `src/pages/listening/listening-ui.test.tsx`
- `src/lib/listening/scoring.test.ts`
- `scripts/stage5-db-validate.mjs` (optional real-PostgreSQL behavioral harness)
- Docs: this file plus STAGE-5-{AUDIT,DATABASE,SECURITY,TESTING,SUPABASE-SETUP,USER-GUIDE,MANUAL-SETUP,COMPLETION-REPORT}.md

## 3. Files modified

- `src/routes/AppRoutes.tsx` — live listening routes + admin listening routes
- `src/types/navigation.ts` — Listening marked live; "Listening tests" admin entry
- `src/types/questionBank.ts` — ADDITIVE: `McqContent.multiple?`, `{selected_indices}` answer variant
- `src/lib/data/errors.ts` — listening-specific safe error messages
- `src/routes/AppRoutes.test.tsx` — one routing smoke test updated: `/listening` now
  renders the live module (the other stubs are still asserted)
- `README.md` — stage table row for Stage 5

## 4. Key design decisions

1. **Question assembly, not duplication.** `listening_part_questions` references
   `qb_questions(id) ON DELETE RESTRICT`. Stage 4 only allows deleting drafts,
   so live tests can never dangle.
2. **Units = numbered questions.** A form completion with 5 blanks contributes
   5 numbered questions (matching real IELTS numbering). `unitCount()` mirrors
   `private.listening_unit_count()` on both sides.
3. **Server-authoritative attempts.** `expires_at` is computed once
   (`started_at + duration`, enforced by a CHECK) from a snapshot; students get
   column-level UPDATE on `(current_part, current_question)` only. Score/lifecycle
   columns have NO client write path.
4. **Server-side scoring.** `listening_submit_attempt()` (SECURITY DEFINER,
   pinned search_path) reads the protected keys, scores per unit with the
   configured normalization, and is idempotent (duplicate submits return the
   stored result). Expired attempts are marked and refused.
5. **Band honesty.** `listening_band_conversions` ships EMPTY. Without a
   configured table the app shows the raw score and "band unavailable". An
   optional example seed (clearly marked non-official) is provided.
6. **Private audio.** One private bucket `listening-audio` (+ map images);
   no public URLs, signed URLs only, storage RLS mirrors the table helpers.
7. **Autosave.** Debounced upserts keyed `(attempt_id, question_id)`; save
   states are explicit (saving/saved/error/offline); offline changes stay
   buffered locally and flush on reconnect; newer local changes supersede
   stale requests.

## 5. What Stage 5 deliberately does NOT do

- No Reading/Writing/Speaking modules (Stages 6–8).
- No full mock-exam engine across modules (Stage 9) — but attempts already
  reference `(test, question, unit)` in a shape that a future engine can reuse.
- No AI scoring, no band estimation without a configured table, no payments,
  no new UI dependencies.
