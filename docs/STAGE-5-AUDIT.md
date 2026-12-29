# STAGE 5 AUDIT — IELTS Listening Examination Module

Date: 2026-12-29 · Auditor: implementation agent · Scope: full repository inspection
before any Stage 5 code was written, per the Stage 5 prompt ("FIRST ACTION:
AUDIT THE EXISTING PROJECT").

---

## 1. Existing functionality discovered (verified, not assumed)

Every claim below was verified by opening the actual file — not from a roadmap.

### Stage 0/1 — Foundation (verified)

| Item | Evidence |
| --- | --- |
| React 19 + Vite 8 + TypeScript strict + Tailwind 4 + React Router 7 | `package.json`, `vite.config.ts`, `tsconfig.json` |
| Node >= 24 enforced | `package.json` → `engines` |
| Design tokens (dark theme, accent `#C9F36A`, panels/borders/text/error) | `src/styles.css` |
| Reusable UI library (19 components): Button, Card, Badge, Input, Textarea, Select, Modal, ConfirmationDialog, DropdownMenu, Toast/useToast, Tabs, Spinner, Skeleton, ProgressBar, EmptyState, ErrorState, PageHeader, Tooltip, Logo | `src/components/ui/*` |
| Env validation: only `VITE_SUPABASE_URL` (https `*.supabase.co`) + `VITE_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_…`); secret keys rejected by name-based checks, values never logged | `src/lib/config/env.ts`, `src/lib/supabase/client.ts` |
| Credential scanner | `scripts/check-credentials.mjs` (`npm run scan:credentials`) |
| Layouts, navigation, lazy routes, ErrorBoundary, page-title hook | `src/layouts/*`, `src/routes/AppRoutes.tsx`, `src/hooks/*` |

### Stage 2 — Authentication & database security (verified)

| Item | Evidence |
| --- | --- |
| Google-only OAuth (PKCE, no email sign-up anywhere) | `src/auth/AuthContext.tsx`, `supabase/config.toml` |
| Sign-up gate: native "Before User Created" auth hook | `private.hook_before_user_created` in migration `20261228120000_private_auth_security.sql` |
| Sealed allowlist `public.allowed_users` (RLS on, zero policies, all table privileges revoked) | same migration, §12.1 |
| `public.profiles` (own-row RLS; email/id not updatable via column grants) | §12.2 |
| `public.user_preferences` (test_type / target_band 0–9 half steps / timezone, own-row RLS) | §3–4, §12.3 |
| Authorization helpers: `private.is_active_approved()` (SECURITY DEFINER, JWT-email identity, pinned `search_path=''`) and `public.get_my_access()` → `{approved, role, status}` | §11 |
| Shared `private.set_updated_at()` trigger | §5 |
| pgTAP suites for allowlist/hook, profiles, preferences RLS | `supabase/tests/*.sql` |

The Stage 3-era "Unable to connect to the server" Google sign-in problem was
addressed in Stage 3 (safe error mapping in `src/auth/authErrors.ts` + tests).
No unresolved authentication blocker exists in the current tree; the security
architecture is intact and was never disabled.

### Stage 3 — Dashboard & personal data (verified)

- Real personalized dashboard (no fake statistics) — `src/pages/Overview.tsx`,
  `src/components/dashboard/*`.
- Profile page/form, Preferences page/form — `src/pages/Profile.tsx`,
  `src/pages/Preferences.tsx`, `src/components/{profile,preferences}/*`.
- Data layer with safe error mapping — `src/lib/data/{profile,preferences,errors}.ts`;
  `describeDataError()` is the established failure-translation point.

### Stage 4 — Question bank & CMS (verified)

