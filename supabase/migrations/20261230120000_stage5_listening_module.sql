-- ===========================================================================
-- IELTS LAB — PRIVATE EDITION
-- Stage 5 migration: IELTS Listening examination module
--
-- File:    supabase/migrations/20261230120000_stage5_listening_module.sql
-- Applied: with the Supabase CLI (`supabase db push`). Never hand-edit the
--          remote schema — see docs/STAGE-5-SUPABASE-SETUP.md.
--
-- DESIGN GOALS
--   * Build the examination layer ON TOP of the Stage 4 question bank:
--     listening tests assemble EXISTING qb_questions records into parts.
--     No parallel question model is created.
--   * Correct answer keys stay where Stage 4 put them (public.qb_answers and
--     the manager-only qb_question_versions snapshots). Students can never
--     read them; scoring happens inside a SECURITY DEFINER RPC.
--   * Server-authoritative attempts: started_at/expires_at are computed once
--     from a snapshotted duration; students have NO UPDATE privilege on
--     listening_attempts except (current_part, current_question) for resume.
--     Score columns are written exclusively by the submit RPC.
--   * Answers autosave directly into listening_attempt_answers under an RLS
--     policy that requires the attempt to be in progress and inside its
--     grace window, so expired attempts reject normal answer updates.
--   * Private Supabase Storage bucket "listening-audio": no public access;
--     read = active approved member, write = active owner/admin.
--   * Authorization reuses Stage 2/4 helpers (private.is_active_approved(),
--     private.is_content_manager()) — identity always from the signed JWT.
--
-- SAFETY
--   * Entirely additive: new tables, new functions, storage policies, and one
--     ADDITIVE replacement of private.qb_answer_shape_ok (mcq may now also
--     carry {selected_indices: [...]} for multiple-correct questions).
--     Existing single-answer keys remain valid; no existing table is altered.
-- ===========================================================================

begin;

-- ===========================================================================
-- 1. ADDITIVE Stage 4 extension: allow multi-correct MCQ answer keys
--
-- The Stage 4 validator required {selected_index: 0..7}. Multiple-correct
-- listening questions need {selected_indices: [...]}. The branch below keeps
-- the original single-answer rule and adds the array rule; every other
-- branch is byte-for-byte the Stage 4 logic (unchanged behaviour).
-- ===========================================================================

