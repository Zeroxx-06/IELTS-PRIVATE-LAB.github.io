-- ===========================================================================
-- IELTS LAB — PRIVATE EDITION
-- Stage 4 database tests: question bank RLS, answer protection, versioning
--
-- How to run (preferred — Supabase CLI, fully local, needs Docker):
--   1. supabase start        (local dev stack)
--   2. supabase db reset     (applies supabase/migrations/*)
--   3. supabase test db      (runs every file in supabase/tests/)
--
-- Fallback (read-only against a linked project, no schema changes):
--   run this file with pg_prove, or paste it into the SQL Editor after a
--   one-time `create extension if not exists pgtap with schema extensions;`
--   — see supabase/tests/README.md.
--
-- SAFETY: everything runs inside ONE transaction that is rolled back at the
-- end. Nothing is created, changed or destroyed in your real data. The only
-- rows touched are fixtures with @rls-test.example addresses.
--
-- These tests cover: draft-only creation, content/answer shape validation,
-- the draft -> published -> archived workflow, version snapshots, STUDENT
-- DENIALS (no question writes, no drafts, NO ANSWER KEYS, no version
-- access), owner/admin management, suspended-manager denial, passages,
-- groups, and the qb_bank_stats() RPC authorization.
-- ===========================================================================

begin;

select plan(74);

-- pgTAP + impersonation pre-check (same as in the Stage 2 test files)
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pgtap') then
    raise exception
      'pgTAP is not installed. First run:  create extension if not exists pgtap with schema extensions;  then re-run this test file.';
  end if;
  begin
    execute 'set local role authenticated';
    execute 'reset role';
  exception when others then
    raise exception
      'This test needs to impersonate the anon/authenticated roles. Connect with the postgres role (the default in the Supabase SQL Editor) and re-run.';
  end;
end $$;

create or replace function pg_temp.probe_scalar(
  run_as text,
  sub    uuid,
  email  text,
  stmt   text
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  result_text text;
  err_state   text;
  failed      boolean := false;
begin
  execute format('set local role %I', run_as);
  if sub is not null then
    execute format('set local request.jwt.claim.sub = %L', sub::text);
    execute format('set local request.jwt.claim.email = %L', coalesce(email, ''));
    execute format(
      'set local request.jwt.claims = %L',
      jsonb_build_object('sub', sub::text, 'email', coalesce(email, ''), 'role', run_as)::text
    );
  end if;
  begin
    execute stmt into result_text;
  exception when others then
    failed    := true;
    err_state := SQLSTATE;
  end;
  execute 'reset role';
  execute 'reset request.jwt.claim.sub';
  execute 'reset request.jwt.claim.email';
  execute 'reset request.jwt.claims';
  if failed then
    return '!' || err_state;
  end if;
  if result_text is null then
    return '<null>';
  end if;
  return result_text;
end;
$$;

-- Test identities
--   owner       a0000000-0000-0000-0000-000000000001
--   studentA    a0000000-0000-0000-0000-000000000002
--   studentB    a0000000-0000-0000-0000-000000000003
--   admin       a0000000-0000-0000-0000-000000000007
--
-- Fixed content ids used below
--   question q1 b0000000-0000-0000-0000-000000000001 (reading, published)
--   question q2 b0000000-0000-0000-0000-000000000002 (reading draft, deleted)
--   question q4 b0000000-0000-0000-0000-000000000004 (writing draft, deleted)
--   question q5 b0000000-0000-0000-0000-000000000005 (reading draft, deleted)
--   passage  p1 c0000000-0000-0000-0000-000000000001 (reading, published)
--   passage  p2 c0000000-0000-0000-0000-000000000002 (reading draft)
--   group    g1 d0000000-0000-0000-0000-000000000001 (referenced by q1)
--   group    g2 d0000000-0000-0000-0000-000000000002 (unreferenced)

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres, bypassing RLS)
-- ---------------------------------------------------------------------------
insert into public.allowed_users (email, role, status) values
  ('rls-owner@rls-test.example',       'owner',   'active'),
  ('rls-admin@rls-test.example',       'admin',   'active'),
  ('rls-student-a@rls-test.example',   'student', 'active'),
  ('rls-student-b@rls-test.example',   'student', 'active'),
  ('rls-suspendable@rls-test.example', 'student', 'active');

insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'rls-owner@rls-test.example', '{}'),
  ('a0000000-0000-0000-0000-000000000002', 'rls-student-a@rls-test.example', '{}'),
  ('a0000000-0000-0000-0000-000000000003', 'rls-student-b@rls-test.example', '{}'),
  ('a0000000-0000-0000-0000-000000000005', 'rls-suspendable@rls-test.example', '{}'),
  ('a0000000-0000-0000-0000-000000000007', 'rls-admin@rls-test.example', '{}');

update public.allowed_users
   set status = 'suspended'
 where email = 'rls-suspendable@rls-test.example';

-- ---------------------------------------------------------------------------
-- 1. Draft creation + database-level shape validation
-- ---------------------------------------------------------------------------
select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'insert into public.qb_questions (id, title, test_type, module, question_type, content) values (''b0000000-0000-0000-0000-000000000001'', ''T/F/NG basics'', ''academic'', ''reading'', ''tfng'', ''{"statement": "The passage states that coffee was first grown in Brazil."}'')'),
  '<null>',
  'an owner can create a draft question'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'select version::text from public.qb_questions where id = ''b0000000-0000-0000-0000-000000000001'''),
  '0',
  'a new draft starts at version 0'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'insert into public.qb_questions (title, test_type, module, question_type, content) values (''Broken mcq'', ''academic'', ''reading'', ''mcq'', ''{"prompt": "Pick one."}'')'),
  '!23514',
  'content missing the required options array is rejected by the database'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'insert into public.qb_questions (title, test_type, module, question_type, content) values (''Wrong module'', ''academic'', ''writing'', ''tfng'', ''{"statement": "x"}'')'),
  '!23514',
  'a question type illegal for the module is rejected by the database'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'insert into public.qb_questions (title, test_type, module, question_type, content) values (''Broken cue card'', ''academic'', ''speaking'', ''speaking_part_2'', ''{"topic": "Hometown"}'')'),
  '!23514',
  'a speaking part 2 without a cue card object is rejected by the database'
);

-- ---------------------------------------------------------------------------
-- 2. Answer keys: structure validation + writing/speaking rejection
-- ---------------------------------------------------------------------------
select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'insert into public.qb_answers (question_id, answer, explanation) values (''b0000000-0000-0000-0000-000000000001'', ''{"value": "TRUE"}'', ''The passage directly states it.'')'),
  '<null>',
  'an owner can store a valid answer key for a draft question'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'insert into public.qb_answers (question_id, answer) values (''b0000000-0000-0000-0000-000000000001'', ''{"selected_index": "zero"}'')'),
  '!P0001',
  'an answer key whose structure does not match the question type is rejected'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'insert into public.qb_questions (id, title, test_type, module, question_type, content) values (''b0000000-0000-0000-0000-000000000004'', ''GT letter task'', ''general_training'', ''writing_task_1'', ''{"prompt": "Write a letter to your landlord.", "letter_register": "formal", "min_words": 150, "suggested_minutes": 20}'')'),
  '<null>',
  'an owner can create a General Training writing task draft'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'insert into public.qb_answers (question_id, answer) values (''b0000000-0000-0000-0000-000000000004'', ''{"value": "TRUE"}'')'),
  '!P0001',
  'writing content rejects an answer key entirely'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'insert into public.qb_questions (id, title, test_type, module, question_type, content) values (''b0000000-0000-0000-0000-000000000005'', ''Sentence completion'', ''academic'', ''reading'', ''sentence_completion'', ''{"items": [{"id": "blank-1", "prompt": "The library closes at ___.", "word_limit": 2}]}'' )'),
  '<null>',
  'an owner can create a completion draft with a word limit'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'insert into public.qb_answers (question_id, answer) values (''b0000000-0000-0000-0000-000000000005'', ''{"blanks": {"blank-1": {"accepted": []}}}'')'),
  '!P0001',
  'a completion answer with an empty accepted list is rejected'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'insert into public.qb_answers (question_id, answer) values (''b0000000-0000-0000-0000-000000000005'', ''{"blanks": {"blank-1": {"accepted": ["6 pm", "six pm"]}}}'')'),
  '<null>',
  'a completion answer with accepted variants is accepted'
);

-- ---------------------------------------------------------------------------
-- 3. Column-level protection: identity stays stable, creations are drafts
-- ---------------------------------------------------------------------------
select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'with u as (update public.qb_questions set question_type = ''ynng'' where id = ''b0000000-0000-0000-0000-000000000001'' returning 1) select count(*) from u'),
  '!42501',
  'the question type cannot be changed after creation (column grant)'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'insert into public.qb_questions (title, test_type, module, question_type, content, status) values (''Sneaky publish'', ''academic'', ''reading'', ''tfng'', ''{"statement": "x"}'', ''published'')'),
  '!42501',
  'a question can never be created directly as published (status is not insertable)'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000007',
    'rls-admin@rls-test.example',
    'select count(*) from public.qb_questions where id = ''b0000000-0000-0000-0000-000000000001'''),
  '1',
  'an admin (owner/admin role) can read drafts'
);

-- ---------------------------------------------------------------------------
-- 4. Publication, version snapshot, and student visibility
-- ---------------------------------------------------------------------------
select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'update public.qb_questions set status = ''published'' where id = ''b0000000-0000-0000-0000-000000000001'''),
  '<null>',
  'an owner can publish a draft'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'select version::text from public.qb_questions where id = ''b0000000-0000-0000-0000-000000000001'''),
  '1',
  'publishing bumps the version to 1'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'select count(*) from public.qb_question_versions where question_id = ''b0000000-0000-0000-0000-000000000001'''),
  '1',
  'publishing writes exactly one immutable snapshot'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'select (answer ->> ''value'') from public.qb_question_versions where question_id = ''b0000000-0000-0000-0000-000000000001'' and version = 1'),
  'TRUE',
  'the version snapshot preserves the answer key at publish time'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select count(*) from public.qb_questions where id = ''b0000000-0000-0000-0000-000000000001'''),
  '1',
  'a student can read a published question'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select count(*) from public.qb_answers'),
  '0',
  'a student can NEVER read answer keys (no policy on qb_answers)'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'with u as (update public.qb_questions set status = ''archived'' where id = ''b0000000-0000-0000-0000-000000000001'' returning 1) select count(*) from u'),
  '0',
  'a student cannot change the publication status'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'insert into public.qb_questions (title, test_type, module, question_type, content) values (''Student q'', ''academic'', ''reading'', ''tfng'', ''{"statement": "x"}'')'),
  '!42501',
  'a student cannot create questions'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'with d as (delete from public.qb_questions where id = ''b0000000-0000-0000-0000-000000000001'' returning 1) select count(*) from d'),
  '0',
  'a student cannot delete a published question'
);

-- ---------------------------------------------------------------------------
-- 5. Editing published content versions it (never silently rewrites it)
-- ---------------------------------------------------------------------------
select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'update public.qb_questions set content = ''{"statement": "The passage states that coffee was first grown in Ethiopia."}'' where id = ''b0000000-0000-0000-0000-000000000001'''),
  '<null>',
  'an owner can edit a published question'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'select version::text from public.qb_questions where id = ''b0000000-0000-0000-0000-000000000001'''),
  '2',
  'editing published content bumps the version to 2'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'select count(*) from public.qb_question_versions where question_id = ''b0000000-0000-0000-0000-000000000001'''),
  '2',
  'both published versions remain in history'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select count(*) from public.qb_question_versions'),
  '0',
  'a student can never read version history'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'insert into public.qb_question_versions (question_id, version, title, content, question_type, module, test_type, difficulty) values (''b0000000-0000-0000-0000-000000000001'', 99, ''hax'', ''{}'', ''tfng'', ''reading'', ''academic'', ''easy'')'),
  '!42501',
  'clients have no write privilege on the versions table at all'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'select count(*) from public.qb_question_versions where question_id = ''b0000000-0000-0000-0000-000000000001'''),
  '2',
  'the owner can audit the full modification history'
);

-- ---------------------------------------------------------------------------
-- 6. Archive and re-publish
-- ---------------------------------------------------------------------------
select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'update public.qb_questions set status = ''archived'' where id = ''b0000000-0000-0000-0000-000000000001'''),
  '<null>',
  'an owner can archive published content'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select count(*) from public.qb_questions where id = ''b0000000-0000-0000-0000-000000000001'''),
  '0',
  'archived content disappears from students'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'update public.qb_questions set status = ''published'' where id = ''b0000000-0000-0000-0000-000000000001'''),
  '<null>',
  'an owner can re-publish archived content'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'select version::text from public.qb_questions where id = ''b0000000-0000-0000-0000-000000000001'''),
  '3',
  're-publishing archived content creates version 3'
);

-- ---------------------------------------------------------------------------
-- 7. Drafts are invisible to students, deletable by managers only
-- ---------------------------------------------------------------------------
select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'insert into public.qb_questions (id, title, test_type, module, question_type, content) values (''b0000000-0000-0000-0000-000000000002'', ''Unfinished draft'', ''academic'', ''reading'', ''tfng'', ''{"statement": "draft statement"}'')'),
  '<null>',
  'an owner can create another draft'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select count(*) from public.qb_questions where id = ''b0000000-0000-0000-0000-000000000002'''),
  '0',
  'a student cannot read drafts'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000007',
    'rls-admin@rls-test.example',
    'select count(*) from public.qb_questions where id = ''b0000000-0000-0000-0000-000000000002'''),
  '1',
  'an admin can read drafts'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'with d as (delete from public.qb_questions where id = ''b0000000-0000-0000-0000-000000000002'' returning 1) select count(*) from d'),
  '0',
  'a student cannot delete even a draft'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'with d as (delete from public.qb_questions where id = ''b0000000-0000-0000-0000-000000000002'' returning 1) select count(*) from d'),
  '1',
  'an owner can delete a DRAFT (the only deletable state)'
);

-- ---------------------------------------------------------------------------
-- 8. A suspended owner/admin loses every content privilege
-- ---------------------------------------------------------------------------
update public.allowed_users
   set status = 'suspended'
 where email = 'rls-admin@rls-test.example';

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000007',
    'rls-admin@rls-test.example',
    'select count(*) from public.qb_questions'),
  '0',
  'a suspended admin sees no questions (not even published ones)'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000007',
    'rls-admin@rls-test.example',
    'insert into public.qb_questions (title, test_type, module, question_type, content) values (''Suspended'', ''academic'', ''reading'', ''tfng'', ''{"statement": "x"}'')'),
  '!42501',
  'a suspended admin cannot create questions'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000007',
    'rls-admin@rls-test.example',
    'select count(*) from public.qb_answers'),
  '0',
  'a suspended admin cannot read answer keys'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000007',
    'rls-admin@rls-test.example',
    'select public.qb_bank_stats()'),
  '!P0001',
  'a suspended admin cannot read question bank statistics'
);

-- ---------------------------------------------------------------------------
-- 9. Passages: same publication workflow and protections
-- ---------------------------------------------------------------------------
select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'insert into public.qb_passages (id, title, module, test_type, content) values (''c0000000-0000-0000-0000-000000000001'', ''Coffee history'', ''reading'', ''academic'', ''{"paragraphs": [{"label": "A", "text": "Coffee was first cultivated in Ethiopia."}, {"label": "B", "text": "Brazil later became the largest producer."}]}'')'),
  '<null>',
  'an owner can create a reading passage draft'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'insert into public.qb_passages (title, module, test_type, content) values (''Broken passage'', ''reading'', ''academic'', ''{"paragraphs": [{"label": "A"}]}'')'),
  '!23514',
  'a passage paragraph without text is rejected by the database'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'update public.qb_passages set status = ''published'' where id = ''c0000000-0000-0000-0000-000000000001'''),
  '<null>',
  'an owner can publish a passage'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'select version::text from public.qb_passages where id = ''c0000000-0000-0000-0000-000000000001'''),
  '1',
  'publishing a passage creates version 1'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'select count(*) from public.qb_passage_versions where passage_id = ''c0000000-0000-0000-0000-000000000001'''),
  '1',
  'the passage snapshot table records the publication'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select count(*) from public.qb_passages where id = ''c0000000-0000-0000-0000-000000000001'''),
  '1',
  'a student can read a published passage'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'insert into public.qb_passages (id, title, module, test_type, content) values (''c0000000-0000-0000-0000-000000000002'', ''Listening transcript draft'', ''listening'', ''academic'', ''{"text": "Section 1 script will be pasted here."}'')'),
  '<null>',
  'an owner can create a listening passage draft'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select count(*) from public.qb_passages where id = ''c0000000-0000-0000-0000-000000000002'''),
  '0',
  'a student cannot read draft passages'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'insert into public.qb_passages (title, module, test_type, content) values (''Student passage'', ''reading'', ''academic'', ''{}'')'),
  '!42501',
  'a student cannot create passages'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'update public.qb_passages set content = ''{"paragraphs": [{"label": "A", "text": "Revised coffee history paragraph."}]}'', status = ''published'' where id = ''c0000000-0000-0000-0000-000000000001'''),
  '<null>',
  'an owner can edit a published passage (re-publishing it)'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'select version::text from public.qb_passages where id = ''c0000000-0000-0000-0000-000000000001'''),
  '2',
  'editing published passage content bumps the passage version to 2'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select count(*) from public.qb_passage_versions'),
  '0',
  'a student can never read passage version history'
);

-- ---------------------------------------------------------------------------
-- 10. Question groups: student visibility is derived from published usage
-- ---------------------------------------------------------------------------
select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'insert into public.qb_question_groups (id, title, instructions, module, test_type) values (''d0000000-0000-0000-0000-000000000001'', ''Questions 1-3'', ''Do the following statements agree with the information given in the passage?'', ''reading'', ''academic'')'),
  '<null>',
  'an owner can create a question group'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'update public.qb_questions set group_id = ''d0000000-0000-0000-0000-000000000001'' where id = ''b0000000-0000-0000-0000-000000000001'''),
  '<null>',
  'an owner can attach a published question to a group'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select count(*) from public.qb_question_groups where id = ''d0000000-0000-0000-0000-000000000001'''),
  '1',
  'a student sees a group that a published question references'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'insert into public.qb_question_groups (id, title, module, test_type) values (''d0000000-0000-0000-0000-000000000002'', ''Unused group'', ''reading'', ''academic'')'),
  '<null>',
  'an owner can create an unreferenced group'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select count(*) from public.qb_question_groups where id = ''d0000000-0000-0000-0000-000000000002'''),
  '0',
  'a student cannot see a group with no published questions'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'select count(*) from public.qb_question_groups where id = ''d0000000-0000-0000-0000-000000000002'''),
  '1',
  'the owner can see the unreferenced group'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'insert into public.qb_question_groups (title, module, test_type) values (''Student group'', ''reading'', ''academic'')'),
  '!42501',
  'a student cannot create question groups'
);

-- ---------------------------------------------------------------------------
-- 11. Publishing without an answer key is refused by the database
-- ---------------------------------------------------------------------------
select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'insert into public.qb_questions (id, title, test_type, module, question_type, content) values (''b0000000-0000-0000-0000-000000000006'', ''No key yet'', ''academic'', ''reading'', ''tfng'', ''{"statement": "A statement waiting for its answer key."}'')'),
  '<null>',
  'an owner can save a DRAFT without an answer key'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'update public.qb_questions set status = ''published'' where id = ''b0000000-0000-0000-0000-000000000006'''),
  '!P0001',
  'publishing a question without an answer key is refused by the database'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'with d as (delete from public.qb_questions where id = ''b0000000-0000-0000-0000-000000000006'' returning 1) select count(*) from d'),
  '1',
  'the keyless draft is removed (clean stats baseline)'
);

-- ---------------------------------------------------------------------------
-- 12. qb_bank_stats(): real counts, strict authorization
-- ---------------------------------------------------------------------------
select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'with d as (delete from public.qb_questions where id = ''b0000000-0000-0000-0000-000000000004'' returning 1) select count(*) from d'),
  '1',
  'the writing draft fixture is removed (clean stats baseline)'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'with d as (delete from public.qb_questions where id = ''b0000000-0000-0000-0000-000000000005'' returning 1) select count(*) from d'),
  '1',
  'the completion draft fixture is removed (clean stats baseline)'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'select (public.qb_bank_stats() ->> ''total'')'),
  '1',
  'qb_bank_stats reports the real total question count'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'select (public.qb_bank_stats() ->> ''published'')'),
  '1',
  'qb_bank_stats reports the real published count'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'select (public.qb_bank_stats() ->> ''draft'')'),
  '0',
  'qb_bank_stats reports the real draft count'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'select (public.qb_bank_stats() -> ''by_module'' -> ''reading'' ->> ''total'')'),
  '1',
  'qb_bank_stats breaks counts down by module'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000001',
    'rls-owner@rls-test.example',
    'select (public.qb_bank_stats() ->> ''passages_total'')'),
  '2',
  'qb_bank_stats reports the real passage count'
);

select is(
  pg_temp.probe_scalar(
    'authenticated',
    'a0000000-0000-0000-0000-000000000002',
    'rls-student-a@rls-test.example',
    'select public.qb_bank_stats()'),
  '!P0001',
  'a student cannot read question bank statistics'
);

select is(
  pg_temp.probe_scalar('anon', null, null,
    'select public.qb_bank_stats()'),
  '!42501',
  'an anonymous caller has no execute right on qb_bank_stats'
);

select * from finish();
rollback;
