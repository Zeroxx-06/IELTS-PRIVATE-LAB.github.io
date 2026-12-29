# Stage 4 — Question Bank & Content Management

## Implementation report: IELTS question bank, owner/admin CMS, publication workflow

This document describes exactly what Stage 4 changed, how it is tested, and
every manual task. It is written for the owner running Windows PowerShell.
Stage 4 adds ONE new migration, a role-gated management area and a JSON
import/export system. Stages 1-3 are untouched.

**Who did what:** the coding agent created all files, ran all tests, the
lint, the credentials scan and the production build. YOU (the owner) run one
manual migration command and verify the features — see "Manual Supabase
setup" below.

---

## 1. Database schema

Migration: `supabase/migrations/20261229120000_stage4_question_bank.sql`
(one versioned migration, safe to re-run, drops nothing, touches no Stage
1-3 object).

| Table | Purpose |
| --- | --- |
| `public.qb_passages` | Shared Reading/Listening passage content (labelled paragraphs or plain text). |
| `public.qb_passage_versions` | Immutable passage snapshots written at publish time. |
| `public.qb_question_groups` | Instruction groups ("Questions 1-5") with an optional passage link. Student visibility is DERIVED from referenced published questions. |
| `public.qb_questions` | The question records: metadata columns + a type-specific `content` object guarded by a CHECK constraint. **Correct answers are never stored here.** |
| `public.qb_question_versions` | Immutable question snapshots (content + answer key at publish time). Future examination stages reference `(question_id, version)`. |
| `public.qb_answers` | **PROTECTED answer keys + explanations.** One row per question (`question_id` UNIQUE). Students have NO RLS policy on this table. |

Design notes:

- Normalized: common metadata lives in columns; only the genuinely
  type-specific structure lives in `content` (JSONB) — and that structure is
  ENFORCED by `qb_questions_content_shape_check` (a CHECK constraint backed
  by the `private.qb_content_shape_ok` validator), so the JSON field can
  never become an uncontrolled dump.
- `search_text` is a generated column (title + instructions + description +
  content, lowercased) so search runs in the DATABASE and the browser never
  loads the whole bank.
- `created_by`/`updated_by` reference no FK on purpose: content must survive
  account removal; the values are maintained by database defaults and the
  versioning trigger (`auth.uid()`), never by client input.
- `public.qb_bank_stats()` — SECURITY DEFINER RPC returning the REAL counts
  for the overview (status totals + per-module breakdown). It raises an
  exception for anyone who is not an active owner/admin.

## 2. Question types

The single registry `src/lib/question-bank/constants.ts` maps every type to
its modules, editor family and answer-key rule — mirrored exactly by the
database CHECK `qb_questions_module_type_check`:

| Module | Types |
| --- | --- |
| Listening | Multiple choice, Matching, Plan/map/diagram labelling, Form/Note/Table/Flow-chart completion, Sentence completion, Short answer |
| Reading | Multiple choice, T/F/NG, Y/N/NG, Matching headings, Matching information, Matching features, Matching sentence endings, Sentence/Summary/Note/Table/Flow-chart completion, Short answer |
| Writing | Task 1 (Academic visual or GT formal/semi-formal/informal letter — `letter_register`), Task 2 essay |
| Speaking | Part 1 questions, Part 2 cue card (points, preparation/speaking time, follow-ups), Part 3 discussion |

Each type stores its content in a validated shape, for example:

- `mcq` → `{ prompt, options[2-8], media_ref? }` + answer `{ selected_index }`
- `tfng`/`ynng` → `{ statement }` + answer `{ value: TRUE/FALSE/NOT_GIVEN }`
- matching family → `{ items[{id,text,label?}], options[{id,text}] }` + answer
  `{ mapping: { itemId → optionId } }` (every item mapped, options used once)
- completion family → `{ items[{id,prompt,word_limit?1-3}], instructions?,
  audio_ref?, layout_hint? }` + answer `{ blanks: { itemId → { accepted[] } } }`
- `writing_task_1` → `{ prompt, chart_type? (academic), letter_register? (GT),
  visual_description?, visual_ref?, min_words?, suggested_minutes? }`
- `speaking_part_2` → `{ topic, cue_card{title, points[1-10]},
  preparation_seconds?, speaking_seconds?, follow_ups? }`

Media (listening audio, task images) are plain string references
(`audio_ref`, `visual_ref`) in this stage; Supabase Storage buckets are
deliberately NOT created yet — that happens with the stages that actually
play audio / show images, using a private bucket with RLS-backed policies.

## 3. Question editor

Routes (owner/admin only — see §6):

- `/admin/question-bank` — overview (real counts via `qb_bank_stats`), the
  filterable/sortable/paginated list with publish/unpublish/archive actions
  and confirmation dialogs, and the Import/Export entry.
- `/admin/question-bank/new` — creation: metadata form + type-specific body
  editor + answer-key editor. Saving ALWAYS creates a draft.