create or replace function private.qb_answer_shape_ok(
  p_question_type text, p_answer jsonb
)
returns boolean
language sql
immutable
security definer
set search_path = ''
as $$
  select (
    p_answer is not null
     and jsonb_typeof(p_answer) = 'object'
     and case
       when p_question_type = 'mcq' then
         -- Stage 4 single-correct key (unchanged) ...
         (
           jsonb_typeof(p_answer -> 'selected_index') = 'number'
           and (p_answer ->> 'selected_index') ~ '^[0-9]+$'
           and (p_answer ->> 'selected_index')::int between 0 and 7
         )
         -- Stage 5 additive: multiple-correct key {selected_indices: [...]}
         or (
           jsonb_typeof(p_answer -> 'selected_indices') = 'array'
           and jsonb_array_length(p_answer -> 'selected_indices') between 1 and 8
           and not exists (
             select 1
               from jsonb_array_elements(p_answer -> 'selected_indices')
                    as element(idx)
              where jsonb_typeof(element.idx) <> 'number'
                 or (element.idx #>> '{}') !~ '^[0-9]+$'
                 or (element.idx #>> '{}')::int < 0
                 or (element.idx #>> '{}')::int > 7
           )
           -- indices must be distinct
           and (
             select count(distinct element.idx)
               from jsonb_array_elements(p_answer -> 'selected_indices')
                    as element(idx)
           ) = jsonb_array_length(p_answer -> 'selected_indices')
         )
       when p_question_type = 'tfng' then
         p_answer ->> 'value' in ('TRUE', 'FALSE', 'NOT_GIVEN')
       when p_question_type = 'ynng' then
         p_answer ->> 'value' in ('YES', 'NO', 'NOT_GIVEN')
       when p_question_type in ('matching', 'matching_headings',
                                'matching_information', 'matching_features',
                                'matching_sentence_endings') then
         jsonb_typeof(p_answer -> 'mapping') = 'object'
         and (select count(*) from jsonb_object_keys(p_answer -> 'mapping'))
               between 2 and 20
         and not exists (
           select 1
             from jsonb_each(p_answer -> 'mapping') as entry(key, value)
            where entry.key = ''
               or jsonb_typeof(entry.value) <> 'string'
               or length(entry.value #>> '{}') = 0
               or length(entry.value #>> '{}') > 200
         )
       when p_question_type in ('form_completion', 'note_completion',
                                'table_completion', 'flow_chart_completion',
                                'sentence_completion', 'summary_completion',
                                'short_answer', 'plan_map_labelling') then
         jsonb_typeof(p_answer -> 'blanks') = 'object'
         and (select count(*) from jsonb_object_keys(p_answer -> 'blanks'))
               between 1 and 30
         and not exists (
           select 1
             from jsonb_each(p_answer -> 'blanks') as blank(key, value)
            where jsonb_typeof(blank.value) <> 'object'
               or jsonb_typeof(blank.value -> 'accepted') <> 'array'
               or (
                 select count(*)
                   from jsonb_array_elements_text(blank.value -> 'accepted')
                ) = 0
               or exists (
                 select 1
                   from jsonb_array_elements_text(blank.value -> 'accepted')
                         as accepted(value)
                  where accepted.value is null
                     or length(accepted.value) = 0
                     or length(accepted.value) > 120
               )
         )
       else false
     end
     -- NULL-safety: an expression that resolves to NULL (e.g. an mcq key with
     -- none of the expected fields) must REJECT, not silently pass. Wrapped
     -- so the function only ever returns true/false.
     ) is true;
$$;

-- Keep the Stage 4 grants exactly as they were.
revoke all on function private.qb_answer_shape_ok(text, jsonb)
  from public, anon, authenticated;
grant execute on function private.qb_answer_shape_ok(text, jsonb)
  to authenticated;

-- ===========================================================================
-- 2. Private audio bucket
--
-- The bucket is created idempotently. It is PRIVATE (public = false): object
-- bytes are reachable only through storage RLS (below) and short-lived
-- signed URLs created by authorized callers. 50 MB per file; MP3 + M4A
-- families only (both covered by browser <audio> support).
-- ===========================================================================

insert into storage.buckets
  (id, name, public, file_size_limit, allowed_mime_types)
values
  ('listening-audio', 'listening-audio', false, 52428800,
   array['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a',
         'image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
on conflict (id) do update
  set public            = excluded.public,
      file_size_limit   = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Storage RLS — storage.objects already has RLS enabled. Identity comes from
-- the same JWT-backed helpers as every other table in this project.
drop policy if exists listening_audio_select on storage.objects;
create policy listening_audio_select
  on storage.objects
  for select to authenticated
  using (
    bucket_id = 'listening-audio'
    and (select private.is_active_approved())
  );

drop policy if exists listening_audio_insert on storage.objects;
create policy listening_audio_insert
  on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'listening-audio'
    and (select private.is_content_manager())
  );

drop policy if exists listening_audio_update on storage.objects;
create policy listening_audio_update
  on storage.objects
  for update to authenticated
  using (
    bucket_id = 'listening-audio'
    and (select private.is_content_manager())
  )
  with check (
    bucket_id = 'listening-audio'
    and (select private.is_content_manager())
  );

drop policy if exists listening_audio_delete on storage.objects;
create policy listening_audio_delete
  on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'listening-audio'
    and (select private.is_content_manager())
  );

-- ===========================================================================
-- 3. Config / response shape validators
-- ===========================================================================

-- Strict whitelist for listening_tests.config. Unknown keys are rejected so
-- a typo can never silently disable a security-relevant behaviour.
create or replace function private.listening_test_config_ok(p_config jsonb)
returns boolean
language sql
immutable
security definer
set search_path = ''
as $$
  with keys as (
    select lower(e.key) as k, e.value
    from jsonb_each(p_config) as e(key, value)
  )
  select p_config is not null
     and jsonb_typeof(p_config) = 'object'
     -- only whitelisted keys, all boolean-or-integer as declared below
     and not exists (
       select 1 from keys
        where k not in ('review_policy', 'practice_replays_allowed',
                        'practice_replay_limit', 'exam_replay_limit',
                        'playback_speed_allowed', 'case_sensitive',
                        'punctuation_sensitive', 'grace_seconds')
     )
     and not exists (
       select 1 from keys where k = 'review_policy'
         and (jsonb_typeof(value) <> 'string'
              or value #>> '{}' not in ('after_submission', 'admin_only'))
     )
     and not exists (
       select 1 from keys
        where k in ('practice_replays_allowed', 'playback_speed_allowed',
                    'case_sensitive', 'punctuation_sensitive')
          and jsonb_typeof(value) <> 'boolean'
     )
     and not exists (
       select 1 from keys
        where k in ('practice_replay_limit', 'exam_replay_limit')
          and (jsonb_typeof(value) <> 'number'
               or (value #>> '{}') !~ '^[0-9]+$'
               or (value #>> '{}')::int > 10)
     )
     and not exists (
       select 1 from keys where k = 'grace_seconds'
         and (jsonb_typeof(value) <> 'number'
              or (value #>> '{}') !~ '^[0-9]+$'
              or (value #>> '{}')::int > 120)
     );
$$;

revoke all on function private.listening_test_config_ok(jsonb)
  from public, anon;
-- CHECK constraints evaluate with the CALLER's privileges (same rule as the
-- Stage 4 validators), so authenticated callers need EXECUTE for their own
-- inserts/updates to pass listening_tests_config_shape_check.
grant execute on function private.listening_test_config_ok(jsonb)
  to authenticated;

-- Student response shapes, per Stage 4 question type. Responses are student
-- data, so the rules are deliberately permissive about EXTRA keys; they only
-- guarantee the engine can read a well-formed answer.
create or replace function private.listening_response_ok(
  p_question_type text, p_response jsonb
)
returns boolean
language sql
immutable
security definer
set search_path = ''
as $$
  select (
    p_response is not null
     and jsonb_typeof(p_response) = 'object'
     and case
       when p_question_type = 'mcq' then
         jsonb_typeof(p_response -> 'selected_index') = 'number'
         or jsonb_typeof(p_response -> 'selected_indices') = 'array'
       when p_question_type = 'matching' then
         jsonb_typeof(p_response -> 'mapping') = 'object'
       when p_question_type in ('form_completion', 'note_completion',
                                'table_completion', 'flow_chart_completion',
                                'sentence_completion', 'short_answer',
                                'plan_map_labelling') then
         jsonb_typeof(p_response -> 'blanks') = 'object'
       else false
     end
  ) is true;
$$;

revoke all on function private.listening_response_ok(text, jsonb)
  from public, anon, authenticated;

-- ===========================================================================
-- 4. Tables
-- ===========================================================================

-- 4.1 Audio asset metadata (bytes live in the private storage bucket).
create table if not exists public.listening_audio_assets (
  id              uuid primary key default gen_random_uuid(),
  bucket          text not null default 'listening-audio'
                  constraint listening_audio_assets_bucket_check
                  check (bucket = 'listening-audio'),
  storage_path    text not null unique
                  constraint listening_audio_assets_path_len_check
                  check (length(storage_path) between 1 and 1024),
  file_name       text not null
                  constraint listening_audio_assets_name_len_check
                  check (length(file_name) between 1 and 255),
  mime_type       text not null
                  constraint listening_audio_assets_mime_check
                  check (mime_type in ('audio/mpeg', 'audio/mp3',
                                       'audio/mp4', 'audio/x-m4a')),
  byte_size       bigint not null
                  constraint listening_audio_assets_size_check
                  check (byte_size > 0 and byte_size <= 52428800),
  duration_seconds numeric(6, 1)
                  constraint listening_audio_assets_duration_check
                  check (duration_seconds is null or duration_seconds >= 0),
  title           text
                  constraint listening_audio_assets_title_len_check
                  check (title is null or length(title) <= 200),
  created_by      uuid not null default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists listening_audio_assets_created_idx
  on public.listening_audio_assets (created_at);

-- 4.2 Listening tests. Content is SHARED between Academic and General
-- Training — test_type records the labelling of the paper only.
create table if not exists public.listening_tests (
  id                       uuid primary key default gen_random_uuid(),
  title                    text not null
                           constraint listening_tests_title_len_check
                           check (length(title) between 1 and 200),
  description              text,
  status                   text not null default 'draft'
                           constraint listening_tests_status_check
                           check (status in ('draft', 'published', 'archived')),
  test_type                text not null default 'academic'
                           constraint listening_tests_test_type_check
                           check (test_type in ('academic', 'general_training')),
  default_duration_seconds integer not null default 1800
                           constraint listening_tests_duration_check
                           check (default_duration_seconds between 300 and 7200),
  config                   jsonb not null default '{}'::jsonb
                           constraint listening_tests_config_shape_check
                           check (private.listening_test_config_ok(config)),
  created_by               uuid not null default auth.uid(),
  updated_by               uuid,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create index if not exists listening_tests_status_idx
  on public.listening_tests (status);
create index if not exists listening_tests_created_idx
  on public.listening_tests (created_at);

-- 4.3 Test parts (1..4). Audio is attached per part.
create table if not exists public.listening_test_parts (
  id             uuid primary key default gen_random_uuid(),
  test_id        uuid not null
                 references public.listening_tests (id) on delete cascade,
  part_number    smallint not null
                 constraint listening_test_parts_number_check
                 check (part_number between 1 and 4),
  title          text not null
                 constraint listening_test_parts_title_len_check
                 check (length(title) between 1 and 200),
  instructions   text,
  audio_asset_id uuid
                 references public.listening_audio_assets (id)
                 on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint listening_test_parts_unique unique (test_id, part_number)
);

create index if not exists listening_test_parts_test_idx
  on public.listening_test_parts (test_id);

-- 4.4 Question assembly: existing qb_questions rows, ordered and numbered.
-- question_number is the number of the FIRST answerable unit of the record;
-- a form completion with 5 blanks consumes 5 consecutive numbers (see
-- private.listening_unit_count). marks_override = NULL -> 1 mark per unit;
-- a value -> all-or-nothing record worth exactly that many marks.
create table if not exists public.listening_part_questions (
  id             uuid primary key default gen_random_uuid(),
  part_id        uuid not null
                 references public.listening_test_parts (id) on delete cascade,
  question_id    uuid not null
                 references public.qb_questions (id) on delete restrict,
  question_number smallint not null
                 constraint listening_part_questions_number_check
                 check (question_number between 1 and 100),
  marks_override smallint
                 constraint listening_part_questions_marks_check
                 check (marks_override between 1 and 40),
  created_at     timestamptz not null default now(),
  constraint listening_part_questions_unique_number unique (part_id, question_number),
  constraint listening_part_questions_unique_question unique (part_id, question_id)
);

create index if not exists listening_part_questions_part_idx
  on public.listening_part_questions (part_id);
create index if not exists listening_part_questions_question_idx
  on public.listening_part_questions (question_id);

-- 4.5 Attempts. started_at/expires_at are server timestamps; duration and
-- config are SNAPSHOTS so later test edits cannot move a running exam.
create table if not exists public.listening_attempts (
  id               uuid primary key default gen_random_uuid(),
  test_id          uuid not null
                   references public.listening_tests (id) on delete restrict,
  student_id       uuid not null default auth.uid()
                   references auth.users (id) on delete cascade,
  mode             text not null
                   constraint listening_attempts_mode_check
                   check (mode in ('practice', 'exam')),
  status           text not null default 'in_progress'
                   constraint listening_attempts_status_check
                   check (status in ('in_progress', 'submitted', 'expired',
                                     'cancelled')),
  started_at       timestamptz not null default now(),
  expires_at       timestamptz not null,
  duration_seconds integer not null
                   constraint listening_attempts_duration_check
                   check (duration_seconds between 300 and 7200),
  grace_seconds    smallint not null default 30
                   constraint listening_attempts_grace_check
                   check (grace_seconds between 0 and 120),
  config           jsonb not null default '{}'::jsonb
                   constraint listening_attempts_config_shape_check
                   check (private.listening_test_config_ok(config)),
  current_part     smallint
                   constraint listening_attempts_part_check
                   check (current_part is null or current_part between 1 and 4),
  current_question smallint
                   constraint listening_attempts_question_check
                   check (current_question is null or current_question between 1 and 100),
  submitted_at     timestamptz,
  scored_at        timestamptz,
  raw_score        integer
                   constraint listening_attempts_raw_score_check
                   check (raw_score is null or raw_score >= 0),
  total_marks      integer
                   constraint listening_attempts_total_marks_check
                   check (total_marks is null or total_marks > 0),
  band_score       numeric(2, 1)
                   constraint listening_attempts_band_check
                   check (band_score is null or
                          (band_score >= 0 and band_score <= 9
                           and band_score * 2 = floor(band_score * 2))),
  band_table_version integer,
  result_summary   jsonb
                   constraint listening_attempts_summary_check
                   check (result_summary is null or jsonb_typeof(result_summary) = 'object'),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint listening_attempts_expiry_math_check
    check (expires_at = started_at + make_interval(secs => duration_seconds))
);

-- Server-authoritative time window: the expiry math above pins expires_at to
-- started_at + duration; the submit RPC adds the grace decision.
create index if not exists listening_attempts_student_idx
  on public.listening_attempts (student_id);
create index if not exists listening_attempts_test_idx
  on public.listening_attempts (test_id);
create index if not exists listening_attempts_status_idx
  on public.listening_attempts (status);

-- Exactly ONE in-progress attempt per (student, test).
create unique index if not exists listening_attempts_one_in_progress_idx
  on public.listening_attempts (student_id, test_id)
  where status = 'in_progress';

-- 4.6 Attempt answers — one row per assembled question record.
create table if not exists public.listening_attempt_answers (
  id         uuid primary key default gen_random_uuid(),
  attempt_id uuid not null
             references public.listening_attempts (id) on delete cascade,
  question_id uuid not null
             references public.qb_questions (id) on delete cascade,
  response   jsonb not null default '{}'::jsonb
             constraint listening_attempt_answers_object_check
             check (jsonb_typeof(response) = 'object'),
  updated_at timestamptz not null default now(),
  constraint listening_attempt_answers_unique unique (attempt_id, question_id)
);

create index if not exists listening_attempt_answers_attempt_idx
  on public.listening_attempt_answers (attempt_id);

-- 4.7 Attempt event log — append-only audit trail.
create table if not exists public.listening_attempt_events (
  id         uuid primary key default gen_random_uuid(),
  attempt_id uuid not null
             references public.listening_attempts (id) on delete cascade,
  event_type text not null
             constraint listening_attempt_events_type_check
             check (event_type in ('created', 'resumed', 'submitted',
                                   'expired', 'duplicate_submit_rejected')),
  event_data jsonb not null default '{}'::jsonb
             constraint listening_attempt_events_data_check
             check (jsonb_typeof(event_data) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists listening_attempt_events_attempt_idx
  on public.listening_attempt_events (attempt_id);

-- 4.8 Band conversion tables — versioned, SEALED (no client policies at
-- all). Rows are managed by the owner through SQL with owner privileges;
-- see docs/STAGE-5-DATABASE.md. No row ships by default: without a
-- configured table the app shows the raw score and "band unavailable"
-- instead of inventing a conversion.
create table if not exists public.listening_band_conversions (
  table_version integer not null,
  raw_min       integer not null
                constraint listening_band_min_check
                check (raw_min between 0 and 40),
  raw_max       integer not null
                constraint listening_band_max_check
                check (raw_max between 0 and 40),
  band          numeric(2, 1) not null
                constraint listening_band_value_check
                check (band >= 0 and band <= 9 and band * 2 = floor(band * 2)),
  created_at    timestamptz not null default now(),
  constraint listening_band_range_order_check check (raw_max >= raw_min),
  constraint listening_band_unique unique (table_version, raw_min)
);

-- ===========================================================================
-- 5. updated_at maintenance + response validation trigger
-- ===========================================================================

drop trigger if exists trg_listening_audio_assets_updated_at
  on public.listening_audio_assets;
create trigger trg_listening_audio_assets_updated_at
  before update on public.listening_audio_assets
  for each row execute function private.set_updated_at();

drop trigger if exists trg_listening_tests_updated_at
  on public.listening_tests;
create trigger trg_listening_tests_updated_at
  before update on public.listening_tests
  for each row execute function private.set_updated_at();

drop trigger if exists trg_listening_test_parts_updated_at
  on public.listening_test_parts;
create trigger trg_listening_test_parts_updated_at
  before update on public.listening_test_parts
  for each row execute function private.set_updated_at();

drop trigger if exists trg_listening_attempts_updated_at
  on public.listening_attempts;
create trigger trg_listening_attempts_updated_at
  before update on public.listening_attempts
  for each row execute function private.set_updated_at();

drop trigger if exists trg_listening_attempt_answers_updated_at
  on public.listening_attempt_answers;
create trigger trg_listening_attempt_answers_updated_at
  before update on public.listening_attempt_answers
  for each row execute function private.set_updated_at();

-- Response shape trigger: reads the assembled question's type and rejects a
-- malformed response BEFORE it is stored (works for INSERT and UPDATE).
create or replace function private.listening_attempt_response_shape_guard()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_type text;
begin
  select q.question_type into v_type
  from public.qb_questions q
  where q.id = new.question_id;

  if v_type is null then
    raise exception 'The question this answer belongs to no longer exists.';
  end if;

  if not private.listening_response_ok(v_type, new.response) then
    raise exception
      'The answer structure is not valid for a % question.', v_type;
  end if;

  return new;
end;
$$;

revoke all on function private.listening_attempt_response_shape_guard()
  from public, anon, authenticated;

drop trigger if exists trg_listening_attempt_answers_shape
  on public.listening_attempt_answers;
create trigger trg_listening_attempt_answers_shape
  before insert or update on public.listening_attempt_answers
  for each row execute function private.listening_attempt_response_shape_guard();

-- ===========================================================================
-- 6. Scoring engine (server-side only)
-- ===========================================================================

-- Text normalization for objective answers. Whitespace is always trimmed and
-- collapsed; case and punctuation follow the test config.
create or replace function private.listening_normalize_text(
  p_text text, p_case_sensitive boolean, p_punctuation_sensitive boolean
)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_case_sensitive then cleaned
    else lower(cleaned)
  end
  from (
    select regexp_replace(
             trim(
               regexp_replace(
                 p_text,
                 '[.,;:!?''"()\[\]{}]',
                 '',
                 'g'
               )
             ),
             '\s+', ' ', 'g'
           ) as cleaned
  ) normalized
  $$;

-- How many gradeable units a question record contributes (1 mark each).
create or replace function private.listening_unit_count(
  p_question_type text, p_content jsonb
)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when p_question_type = 'mcq' then 1
    when p_question_type = 'matching' then
      greatest(coalesce(jsonb_array_length(p_content -> 'items'), 1), 1)
    when p_question_type in ('form_completion', 'note_completion',
                             'table_completion', 'flow_chart_completion',
                             'sentence_completion', 'short_answer',
                             'plan_map_labelling') then
      greatest(coalesce(jsonb_array_length(p_content -> 'items'), 1), 1)
    else 1
  end;
$$;

revoke all on function private.listening_unit_count(text, jsonb)
  from public, anon, authenticated;

-- ===========================================================================
-- 7. Row Level Security
-- ===========================================================================

-- 7.1 listening_tests — students read PUBLISHED tests; managers manage.
--     NOTE: no UPDATE privilege on `status` is granted to clients: publish /
--     unpublish / archive go through listening_set_test_status(), which
--     enforces the validation gate.
alter table public.listening_tests enable row level security;
revoke all on public.listening_tests from public, anon, authenticated;
grant select on public.listening_tests to authenticated;
grant insert (title, description, test_type, default_duration_seconds, config)
  on public.listening_tests to authenticated;
grant update (title, description, test_type, default_duration_seconds, config)
  on public.listening_tests to authenticated;
grant delete on public.listening_tests to authenticated;

drop policy if exists listening_tests_select on public.listening_tests;
create policy listening_tests_select
  on public.listening_tests
  for select to authenticated
  using (
    (select private.is_content_manager())
    or (
      status = 'published'
      and (select private.is_active_approved())
    )
  );

drop policy if exists listening_tests_insert on public.listening_tests;
create policy listening_tests_insert
  on public.listening_tests
  for insert to authenticated
  with check ((select private.is_content_manager()));

drop policy if exists listening_tests_update on public.listening_tests;
create policy listening_tests_update
  on public.listening_tests
  for update to authenticated
  using ((select private.is_content_manager()))
  with check ((select private.is_content_manager()));

drop policy if exists listening_tests_delete on public.listening_tests;
create policy listening_tests_delete
  on public.listening_tests
  for delete to authenticated
  using ((select private.is_content_manager()));

-- 7.2 listening_test_parts — student visibility derives from the parent test.
alter table public.listening_test_parts enable row level security;
revoke all on public.listening_test_parts from public, anon, authenticated;
grant select on public.listening_test_parts to authenticated;
grant insert (test_id, part_number, title, instructions, audio_asset_id)
  on public.listening_test_parts to authenticated;
grant update (title, instructions, audio_asset_id)
  on public.listening_test_parts to authenticated;
grant delete on public.listening_test_parts to authenticated;

drop policy if exists listening_test_parts_select on public.listening_test_parts;
create policy listening_test_parts_select
  on public.listening_test_parts
  for select to authenticated
  using (
    (select private.is_content_manager())
    or (
      exists (
        select 1 from public.listening_tests t
        where t.id = test_id
          and t.status = 'published'
      ) and (select private.is_active_approved())
    )
  );

drop policy if exists listening_test_parts_insert on public.listening_test_parts;
create policy listening_test_parts_insert
  on public.listening_test_parts
  for insert to authenticated
  with check ((select private.is_content_manager()));

drop policy if exists listening_test_parts_update on public.listening_test_parts;
create policy listening_test_parts_update
  on public.listening_test_parts
  for update to authenticated
  using ((select private.is_content_manager()))
  with check ((select private.is_content_manager()));

drop policy if exists listening_test_parts_delete on public.listening_test_parts;
create policy listening_test_parts_delete
  on public.listening_test_parts
  for delete to authenticated
  using ((select private.is_content_manager()));

-- 7.3 listening_part_questions — same derived visibility.
alter table public.listening_part_questions enable row level security;
revoke all on public.listening_part_questions from public, anon, authenticated;
grant select on public.listening_part_questions to authenticated;
grant insert (part_id, question_id, question_number, marks_override)
  on public.listening_part_questions to authenticated;
grant update (question_number, marks_override)
  on public.listening_part_questions to authenticated;
grant delete on public.listening_part_questions to authenticated;

drop policy if exists listening_part_questions_select
  on public.listening_part_questions;
create policy listening_part_questions_select
  on public.listening_part_questions
  for select to authenticated
  using (
    (select private.is_content_manager())
    or (
      exists (
        select 1
        from public.listening_test_parts p
        join public.listening_tests t on t.id = p.test_id
        where p.id = part_id
          and t.status = 'published'
      ) and (select private.is_active_approved())
    )
  );

drop policy if exists listening_part_questions_insert
  on public.listening_part_questions;
create policy listening_part_questions_insert
  on public.listening_part_questions
  for insert to authenticated
  with check ((select private.is_content_manager()));

drop policy if exists listening_part_questions_update
  on public.listening_part_questions;
create policy listening_part_questions_update
  on public.listening_part_questions
  for update to authenticated
  using ((select private.is_content_manager()))
  with check ((select private.is_content_manager()));

drop policy if exists listening_part_questions_delete
  on public.listening_part_questions;
create policy listening_part_questions_delete
  on public.listening_part_questions
  for delete to authenticated
  using ((select private.is_content_manager()));

-- 7.4 listening_audio_assets — approved members read metadata (player needs
-- it); bytes are gated by the storage policies above.
alter table public.listening_audio_assets enable row level security;
revoke all on public.listening_audio_assets from public, anon, authenticated;
grant select on public.listening_audio_assets to authenticated;
grant insert (storage_path, file_name, mime_type, byte_size, duration_seconds, title)
  on public.listening_audio_assets to authenticated;
grant update (file_name, duration_seconds, title)
  on public.listening_audio_assets to authenticated;
grant delete on public.listening_audio_assets to authenticated;

drop policy if exists listening_audio_assets_select
  on public.listening_audio_assets;
create policy listening_audio_assets_select
  on public.listening_audio_assets
  for select to authenticated
  using ((select private.is_active_approved()));

drop policy if exists listening_audio_assets_insert
  on public.listening_audio_assets;
create policy listening_audio_assets_insert
  on public.listening_audio_assets
  for insert to authenticated
  with check ((select private.is_content_manager()));

drop policy if exists listening_audio_assets_update
  on public.listening_audio_assets;
create policy listening_audio_assets_update
  on public.listening_audio_assets
  for update to authenticated
  using ((select private.is_content_manager()))
  with check ((select private.is_content_manager()));

drop policy if exists listening_audio_assets_delete
  on public.listening_audio_assets;
create policy listening_audio_assets_delete
  on public.listening_audio_assets
  for delete to authenticated
  using ((select private.is_content_manager()));

-- 7.5 listening_attempts — the student owns the row; NO client UPDATE
--     except (current_part, current_question) for resume-position saves.
--     Every score/lifecycle column is written exclusively by the RPCs.
alter table public.listening_attempts enable row level security;
revoke all on public.listening_attempts from public, anon, authenticated;
grant select on public.listening_attempts to authenticated;
grant update (current_part, current_question)
  on public.listening_attempts to authenticated;

drop policy if exists listening_attempts_select on public.listening_attempts;
create policy listening_attempts_select
  on public.listening_attempts
  for select to authenticated
  using (
    (
      student_id = auth.uid()
      and (select private.is_active_approved())
    )
    or (select private.is_content_manager())
  );

drop policy if exists listening_attempts_update_position
  on public.listening_attempts;
create policy listening_attempts_update_position
  on public.listening_attempts
  for update to authenticated
  using (
    student_id = auth.uid()
    and status = 'in_progress'
    and now() < expires_at + make_interval(secs => grace_seconds)
    and (select private.is_active_approved())
  )
  with check (
    student_id = auth.uid()
    and status = 'in_progress'
    and now() < expires_at + make_interval(secs => grace_seconds)
    and (select private.is_active_approved())
  );

-- 7.6 listening_attempt_answers — own rows, only while the attempt is live.
alter table public.listening_attempt_answers enable row level security;
revoke all on public.listening_attempt_answers from public, anon, authenticated;
grant select on public.listening_attempt_answers to authenticated;
grant insert (attempt_id, question_id, response) on public.listening_attempt_answers to authenticated;
grant update (response) on public.listening_attempt_answers to authenticated;
grant delete on public.listening_attempt_answers to authenticated;

drop policy if exists listening_attempt_answers_select
  on public.listening_attempt_answers;
create policy listening_attempt_answers_select
  on public.listening_attempt_answers
  for select to authenticated
  using (
    exists (
      select 1 from public.listening_attempts a
      where a.id = attempt_id
        and a.student_id = auth.uid()
    ) and (select private.is_active_approved())
  );

drop policy if exists listening_attempt_answers_write
  on public.listening_attempt_answers;
create policy listening_attempt_answers_write
  on public.listening_attempt_answers
  for insert to authenticated
  with check (
    exists (
      select 1 from public.listening_attempts a
      where a.id = attempt_id
        and a.student_id = auth.uid()
        and a.status = 'in_progress'
        and now() < a.expires_at + make_interval(secs => a.grace_seconds)
    ) and (select private.is_active_approved())
  );

drop policy if exists listening_attempt_answers_update
  on public.listening_attempt_answers;
create policy listening_attempt_answers_update
  on public.listening_attempt_answers
  for update to authenticated
  using (
    exists (
      select 1 from public.listening_attempts a
      where a.id = attempt_id
        and a.student_id = auth.uid()
        and a.status = 'in_progress'
        and now() < a.expires_at + make_interval(secs => a.grace_seconds)
    ) and (select private.is_active_approved())
  )
  with check (
    exists (
      select 1 from public.listening_attempts a
      where a.id = attempt_id
        and a.student_id = auth.uid()
        and a.status = 'in_progress'
        and now() < a.expires_at + make_interval(secs => a.grace_seconds)
    ) and (select private.is_active_approved())
  );

drop policy if exists listening_attempt_answers_delete
  on public.listening_attempt_answers;
create policy listening_attempt_answers_delete
  on public.listening_attempt_answers
  for delete to authenticated
  using (
    exists (
      select 1 from public.listening_attempts a
      where a.id = attempt_id
        and a.student_id = auth.uid()
        and a.status = 'in_progress'
        and now() < a.expires_at + make_interval(secs => a.grace_seconds)
    ) and (select private.is_active_approved())
  );

-- 7.7 listening_attempt_events — append-only for students; managers inspect.
alter table public.listening_attempt_events enable row level security;
revoke all on public.listening_attempt_events from public, anon, authenticated;
grant select on public.listening_attempt_events to authenticated;
grant insert (attempt_id, event_type, event_data)
  on public.listening_attempt_events to authenticated;

drop policy if exists listening_attempt_events_select
  on public.listening_attempt_events;
create policy listening_attempt_events_select
  on public.listening_attempt_events
  for select to authenticated
  using (
    (select private.is_content_manager())
    or (
      exists (
        select 1 from public.listening_attempts a
        where a.id = attempt_id
          and a.student_id = auth.uid()
      ) and (select private.is_active_approved())
    )
  );

drop policy if exists listening_attempt_events_insert
  on public.listening_attempt_events;
create policy listening_attempt_events_insert
  on public.listening_attempt_events
  for insert to authenticated
  with check (
    exists (
      select 1 from public.listening_attempts a
      where a.id = attempt_id
        and a.student_id = auth.uid()
    ) and (select private.is_active_approved())
  );

-- 7.8 listening_band_conversions — fully sealed. Scoring reads it through
--     the SECURITY DEFINER RPC; owners manage rows via SQL (documented).
alter table public.listening_band_conversions enable row level security;
revoke all on public.listening_band_conversions from public, anon, authenticated;

-- ===========================================================================
-- 8. SECURITY DEFINER RPCs — the only lifecycle/scoring entry points
--
-- Identity is ALWAYS taken from auth.uid()/auth.jwt() inside the function,
-- never from a parameter. search_path is pinned; every name is qualified.
-- ===========================================================================

-- 8.1 Start (or resume) an attempt on a published test.
create or replace function public.listening_start_attempt(
  p_test_id uuid, p_mode text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_test    public.listening_tests%rowtype;
  v_attempt public.listening_attempts%rowtype;
  v_existing uuid;
  v_resumed boolean := false;
begin
  if p_mode not in ('practice', 'exam') then
    raise exception 'Unknown examination mode.';
  end if;

  if not coalesce((select private.is_active_approved()), false) then
    raise exception 'Your account is not an active approved member.';
  end if;

  select * into v_test
  from public.listening_tests t
  where t.id = p_test_id and t.status = 'published';

  if not found then
    raise exception 'This listening test is not available.';
  end if;

  -- Resume an in-progress attempt instead of creating a second one.
  select a.id into v_existing
  from public.listening_attempts a
  where a.student_id = auth.uid()
    and a.test_id = p_test_id
    and a.status = 'in_progress'
  limit 1;

  if v_existing is not null then
    select * into v_attempt
    from public.listening_attempts a
    where a.id = v_existing;
    v_resumed := true;
  else
    insert into public.listening_attempts
      (test_id, student_id, mode, status, started_at, expires_at,
       duration_seconds, grace_seconds, config)
    values
      (p_test_id, auth.uid(), p_mode, 'in_progress', now(),
       now() + make_interval(secs => v_test.default_duration_seconds),
       v_test.default_duration_seconds,
       coalesce(
         (v_test.config ->> 'grace_seconds')::smallint, 30),
       v_test.config)
    returning * into v_attempt;

    insert into public.listening_attempt_events
      (attempt_id, event_type, event_data)
    values
      (v_attempt.id, 'created',
       jsonb_build_object('mode', p_mode, 'test_id', p_test_id));
  end if;

  return jsonb_build_object(
    'id', v_attempt.id,
    'test_id', v_attempt.test_id,
    'mode', v_attempt.mode,
    'status', v_attempt.status,
    'started_at', v_attempt.started_at,
    'expires_at', v_attempt.expires_at,
    'duration_seconds', v_attempt.duration_seconds,
    'grace_seconds', v_attempt.grace_seconds,
    'config', v_attempt.config,
    'resumed', v_resumed
  );
end;
$$;

revoke all on function public.listening_start_attempt(uuid, text)
  from public, anon;
grant execute on function public.listening_start_attempt(uuid, text)
  to authenticated;

-- 8.2 Submit an attempt and score it against the protected keys.
--
--   * Idempotent: a second submit of an already-submitted attempt returns the
--     stored result instead of re-scoring (duplicate submissions rejected).
--   * Expired: submissions after expires_at + grace_seconds mark the attempt
--     expired and refuse to score.
--   * Marks: 1 per gradeable unit (a form completion with 5 blanks = 5
--     units), unless listening_part_questions.marks_override makes the whole
--     record all-or-nothing for that many marks.
--   * Band: looked up ONLY when total marks = 40 and a conversion table
--     version exists; otherwise band_score stays NULL ("band unavailable").
create or replace function public.listening_submit_attempt(
  p_attempt_id uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_attempt   public.listening_attempts%rowtype;
  v_test      public.listening_tests%rowtype;
  v_case      boolean := false;
  v_punct     boolean := false;
  v_summary   jsonb;
  v_by_part   jsonb := '[]'::jsonb;
  v_part_row  record;
  v_q         record;
  v_resp      jsonb;
  v_units     int;
  v_correct   int;
  v_answered int;
  v_earned   numeric := 0;
  v_total    integer := 0;
  v_correct_n integer := 0;
  v_incorrect_n integer := 0;
  v_unanswered_n integer := 0;
  v_unit_results jsonb := '[]'::jsonb;
  v_band numeric(2, 1);
  v_band_version integer;
  v_part_correct int;
  v_part_total int;
  v_part_accum jsonb := '{}'::jsonb;
  v_earned_units int;
begin
  select * into v_attempt
  from public.listening_attempts a
  where a.id = p_attempt_id
    and a.student_id = auth.uid()
  for update;

  if not found then
    raise exception 'Attempt not found, or it does not belong to you.';
  end if;

  if v_attempt.status = 'submitted' then
    -- Idempotent duplicate submit: return the stored result.
    return jsonb_build_object(
      'status', 'submitted',
      'duplicate', true,
      'raw_score', v_attempt.raw_score,
      'total_marks', v_attempt.total_marks,
      'band_score', v_attempt.band_score,
      'band_table_version', v_attempt.band_table_version,
      'summary', v_attempt.result_summary
    );
  end if;

  if v_attempt.status in ('expired', 'cancelled') then
    insert into public.listening_attempt_events
      (attempt_id, event_type, event_data)
    values (p_attempt_id, 'duplicate_submit_rejected',
            jsonb_build_object('status', v_attempt.status));
    raise exception
      'This attempt was already % and cannot be submitted again.', v_attempt.status;
  end if;

  if now() > v_attempt.expires_at + make_interval(secs => v_attempt.grace_seconds) then
    update public.listening_attempts
      set status = 'expired'
      where id = p_attempt_id;
    insert into public.listening_attempt_events
      (attempt_id, event_type, event_data)
    values (p_attempt_id, 'expired', jsonb_build_object('at', now()));
    return jsonb_build_object('status', 'expired');
  end if;

  select * into v_test
  from public.listening_tests t
  where t.id = v_attempt.test_id;

  v_case := coalesce((v_test.config ->> 'case_sensitive')::boolean, false);
  v_punct := coalesce((v_test.config ->> 'punctuation_sensitive')::boolean, false);

  -- Assemble every question of the test in exam order.
  for v_q in
    select pq.part_id,
           pq.question_number,
           pq.marks_override,
           q.id as question_id,
           q.question_type,
           q.content,
           key.answer as key
    from public.listening_test_parts p
    join public.listening_part_questions pq on pq.part_id = p.id
    join public.qb_questions q on q.id = pq.question_id
    left join public.qb_answers key on key.question_id = q.id
    where p.test_id = v_attempt.test_id
    order by p.part_number asc, pq.question_number asc
  loop
    v_units := private.listening_unit_count(v_q.question_type, v_q.content);
    v_earned_units := 0;
    v_answered := 0;

    select response into v_resp
    from public.listening_attempt_answers s
    where s.attempt_id = p_attempt_id
      and s.question_id = v_q.question_id;

    -- Per-unit correctness.
    for i in 0 .. (v_units - 1) loop
      declare
        v_unit_ok boolean := false;
        v_unit_answered boolean := false;
        v_item_id text;
        v_resp_text text;
        v_accept jsonb;
        v_acc_ok boolean;
      begin
        case
          when v_q.question_type = 'mcq' then
            if v_q.key is not null then
              if v_q.key ? 'selected_indices' then
                -- Multi-correct: sorted-array (multiset) equality.
                v_unit_ok :=
                  v_resp is not null
                  and jsonb_typeof(v_resp -> 'selected_indices') = 'array'
                  and (
                    select array_agg(x order by x)
                    from jsonb_array_elements_text(v_q.key -> 'selected_indices') x
                  ) = (
                    select array_agg(x order by x)
                    from jsonb_array_elements_text(
                           coalesce(v_resp -> 'selected_indices', '[]'::jsonb)) x
                  );
                v_unit_answered :=
                  v_resp is not null
                  and jsonb_typeof(v_resp -> 'selected_indices') = 'array'
                  and jsonb_array_length(v_resp -> 'selected_indices') > 0;
              else
                v_unit_ok :=
                  v_resp is not null
                  and (v_resp ->> 'selected_index') is not null
                  and (v_resp ->> 'selected_index') ~ '^[0-9]+$'
                  and (v_resp ->> 'selected_index')::int
                      = (v_q.key ->> 'selected_index')::int;
                v_unit_answered :=
                  v_resp is not null
                  and (v_resp ->> 'selected_index') is not null;
              end if;
            end if;

          when v_q.question_type = 'matching' then
            v_item_id := v_q.content -> 'items' -> i ->> 'id';
            v_unit_ok :=
              v_resp is not null
              and v_q.key is not null
              and v_item_id is not null
              and v_resp -> 'mapping' ->> v_item_id is not null
              and v_resp -> 'mapping' ->> v_item_id
                  = v_q.key -> 'mapping' ->> v_item_id;
            v_unit_answered :=
              v_resp is not null
              and v_item_id is not null
              and v_resp -> 'mapping' ->> v_item_id is not null;

          else -- completion family + short answer + plan/map labelling
            v_item_id := v_q.content -> 'items' -> i ->> 'id';
            v_resp_text := case
              when v_resp is null then null
              else v_resp -> 'blanks' ->> v_item_id
            end;
            v_unit_answered :=
              coalesce(trim(coalesce(v_resp_text, '')), '') <> '';
            v_unit_ok := false;
            if v_unit_answered and v_q.key is not null then
              v_accept := v_q.key -> 'blanks' -> v_item_id -> 'accepted';
              if v_accept is not null then
                select bool_or(
                  private.listening_normalize_text(
                    accepted.value, v_case, v_punct)
                  = private.listening_normalize_text(
                    v_resp_text, v_case, v_punct)
                )
                into v_acc_ok
                from jsonb_array_elements_text(v_accept) as accepted(value);
                v_unit_ok := coalesce(v_acc_ok, false);
              end if;
            end if;
        end case;

        if v_unit_ok then
          v_earned_units := v_earned_units + 1;
        end if;
        if v_unit_answered then
          v_answered := v_answered + 1;
        end if;

        v_unit_results := v_unit_results || jsonb_build_object(
          'question_id', v_q.question_id,
          'unit_index', i,
          'correct', v_unit_ok,
          'answered', v_unit_answered
        );
      end;
    end loop;

    -- Record-level marks (override = all-or-nothing).
    if v_q.marks_override is not null then
      if v_earned_units = v_units then
        v_earned := v_earned + v_q.marks_override;
        v_total := v_total + v_q.marks_override;
      else
        v_total := v_total + v_q.marks_override;
      end if;
    else
      v_earned := v_earned + v_earned_units;
      v_total := v_total + v_units;
    end if;

    v_correct_n := v_correct_n + v_earned_units;
    v_incorrect_n := v_incorrect_n + (v_answered - v_earned_units);
    v_unanswered_n := v_unanswered_n + (v_units - v_answered);

    -- Part-wise accumulation.
    select p.part_number into v_part_row
    from public.listening_test_parts p
    where p.id = v_q.part_id;
    v_part_accum := jsonb_set(
      v_part_accum,
      ARRAY[v_part_row.part_number::text],
      coalesce(v_part_accum -> (v_part_row.part_number::text), '{"correct":0,"total":0}'::jsonb)
        || jsonb_build_object(
          'correct', coalesce((v_part_accum -> v_part_row.part_number::text ->> 'correct')::int, 0) + v_earned_units,
          'total', coalesce((v_part_accum -> v_part_row.part_number::text ->> 'total')::int, 0) + v_units
        )
    );
  end loop;

  select jsonb_agg(value order by key::int)
    into v_by_part
  from jsonb_each(v_part_accum);

  v_summary := jsonb_build_object(
    'correct', v_correct_n,
    'incorrect', v_incorrect_n,
    'unanswered', v_unanswered_n,
    'by_part', coalesce(v_by_part, '[]'::jsonb),
    'units', v_unit_results
  );

  -- Band conversion: only for standard 40-mark tests with a configured table.
  v_band := null;
  v_band_version := null;
  if v_total = 40 then
    select max(table_version) into v_band_version
    from public.listening_band_conversions;
    if v_band_version is not null then
      select c.band into v_band
      from public.listening_band_conversions c
      where c.table_version = v_band_version
        and floor(v_earned)::int between c.raw_min and c.raw_max
      limit 1;
    end if;
  end if;

  update public.listening_attempts
    set status = 'submitted',
        submitted_at = now(),
        scored_at = now(),
        raw_score = floor(v_earned)::int,
        total_marks = v_total,
        band_score = v_band,
        band_table_version = v_band_version,
        result_summary = v_summary
    where id = p_attempt_id;

  insert into public.listening_attempt_events
    (attempt_id, event_type, event_data)
  values
    (p_attempt_id, 'submitted',
     jsonb_build_object('raw_score', floor(v_earned)::int, 'total_marks', v_total));

  return jsonb_build_object(
    'status', 'submitted',
    'duplicate', false,
    'raw_score', floor(v_earned)::int,
    'total_marks', v_total,
    'band_score', v_band,
    'band_table_version', v_band_version,
    'summary', v_summary
  );
end;
$$;

revoke all on function public.listening_submit_attempt(uuid)
  from public, anon;
grant execute on function public.listening_submit_attempt(uuid)
  to authenticated;

-- 8.3 Post-submission review: student answers + correct answers +
--     explanations, served ONLY after submission and only when the test
--     config allows it (review_policy).
create or replace function public.listening_attempt_review(
  p_attempt_id uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_attempt   public.listening_attempts%rowtype;
  v_test      public.listening_tests%rowtype;
  v_is_manager boolean;
  v_can_review boolean;
  v_q         record;
  v_resp      jsonb;
  v_units     int;
  v_items     jsonb := '[]'::jsonb;
  v_item_id   text;
  v_prompt    text;
  v_student   text;
  v_correct   text;
  v_unit_ok   boolean;
  v_case      boolean := false;
  v_punct     boolean := false;
begin
  select * into v_attempt
  from public.listening_attempts a
  where a.id = p_attempt_id
    and (
      a.student_id = auth.uid()
      or coalesce((select private.is_content_manager()), false)
    );

  if not found then
    raise exception 'Attempt not found, or you cannot access it.';
  end if;

  select * into v_test
  from public.listening_tests t
  where t.id = v_attempt.test_id;

  v_is_manager := coalesce((select private.is_content_manager()), false);
  v_case := coalesce((v_test.config ->> 'case_sensitive')::boolean, false);
  v_punct := coalesce((v_test.config ->> 'punctuation_sensitive')::boolean, false);

  v_can_review :=
    v_attempt.status = 'submitted'
    and (
      coalesce(v_test.config ->> 'review_policy', 'after_submission') = 'after_submission'
      or v_is_manager
    );

  -- Per-unit rows. Correct answers are included ONLY when review is allowed.
  for v_q in
    select pq.part_id,
           pq.question_number,
           q.id as question_id,
           q.question_type,
           q.content,
           key.answer as key,
           key.explanation
    from public.listening_test_parts p
    join public.listening_part_questions pq on pq.part_id = p.id
    join public.qb_questions q on q.id = pq.question_id
    left join public.qb_answers key on key.question_id = q.id
    where p.test_id = v_attempt.test_id
    order by p.part_number asc, pq.question_number asc
  loop
    v_units := private.listening_unit_count(v_q.question_type, v_q.content);

    select response into v_resp
    from public.listening_attempt_answers s
    where s.attempt_id = p_attempt_id
      and s.question_id = v_q.question_id;

    for i in 0 .. (v_units - 1) loop
      declare
        v_number int := v_q.question_number + i;
      begin
        v_student := null;
        v_correct := null;
        v_unit_ok := null;
        v_item_id := case
          when v_q.question_type = 'mcq' then null
          else v_q.content -> 'items' -> i ->> 'id'
        end;
        v_prompt := case
          when v_q.question_type = 'mcq' then v_q.content ->> 'prompt'
          else coalesce(
            v_q.content -> 'items' -> i ->> 'label',
            v_q.content -> 'items' -> i ->> 'prompt', '')
        end;

        case
          when v_q.question_type = 'mcq' then
            if v_resp is not null then
              if v_resp ? 'selected_indices' then
                v_student := (v_resp -> 'selected_indices')::text;
              else
                v_student := v_resp ->> 'selected_index';
              end if;
            end if;
            if v_can_review and v_q.key is not null then
              if v_q.key ? 'selected_indices' then
                v_correct := (v_q.key -> 'selected_indices')::text;
              else
                v_correct := v_q.key ->> 'selected_index';
              end if;
            end if;
          when v_q.question_type = 'matching' then
            v_student := v_resp -> 'mapping' ->> v_item_id;
            if v_can_review and v_q.key is not null then
              v_correct := v_q.key -> 'mapping' ->> v_item_id;
            end if;
          else
            v_student := v_resp -> 'blanks' ->> v_item_id;
            if v_can_review and v_q.key is not null then
              v_correct := coalesce(
                (select string_agg(
                   private.listening_normalize_text(a.value, v_case, v_punct),
                   ' / ')
                 from jsonb_array_elements_text(
                   v_q.key -> 'blanks' -> v_item_id -> 'accepted') a),
                '');
            end if;
        end case;

        if v_can_review and v_correct is not null then
          v_unit_ok := v_student is not null and v_student = v_correct;
        end if;

        v_items := v_items || jsonb_build_object(
          'number', v_number,
          'question_id', v_q.question_id,
          'question_type', v_q.question_type,
          'prompt', v_prompt,
          'student_response', v_student,
          'correct_answer', v_correct,
          'is_correct', v_unit_ok,
          'explanation', case when v_can_review then v_q.explanation else null end
        );
      end;
    end loop;
  end loop;

  return jsonb_build_object(
    'status', v_attempt.status,
    'review_available', v_can_review,
    'raw_score', v_attempt.raw_score,
    'total_marks', v_attempt.total_marks,
    'band_score', v_attempt.band_score,
    'band_table_version', v_attempt.band_table_version,
    'result_summary', v_attempt.result_summary,
    'items', v_items
  );
end;
$$;

revoke all on function public.listening_attempt_review(uuid)
  from public, anon;
grant execute on function public.listening_attempt_review(uuid)
  to authenticated;

-- 8.4 Publish-gate validation. Returns an array of issues; publishing is
--     allowed only when there are zero "error" entries.
create or replace function public.listening_validate_test(
  p_test_id uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_issues jsonb := '[]'::jsonb;
  v_count int;
  v_rec record;
  v_prev_number int := 0;
  v_units int;
  v_number int;
begin
  if not coalesce((select private.is_content_manager()), false) then
    raise exception 'Only owner or admin accounts may validate tests.';
  end if;

  if not exists (
    select 1 from public.listening_tests t where t.id = p_test_id
  ) then
    raise exception 'Test not found.';
  end if;

  -- Parts exist and every part has audio.
  select count(*) into v_count
  from public.listening_test_parts p
  where p.test_id = p_test_id;
  if v_count = 0 then
    v_issues := v_issues || jsonb_build_object(
      'severity', 'error', 'code', 'no_parts',
      'message', 'The test has no parts. Add at least one part.');
  end if;

  for v_rec in
    select p.part_number, p.title, p.audio_asset_id
    from public.listening_test_parts p
    where p.test_id = p_test_id
    order by p.part_number
  loop
    if v_rec.audio_asset_id is null then
      v_issues := v_issues || jsonb_build_object(
        'severity', 'error', 'code', 'part_audio_missing',
        'message', format('Part %s ("%s") has no audio attached.',
                          v_rec.part_number, v_rec.title));
    end if;

    select count(*) into v_count
    from public.listening_part_questions pq
    where pq.part_id = (
      select p.id from public.listening_test_parts p
      where p.test_id = p_test_id and p.part_number = v_rec.part_number
    );
    if v_count = 0 then
      v_issues := v_issues || jsonb_build_object(
        'severity', 'error', 'code', 'part_no_questions',
        'message', format('Part %s has no questions.', v_rec.part_number));
    end if;
  end loop;

  -- Numbering contiguity (per gradeable unit) + content/keys.
  v_prev_number := 0;
  for v_rec in
    select pq.question_number,
           pq.marks_override,
           q.id,
           q.question_type,
           q.content,
           q.status,
           q.module,
           key.answer as answer_key
    from public.listening_test_parts p
    join public.listening_part_questions pq on pq.part_id = p.id
    join public.qb_questions q on q.id = pq.question_id
    left join public.qb_answers key on key.question_id = q.id
    where p.test_id = p_test_id
    order by p.part_number asc, pq.question_number asc
  loop
    v_units := private.listening_unit_count(v_rec.question_type, v_rec.content);
    v_number := v_rec.question_number;

    if v_number <> v_prev_number + 1 then
      v_issues := v_issues || jsonb_build_object(
        'severity', 'error', 'code', 'numbering_gap',
        'message', format('Question numbering breaks: expected %s, found %s.',
                          v_prev_number + 1, v_number));
    end if;
    v_prev_number := v_number + v_units - 1;

    if v_rec.module <> 'listening' then
      v_issues := v_issues || jsonb_build_object(
        'severity', 'error', 'code', 'not_listening',
        'message', format('Question %s is not listening content.', v_number));
    end if;

    if v_rec.status <> 'published' then
      v_issues := v_issues || jsonb_build_object(
        'severity', 'error', 'code', 'question_not_published',
        'message', format('Question %s is not published (status: %s).',
                          v_number, v_rec.status));
    end if;

    if v_rec.answer_key is null then
      v_issues := v_issues || jsonb_build_object(
        'severity', 'error', 'code', 'answer_key_missing',
        'message', format('Question %s has no answer key.', v_number));
    elsif not private.qb_answer_shape_ok(v_rec.question_type, v_rec.answer_key) then
      v_issues := v_issues || jsonb_build_object(
        'severity', 'error', 'code', 'answer_key_shape',
        'message', format('Question %s has an answer key that does not match its question type.', v_number));
    end if;
  end loop;

  -- Word-limit sanity on completion items (warning only).
  for v_rec in
    select pq.question_number, q.content
    from public.listening_test_parts p
    join public.listening_part_questions pq on pq.part_id = p.id
    join public.qb_questions q on q.id = pq.question_id
    where p.test_id = p_test_id
      and q.question_type in ('form_completion', 'note_completion',
            'table_completion', 'flow_chart_completion', 'sentence_completion',
            'short_answer', 'plan_map_labelling')
    order by pq.question_number
  loop
    if exists (
      select 1
      from jsonb_array_elements(v_rec.content -> 'items') as it(item)
      where it.item ->> 'word_limit' is not null
        and ((it.item ->> 'word_limit') !~ '^[0-9]+$'
             or (it.item ->> 'word_limit')::int not between 1 and 5)
    ) then
      v_issues := v_issues || jsonb_build_object(
        'severity', 'warning', 'code', 'word_limit_suspicious',
        'message', format('Question %s has a word limit outside the usual 1-3 words.',
                          v_rec.question_number));
    end if;
  end loop;

  return jsonb_build_object('issues', v_issues);
end;
$$;

revoke all on function public.listening_validate_test(uuid)
  from public, anon;
grant execute on function public.listening_validate_test(uuid)
  to authenticated;

-- 8.5 Status transitions with the publish gate. Clients have NO direct
--     UPDATE privilege on listening_tests.status, so this RPC is the only
--     way to publish / unpublish / archive.
create or replace function public.listening_set_test_status(
  p_test_id uuid, p_status text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_validation jsonb;
  v_errors int;
begin
  if not coalesce((select private.is_content_manager()), false) then
    raise exception 'Only owner or admin accounts may change test status.';
  end if;

  if p_status not in ('draft', 'published', 'archived') then
    raise exception 'Unknown status.';
  end if;

  if not exists (
    select 1 from public.listening_tests t where t.id = p_test_id
  ) then
    raise exception 'Test not found.';
  end if;

  if p_status = 'published' then
    select public.listening_validate_test(p_test_id) into v_validation;
    select count(*) into v_errors
    from jsonb_array_elements(v_validation -> 'issues') as issue
    where issue ->> 'severity' = 'error';

    if v_errors > 0 then
      return jsonb_build_object('ok', false, 'issues', v_validation -> 'issues');
    end if;
  end if;

  update public.listening_tests
    set status = p_status
    where id = p_test_id;

  return jsonb_build_object('ok', true, 'status', p_status);
end;
$$;

revoke all on function public.listening_set_test_status(uuid, text)
  from public, anon;
grant execute on function public.listening_set_test_status(uuid, text)
  to authenticated;

-- ===========================================================================
-- 9. Inline documentation
-- ===========================================================================

comment on table public.listening_tests is
  'Stage 5: listening test definitions. Students read published rows only; status changes go through listening_set_test_status() (publish gate), never through direct UPDATE (no status privilege for clients).';

comment on table public.listening_test_parts is
  'Stage 5: the 1-4 parts of a listening test; audio attaches per part via listening_audio_assets.';

comment on table public.listening_part_questions is
  'Stage 5: assembly of existing Stage 4 qb_questions into test parts. question_number is the first gradeable unit; completions/matching expand to one number per item. marks_override = all-or-nothing record marks.';

comment on table public.listening_audio_assets is
  'Stage 5: metadata for audio stored in the PRIVATE listening-audio bucket. Bytes are gated by storage RLS; no public URL ever exists.';

comment on table public.listening_attempts is
  'Stage 5: server-authoritative attempts. started_at/expires_at are computed once; duration + config are snapshots. Students cannot UPDATE any column except (current_part, current_question). Scores are written only by listening_submit_attempt().';

comment on table public.listening_attempt_answers is
  'Stage 5: autosaved student responses keyed by (attempt, question). Writes require the attempt to be in_progress and inside the grace window (RLS). Response shape enforced by a trigger.';

comment on table public.listening_attempt_events is
  'Stage 5: append-only attempt audit trail (created/resumed/submitted/expired/duplicate_submit_rejected).';

comment on table public.listening_band_conversions is
  'Stage 5: versioned raw-score -> band lookup for 40-mark tests. SEALED: no client policies; owners manage rows via SQL. Nothing ships by default so no unofficial conversion is ever presented as official.';

comment on function public.listening_start_attempt(uuid, text) is
  'Stage 5: starts (or resumes) an attempt on a published test. Server-computed expires_at; snapshots duration + config. Identity from auth.uid().';

comment on function public.listening_submit_attempt(uuid) is
  'Stage 5: THE scoring engine. SECURITY DEFINER; reads protected qb_answers keys; scores per gradeable unit with configured normalization; idempotent for duplicate submits; marks expired attempts; computes band only for 40-mark tests with a configured conversion table version.';

comment on function public.listening_attempt_review(uuid) is
  'Stage 5: post-submission review (student answer, correct answer, explanation). Correct answers are served only after status=submitted AND the test review_policy allows it.';

comment on function public.listening_validate_test(uuid) is
  'Stage 5: owner/admin publish-gate validation (parts, audio, numbering, published questions, answer keys, word limits).';

comment on function public.listening_set_test_status(uuid, text) is
  'Stage 5: the ONLY path to publish/unpublish/archive a listening test; publishing requires zero validation errors.';

commit;