- Migration `supabase/migrations/20261229120000_stage4_question_bank.sql` creates:
  - `public.qb_passages` (+ immutable `qb_passage_versions`),
  - `public.qb_question_groups`,
  - `public.qb_questions` — module/type CHECK via `private.qb_module_type_ok()`,
    per-type content shape CHECK via `private.qb_content_shape_ok()`,
    DB-side `search_text` generated column,
  - `public.qb_answers` — **protected** answer keys + explanations: no student
    SELECT policy exists; students can never read it,
  - `public.qb_question_versions` — immutable publish snapshots **including the
    answer key**, readable only by owner/admin (`is_content_manager()`).
- Publishing/editing published content bumps `version` via SECURITY DEFINER
  triggers — history is never destroyed; future exam stages can reference a
  stable `(question_id, version)`.
- **Listening question types already banked** (`qb_module_type_ok`): `mcq`,
  `matching`, `plan_map_labelling`, `form_completion`, `note_completion`,
  `table_completion`, `flow_chart_completion`, `sentence_completion`,
  `short_answer` — exactly the nine types Stage 5 must render.
- Answer-key shapes (`private.qb_answer_shape_ok`):
  - `mcq` → `{selected_index: 0..7}` (single correct answer),
  - `matching` → `{mapping: {item_id: option_id}}`,
  - completion/short-answer/labelling → `{blanks: {blank_id: {accepted: [string]}}}`.
- Admin CMS: `QuestionBankPage` (search/filter/pagination), `QuestionEditorPage`
  (typed editors, unsaved-changes guard), `QuestionDetailPage`, `PassagesPage`,
  import/export with preview-confirm; all behind `RequireRole` +
  manager-only RLS. Real statistics via `qb_bank_stats()` (raises for
  non-managers).
- API conventions: `DataResult<T>`, shared `getSupabaseClient()`,
  `describeDataError()`, DB-side pagination/search, client validation that
  mirrors the DB CHECK constraints before every write.

## 2. Stage 5 dependency checklist (the 10 required verifications)

| # | Requirement | Status |
| --- | --- | --- |
| 1 | Authenticated student accounts | ✅ Stage 2 (allowlist + Google-only + PKCE) |
| 2 | Owner/admin permissions | ✅ Stage 4 `is_content_manager()` + `RequireRole` |
| 3 | Student profile & preferences | ✅ Stage 3 |
| 4 | Question-bank functionality | ✅ Stage 4 (normalized tables + API) |
| 5 | Question categories & types | ✅ 21 types incl. all 9 listening types |
| 6 | Content creation & editing | ✅ Stage 4 CMS + validation + versioning |
| 7 | Secure database access | ✅ RLS everywhere, column grants, protected keys |
| 8 | RLS policies | ✅ (Stage 2 + 4; Stage 5 must extend, not alter) |
| 9 | Existing storage conventions | ⚠️ None yet — Stage 4 deferred storage (`audio_ref` is a plain reference). Stage 5 introduces the FIRST private bucket |
| 10 | Reusable UI components | ✅ 19 components + design tokens |

## 3. Missing dependencies for Stage 5 (what must be created)

1. **No exam/test entity exists.** Stage 4 has questions, groups, passages —
   but no "test", "part" or question-assembly structure. Stage 5 adds
   `listening_tests`, `listening_test_parts`, `listening_part_questions`.
2. **No attempts/answers/events/scoring infrastructure.** Stage 5 adds
   `listening_attempts`, `listening_attempt_answers`, `listening_attempt_events`,
   `listening_band_conversions` + SECURITY DEFINER lifecycle/scoring RPCs.
3. **No Supabase Storage bucket or policies.** Stage 5 adds the private
   `listening-audio` bucket + storage RLS + upload UI.
4. **No exam UI** (player, renderers, navigator, timer, autosave, results) — all new.
5. **MCQ multi-correct**: Stage 4 keys only allow `{selected_index}`. Stage 5
   extends `qb_answer_shape_ok` ADDITIVELY to also accept `{selected_indices}`.
   Existing single-answer keys remain valid (no data migration needed).
6. **Map/plan images**: content validators do not reject extra keys, so
   `image_ref`/`markers` are added as optional content fields (type + client
   validation only — no Stage 4 migration break).