- `/admin/question-bank/:id` — full details: content, protected answer key,
  record facts (created/modified by + when), publication history, lifecycle
  actions with confirmations, draft deletion.
- `/admin/question-bank/:id/edit` — editing; the type identity
  (test type / module / question type) is fixed after creation because the
  database column grants refuse changes — the form disables and explains it.
- `/admin/question-bank/passages` — passage list with filters, the
  create/edit modal (labelled paragraphs or plain text), lifecycle actions.

Editor guarantees: field-level validation mirrors the database constraints,
invalid structures can never be saved (the DB rejects them anyway), saving
states, loading skeletons, error states, unsaved-changes protection
(`beforeunload` + confirmed cancel), accessible labelled controls, toast
feedback, responsive desktop/tablet/mobile layouts.

## 4. Publication workflow

`draft → published → archived` (plus `published → draft` unpublish and
`archived → published` re-publish). Every destructive/visible action shows a
confirmation dialog first.

- Only active owner/admin allowlist entries can create, edit, publish,
  unpublish or archive (RLS).
- Creating with `status = 'published'` is impossible: `status` is not in the
  INSERT column grant, so every record starts as a draft.
- Publishing a listening/reading question WITHOUT an answer key is refused
  by the versioning trigger (`IELTS LAB: a question cannot be published
  without its answer key`) and pre-checked in the UI.
- Deleting is possible for DRAFTS ONLY (`qb_questions_delete_draft` policy);
  published/archived content can never be destroyed through the API.

## 5. Versioning

The SECURITY DEFINER trigger `trg_qb_questions_versioning` runs on every
question INSERT/UPDATE:

- first publish → `version = 1` and an immutable snapshot (content + answer
  key at publish time) lands in `qb_question_versions`;
- editing a published question → `version + 1` and a NEW snapshot; the
  previous version is never modified or destroyed, so future examination
  stages can pin attempts to an exact version;
- draft edits and unpublish create no snapshot (existing published versions
  remain); re-publishing archived content versions again.

The passage equivalent is `trg_qb_passages_versioning` +
`qb_passage_versions`. Clients have NO write privilege on either versions
table — the trigger is SECURITY DEFINER, and RLS grants managers read-only.

## 6. RLS policies

New helper: `private.is_content_manager()` — SECURITY DEFINER, pinned
`search_path = ''`, fully qualified names; resolves the JWT email against
the SEALED `allowed_users` table and is true only for ACTIVE owner/admin
entries. Reused everywhere instead of trusting the UI. Student policies keep
using Stage 2's `private.is_active_approved()`.

| Table | Owner/admin | Students |
| --- | --- | --- |
| `qb_questions` | SELECT/INSERT/UPDATE (+ DELETE drafts only) | SELECT `status='published'` only |
| `qb_passages` | SELECT/INSERT/UPDATE (+ DELETE drafts only) | SELECT `status='published'` only |
| `qb_question_groups` | full CRUD | SELECT only groups referenced by a published question |
| `qb_answers` | full CRUD | **NO policy — zero rows, always** |
| `qb_question_versions` / `qb_passage_versions` | SELECT only | none; no write grants exist at all |

Column grants additionally make `created_by`/`updated_by`/`version`
system-managed, forbid `status` on INSERT, and forbid
`test_type`/`module`/`question_type` on UPDATE.

## 7. Correct-answer protection

- Answer keys and explanations live ONLY in `public.qb_answers`, which has
  no student policy whatsoever — a student calling the REST API directly
  gets zero rows, not an error to puzzle over.
- Snapshots in `qb_question_versions` also contain answer keys and are
  likewise manager-readable only.
- The management UI never sends answers inside question content; the
  content-shape CHECK plus the answer-validation trigger keep the split
  enforced server-side.
- Export files contain answer keys BY DESIGN (owner/admin-only operation) —
  the export UI and this document say so explicitly. Never share an export
  file with students.

## 8. Import/export format

**Export** (owner/admin only): `{"format":"ielts-lab-question-bank","version":1,
"exported_at":...,"questions":[...],"answers":[...],"passages":[...],"groups":[...]}`
— a full backup INCLUDING answer keys. Downloaded as
`ielts-lab-question-bank-<timestamp>.json`.

**Import** (owner/admin only): a separate, simpler format. Every imported
item becomes a DRAFT; publishing stays manual. A ready-made example file
ships with the project: [`docs/examples/example-import.json`](examples/example-import.json)
(three sample items — a T/F/NG question with an inline passage, a General
Training Task 1 letter and a Speaking Part 2 cue card). The format:

```json
{
  "format": "ielts-lab-question-bank",
  "version": 1,
  "items": [
    {
      "title": "TFNG — coffee history",
      "test_type": "academic",
      "module": "reading",
      "question_type": "tfng",
      "section_number": 1,
      "instructions": "Do the following statements agree with the information?",
      "content": { "statement": "Coffee was first grown in Brazil." },
      "answer": { "value": "TRUE" },
      "explanation": "Stated in paragraph A.",
      "difficulty": "easy",
      "passage": {
        "title": "Coffee history",
        "content": {
          "paragraphs": [{ "label": "A", "text": "Coffee has a long history." }]
        }
      }
    }
  ]
}
```

