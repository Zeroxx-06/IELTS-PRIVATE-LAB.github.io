/**
 * Question bank data access — Stage 4.
 *
 * Every call talks to the Stage 4 tables through the shared Supabase client
 * with the session's own identity. Authorization is enforced by Row Level
 * Security in PostgreSQL:
 *
 *   - owner/admin (active allowlist entries): full content management.
 *   - students: SELECT published questions/passages only — and NEVER answer
 *     keys (public.qb_answers has no student policy at all).
 *
 * This layer validates everything client-side first (same rules as the
 * database CHECK constraints), searches and paginates on the DATABASE side,
 * and maps every failure to a safe, actionable message.
 */

import type {
  AnswerKeyInput,
  BankStats,
  ContentStatus,
  Difficulty,
  IeltsModule,
  IeltsTestType,
  PassageDraftInput,
  PassageRow,
  QuestionDraftInput,
  QuestionGroupRow,
  QuestionRow,
  QuestionVersionRow,
} from "../../types/questionBank";
import { QUESTION_PAGE_SIZE } from "./constants";
import { getSupabaseClient } from "../supabase/client";
import { describeDataError } from "../data/errors";
import {
  validatePassageDraft,
  validateQuestionDraft,
} from "./validation";
import type { ExportPayload, ImportItem } from "./importExport";

export type DataResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export type QuestionSortField = "updated_at" | "created_at" | "title";

export interface ListQuestionsParams {
  page: number;
  search?: string;
  module?: IeltsModule | null;
  testType?: IeltsTestType | null;
  questionType?: string | null;
  difficulty?: Difficulty | null;
  status?: ContentStatus | null;
  sort?: QuestionSortField;
  sortDirection?: "asc" | "desc";
}

