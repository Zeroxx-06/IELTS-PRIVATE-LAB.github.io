-- ===========================================================================
-- IELTS LAB — PRIVATE EDITION
-- Stage 4 migration: IELTS question bank & content management foundation
--
-- File:    supabase/migrations/20261229120000_stage4_question_bank.sql
-- Applied: with the Supabase CLI, e.g. `supabase db push` (version-controlled
--          migration). Never applied by hand-editing the remote schema in
--          the SQL Editor — see docs/STAGE-4-QUESTION-BANK.md, "Manual
--          Supabase setup".
--
-- DESIGN GOALS
--   * A normalized question bank for IELTS Academic and General Training,
--     covering Listening, Reading, Writing and Speaking content, ready for
--     the future examination stages (timers, attempts, scoring).
--   * Correct answers are stored in a SEPARATE table (public.qb_answers)
--     that students can never read: it has no student SELECT policy at all.
--   * Published examination content is versioned: editing a published
--     question creates a NEW immutable version snapshot in
--     public.qb_question_versions (writes happen only through a SECURITY
--     DEFINER trigger — clients have no write privilege on that table).
--     A later examination stage can therefore reference a stable
--     (question_id, version) pair forever.
--   * Authorization reuses the Stage 2 architecture: the sealed
--     public.allowed_users table stays the single source of truth. A new
--     SECURITY DEFINER helper private.is_content_manager() resolves the
--     caller's role from the JWT email and returns true only for ACTIVE
--     owner/admin entries. Students are active approved members
--     (private.is_active_approved(), unchanged from Stage 2).
--   * Students may SELECT published questions/passages/groups — never
--     drafts, never archived content, never answers, and they can never
--     create, edit, publish or archive anything.
--   * Owners/admins manage everything: drafts, publishing, archiving,
--     answer keys. Deleting is restricted to DRAFTS only, so published
--     history can never be destroyed through the API.
--
-- What it creates
--   functions
--     private.is_content_manager()         -- RLS helper: active owner/admin
--     private.qb_* validators              -- content/answer shape checks
--     private.qb_handle_question_versioning()
--     private.qb_handle_passage_versioning()
--     private.qb_validate_answer()         -- answer-key structure guard
--     public.qb_bank_stats()               -- real overview counts (RPC)
--   tables
--     public.qb_passages                   -- shared reading/listening content
--     public.qb_passage_versions           -- immutable passage snapshots
--     public.qb_question_groups            -- instruction groups (Q 1-5 ...)
--     public.qb_questions                  -- the question records
--     public.qb_question_versions          -- immutable question snapshots
--     public.qb_answers                    -- PROTECTED answer keys
--   RLS policies + least-privilege grants on every new table.
--
-- Safety properties
--   * Drops nothing. Touches no existing Stage 1-3 table or policy.
--   * Safe to re-run: IF NOT EXISTS / OR REPLACE, policies dropped first.
--   * No credential or personal data appears in this file.
--   * The question bank starts EMPTY: no demo content is invented here.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. RLS helper — is the CALLER an ACTIVE owner or admin?
--
-- Mirrors private.is_active_approved() (Stage 2): identity comes ONLY from
-- the signed JWT, never from a parameter. SECURITY DEFINER because clients
-- have no privileges on public.allowed_users. Pinned search_path + fully
-- qualified names make it impossible to hijack.
-- ---------------------------------------------------------------------------
create or replace function private.is_content_manager()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.allowed_users au
    where au.email = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
      and au.status = 'active'
      and au.role in ('owner', 'admin')
  );
$$;

revoke all on function private.is_content_manager()
  from public, anon, authenticated;
grant execute on function private.is_content_manager() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Shape validators for question content, answer keys and passage content
--
-- These back the table CHECK constraints, so an invalid structure is
-- rejected by the DATABASE even if a buggy client tries to save it. They
-- are SECURITY DEFINER so the internal helpers stay private (no EXECUTE
-- for clients), and IMMUTABLE because CHECK constraints require it.
-- Clients receive EXECUTE only on the four top-level validators — that is
-- required for CHECK evaluation during their own inserts/updates. The
-- private schema is never exposed through the Data API, so these are not
-- callable as RPC endpoints.
-- ---------------------------------------------------------------------------

create or replace function private.qb_json_has_text(p_json jsonb, p_key text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p_json -> p_key) = 'string'
     and length(p_json ->> p_key) > 0;
$$;

create or replace function private.qb_json_opt_text(
  p_json jsonb, p_key text, p_max_length int
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_json -> p_key) is null
     or (
       jsonb_typeof(p_json -> p_key) = 'string'
       and length(p_json ->> p_key) <= p_max_length
     );
