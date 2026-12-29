# STAGE 5 DATABASE — Listening module schema

Migration: `supabase/migrations/20261230120000_stage5_listening_module.sql`
(apply with `supabase db push`). It is additive and safe to run on a project
that already has the Stage 2 + Stage 4 migrations.

## Tables

### public.listening_tests
| Column | Type | Notes |
| --- | --- | --- |
| id | uuid PK | `gen_random_uuid()` |
| title | text NOT NULL | 1–200 chars |
| description | text | |
| status | text NOT NULL default 'draft' | CHECK draft/published/archived — **no client UPDATE grant on this column**; changes go through `listening_set_test_status()` |
| test_type | text NOT NULL default 'academic' | Academic/GT label (Listening content is shared) |
| default_duration_seconds | integer NOT NULL default 1800 | CHECK 300–7200 |
| config | jsonb NOT NULL default '{}' | shape-checked by `private.listening_test_config_ok` (strict key whitelist) |
| created_by / updated_by / created_at / updated_at | uuid / timestamptz | |

Config keys: `review_policy` ('after_submission' | 'admin_only'),
`practice_replays_allowed` (bool), `practice_replay_limit` (0–10),
`exam_replay_limit` (0–10), `playback_speed_allowed` (bool),
`case_sensitive` (bool), `punctuation_sensitive` (bool),
`grace_seconds` (0–120, submit grace after expiry).

### public.listening_audio_assets
Metadata only — bytes live in the private `listening-audio` bucket.
`storage_path` UNIQUE, `mime_type` CHECK (MP3/M4A family), `byte_size`
CHECK (0, 50 MiB], optional `duration_seconds`, `title`.

### public.listening_test_parts
`test_id` FK → tests CASCADE, `part_number` CHECK 1–4, `title`,
`instructions`, `audio_asset_id` FK → assets ON DELETE SET NULL.
UNIQUE(test_id, part_number).

### public.listening_part_questions
`part_id` FK → parts CASCADE, `question_id` FK → **qb_questions ON DELETE
RESTRICT**, `question_number` CHECK 1–100 (number of the FIRST unit),
`marks_override` smallint NULL CHECK 1–40 (NULL = 1 mark per unit; set =
all-or-nothing record). UNIQUEs: (part_id, question_number) and
(part_id, question_id).

### public.listening_attempts
Server-authoritative. `student_id` DEFAULT auth.uid(), `mode` CHECK
practice/exam, `status` CHECK in_progress/submitted/expired/cancelled,
`started_at`, `expires_at` (**CHECK: expires_at = started_at +
make_interval(secs => duration_seconds)**), snapshot `duration_seconds`
(300–7200) + `grace_seconds` (0–120) + `config`, resume position
(`current_part`, `current_question`), results (`submitted_at`, `scored_at`,
`raw_score`, `total_marks`, `band_score`, `band_table_version`,
`result_summary` jsonb).
Partial UNIQUE index: one in-progress attempt per (student, test).

### public.listening_attempt_answers
UNIQUE(attempt_id, question_id); `response` jsonb (object) validated by the
BEFORE INSERT/UPDATE trigger `private.listening_attempt_response_shape_guard`
against the question's type. Rows exist only while the attempt is live (RLS).

### public.listening_attempt_events
Append-only audit: created / resumed / submitted / expired /
duplicate_submit_rejected. Students INSERT/SELECT own; managers SELECT all.

### public.listening_band_conversions
**Sealed** — RLS on, zero policies, all privileges revoked. Rows:
`(table_version, raw_min, raw_max, band)`; band lookup uses the highest
version and applies to 40-mark tests only. Ships EMPTY by design. Owners
manage rows via the SQL editor (see STAGE-5-MANUAL-SETUP.md).

## Functions (all SECURITY DEFINER, `search_path = ''`, strict grants)

| Function | Purpose |
| --- | --- |
| `private.qb_answer_shape_ok(type, jsonb)` | **Additive replacement** of the Stage 4 validator: mcq now also accepts `{selected_indices: [...]}` (distinct 0..7); everything else byte-identical, and the whole expression is wrapped `(...) is true` so NULL (junk keys) now REJECTS instead of silently passing. Existing single-answer keys stay valid. |
| `private.listening_test_config_ok(jsonb)` | Strict whitelist for test config (granted to authenticated — CHECK constraints run with caller privileges). |
| `private.listening_response_ok(text, jsonb)` | Response shape per type (NULL-safe). |
| `private.listening_attempt_response_shape_guard()` | Trigger on attempt_answers; rejects malformed responses with a safe message. |
| `private.listening_normalize_text(t, case, punct)` | Trim + collapse whitespace; punctuation + case per config. |
| `private.listening_unit_count(type, content)` | Gradeable units (mcq 1; matching/completions = items). |
| `public.listening_start_attempt(test, mode)` | Starts or resumes; computes expiry server-side; snapshots duration+config; event logged. |
| `public.listening_submit_attempt(attempt)` | **The scoring engine**: locks the row, idempotent, marks expired, scores per unit against protected keys, computes part-wise summary, band lookup (40-mark tests only), writes results, logs events. |
| `public.listening_attempt_review(attempt)` | Per-unit review; correct answers/explanations only after submission AND per review_policy; managers may always review. |
| `public.listening_validate_test(test)` | Publish-gate validation: parts, audio, numbering contiguity (per unit), module, published status, key presence + shape, word-limit warnings. |
| `public.listening_set_test_status(test, status)` | The ONLY path to publish/unpublish/archive; publishing requires zero validation errors. |

## Storage

Private bucket `listening-audio` (created/updated idempotently): 50 MiB limit,
mime allow-list = MP3/M4A + PNG/JPEG/WebP/SVG (maps & diagrams for
plan_map_labelling via `content.image_ref`).

storage.objects policies (identity via the same JWT helpers):
- SELECT: `bucket_id='listening-audio' AND is_active_approved()`
- INSERT/UPDATE/DELETE: `bucket_id='listening-audio' AND is_content_manager()`

No public URLs exist; playback uses short-lived signed URLs created by
authorized callers.

## Indexes

Status/module/type/test-type indexes on tests; FK indexes on parts, assembly,
answers, events; partial unique `listening_attempts_one_in_progress_idx` on
`(student_id, test_id) WHERE status='in_progress'`.

## Updating TypeScript types

`src/types/listening.ts` mirrors this schema by hand (the project convention —
same as Stage 4). If you change the migration, update the types in the same
commit; `tsc --noEmit` catches drift.