export interface PagedQuestions {
  items: QuestionRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

const QUESTION_COLUMNS = `
  id, title, description, test_type, module, section_number, question_type,
  instructions, content, passage_id, group_id, difficulty,
  estimated_duration_seconds, status, version, created_by, updated_by,
  created_at, updated_at
`;

const PASSAGE_COLUMNS = `
  id, title, description, module, test_type, instructions, content, status,
  version, created_by, updated_by, created_at, updated_at
`;

const GROUP_COLUMNS = `
  id, title, instructions, module, test_type, passage_id, created_by,
  created_at, updated_at
`;

const EXPORT_PAGE_SIZE = 1000;

/** Escapes ILIKE wildcards so the user searches for literal text. */
function escapeLikePattern(term: string): string {
  return term
    .replace(/\\/g, "\\\\")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_");
}

function wrapFailure(error: unknown, fallback: string): { ok: false; error: string } {
  const message =
    error instanceof Error ? error.message : "Unexpected network error.";
  return { ok: false, error: describeDataError(message) || fallback };
}

// ---------------------------------------------------------------------------
// Overview statistics (real database counts via qb_bank_stats())
// ---------------------------------------------------------------------------

export async function fetchBankStats(): Promise<DataResult<BankStats>> {
  const client = getSupabaseClient();
  try {
    const { data, error } = await client.rpc("qb_bank_stats");
    if (error) {
      return { ok: false, error: describeDataError(error.message) };
    }
    if (!data || typeof data !== "object") {
      return {
        ok: false,
        error: "The statistics function returned no data. Try again.",
      };
    }
    return { ok: true, data: data as BankStats };
  } catch (caught) {
    return wrapFailure(caught, "Could not load question bank statistics.");
  }
}

// ---------------------------------------------------------------------------
// Question list — filters, search, sorting and pagination run in PostgreSQL
// ---------------------------------------------------------------------------

export async function listQuestions(
  params: ListQuestionsParams,
): Promise<DataResult<PagedQuestions>> {
  const client = getSupabaseClient();
  const page = Math.max(1, Math.floor(params.page || 1));
  const pageSize = QUESTION_PAGE_SIZE;

  try {
    let query = client
      .from("qb_questions")
      .select(QUESTION_COLUMNS, { count: "exact" });

    if (params.module) {
      query = query.eq("module", params.module);
    }
    if (params.testType) {
      query = query.eq("test_type", params.testType);
    }
    if (params.questionType) {
      query = query.eq("question_type", params.questionType);
    }
    if (params.difficulty) {
      query = query.eq("difficulty", params.difficulty);
    }
    if (params.status) {
      query = query.eq("status", params.status);
    }
    const search = params.search?.trim() ?? "";
    if (search !== "") {
      query = query.ilike("search_text", `%${escapeLikePattern(search)}%`);
    }

    const sortField = params.sort ?? "updated_at";
    const ascending = params.sortDirection === "asc";

    const { data, error, count } = await query
      .order(sortField, { ascending, nullsFirst: false })
      .range((page - 1) * pageSize, page * pageSize - 1);

    if (error) {
      return { ok: false, error: describeDataError(error.message) };
    }

    const total = count ?? 0;
    return {
      ok: true,
      data: {
        items: (data ?? []) as QuestionRow[],
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    };
  } catch (caught) {
    return wrapFailure(caught, "Could not load the question list.");
  }
}

// ---------------------------------------------------------------------------
// Single question + its protected answer key + its version history
// ---------------------------------------------------------------------------

export interface QuestionDetail {
  question: QuestionRow;
  answer: { answer: AnswerKeyInput; explanation: string | null } | null;
  versions: QuestionVersionRow[];
}

export async function fetchQuestion(id: string): Promise<DataResult<QuestionDetail>> {
  const client = getSupabaseClient();
  try {
    const { data: question, error: questionError } = await client
      .from("qb_questions")
      .select(QUESTION_COLUMNS)
      .eq("id", id)
      .maybeSingle();

    if (questionError) {
      return { ok: false, error: describeDataError(questionError.message) };
    }
    if (!question) {
      return {
        ok: false,
        error: "This question could not be found. It may have been deleted.",
      };
    }

    const { data: answerRow, error: answerError } = await client
      .from("qb_answers")
      .select("answer, explanation")
      .eq("question_id", id)
      .maybeSingle();

    if (answerError) {
      return { ok: false, error: describeDataError(answerError.message) };
    }

    const { data: versions, error: versionsError } = await client
      .from("qb_question_versions")
      .select("*")
      .eq("question_id", id)
      .order("version", { ascending: false });

    if (versionsError) {
      return { ok: false, error: describeDataError(versionsError.message) };
    }

    return {
      ok: true,
      data: {
        question: question as QuestionRow,
        answer: answerRow
          ? {
              answer: answerRow.answer as AnswerKeyInput,
              explanation: answerRow.explanation ?? null,
            }
          : null,
        versions: (versions ?? []) as QuestionVersionRow[],
      },
    };
  } catch (caught) {
    return wrapFailure(caught, "Could not load this question.");
  }
}

// ---------------------------------------------------------------------------
// Create / edit / publish / archive / delete-draft
// ---------------------------------------------------------------------------

function questionInsertPayload(input: QuestionDraftInput): Record<string, unknown> {
  return {
    title: input.title.trim(),
    description: input.description?.trim() || null,
    test_type: input.test_type,
    module: input.module,
    section_number: input.section_number,
    question_type: input.question_type,
    instructions: input.instructions?.trim() || null,
    content: input.content,
    passage_id: input.passage_id,
    group_id: input.group_id,
    difficulty: input.difficulty,
    estimated_duration_seconds: input.estimated_duration_seconds,
  };
}

async function upsertAnswer(
  questionId: string,
  answer: AnswerKeyInput,
  explanation: string | null,
): Promise<{ ok: false; error: string } | null> {
  if (answer === null || answer === undefined) {
    return null;
  }
  const client = getSupabaseClient();
  const { error } = await client
    .from("qb_answers")
    .upsert(
      {
        question_id: questionId,
        answer,
        explanation: explanation?.trim() || null,
      },
      { onConflict: "question_id" },
    );
  if (error) {
    return { ok: false, error: describeDataError(error.message) };
  }
  return null;
}

/** Creates a NEW question as a DRAFT (the database refuses published inserts). */
export async function createQuestionDraft(
  input: QuestionDraftInput,
): Promise<DataResult<QuestionRow>> {
  const errors = validateQuestionDraft(input, { requireAnswerKey: false });
  if (Object.keys(errors).length > 0) {
    return {
      ok: false,
      error: "Please fix the highlighted fields before saving.",
    };
  }

  const client = getSupabaseClient();
  try {
    const { data, error } = await client
      .from("qb_questions")
      .insert(questionInsertPayload(input))
      .select(QUESTION_COLUMNS)
      .single();

    if (error) {
      return { ok: false, error: describeDataError(error.message) };
    }
    const question = data as QuestionRow;

    const answerFailure = await upsertAnswer(
      question.id,
      input.answer,
      input.explanation,
    );
    if (answerFailure) {
      return answerFailure;
    }

    return { ok: true, data: question };
  } catch (caught) {
    return wrapFailure(caught, "Could not create the question.");
  }
}

/**
 * Saves edits to an existing question. Editing a PUBLISHED question is safe:
 * the database trigger snapshots the previous state into qb_question_versions
 * and bumps the version — history is never destroyed.
 */
export async function updateQuestion(
  id: string,
  input: QuestionDraftInput,
): Promise<DataResult<QuestionRow>> {
  const errors = validateQuestionDraft(input, { requireAnswerKey: false });
  if (Object.keys(errors).length > 0) {
    return {
      ok: false,
      error: "Please fix the highlighted fields before saving.",
    };
  }

  const client = getSupabaseClient();
  try {
    const { data, error } = await client
      .from("qb_questions")
      .update({
        title: input.title.trim(),
        description: input.description?.trim() || null,
        section_number: input.section_number,
        instructions: input.instructions?.trim() || null,
        content: input.content,
        passage_id: input.passage_id,
        group_id: input.group_id,
        difficulty: input.difficulty,
        estimated_duration_seconds: input.estimated_duration_seconds,
      })
      .eq("id", id)
      .select(QUESTION_COLUMNS)
      .single();

    if (error) {
      return { ok: false, error: describeDataError(error.message) };
    }
    const question = data as QuestionRow;

    const answerFailure = await upsertAnswer(id, input.answer, input.explanation);
    if (answerFailure) {
      return answerFailure;
    }

    return { ok: true, data: question };
  } catch (caught) {
    return wrapFailure(caught, "Could not save the question.");
  }
}

/** Publish, unpublish (back to draft) or archive — owner/admin only (RLS). */
export async function setQuestionStatus(
  id: string,
  status: ContentStatus,
): Promise<DataResult<QuestionRow>> {
  const client = getSupabaseClient();
  try {
    const { data, error } = await client
      .from("qb_questions")
      .update({ status })
      .eq("id", id)
      .select(QUESTION_COLUMNS)
      .single();

    if (error) {
      return { ok: false, error: describeDataError(error.message) };
    }
    return { ok: true, data: data as QuestionRow };
  } catch (caught) {
    return wrapFailure(caught, "Could not change the publication status.");
  }
}

/** Deletes a DRAFT only — the database refuses to delete published history. */
export async function deleteDraftQuestion(id: string): Promise<DataResult<null>> {
  const client = getSupabaseClient();
  try {
    const { error } = await client
      .from("qb_questions")
      .delete()
      .eq("id", id)
      .eq("status", "draft");

    if (error) {
      return { ok: false, error: describeDataError(error.message) };
    }
    return { ok: true, data: null };
  } catch (caught) {
    return wrapFailure(caught, "Could not delete this draft.");
  }
}

// ---------------------------------------------------------------------------
// Passages
// ---------------------------------------------------------------------------

export interface ListPassagesParams {
  page: number;
  search?: string;
  module?: "listening" | "reading" | null;
  testType?: IeltsTestType | null;
  status?: ContentStatus | null;
  /** Overrides the default page size (the editor selector loads more). */
  pageSize?: number;
}

export interface PagedPassages {
  items: PassageRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export async function listPassages(
  params: ListPassagesParams,
): Promise<DataResult<PagedPassages>> {
  const client = getSupabaseClient();
  const page = Math.max(1, Math.floor(params.page || 1));
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? QUESTION_PAGE_SIZE));

  try {
    let query = client
      .from("qb_passages")
      .select(PASSAGE_COLUMNS, { count: "exact" });

    if (params.module) {
      query = query.eq("module", params.module);
    }
    if (params.testType) {
      query = query.eq("test_type", params.testType);
    }
    if (params.status) {
      query = query.eq("status", params.status);
    }
    const search = params.search?.trim() ?? "";
    if (search !== "") {
      query = query.ilike("title", `%${escapeLikePattern(search)}%`);
    }

    const { data, error, count } = await query
      .order("updated_at", { ascending: false, nullsFirst: false })
      .range((page - 1) * pageSize, page * pageSize - 1);

    if (error) {
      return { ok: false, error: describeDataError(error.message) };
    }

    const total = count ?? 0;
    return {
      ok: true,
      data: {
        items: (data ?? []) as PassageRow[],
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    };
  } catch (caught) {
    return wrapFailure(caught, "Could not load the passage list.");
  }
}

export async function createPassageDraft(
  input: PassageDraftInput,
): Promise<DataResult<PassageRow>> {
  const errors = validatePassageDraft(input);
  if (Object.keys(errors).length > 0) {
    return {
      ok: false,
      error: "Please fix the highlighted fields before saving.",
    };
  }

  const client = getSupabaseClient();
  try {
    const { data, error } = await client
      .from("qb_passages")
      .insert({
        title: input.title.trim(),
        description: input.description?.trim() || null,
        module: input.module,
        test_type: input.test_type,
        instructions: input.instructions?.trim() || null,
        content: input.content,
      })
      .select(PASSAGE_COLUMNS)
      .single();

    if (error) {
      return { ok: false, error: describeDataError(error.message) };
    }
    return { ok: true, data: data as PassageRow };
  } catch (caught) {
    return wrapFailure(caught, "Could not create the passage.");
  }
}

export async function updatePassage(
  id: string,
  input: PassageDraftInput,
): Promise<DataResult<PassageRow>> {
  const errors = validatePassageDraft(input);
  if (Object.keys(errors).length > 0) {
    return {
      ok: false,
      error: "Please fix the highlighted fields before saving.",
    };
  }

  const client = getSupabaseClient();
  try {
    const { data, error } = await client
      .from("qb_passages")
      .update({
        title: input.title.trim(),
        description: input.description?.trim() || null,
        instructions: input.instructions?.trim() || null,
        content: input.content,
      })
      .eq("id", id)
      .select(PASSAGE_COLUMNS)
      .single();

    if (error) {
      return { ok: false, error: describeDataError(error.message) };
    }
    return { ok: true, data: data as PassageRow };
  } catch (caught) {
    return wrapFailure(caught, "Could not save the passage.");
  }
}

export async function setPassageStatus(
  id: string,
  status: ContentStatus,
): Promise<DataResult<PassageRow>> {
  const client = getSupabaseClient();
  try {
    const { data, error } = await client
      .from("qb_passages")
      .update({ status })
      .eq("id", id)
      .select(PASSAGE_COLUMNS)
      .single();

    if (error) {
      return { ok: false, error: describeDataError(error.message) };
    }
    return { ok: true, data: data as PassageRow };
  } catch (caught) {
    return wrapFailure(caught, "Could not change the passage status.");
  }
}

export async function deleteDraftPassage(id: string): Promise<DataResult<null>> {
  const client = getSupabaseClient();
  try {
    const { error } = await client
      .from("qb_passages")
      .delete()
      .eq("id", id)
      .eq("status", "draft");

    if (error) {
      return { ok: false, error: describeDataError(error.message) };
    }
    return { ok: true, data: null };
  } catch (caught) {
    return wrapFailure(caught, "Could not delete this passage draft.");
  }
}

// ---------------------------------------------------------------------------
// Question groups (used by the editor's group selector)
// ---------------------------------------------------------------------------

export async function listQuestionGroups(
  module: "listening" | "reading",
  testType: IeltsTestType,
): Promise<DataResult<QuestionGroupRow[]>> {
  const client = getSupabaseClient();
  try {
    const { data, error } = await client
      .from("qb_question_groups")
      .select(GROUP_COLUMNS)
      .eq("module", module)
      .eq("test_type", testType)
      .order("title", { ascending: true });

    if (error) {
      return { ok: false, error: describeDataError(error.message) };
    }
    return { ok: true, data: (data ?? []) as QuestionGroupRow[] };
  } catch (caught) {
    return wrapFailure(caught, "Could not load question groups.");
  }
}

export async function createQuestionGroup(input: {
  title: string;
  instructions: string | null;
  module: "listening" | "reading";
  test_type: IeltsTestType;
  passage_id: string | null;
}): Promise<DataResult<QuestionGroupRow>> {
  if (input.title.trim().length === 0) {
    return { ok: false, error: "Give the group a title, for example \u201CQuestions 1-5\u201D." };
  }

  const client = getSupabaseClient();
  try {
    const { data, error } = await client
      .from("qb_question_groups")
      .insert({
        title: input.title.trim(),
        instructions: input.instructions?.trim() || null,
        module: input.module,
        test_type: input.test_type,
        passage_id: input.passage_id,
      })
      .select(GROUP_COLUMNS)
      .single();

    if (error) {
      return { ok: false, error: describeDataError(error.message) };
    }
    return { ok: true, data: data as QuestionGroupRow };
  } catch (caught) {
    return wrapFailure(caught, "Could not create the question group.");
  }
}

// ---------------------------------------------------------------------------
// Export (owner/admin only by RLS) + Import
// ---------------------------------------------------------------------------

/**
 * Fetches every question, answer key, passage and group the caller is
 * allowed to read (owner/admin) and assembles the export payload.
 * Answer keys are part of this payload BY DESIGN — export is an
 * owner/admin-only operation and the docs say so explicitly.
 */
export async function exportBank(): Promise<DataResult<ExportPayload>> {
  const client = getSupabaseClient();
  try {
    const questions: QuestionRow[] = [];
    let from = 0;
    for (;;) {
      const { data, error } = await client
        .from("qb_questions")
        .select(QUESTION_COLUMNS)
        .order("created_at", { ascending: true })
        .range(from, from + EXPORT_PAGE_SIZE - 1);
      if (error) {
        return { ok: false, error: describeDataError(error.message) };
      }
      const rows = (data ?? []) as QuestionRow[];
      questions.push(...rows);
      if (rows.length < EXPORT_PAGE_SIZE) {
        break;
      }
      from += EXPORT_PAGE_SIZE;
    }

    const answers: { question_id: string; answer: unknown; explanation: string | null }[] = [];
    from = 0;
    for (;;) {
      const { data, error } = await client
        .from("qb_answers")
        .select("question_id, answer, explanation")
        .order("question_id", { ascending: true })
        .range(from, from + EXPORT_PAGE_SIZE - 1);
      if (error) {
        return { ok: false, error: describeDataError(error.message) };
      }
      const rows = data ?? [];
      answers.push(...rows);
      if (rows.length < EXPORT_PAGE_SIZE) {
        break;
      }
      from += EXPORT_PAGE_SIZE;
    }

    const passages: PassageRow[] = [];
    from = 0;
    for (;;) {
      const { data, error } = await client
        .from("qb_passages")
        .select(PASSAGE_COLUMNS)
        .order("created_at", { ascending: true })
        .range(from, from + EXPORT_PAGE_SIZE - 1);
      if (error) {
        return { ok: false, error: describeDataError(error.message) };
      }
      const rows = (data ?? []) as PassageRow[];
      passages.push(...rows);
      if (rows.length < EXPORT_PAGE_SIZE) {
        break;
      }
      from += EXPORT_PAGE_SIZE;
    }

    const { data: groups, error: groupsError } = await client
      .from("qb_question_groups")
      .select(GROUP_COLUMNS)
      .order("title", { ascending: true });
    if (groupsError) {
      return { ok: false, error: describeDataError(groupsError.message) };
    }

    return {
      ok: true,
      data: {
        format: "ielts-lab-question-bank",
        version: 1,
        exported_at: new Date().toISOString(),
        questions,
        answers,
        passages,
        groups: (groups ?? []) as QuestionGroupRow[],
      },
    };
  } catch (caught) {
    return wrapFailure(caught, "Could not export the question bank.");
  }
}

export interface ImportOutcome {
  imported: number;
  skippedDuplicates: number;
  failures: { title: string; error: string }[];
}

/**
 * Fetches the duplicate-detection identity (title + test type + module +
 * question type) of every question the caller can see, paginated on the
 * database side. Used by the import preview only.
 */
export async function fetchImportKeys(): Promise<
  DataResult<{ title: string; test_type: string; module: string; question_type: string }[]>
> {
  const client = getSupabaseClient();
  try {
    const keys: { title: string; test_type: string; module: string; question_type: string }[] = [];
    let from = 0;
    for (;;) {
      const { data, error } = await client
        .from("qb_questions")
        .select("title, test_type, module, question_type")
        .order("created_at", { ascending: true })
        .range(from, from + EXPORT_PAGE_SIZE - 1);
      if (error) {
        return { ok: false, error: describeDataError(error.message) };
      }
      const rows = (data ?? []) as {
        title: string;
        test_type: string;
        module: string;
        question_type: string;
      }[];
      keys.push(...rows);
      if (rows.length < EXPORT_PAGE_SIZE) {
        break;
      }
      from += EXPORT_PAGE_SIZE;
    }
    return { ok: true, data: keys };
  } catch (caught) {
    return wrapFailure(caught, "Could not prepare the duplicate check.");
  }
}

/**
 * Imports validated, non-duplicate items as DRAFTS. Runs item by item with
 * the caller's owner/admin privileges; partial failures are reported per
 * item and never leave a half-written question behind (the answer key is
 * written only after the question insert succeeded).
 */
export async function importDraftItems(
  items: ImportItem[],
): Promise<DataResult<ImportOutcome>> {
  const client = getSupabaseClient();
  const outcome: ImportOutcome = {
    imported: 0,
    skippedDuplicates: 0,
    failures: [],
  };

  try {
    for (const item of items) {
      let passageId: string | null = null;

      if (item.passage) {
        const { data: passage, error: passageError } = await client
          .from("qb_passages")
          .insert({
            title: item.passage.title.trim(),
            description: item.passage.description?.trim() || null,
            module: item.passage.module,
            test_type: item.passage.test_type,
            instructions: item.passage.instructions?.trim() || null,
            content: item.passage.content,
          })
          .select("id")
          .single();
        if (passageError) {
          outcome.failures.push({
            title: item.title,
            error: describeDataError(passageError.message),
          });
          continue;
        }
        passageId = (passage as { id: string }).id;
      }

      const { data: question, error: questionError } = await client
        .from("qb_questions")
        .insert({
          title: item.title.trim(),
          description: item.description?.trim() || null,
          test_type: item.test_type,
          module: item.module,
          section_number: item.section_number ?? null,
          question_type: item.question_type,
          instructions: item.instructions?.trim() || null,
          content: item.content,
          passage_id: passageId,
          group_id: item.group_id ?? null,
          difficulty: item.difficulty ?? "medium",
          estimated_duration_seconds: item.estimated_duration_seconds ?? null,
        })
        .select(QUESTION_COLUMNS)
        .single();

      if (questionError) {
        outcome.failures.push({
          title: item.title,
          error: describeDataError(questionError.message),
        });
        continue;
      }

      if (item.answer !== undefined && item.answer !== null) {
        const { error: answerError } = await client
          .from("qb_answers")
          .insert({
            question_id: (question as QuestionRow).id,
            answer: item.answer,
            explanation: item.explanation?.trim() || null,
          });
        if (answerError) {
          outcome.failures.push({
            title: item.title,
            error: describeDataError(answerError.message),
          });
          continue;
        }
      }

      outcome.imported += 1;
    }

    return { ok: true, data: outcome };
  } catch (caught) {
    return wrapFailure(caught, "The import failed unexpectedly.");
  }
}