$$;

create or replace function private.qb_json_text_array(
  p_json jsonb, p_key text, p_min int, p_max int
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p_json -> p_key) = 'array'
     and jsonb_array_length(p_json -> p_key) between p_min and p_max
     and not exists (
       select 1
         from jsonb_array_elements_text(p_json -> p_key) as element(value)
        where element.value is null
           or length(element.value) = 0
           or length(element.value) > 2000
     );
$$;

create or replace function private.qb_json_opt_text_array(
  p_json jsonb, p_key text, p_min int, p_max int
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_json -> p_key) is null
     or private.qb_json_text_array(p_json, p_key, p_min, p_max);
$$;

create or replace function private.qb_json_opt_int(
  p_json jsonb, p_key text, p_min int, p_max int
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_json -> p_key) is null
     or (
       jsonb_typeof(p_json -> p_key) = 'number'
       and (p_json ->> p_key) ~ '^-?[0-9]+$'
       and (p_json ->> p_key)::int between p_min and p_max
     );
$$;

-- A list of objects such as matching items ("id" + "text") or completion
-- items ("id" + "prompt"); completion items may carry a word_limit 1-3.
create or replace function private.qb_json_items_ok(
  p_json jsonb, p_key text, p_min int, p_max int, p_text_key text
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p_json -> p_key) = 'array'
     and jsonb_array_length(p_json -> p_key) between p_min and p_max
     and not exists (
       select 1
         from jsonb_array_elements(p_json -> p_key) as element(item)
        where jsonb_typeof(element.item) <> 'object'
           or not private.qb_json_has_text(element.item, 'id')
           or not private.qb_json_has_text(element.item, p_text_key)
           or (
             element.item ? 'word_limit'
             and (
               jsonb_typeof(element.item -> 'word_limit') <> 'number'
               or (element.item ->> 'word_limit') !~ '^[0-9]+$'
               or (element.item ->> 'word_limit')::int not between 1 and 3
             )
           )
     );
$$;

-- Which question types are legal for which module.
create or replace function private.qb_module_type_ok(
  p_module text, p_question_type text
)
returns boolean
language sql
immutable
security definer
set search_path = ''
as $$
  select case
    when p_module = 'listening' then p_question_type in (
      'mcq', 'matching', 'plan_map_labelling', 'form_completion',
      'note_completion', 'table_completion', 'flow_chart_completion',
      'sentence_completion', 'short_answer')
    when p_module = 'reading' then p_question_type in (
      'mcq', 'tfng', 'ynng', 'matching_headings', 'matching_information',
      'matching_features', 'matching_sentence_endings', 'sentence_completion',
      'summary_completion', 'note_completion', 'table_completion',
      'flow_chart_completion', 'short_answer')
    when p_module = 'writing' then p_question_type in (
      'writing_task_1', 'writing_task_2')
    when p_module = 'speaking' then p_question_type in (
      'speaking_part_1', 'speaking_part_2', 'speaking_part_3')
    else false
  end;
$$;

-- Required structure of the type-specific content object.
create or replace function private.qb_content_shape_ok(
  p_question_type text, p_content jsonb
)
returns boolean
language sql
immutable
security definer
set search_path = ''
as $$
  select p_content is not null
     and jsonb_typeof(p_content) = 'object'
     and case
       when p_question_type = 'mcq' then
         private.qb_json_has_text(p_content, 'prompt')
         and private.qb_json_text_array(p_content, 'options', 2, 8)
         and private.qb_json_opt_text(p_content, 'media_ref', 512)
       when p_question_type in ('tfng', 'ynng') then
         private.qb_json_has_text(p_content, 'statement')
       when p_question_type in ('matching', 'matching_headings',
                                'matching_information', 'matching_features',
                                'matching_sentence_endings') then
         private.qb_json_items_ok(p_content, 'items', 2, 20, 'text')
         and private.qb_json_items_ok(p_content, 'options', 2, 20, 'text')
       when p_question_type in ('form_completion', 'note_completion',
                                'table_completion', 'flow_chart_completion',
                                'sentence_completion', 'summary_completion',
                                'short_answer', 'plan_map_labelling') then
         private.qb_json_items_ok(p_content, 'items', 1, 30, 'prompt')
       when p_question_type = 'writing_task_1' then
         private.qb_json_has_text(p_content, 'prompt')
         and private.qb_json_opt_int(p_content, 'min_words', 1, 500)
         and private.qb_json_opt_int(p_content, 'suggested_minutes', 1, 120)
         and private.qb_json_opt_text(p_content, 'visual_description', 2000)
         and private.qb_json_opt_text(p_content, 'visual_ref', 512)
         and private.qb_json_opt_text(p_content, 'letter_register', 20)
         and private.qb_json_opt_text(p_content, 'chart_type', 30)
       when p_question_type = 'writing_task_2' then
         private.qb_json_has_text(p_content, 'prompt')
         and private.qb_json_opt_int(p_content, 'min_words', 1, 500)
         and private.qb_json_opt_int(p_content, 'suggested_minutes', 1, 120)
       when p_question_type in ('speaking_part_1', 'speaking_part_3') then
         private.qb_json_has_text(p_content, 'topic')
         and private.qb_json_text_array(p_content, 'questions', 1, 20)
       when p_question_type = 'speaking_part_2' then
         private.qb_json_has_text(p_content, 'topic')
         and jsonb_typeof(p_content -> 'cue_card') = 'object'
         and private.qb_json_has_text(p_content -> 'cue_card', 'title')
         and private.qb_json_text_array(p_content -> 'cue_card', 'points', 1, 10)
         and private.qb_json_opt_int(p_content, 'preparation_seconds', 0, 180)
         and private.qb_json_opt_int(p_content, 'speaking_seconds', 30, 300)
         and private.qb_json_opt_text_array(p_content, 'follow_ups', 0, 10)
       else false
     end;