7. `describeDataError()` gains listening-specific cases (missing migration, etc.).

## 4. Database compatibility assessment

- New tables follow the established pattern: `revoke all … from public, anon,
  authenticated` → targeted column grants → RLS policies → `private.set_updated_at()`
  triggers → CHECK constraints backed by SECURITY DEFINER validators.
- `listening_part_questions.question_id → qb_questions(id) ON DELETE RESTRICT`:
  Stage 4 allows deleting DRAFT questions only, so RESTRICT never blocks a
  legitimate flow and protects live tests from dangling references.
- Students read **published** `qb_questions` directly for exam delivery; the
  manager-only `qb_question_versions` snapshots (which contain keys) are used
  **server-side only** by the scoring RPC. Students never need version access —
  no Stage 4 policy is weakened.
- Migrations are additive (`create table if not exists`, `create or replace
  function`, `drop policy if exists` + recreate); no existing table/column is
  altered destructively. The only Stage 4 object replaced is
  `private.qb_answer_shape_ok` (strictly additive extension, documented below).

## 5. Security concerns & decisions

| Concern | Decision |
| --- | --- |
| Answer keys before submission | Keys live only in `qb_answers` / versions (manager-only). Scoring runs in a SECURITY DEFINER RPC; review RPC serves keys only AFTER `status='submitted'` and only when the test config allows review |
| Students changing marks | Students get **no UPDATE privilege** on `listening_attempts` at all; score columns are written exclusively by the submit RPC |
| Timer integrity | `expires_at` is computed once from `started_at + duration_seconds` (snapshotted at start). Client countdown is cosmetic; server checks `now() <= expires_at + grace` |
| Cross-student access | Attempt RLS: `student_id = auth.uid()` (with the Stage 2 allowlist gate); admins read attempts through a manager policy |
| Expired attempts | Answer-write policy requires `status='in_progress' AND now() < expires_at + grace_seconds` |
| Audio privacy | Private bucket, no public URL; storage RLS: read = active approved member, write = content manager; uploads validated by MIME + size |
| Copyright | No IELTS recordings are bundled; admins upload only audio they are licensed to use (docs + upload screen state this) |
| Band scores | No conversion table is seeded as "official". Structure is provided; band shows only when an admin configures a table version; otherwise raw score + "band unavailable" |

## 6. Required implementation plan (executed in this stage)

1. Migration `20261230120000_stage5_listening_module.sql`: 8 tables + storage
   bucket + RLS + SECURITY DEFINER RPCs (`start`, `save_position`, `submit`
   incl. scoring, `review`, `validate_test`, `set_test_status`) + additive
   `qb_answer_shape_ok` extension + comments.
2. Optional, clearly-non-official band-conversion seed file (admin opt-in).
3. Types + API layer (`src/types/listening.ts`, `src/lib/listening/*`) on the
   shared client, `DataResult<T>` pattern, DB-side queries only.
4. Client scoring mirror (`scoring.ts`) for tests/preview — server stays authoritative.
5. Admin: Listening tests page + test builder (parts, question picker, audio
   upload/replace, validation panel, publish gate) integrated into the Stage 4
   CMS area and sidebar.
6. Student: Listening home (published tests + my attempts), instructions page,
   exam runner (parts, audio player, 9-type renderers, navigator, timer,
   autosave + offline buffer, mark-for-review, submit confirmation), results
   page (score, band-or-unavailable, part-wise, review per policy).
7. Tests: unit (scoring/normalization/timer/state), UI (renderers, runner
   flows with mocked API), pgTAP security suite (`listening_rls.test.sql`).
8. Documentation set (7 new docs + this audit) incl. beginner manual setup.
9. Full verification: typecheck, lint, all unit/UI tests, build, credential
   scan, migration SQL review; pgTAP documented for local `supabase test db`.

Stage 6+ (Reading/Writing/Speaking/mock engine) is explicitly NOT started.
