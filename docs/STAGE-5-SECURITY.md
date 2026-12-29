# STAGE 5 SECURITY — Listening module

The Stage 5 threat model is the same as Stage 2/4: the browser is untrusted;
PostgreSQL RLS is the only real boundary; identity always comes from the
signed JWT via the sealed allowlist helpers.

## Guarantees (each one is tested — see STAGE-5-TESTING.md)

1. **Students never see answer keys.** Keys live only in `qb_answers` and the
   manager-only `qb_question_versions` snapshots. No student policy exists on
   either. Scoring happens inside `listening_submit_attempt()` (SECURITY
   DEFINER). Review data (correct answers + explanations) is served ONLY by
   `listening_attempt_review()`, ONLY for submitted attempts, and ONLY when
   the test's `review_policy = 'after_submission'` (or the caller is a
   manager). Expired attempts return the student's own responses without keys.
2. **Students cannot change marks or lifecycle.** `listening_attempts` has NO
   client UPDATE privilege except columns `(current_part, current_question)`;
   every score/lifecycle column is written exclusively by the RPC. Direct
   `UPDATE ... SET raw_score=...` fails with a privilege error before RLS.
3. **Students cannot access other students' attempts.** Row visibility:
   `student_id = auth.uid()` (+ active-allowlist check); managers see attempts
   for inspection. Answer rows follow the parent attempt.
4. **Expired attempts reject writes.** The answer INSERT/UPDATE/DELETE policy
   requires `status='in_progress' AND now() < expires_at + grace_seconds`.
   The submit RPC also refuses (and marks `expired`) beyond the same window.
   The CHECK `expires_at = started_at + duration` makes the expiry math
   tamper-proof.
5. **Unpublished tests are invisible.** Tests/parts/assembly use derived
   policies: published parent + active-allowlist (plus the manager branch so
   the builder can read its own drafts). `listening_start_attempt()` refuses
   anything not `status='published'`.
6. **Only managers manage.** Tests/parts/assembly/assets: INSERT/UPDATE/DELETE
   policies require `is_content_manager()`. Status changes ONLY via the RPC
   (clients have no UPDATE grant on `listening_tests.status`), and publishing
   requires zero validation errors.
7. **Only managers upload.** Storage policies: INSERT/UPDATE/DELETE on
   `listening-audio` objects require `is_content_manager()`; SELECT requires
   an active approved member. No public bucket, no public URLs — playback
   uses short-lived signed URLs (default 3600 s) that authorized users
   generate client-side.
8. **Non-allowlisted users see nothing.** Every student-facing policy adds
   `is_active_approved()`; the start RPC re-checks and refuses.
9. **One live attempt per test.** Partial unique index on
   `(student_id, test_id) WHERE status='in_progress'`; the start RPC resumes
   instead of duplicating.
10. **No credentials in the client.** Only the publishable key is used
    (`VITE_SUPABASE_PUBLISHABLE_KEY`); the credential scanner covers all
    files. Responses/keys never touch browser storage; the offline buffer
    keeps only the student's own answers in memory.

## Defense-in-depth details

- RPCs: SECURITY DEFINER + `search_path = ''` + fully qualified names +
  `REVOKE ALL FROM public, anon` + explicit `GRANT TO authenticated`.
  Identity inside is `auth.uid()` / `auth.jwt()` — never a parameter.
- The submit RPC takes a row lock (`FOR UPDATE`) — duplicate/racing submits
  are idempotent (they return the stored result) or rejected.
- The response-shape trigger runs on INSERT and UPDATE; a malformed response
  is rejected with a safe message before it can ever reach scoring.
- `qb_answer_shape_ok` is now NULL-safe (`(...) is true`): an mcq key with no
  expected fields REJECTS instead of silently passing (this tightens Stage 4
  too — verified additive; existing valid keys unchanged).
- Attempts reference `qb_questions ON DELETE RESTRICT`; Stage 4's own policy
  only permits deleting drafts, so live tests cannot dangle.

## What the frontend does (UX only)

`RequireRole` shapes the menus; the runner hides controls after expiry; the
timer is display-only. None of this is trusted — every rule above is enforced
by PostgreSQL, and the behavioral suite proves it with direct database access
bypassing the UI.