$$;

-- Required structure of a passage content object:
-- { text?: string, paragraphs?: [{label?, text}], audio_ref?: string }
create or replace function private.qb_passage_content_ok(p_content jsonb)
returns boolean
language sql
immutable
security definer
set search_path = ''
as $$
  select p_content is not null
     and jsonb_typeof(p_content) = 'object'
     and private.qb_json_opt_text(p_content, 'text', 20000)
     and private.qb_json_opt_text(p_content, 'audio_ref', 512)
     and (
       (p_content -> 'paragraphs') is null
       or (
         jsonb_typeof(p_content -> 'paragraphs') = 'array'
         and jsonb_array_length(p_content -> 'paragraphs') between 0 and 40
         and not exists (
           select 1
             from jsonb_array_elements(p_content -> 'paragraphs') as element(p)
            where jsonb_typeof(element.p) <> 'object'
               or not private.qb_json_has_text(element.p, 'text')
               or not private.qb_json_opt_text(element.p, 'label', 10)
         )
       )
     );
$$;

-- Required structure of an answer key, per question type. Writing and
-- speaking are rejected by the trigger before this runs (they have no key).
create or replace function private.qb_answer_shape_ok(
  p_question_type text, p_answer jsonb
)
returns boolean
language sql
immutable
security definer
set search_path = ''
as $$
  select p_answer is not null
     and jsonb_typeof(p_answer) = 'object'
     and case
       when p_question_type = 'mcq' then
         jsonb_typeof(p_answer -> 'selected_index') = 'number'
         and (p_answer ->> 'selected_index') ~ '^[0-9]+$'
         and (p_answer ->> 'selected_index')::int between 0 and 7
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
     end;
$$;

-- The four top-level validators need EXECUTE for authenticated users:
-- CHECK constraints and triggers evaluate with the caller's privileges.
revoke all on function private.qb_module_type_ok(text, text)
  from public, anon, authenticated;
grant execute on function private.qb_module_type_ok(text, text) to authenticated;

revoke all on function private.qb_content_shape_ok(text, jsonb)
  from public, anon, authenticated;
grant execute on function private.qb_content_shape_ok(text, jsonb) to authenticated;

revoke all on function private.qb_passage_content_ok(jsonb)
  from public, anon, authenticated;
grant execute on function private.qb_passage_content_ok(jsonb) to authenticated;

revoke all on function private.qb_answer_shape_ok(text, jsonb)
  from public, anon, authenticated;