Pipeline: file → JSON parse → per-item validation (same rules as the
editor) → duplicate detection (title + test type + module + question type,
against the bank AND inside the file) → PREVIEW table with per-item
status/errors → explicit confirmation → sequential insert as drafts with
per-item failure reporting. Nothing is published automatically, existing
records are never modified, and the export backup format is intentionally
NOT importable in this stage (it would bypass draft-only creation).

## 9. Tests

- pgTAP: `supabase/tests/question_bank_rls.test.sql` — **74 assertions**
  covering draft-only creation, content/answer shape rejection, the full
  publication workflow, version snapshots, student denials (no writes, no
  drafts, NO ANSWER KEYS, no version access, no stats), suspended-manager
  denial, passages, derived group visibility, publish-without-key refusal
  and `qb_bank_stats()` authorization. All previous pgTAP suites are
  unchanged.
- Vitest: `validation.test.ts` (19), `importExport.test.ts` (15),
  `api.test.ts` (17, chainable-builder mocks verifying database-side
  filters/search escaping/pagination, draft-only payloads, answer upserts,
  import per-item failures, export assembly), `RequireRole.test.tsx` (5).
- Full suite after Stage 4: **28 files, 231 tests, all passing** (Stage 3
  baseline was 24 files / 175 tests — nothing deleted or weakened).

## 10. Manual Supabase setup (YOU do this)

**Distinguishing agent vs owner:** the agent wrote and tested everything
above; it cannot touch your Supabase project. These steps are yours.

From PowerShell in the project folder:

```powershell
cd $HOME\Documents\ielts-lab-private
npm.cmd run scan:credentials        # must pass before every commit
supabase login                      # opens the browser (once per machine)
supabase link --project-ref <your-project-ref>
supabase migration list             # 20261229120000_stage4_question_bank must be pending
supabase db push --dry-run          # REVIEW the plan: only Stage 4 objects
supabase db push                    # apply the Stage 4 migration
supabase migration list             # confirm it is now applied
```

Notes:

- No Supabase Dashboard changes are needed in this stage: NO new auth hook,
  NO new provider setting, NO storage bucket. The Before-User-Created hook,
  Google provider and owner bootstrap from Stage 2 stay exactly as they are.
- After the migration, sign in and open **Question bank** in the sidebar
  (visible for owner/admin accounts only). The bank starts EMPTY — no demo
  content is invented.
- To give a friend the admin role: in the SQL Editor run
  `update public.allowed_users set role = 'admin' where email = 'their.email@example.com';`
  (a DATA change, like `owner-bootstrap.sql` — never a schema edit).

## 11. How to manage content (beginner walkthrough)

1. `npm.cmd install` (once), `npm.cmd run dev`, sign in with the approved
   Google account.
2. Sidebar → **Question bank** → the overview shows zeroed counts (real
   values, no demo numbers).
3. **New question** → pick Academic + Reading + T/F/NG → write title,
   statement, extra instructions → answer key appears → choose TRUE → Save.
4. The record is a DRAFT. Open its details page → **Publish** → confirm →
   the badge turns green and the history shows "Version 1 — answer key
   stored".
5. **Edit** a published question, change the statement, save → back on the
   details page the badge shows "Version 2" and the history keeps BOTH
   versions. Nothing was silently rewritten.
6. **Unpublish** → students lose access, history stays. **Archive** → the
   same but the record leaves the normal workflow. **Publish again** → a new
   version.
7. **Passages** → New passage → labelled paragraphs → publish → back in the
   editor, the passage appears in the "Passage" selector of matching
   Reading/Academic questions.
8. **Import / export** → Export downloads a JSON backup (contains answer
   keys — keep it private). Import a file in the documented format → review
   the preview (valid / duplicate / invalid) → confirm → drafts appear in
   the list.
9. Sign in as a student account: the sidebar has NO "Question bank" entry,
   `/admin/question-bank` shows the role-denied panel, and even a direct API
   call returns zero answer keys — enforced by RLS, not by hiding buttons.
10. Resize the window: the tables become stacked cards on mobile, the
    sidebar becomes a drawer, nothing overflows horizontally.

## 12. Known limitations

- No student-facing practice experience yet (that is the module stages);
  the bank is content infrastructure only.
- Multi-answer MCQ ("choose TWO letters") is not modelled yet — the answer
  key stores one selected option. Arrives with the examination stages.
- Storage uploads (listening audio, task images) are reference strings only;
  the private bucket arrives with the stages that render them.
- The export backup format is not re-importable in this stage (by design;
  see §8).
- Import is sequential client-side; a mid-import network failure stops the
  remaining items and reports exactly which failed — already-written drafts
  stay (they are drafts, so this is safe and visible).