grant execute on function private.qb_answer_shape_ok(text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. public.qb_passages — shared reading/listening content
--
-- Holds passage text (paragraphs with optional labels) for Reading and
-- Listening content. Writing task visuals and Speaking material live in
-- the question content itself. Storage-file uploads are a LATER stage:
-- audio_ref/visual_ref are plain references today.
-- ---------------------------------------------------------------------------
create table if not exists public.qb_passages (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  description  text,
  module       text not null
               constraint qb_passages_module_check
               check (module in ('listening', 'reading')),
  test_type    text not null
               constraint qb_passages_test_type_check
               check (test_type in ('academic', 'general_training')),
  instructions text,
  content      jsonb not null default '{}'::jsonb
               constraint qb_passages_content_shape_check
               check (private.qb_passage_content_ok(content)),
  status       text not null default 'draft'
               constraint qb_passages_status_check
               check (status in ('draft', 'published', 'archived')),
  version      integer not null default 0,
  created_by   uuid not null default auth.uid(),
  updated_by   uuid,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists qb_passages_status_idx
  on public.qb_passages (status);
create index if not exists qb_passages_module_idx
  on public.qb_passages (module);
create index if not exists qb_passages_test_type_idx
  on public.qb_passages (test_type);

-- Immutable published passage snapshots (system-managed, see trigger below).
create table if not exists public.qb_passage_versions (
  id           uuid primary key default gen_random_uuid(),
  passage_id   uuid not null
               references public.qb_passages (id) on delete cascade,
  version      integer not null,
  title        text not null,
  instructions text,
  content      jsonb not null,
  module       text not null,
  test_type    text not null,
  published_by uuid,
  published_at timestamptz not null default now(),
  constraint qb_passage_versions_unique unique (passage_id, version)
);

-- ---------------------------------------------------------------------------
-- 4. public.qb_question_groups — a labeled group of questions that share
-- instructions (e.g. "Questions 1-5"). Visibility for students is derived:
-- a group is readable when at least one published question references it.
-- ---------------------------------------------------------------------------
create table if not exists public.qb_question_groups (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  instructions text,
  module       text not null
               constraint qb_question_groups_module_check
               check (module in ('listening', 'reading')),
  test_type    text not null
               constraint qb_question_groups_test_type_check
               check (test_type in ('academic', 'general_training')),
  passage_id   uuid
               references public.qb_passages (id) on delete set null,
  created_by   uuid not null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 5. public.qb_questions — the question records
--
-- Common metadata lives in columns; the type-specific structure lives in
-- `content` (validated by the CHECK constraint above, so it can never be
-- an uncontrolled dump). CORRECT ANSWERS ARE NEVER STORED HERE — they live
-- in public.qb_answers, which students cannot read.
--
-- search_text is a generated column for database-side search (the client
-- never loads the whole bank into memory).
-- ---------------------------------------------------------------------------
create table if not exists public.qb_questions (
  id                         uuid primary key default gen_random_uuid(),
  title                      text not null,
  description                text,
  test_type                  text not null
                             constraint qb_questions_test_type_check
                             check (test_type in ('academic', 'general_training')),
  module                     text not null
                             constraint qb_questions_module_check
                             check (module in ('listening', 'reading', 'writing', 'speaking')),
  section_number             integer
                             constraint qb_questions_section_check
                             check (section_number is null or section_number between 1 and 4),
  question_type              text not null,
  instructions               text,
  content                    jsonb not null default '{}'::jsonb,
  passage_id                 uuid
                             references public.qb_passages (id) on delete set null,
  group_id                   uuid
                             references public.qb_question_groups (id) on delete set null,
  difficulty                 text not null default 'medium'
                             constraint qb_questions_difficulty_check
                             check (difficulty in ('easy', 'medium', 'hard')),
  estimated_duration_seconds integer
                             constraint qb_questions_duration_check
                             check (estimated_duration_seconds is null
                                    or estimated_duration_seconds > 0),
  status                     text not null default 'draft'
                             constraint qb_questions_status_check
                             check (status in ('draft', 'published', 'archived')),
  version                    integer not null default 0,
  created_by                 uuid not null default auth.uid(),
  updated_by                 uuid,
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now(),
  search_text                text generated always as (
                               lower(
                                 coalesce(title, '') || ' ' ||
                                 coalesce(instructions, '') || ' ' ||
                                 coalesce(description, '') || ' ' ||
                                 coalesce(content::text, '')
                               )
                             ) stored,
  constraint qb_questions_module_type_check
    check (private.qb_module_type_ok(module, question_type)),
  constraint qb_questions_content_shape_check
    check (private.qb_content_shape_ok(question_type, content))
);

create index if not exists qb_questions_status_idx
  on public.qb_questions (status);
create index if not exists qb_questions_module_idx
  on public.qb_questions (module);
create index if not exists qb_questions_test_type_idx
  on public.qb_questions (test_type);
create index if not exists qb_questions_question_type_idx
  on public.qb_questions (question_type);
create index if not exists qb_questions_group_idx
  on public.qb_questions (group_id);
create index if not exists qb_questions_passage_idx
  on public.qb_questions (passage_id);

-- ---------------------------------------------------------------------------
-- 6. public.qb_answers — PROTECTED answer keys + explanations
--
-- One row per question (question_id is UNIQUE). Students have NO SELECT
-- policy on this table: they can never read correct answers, even though
-- the table privilege technically exists for managers. Explanations are
-- stored here too, because they reveal the answer.
-- ---------------------------------------------------------------------------
create table if not exists public.qb_answers (
  id          uuid primary key default gen_random_uuid(),
  question_id uuid not null unique
              references public.qb_questions (id) on delete cascade,
  answer      jsonb not null default '{}'::jsonb,
  explanation text,
  created_by  uuid not null default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint qb_answers_answer_object_check
    check (jsonb_typeof(answer) = 'object')
);

-- Immutable published question snapshots: a later examination stage
-- references (question_id, version) so attempts stay reproducible.
create table if not exists public.qb_question_versions (
  id                         uuid primary key default gen_random_uuid(),
  question_id                uuid not null
                             references public.qb_questions (id) on delete cascade,
  version                    integer not null,
  title                      text not null,
  instructions               text,
  content                    jsonb not null,
  question_type              text not null,
  module                     text not null,
  test_type                  text not null,
  passage_id                 uuid,
  group_id                   uuid,
  difficulty                 text not null,
  estimated_duration_seconds integer,
  answer                     jsonb,
  explanation                text,
  published_by               uuid,
  published_at               timestamptz not null default now(),
  constraint qb_question_versions_unique unique (question_id, version)
);

create index if not exists qb_question_versions_question_idx
  on public.qb_question_versions (question_id);

-- ---------------------------------------------------------------------------
-- 7. Versioning triggers — publish/edit NEVER destroys history
--
-- Publishing a question (or editing a published one) bumps `version` and
-- writes an immutable snapshot including the answer key AT PUBLISH TIME.
-- The trigger is SECURITY DEFINER so that clients need NO write privilege
-- on the versions tables at all; it only fires for owner/admin updates
-- because the RLS policies reject everybody else first.
-- ---------------------------------------------------------------------------
create or replace function private.qb_handle_question_versioning()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_answer      jsonb;
  v_explanation text;
  v_snapshot    boolean;
begin
  -- updated_by is maintained by the database, never by the client.
  if auth.uid() is not null then
    new.updated_by := auth.uid();
  end if;

  if new.status <> 'published' then
    -- Drafts and archived rows carry no new snapshot. Previous published
    -- versions remain in qb_question_versions forever.
    return new;
  end if;

  -- A listening/reading question can never go live without its answer key
  -- (writing/speaking content has no key by design). This complements the
  -- application-level check and keeps the publication workflow honest.
  if new.question_type not in ('writing_task_1', 'writing_task_2',
                               'speaking_part_1', 'speaking_part_2',
                               'speaking_part_3') then
    if not exists (
      select 1 from public.qb_answers a where a.question_id = new.id
    ) then
      raise exception
        'IELTS LAB: a question cannot be published without its answer key';
    end if;
  end if;

  if TG_OP = 'INSERT' then
    v_snapshot := true;
    new.version := 1;
  else
    v_snapshot :=
      old.status <> 'published'
      or old.title is distinct from new.title
      or old.instructions is distinct from new.instructions
      or old.content is distinct from new.content
      or old.passage_id is distinct from new.passage_id
      or old.group_id is distinct from new.group_id
      or old.difficulty is distinct from new.difficulty
      or old.estimated_duration_seconds
           is distinct from new.estimated_duration_seconds;
    if v_snapshot then
      new.version := old.version + 1;
    end if;
  end if;

  if v_snapshot then
    select a.answer, a.explanation
      into v_answer, v_explanation
      from public.qb_answers a
      where a.question_id = new.id
      limit 1;

    insert into public.qb_question_versions (
      question_id, version, title, instructions, content,
      question_type, module, test_type, passage_id, group_id,
      difficulty, estimated_duration_seconds, answer, explanation,
      published_by
    ) values (
      new.id, new.version, new.title, new.instructions, new.content,
      new.question_type, new.module, new.test_type, new.passage_id,
      new.group_id, new.difficulty, new.estimated_duration_seconds,
      v_answer, v_explanation, auth.uid()
    );
  end if;

  return new;
end;
$$;

revoke all on function private.qb_handle_question_versioning()
  from public, anon, authenticated;

drop trigger if exists trg_qb_questions_versioning on public.qb_questions;
create trigger trg_qb_questions_versioning
  before insert or update on public.qb_questions
  for each row
  execute function private.qb_handle_question_versioning();

create or replace function private.qb_handle_passage_versioning()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.updated_by := auth.uid();
  end if;

  if new.status <> 'published' then
    return new;
  end if;

  if TG_OP = 'INSERT' then
    new.version := 1;
  elsif old.status <> 'published'
        or old.title is distinct from new.title
        or old.instructions is distinct from new.instructions
        or old.content is distinct from new.content then
    new.version := old.version + 1;
  else
    return new;
  end if;

  insert into public.qb_passage_versions (
    passage_id, version, title, instructions, content,
    module, test_type, published_by
  ) values (
    new.id, new.version, new.title, new.instructions, new.content,
    new.module, new.test_type, auth.uid()
  );

  return new;
end;
$$;

revoke all on function private.qb_handle_passage_versioning()
  from public, anon, authenticated;

drop trigger if exists trg_qb_passages_versioning on public.qb_passages;
create trigger trg_qb_passages_versioning
  before insert or update on public.qb_passages
  for each row
  execute function private.qb_handle_passage_versioning();

-- ---------------------------------------------------------------------------
-- 8. Answer-key validation trigger
--
-- Runs on every answer write. Rejects keys for writing/speaking content
-- (they have no answer key) and keys whose structure does not match the
-- parent question's type. SECURITY INVOKER: only owner/admin can write
-- answers (RLS), and they hold the required SELECT on qb_questions.
-- ---------------------------------------------------------------------------
create or replace function private.qb_validate_answer()
returns trigger
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_question_type text;
begin
  select q.question_type
    into v_question_type
    from public.qb_questions q
    where q.id = new.question_id;

  if v_question_type is null then
    raise exception
      'IELTS LAB: the question for this answer key does not exist or is not visible';
  end if;

  if v_question_type in ('writing_task_1', 'writing_task_2',
                         'speaking_part_1', 'speaking_part_2',
                         'speaking_part_3') then
    raise exception
      'IELTS LAB: writing and speaking content does not take an answer key';
  end if;

  if not private.qb_answer_shape_ok(v_question_type, new.answer) then
    raise exception
      'IELTS LAB: the answer key does not match the structure required for question type %',
      v_question_type;
  end if;

  return new;
end;
$$;

revoke all on function private.qb_validate_answer()
  from public, anon, authenticated;

drop trigger if exists trg_qb_answers_validate on public.qb_answers;
create trigger trg_qb_answers_validate
  before insert or update on public.qb_answers
  for each row
  execute function private.qb_validate_answer();

-- ---------------------------------------------------------------------------
-- 9. public.qb_bank_stats() — REAL overview counts for the management UI
--
-- SECURITY DEFINER with an explicit role check: anything other than an
-- active owner/admin raises an exception (PostgREST turns this into a
-- failed RPC the app reports honestly). Counts always come from the
-- database — the UI never invents statistics.
-- ---------------------------------------------------------------------------
create or replace function public.qb_bank_stats()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not private.is_content_manager() then
    raise exception
      'IELTS LAB: only owner or admin accounts may read question bank statistics';
  end if;

  select jsonb_build_object(
    'total',
      (select count(*) from public.qb_questions),
    'draft',
      (select count(*) from public.qb_questions where status = 'draft'),
    'published',
      (select count(*) from public.qb_questions where status = 'published'),
    'archived',
      (select count(*) from public.qb_questions where status = 'archived'),
    'passages_total',
      (select count(*) from public.qb_passages),
    'passages_published',
      (select count(*) from public.qb_passages where status = 'published'),
    'groups_total',
      (select count(*) from public.qb_question_groups),
    'by_module', (
      select coalesce(jsonb_object_agg(module_stats.module, module_stats.payload), '{}'::jsonb)
        from (
          select module,
                 jsonb_build_object(
                   'total', count(*),
                   'draft', count(*) filter (where status = 'draft'),
                   'published', count(*) filter (where status = 'published'),
                   'archived', count(*) filter (where status = 'archived')
                 ) as payload
            from public.qb_questions
           group by module
        ) as module_stats
    )
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.qb_bank_stats() from public, anon, authenticated;
grant execute on function public.qb_bank_stats() to authenticated;

-- ---------------------------------------------------------------------------
-- 10. Row Level Security + least-privilege grants
--
-- Students: SELECT published questions/passages (+ derived groups) only.
-- Owner/admin: full management. Everybody else: nothing.
-- ---------------------------------------------------------------------------

-- 10.1 public.qb_questions
alter table public.qb_questions enable row level security;
revoke all on public.qb_questions from public, anon, authenticated;
grant select on public.qb_questions to authenticated;
-- status is NOT insertable: every record starts as a draft, publishing is
-- always an explicit UPDATE (which is versioned by the trigger).
-- test_type/module/question_type are not updatable: the type identity of a
-- saved record stays stable; create a new record instead.
grant insert (title, description, test_type, module, section_number,
              question_type, instructions, content, passage_id, group_id,
              difficulty, estimated_duration_seconds)
  on public.qb_questions to authenticated;
grant update (title, description, section_number, instructions, content,
              passage_id, group_id, difficulty,
              estimated_duration_seconds, status)
  on public.qb_questions to authenticated;
grant delete on public.qb_questions to authenticated;

drop policy if exists qb_questions_select on public.qb_questions;
create policy qb_questions_select
  on public.qb_questions
  for select to authenticated
  using (
    (select private.is_active_approved())
    and (
      status = 'published'
      or (select private.is_content_manager())
    )
  );

drop policy if exists qb_questions_insert on public.qb_questions;
create policy qb_questions_insert
  on public.qb_questions
  for insert to authenticated
  with check (
    (select private.is_content_manager())
  );

drop policy if exists qb_questions_update on public.qb_questions;
create policy qb_questions_update
  on public.qb_questions
  for update to authenticated
  using (
    (select private.is_content_manager())
  )
  with check (
    (select private.is_content_manager())
  );

-- Only DRAFTS are deletable: published/archived history is permanent.
drop policy if exists qb_questions_delete_draft on public.qb_questions;
create policy qb_questions_delete_draft
  on public.qb_questions
  for delete to authenticated
  using (
    (select private.is_content_manager())
    and status = 'draft'
  );

-- 10.2 public.qb_passages
alter table public.qb_passages enable row level security;
revoke all on public.qb_passages from public, anon, authenticated;
grant select on public.qb_passages to authenticated;
grant insert (title, description, module, test_type, instructions, content)
  on public.qb_passages to authenticated;
grant update (title, description, instructions, content)
  on public.qb_passages to authenticated;
grant delete on public.qb_passages to authenticated;

drop policy if exists qb_passages_select on public.qb_passages;
create policy qb_passages_select
  on public.qb_passages
  for select to authenticated
  using (
    (select private.is_active_approved())
    and (
      status = 'published'
      or (select private.is_content_manager())
    )
  );

drop policy if exists qb_passages_insert on public.qb_passages;
create policy qb_passages_insert
  on public.qb_passages
  for insert to authenticated
  with check (
    (select private.is_content_manager())
  );

drop policy if exists qb_passages_update on public.qb_passages;
create policy qb_passages_update
  on public.qb_passages
  for update to authenticated
  using (
    (select private.is_content_manager())
  )
  with check (
    (select private.is_content_manager())
  );

drop policy if exists qb_passages_delete_draft on public.qb_passages;
create policy qb_passages_delete_draft
  on public.qb_passages
  for delete to authenticated
  using (
    (select private.is_content_manager())
    and status = 'draft'
  );

-- 10.3 public.qb_question_groups — students only see groups that have at
-- least one published question.
alter table public.qb_question_groups enable row level security;
revoke all on public.qb_question_groups from public, anon, authenticated;
grant select on public.qb_question_groups to authenticated;
grant insert (title, instructions, module, test_type, passage_id)
  on public.qb_question_groups to authenticated;
grant update (title, instructions, passage_id)
  on public.qb_question_groups to authenticated;
grant delete on public.qb_question_groups to authenticated;

drop policy if exists qb_question_groups_select on public.qb_question_groups;
create policy qb_question_groups_select
  on public.qb_question_groups
  for select to authenticated
  using (
    (select private.is_active_approved())
    and (
      (select private.is_content_manager())
      or exists (
        select 1
          from public.qb_questions q
         where q.group_id = qb_question_groups.id
           and q.status = 'published'
      )
    )
  );

drop policy if exists qb_question_groups_insert on public.qb_question_groups;
create policy qb_question_groups_insert
  on public.qb_question_groups
  for insert to authenticated
  with check (
    (select private.is_content_manager())
  );

drop policy if exists qb_question_groups_update on public.qb_question_groups;
create policy qb_question_groups_update
  on public.qb_question_groups
  for update to authenticated
  using (
    (select private.is_content_manager())
  )
  with check (
    (select private.is_content_manager())
  );

drop policy if exists qb_question_groups_delete on public.qb_question_groups;
create policy qb_question_groups_delete
  on public.qb_question_groups
  for delete to authenticated
  using (
    (select private.is_content_manager())
  );

-- 10.4 public.qb_answers — the protected table. NO student policy exists,
-- so students can never read correct answers or explanations.
alter table public.qb_answers enable row level security;
revoke all on public.qb_answers from public, anon, authenticated;
grant select on public.qb_answers to authenticated;
grant insert (question_id, answer, explanation) on public.qb_answers to authenticated;
grant update (answer, explanation) on public.qb_answers to authenticated;
grant delete on public.qb_answers to authenticated;

drop policy if exists qb_answers_select on public.qb_answers;
create policy qb_answers_select
  on public.qb_answers
  for select to authenticated
  using (
    (select private.is_content_manager())
  );

drop policy if exists qb_answers_insert on public.qb_answers;
create policy qb_answers_insert
  on public.qb_answers
  for insert to authenticated
  with check (
    (select private.is_content_manager())
  );

drop policy if exists qb_answers_update on public.qb_answers;
create policy qb_answers_update
  on public.qb_answers
  for update to authenticated
  using (
    (select private.is_content_manager())
  )
  with check (
    (select private.is_content_manager())
  );

drop policy if exists qb_answers_delete on public.qb_answers;
create policy qb_answers_delete
  on public.qb_answers
  for delete to authenticated
  using (
    (select private.is_content_manager())
  );

-- 10.5 Version history — READ-only for owner/admin via RLS; writes happen
-- exclusively through the SECURITY DEFINER triggers (clients have no
-- INSERT/UPDATE/DELETE privilege at all).
alter table public.qb_question_versions enable row level security;
revoke all on public.qb_question_versions from public, anon, authenticated;
grant select on public.qb_question_versions to authenticated;

drop policy if exists qb_question_versions_select on public.qb_question_versions;
create policy qb_question_versions_select
  on public.qb_question_versions
  for select to authenticated
  using (
    (select private.is_content_manager())
  );

alter table public.qb_passage_versions enable row level security;
revoke all on public.qb_passage_versions from public, anon, authenticated;
grant select on public.qb_passage_versions to authenticated;

drop policy if exists qb_passage_versions_select on public.qb_passage_versions;
create policy qb_passage_versions_select
  on public.qb_passage_versions
  for select to authenticated
  using (
    (select private.is_content_manager())
  );

-- ---------------------------------------------------------------------------
-- 11. updated_at maintenance (shared Stage 2 trigger, applied to new tables)
-- ---------------------------------------------------------------------------
drop trigger if exists trg_qb_passages_updated_at on public.qb_passages;
create trigger trg_qb_passages_updated_at
  before update on public.qb_passages
  for each row
  execute function private.set_updated_at();

drop trigger if exists trg_qb_question_groups_updated_at
  on public.qb_question_groups;
create trigger trg_qb_question_groups_updated_at
  before update on public.qb_question_groups
  for each row
  execute function private.set_updated_at();

drop trigger if exists trg_qb_questions_updated_at on public.qb_questions;
create trigger trg_qb_questions_updated_at
  before update on public.qb_questions
  for each row
  execute function private.set_updated_at();

drop trigger if exists trg_qb_answers_updated_at on public.qb_answers;
create trigger trg_qb_answers_updated_at
  before update on public.qb_answers
  for each row
  execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- 12. Inline documentation for future maintainers
-- ---------------------------------------------------------------------------
comment on function private.is_content_manager() is
  'Stage 4 RLS helper: true only when the JWT email is an ACTIVE owner/admin allowlist entry. SECURITY DEFINER because clients cannot read allowed_users.';

comment on table public.qb_passages is
  'Stage 4 question bank: shared Reading/Listening passage content. Students read published rows only; owner/admin manage. Storage-file uploads are deferred to a later stage (audio_ref is a plain reference).';

comment on table public.qb_question_groups is
  'Stage 4 question bank: instruction groups for Listening/Reading (e.g. Questions 1-5). Student visibility is derived from referenced published questions.';

comment on table public.qb_questions is
  'Stage 4 question bank records. Correct answers are NEVER stored here (see qb_answers). content is a per-question-type structure enforced by qb_questions_content_shape_check. Editing a published row bumps version and snapshots history into qb_question_versions.';

comment on table public.qb_answers is
  'PROTECTED Stage 4 answer keys + explanations. Students have no RLS policy on this table and can never read it. Managed by owner/admin only.';

comment on table public.qb_question_versions is
  'Immutable published-question snapshots written only by trg_qb_questions_versioning (SECURITY DEFINER). Future examination stages reference (question_id, version) for reproducible attempts. Clients have no write privilege.';

comment on table public.qb_passage_versions is
  'Immutable published-passage snapshots written only by trg_qb_passages_versioning (SECURITY DEFINER). Clients have no write privilege.';

comment on function public.qb_bank_stats() is
  'Real question-bank overview counts (status totals + per-module breakdown) for the owner/admin management UI. Raises an exception for any caller who is not an active owner/admin.';

commit;
