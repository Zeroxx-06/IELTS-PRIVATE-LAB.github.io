/**
 * Listening module data access — Stage 5.
 *
 * Every call talks to the Stage 5 tables/RPCs through the shared Supabase
 * client with the session's own identity; authorization is enforced by RLS
 * in PostgreSQL exactly like the Stage 4 question bank layer:
 *
 *  - students: read PUBLISHED tests only; own attempts only; answers only
 *    while their attempt is live; NEVER answer keys (server-side scoring).
 *  - owner/admin: manage tests, parts, assembly, audio; inspect attempts.
 *
 * Conventions match src/lib/question-bank/api.ts: DataResult<T>, shared
 * client, safe error mapping, DB-side filtering/pagination.
 */

import type {
  AttemptReview,
  ListeningAudioAssetRow,
  ListeningAttemptListEntry,
  ListeningAttemptRow,
  ListeningExamQuestion,
  ListeningPartDetail,
  ListeningPartQuestionRow,
  ListeningPartRow,
  ListeningResponse,
  ListeningTestDetail,
  ListeningTestRow,
  StartAttemptResult,
  SubmitAttemptResult,
  TestValidationResult,
} from "../../types/listening";
import type { ContentStatus } from "../../types/questionBank";
import { getSupabaseClient } from "../supabase/client";
import { describeDataError } from "../data/errors";
import { LISTENING_AUDIO_BUCKET, LISTENING_PAGE_SIZE } from "./constants";

export type DataResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

function wrapFailure(error: unknown, fallback: string): { ok: false; error: string } {
  const message =
    error instanceof Error ? error.message : "Unexpected network error.";
  return { ok: false, error: describeDataError(message) || fallback };
}

const TEST_COLUMNS = `
  id, title, description, status, test_type, default_duration_seconds,
  config, created_by, updated_by, created_at, updated_at
`;
const PART_COLUMNS = `id, test_id, part_number, title, instructions, audio_asset_id`;
const PART_QUESTION_COLUMNS = `id, part_id, question_id, question_number, marks_override`;
const QUESTION_COLUMNS = `
  id, title, description, test_type, module, section_number, question_type,
  instructions, content, passage_id, group_id, difficulty,
  estimated_duration_seconds, status, version, created_by, updated_by,
  created_at, updated_at
`;
const ASSET_COLUMNS = `
  id, bucket, storage_path, file_name, mime_type, byte_size, duration_seconds,
  title, created_by, created_at, updated_at
`;
const ATTEMPT_COLUMNS = `
  id, test_id, student_id, mode, status, started_at, expires_at,
  duration_seconds, grace_seconds, config, current_part, current_question,
  submitted_at, scored_at, raw_score, total_marks, band_score,
  band_table_version, result_summary, created_at, updated_at
`;

// ---------------------------------------------------------------------------
// Test discovery (students + admin list)
// ---------------------------------------------------------------------------

export interface ListTestsParams {
  page?: number;
  status?: ContentStatus | null;
  search?: string;
}

export interface PagedTests {
  items: ListeningTestRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export async function listListeningTests(
  params: ListTestsParams = {},
): Promise<DataResult<PagedTests>> {
  const client = getSupabaseClient();
  const page = Math.max(params.page ?? 1, 1);
  const from = (page - 1) * LISTENING_PAGE_SIZE;
  const to = from + LISTENING_PAGE_SIZE - 1;

  try {
    let query = client
      .from("listening_tests")
      .select(TEST_COLUMNS, { count: "exact" })
      .order("created_at", { ascending: false })
      .range(from, to);
    if (params.status) {
      query = query.eq("status", params.status);
    }
    if (params.search && params.search.trim() !== "") {
      query = query.ilike("title", `%${params.search.trim()}%`);
    }
    const { data, error, count } = await query;
    if (error) return { ok: false, error: describeDataError(error.message) };
    const items = (data ?? []) as unknown as ListeningTestRow[];
    const total = count ?? 0;
    return {
      ok: true,
      data: {
        items,
        total,
        page,
        pageSize: LISTENING_PAGE_SIZE,
        totalPages: Math.max(Math.ceil(total / LISTENING_PAGE_SIZE), 1),
      },
    };
  } catch (caught) {
    return wrapFailure(caught, "Could not load the listening tests.");
  }
}

/** Test lists for students show published tests only (RLS also enforces). */
export async function listPublishedListeningTests(): Promise<DataResult<ListeningTestRow[]>> {
  const client = getSupabaseClient();
  try {
    const { data, error } = await client
      .from("listening_tests")
      .select(TEST_COLUMNS)
      .eq("status", "published")
      .order("created_at", { ascending: false });
    if (error) return { ok: false, error: describeDataError(error.message) };
    return { ok: true, data: (data ?? []) as unknown as ListeningTestRow[] };
  } catch (caught) {
    return wrapFailure(caught, "Could not load the listening tests.");
  }
}

/**
 * Full exam-delivery payload: test + parts (with audio metadata) + questions
 * in exam order. Works for students (published only, via RLS) and for the
 * admin builder (manager branch of the policies).
 */
export async function fetchListeningTestDetail(
  testId: string,
): Promise<DataResult<ListeningTestDetail>> {
  const client = getSupabaseClient();
  try {
    const testRes = await client
      .from("listening_tests")
      .select(TEST_COLUMNS)
      .eq("id", testId)
      .maybeSingle();
    if (testRes.error) return { ok: false, error: describeDataError(testRes.error.message) };
    const test = testRes.data as unknown as ListeningTestRow | null;
    if (!test) {
      return { ok: false, error: "This listening test does not exist or is not available." };
    }

    const partsRes = await client
      .from("listening_test_parts")
      .select(PART_COLUMNS)
      .eq("test_id", testId)
      .order("part_number");
    if (partsRes.error) return { ok: false, error: describeDataError(partsRes.error.message) };
    const parts = (partsRes.data ?? []) as unknown as ListeningPartRow[];

    const pqRes = await client
      .from("listening_part_questions")
      .select(PART_QUESTION_COLUMNS)
      .in(
        "part_id",
        parts.map((p) => p.id),
      )
      .order("question_number");
    if (pqRes.error) return { ok: false, error: describeDataError(pqRes.error.message) };
    const partQuestions = (pqRes.data ?? []) as unknown as ListeningPartQuestionRow[];

    const questionIds = [...new Set(partQuestions.map((pq) => pq.question_id))];
    let questions: ListeningExamQuestion[] = [];
    if (questionIds.length > 0) {
      const qRes = await client
        .from("qb_questions")
        .select(QUESTION_COLUMNS)
        .in("id", questionIds);
      if (qRes.error) return { ok: false, error: describeDataError(qRes.error.message) };
      const byId = new Map(
        (qRes.data ?? []).map((q) => [(q as { id: string }).id, q]),
      );
      questions = partQuestions
        .map((pq) => {
          const part = parts.find((p) => p.id === pq.part_id);
          const q = byId.get(pq.question_id) as
            | (Record<string, unknown> & {
                question_type: string;
                content: unknown;
                difficulty: string;
                module: string;
                instructions: string | null;
              })
            | undefined;
          if (!part || !q) return null;
          return {
            id: pq.question_id,
            title: (q as unknown as { title: string }).title,
            part_id: part.id,
            part_number: part.part_number,
            question_id: pq.question_id,
            question_number: pq.question_number,
            marks_override: pq.marks_override,
            question_type: q.question_type,
            instructions: q.instructions,
            content: q.content,
            difficulty: q.difficulty,
            module: q.module,
          } as ListeningExamQuestion;
        })
        .filter((x): x is ListeningExamQuestion => x !== null)
        .sort(
          (a, b) =>
            a.part_number - b.part_number || a.question_number - b.question_number,
        );
    }

    // Audio metadata for the player (missing asset rows are tolerated).
    const assetIds = [...new Set(parts.map((p) => p.audio_asset_id).filter(Boolean))] as string[];
    const assets = new Map<string, ListeningAudioAssetRow>();
    if (assetIds.length > 0) {
      const aRes = await client
        .from("listening_audio_assets")
        .select(ASSET_COLUMNS)
        .in("id", assetIds);
      if (aRes.error) return { ok: false, error: describeDataError(aRes.error.message) };
      for (const row of (aRes.data ?? []) as unknown as ListeningAudioAssetRow[]) {
        assets.set(row.id, row);
      }
    }
    const partDetails: ListeningPartDetail[] = parts.map((p) => ({
      ...p,
      audio: p.audio_asset_id ? assets.get(p.audio_asset_id) ?? null : null,
    }));

    return { ok: true, data: { test, parts: partDetails, questions } };
  } catch (caught) {
    return wrapFailure(caught, "Could not load the listening test.");
  }
}

// ---------------------------------------------------------------------------
// Attempt lifecycle
// ---------------------------------------------------------------------------

export async function startListeningAttempt(
  testId: string,
  mode: "practice" | "exam",
): Promise<DataResult<StartAttemptResult>> {
  const client = getSupabaseClient();
  try {
    const { data, error } = await client.rpc("listening_start_attempt", {
      p_test_id: testId,
      p_mode: mode,
    });
    if (error) return { ok: false, error: describeDataError(error.message) };
    return { ok: true, data: data as StartAttemptResult };
  } catch (caught) {
    return wrapFailure(caught, "Could not start the attempt.");
  }
}

export async function fetchListeningAttempt(
  attemptId: string,
): Promise<DataResult<ListeningAttemptRow>> {
  const client = getSupabaseClient();
  try {
    const { data, error } = await client
      .from("listening_attempts")
      .select(ATTEMPT_COLUMNS)
      .eq("id", attemptId)
      .maybeSingle();
    if (error) return { ok: false, error: describeDataError(error.message) };
    if (!data) {
      return { ok: false, error: "Attempt not found, or it does not belong to you." };
    }
    return { ok: true, data: data as unknown as ListeningAttemptRow };
  } catch (caught) {
    return wrapFailure(caught, "Could not load the attempt.");
  }
}

/** Upserts one question-record response (autosave path). */
export async function saveListeningAnswer(
  attemptId: string,
  questionId: string,
  response: ListeningResponse,
): Promise<DataResult<null>> {
  const client = getSupabaseClient();
  try {
    const { error } = await client
      .from("listening_attempt_answers")
      .upsert(
        { attempt_id: attemptId, question_id: questionId, response },
        { onConflict: "attempt_id,question_id" },
      );
    if (error) return { ok: false, error: describeDataError(error.message) };
    return { ok: true, data: null };
  } catch (caught) {
    return wrapFailure(caught, "Could not save the answer.");
  }
}

/** Clears one question-record response (the "clear answer" action). */
export async function clearListeningAnswer(
  attemptId: string,
  questionId: string,
): Promise<DataResult<null>> {
  const client = getSupabaseClient();
  try {
    const { error } = await client
      .from("listening_attempt_answers")
      .delete()
      .eq("attempt_id", attemptId)
      .eq("question_id", questionId);
    if (error) return { ok: false, error: describeDataError(error.message) };
    return { ok: true, data: null };
  } catch (caught) {
    return wrapFailure(caught, "Could not clear the answer.");
  }
}

export async function fetchListeningAnswers(
  attemptId: string,
): Promise<DataResult<Record<string, ListeningResponse>>> {
  const client = getSupabaseClient();
  try {
    const { data, error } = await client
      .from("listening_attempt_answers")
      .select("question_id, response")
      .eq("attempt_id", attemptId);
    if (error) return { ok: false, error: describeDataError(error.message) };
    const map: Record<string, ListeningResponse> = {};
    for (const row of (data ?? []) as { question_id: string; response: ListeningResponse }[]) {
      map[row.question_id] = row.response;
    }
    return { ok: true, data: map };
  } catch (caught) {
    return wrapFailure(caught, "Could not load the saved answers.");
  }
}

/** Persists the resume position (only columns the student may write). */
export async function saveListeningPosition(
  attemptId: string,
  currentPart: number | null,
  currentQuestion: number | null,
): Promise<DataResult<null>> {
  const client = getSupabaseClient();
  try {
    const { error } = await client
      .from("listening_attempts")
      .update({ current_part: currentPart, current_question: currentQuestion })
      .eq("id", attemptId);
    if (error) return { ok: false, error: describeDataError(error.message) };
    return { ok: true, data: null };
  } catch (caught) {
    return wrapFailure(caught, "Could not save the current position.");
  }
}

export async function submitListeningAttempt(
  attemptId: string,
): Promise<DataResult<SubmitAttemptResult>> {
  const client = getSupabaseClient();
  try {
    const { data, error } = await client.rpc("listening_submit_attempt", {
      p_attempt_id: attemptId,
    });
    if (error) return { ok: false, error: describeDataError(error.message) };
    return { ok: true, data: data as SubmitAttemptResult };
  } catch (caught) {
    return wrapFailure(caught, "Could not submit the attempt.");
  }
}

export async function fetchAttemptReview(
  attemptId: string,
): Promise<DataResult<AttemptReview>> {
  const client = getSupabaseClient();
  try {
    const { data, error } = await client.rpc("listening_attempt_review", {
      p_attempt_id: attemptId,
    });
    if (error) return { ok: false, error: describeDataError(error.message) };
    return { ok: true, data: data as AttemptReview };
  } catch (caught) {
    return wrapFailure(caught, "Could not load the review.");
  }
}

export interface ListAttemptsParams {
  page?: number;
  testId?: string | null;
}

export async function listMyListeningAttempts(
  params: ListAttemptsParams = {},
): Promise<DataResult<PagedAttempts>> {
  const client = getSupabaseClient();
  const page = Math.max(params.page ?? 1, 1);
  const from = (page - 1) * LISTENING_PAGE_SIZE;
  const to = from + LISTENING_PAGE_SIZE - 1;
  try {
    let query = client
      .from("listening_attempts")
      .select(
        `${ATTEMPT_COLUMNS}, test_title:listening_tests(title)`,
        { count: "exact" },
      )
      .order("started_at", { ascending: false })
      .range(from, to);
    if (params.testId) {
      query = query.eq("test_id", params.testId);
    }
    const { data, error, count } = await query;
    if (error) return { ok: false, error: describeDataError(error.message) };
    const items = (data ?? []) as unknown as ListeningAttemptListEntry[];
    const total = count ?? 0;
    return {
      ok: true,
      data: {
        items,
        total,
        page,
        pageSize: LISTENING_PAGE_SIZE,
        totalPages: Math.max(Math.ceil(total / LISTENING_PAGE_SIZE), 1),
      },
    };
  } catch (caught) {
    return wrapFailure(caught, "Could not load your attempts.");
  }
}

export interface PagedAttempts {
  items: ListeningAttemptListEntry[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

// ---------------------------------------------------------------------------
// Audio (owner/admin management + playback URLs)
// ---------------------------------------------------------------------------

export interface UploadAudioInput {
  file: File;
  /** Storage path inside the private bucket, e.g. tests/<id>/part-1.mp3. */
  storagePath: string;
  title?: string;
  durationSeconds?: number | null;
}

export async function uploadListeningAudio(
  input: UploadAudioInput,
): Promise<DataResult<ListeningAudioAssetRow>> {
  const client = getSupabaseClient();
  try {
    const { error: uploadError } = await client.storage
      .from(LISTENING_AUDIO_BUCKET)
      .upload(input.storagePath, input.file, {
        upsert: true,
        contentType: input.file.type || undefined,
      });
    if (uploadError) {
      return { ok: false, error: describeDataError(uploadError.message) };
    }
    const { data, error } = await client
      .from("listening_audio_assets")
      .insert({
        storage_path: input.storagePath,
        file_name: input.file.name,
        mime_type: input.file.type || "application/octet-stream",
        byte_size: input.file.size,
        duration_seconds: input.durationSeconds ?? null,
        title: input.title ?? null,
      })
      .select(ASSET_COLUMNS)
      .single();
    if (error) return { ok: false, error: describeDataError(error.message) };
    return { ok: true, data: data as unknown as ListeningAudioAssetRow };
  } catch (caught) {
    return wrapFailure(caught, "Could not upload the audio file.");
  }
}

/** Short-lived signed URL for playback (bucket stays private). */
export async function getListeningAudioSignedUrl(
  storagePath: string,
  expiresInSeconds = 3600,
): Promise<DataResult<string>> {
  const client = getSupabaseClient();
  try {
    const { data, error } = await client.storage
      .from(LISTENING_AUDIO_BUCKET)
      .createSignedUrl(storagePath, expiresInSeconds);
    if (error || !data) {
      return {
        ok: false,
        error: describeDataError(error?.message ?? "No signed URL returned."),
      };
    }
    return { ok: true, data: data.signedUrl };
  } catch (caught) {
    return wrapFailure(caught, "Could not open the audio stream.");
  }
}

/** Short-lived signed URL for map/diagram images (plan_map_labelling). */
export async function getListeningImageSignedUrl(
  storagePath: string,
  expiresInSeconds = 3600,
): Promise<DataResult<string>> {
  return getListeningAudioSignedUrl(storagePath, expiresInSeconds);
}

export async function deleteListeningAudio(
  asset: ListeningAudioAssetRow,
): Promise<DataResult<null>> {
  const client = getSupabaseClient();
  try {
    const { error: storageError } = await client.storage
      .from(LISTENING_AUDIO_BUCKET)
      .remove([asset.storage_path]);
    // Storage removal is best-effort: the metadata row is authoritative.
    if (storageError) {
      return { ok: false, error: describeDataError(storageError.message) };
    }
    const { error } = await client
      .from("listening_audio_assets")
      .delete()
      .eq("id", asset.id);
    if (error) return { ok: false, error: describeDataError(error.message) };
    return { ok: true, data: null };
  } catch (caught) {
    return wrapFailure(caught, "Could not delete the audio file.");
  }
}

export async function listListeningAudioAssets(): Promise<DataResult<ListeningAudioAssetRow[]>> {
  const client = getSupabaseClient();
  try {
    const { data, error } = await client
      .from("listening_audio_assets")
      .select(ASSET_COLUMNS)
      .order("created_at", { ascending: false });
    if (error) return { ok: false, error: describeDataError(error.message) };
    return { ok: true, data: (data ?? []) as unknown as ListeningAudioAssetRow[] };
  } catch (caught) {
    return wrapFailure(caught, "Could not load the audio library.");
  }
}

// ---------------------------------------------------------------------------
// Admin: test CRUD + parts + assembly + validation + status
// ---------------------------------------------------------------------------

export interface CreateTestInput {
  title: string;
  description?: string | null;
  test_type?: "academic" | "general_training";
  default_duration_seconds?: number;
  config?: Record<string, unknown>;
}

export async function createListeningTest(
  input: CreateTestInput,
): Promise<DataResult<ListeningTestRow>> {
  const client = getSupabaseClient();
  try {
    const { data, error } = await client
      .from("listening_tests")
      .insert({
        title: input.title,
        description: input.description ?? null,
        test_type: input.test_type ?? "academic",
        default_duration_seconds: input.default_duration_seconds ?? 1800,
        config: input.config ?? {},
      })
      .select(TEST_COLUMNS)
      .single();
    if (error) return { ok: false, error: describeDataError(error.message) };
    return { ok: true, data: data as unknown as ListeningTestRow };
  } catch (caught) {
    return wrapFailure(caught, "Could not create the test.");
  }
}

export async function updateListeningTest(
  testId: string,
  patch: {
    title?: string;
    description?: string | null;
    test_type?: "academic" | "general_training";
    default_duration_seconds?: number;
    config?: Record<string, unknown>;
  },
): Promise<DataResult<null>> {
  const client = getSupabaseClient();
  try {
    const { error } = await client
      .from("listening_tests")
      .update(patch)
      .eq("id", testId);
    if (error) return { ok: false, error: describeDataError(error.message) };
    return { ok: true, data: null };
  } catch (caught) {
    return wrapFailure(caught, "Could not update the test.");
  }
}

export async function deleteDraftListeningTest(
  testId: string,
): Promise<DataResult<null>> {
  const client = getSupabaseClient();
  try {
    const { error } = await client
      .from("listening_tests")
      .delete()
      .eq("id", testId)
      .eq("status", "draft");
    if (error) return { ok: false, error: describeDataError(error.message) };
    return { ok: true, data: null };
  } catch (caught) {
    return wrapFailure(caught, "Could not delete the draft test.");
  }
}

/**
 * Duplicate a test as a NEW DRAFT: copies the test row (title suffix), its
 * parts and the question assembly. Audio assets are shared (same private
 * objects); attempts/results belong to the original only.
 */
export async function duplicateListeningTest(
  sourceTestId: string,
): Promise<DataResult<ListeningTestRow>> {
  const client = getSupabaseClient();
  try {
    const detail = await fetchListeningTestDetail(sourceTestId);
    if (!detail.ok) return detail;
    const { test, parts, questions } = detail.data;

    const created = await createListeningTest({
      title: `${test.title} (copy)`.slice(0, 200),
      description: test.description,
      test_type: test.test_type,
      default_duration_seconds: test.default_duration_seconds,
      config: test.config as Record<string, unknown>,
    });
    if (!created.ok) return created;
    const newTest = created.data;

    const partIdMap = new Map<string, string>();
    for (const part of parts) {
      const { data, error } = await client
        .from("listening_test_parts")
        .insert({
          test_id: newTest.id,
          part_number: part.part_number,
          title: part.title,
          instructions: part.instructions,
          audio_asset_id: part.audio_asset_id,
        })
        .select("id")
        .single();
      if (error) return { ok: false, error: describeDataError(error.message) };
      partIdMap.set(part.id, (data as { id: string }).id);
    }
    for (const q of questions) {
      // questions carry marks_override via the assembly table; recover it
      const assembly = (q as unknown as { marks_override?: number | null });
      const { error } = await client
        .from("listening_part_questions")
        .insert({
          part_id: partIdMap.get(q.part_id) ?? "",
          question_id: q.question_id,
          question_number: q.question_number,
          marks_override: assembly.marks_override ?? null,
        });
      if (error) return { ok: false, error: describeDataError(error.message) };
    }
    return { ok: true, data: newTest };
  } catch (caught) {
    return wrapFailure(caught, "Could not duplicate the test.");
  }
}

export async function createListeningPart(input: {
  test_id: string;
  part_number: number;
  title: string;
  instructions?: string | null;
  audio_asset_id?: string | null;
}): Promise<DataResult<ListeningPartRow>> {
  const client = getSupabaseClient();
  try {
    const { data, error } = await client
      .from("listening_test_parts")
      .insert({
        test_id: input.test_id,
        part_number: input.part_number,
        title: input.title,
        instructions: input.instructions ?? null,
        audio_asset_id: input.audio_asset_id ?? null,
      })
      .select(PART_COLUMNS)
      .single();
    if (error) return { ok: false, error: describeDataError(error.message) };
    return { ok: true, data: data as unknown as ListeningPartRow };
  } catch (caught) {
    return wrapFailure(caught, "Could not create the part.");
  }
}

export async function updateListeningPart(
  partId: string,
  patch: { title?: string; instructions?: string | null; audio_asset_id?: string | null },
): Promise<DataResult<null>> {
  const client = getSupabaseClient();
  try {
    const { error } = await client
      .from("listening_test_parts")
      .update(patch)
      .eq("id", partId);
    if (error) return { ok: false, error: describeDataError(error.message) };
    return { ok: true, data: null };
  } catch (caught) {
    return wrapFailure(caught, "Could not update the part.");
  }
}

export async function deleteListeningPart(partId: string): Promise<DataResult<null>> {
  const client = getSupabaseClient();
  try {
    const { error } = await client
      .from("listening_test_parts")
      .delete()
      .eq("id", partId);
    if (error) return { ok: false, error: describeDataError(error.message) };
    return { ok: true, data: null };
  } catch (caught) {
    return wrapFailure(caught, "Could not delete the part.");
  }
}

export async function addQuestionToPart(input: {
  part_id: string;
  question_id: string;
  question_number: number;
  marks_override?: number | null;
}): Promise<DataResult<ListeningPartQuestionRow>> {
  const client = getSupabaseClient();
  try {
    const { data, error } = await client
      .from("listening_part_questions")
      .insert({
        part_id: input.part_id,
        question_id: input.question_id,
        question_number: input.question_number,
        marks_override: input.marks_override ?? null,
      })
      .select(PART_QUESTION_COLUMNS)
      .single();
    if (error) return { ok: false, error: describeDataError(error.message) };
    return { ok: true, data: data as unknown as ListeningPartQuestionRow };
  } catch (caught) {
    return wrapFailure(caught, "Could not add the question.");
  }
}

export async function updatePartQuestion(
  rowId: string,
  patch: { question_number?: number; marks_override?: number | null },
): Promise<DataResult<null>> {
  const client = getSupabaseClient();
  try {
    const { error } = await client
      .from("listening_part_questions")
      .update(patch)
      .eq("id", rowId);
    if (error) return { ok: false, error: describeDataError(error.message) };
    return { ok: true, data: null };
  } catch (caught) {
    return wrapFailure(caught, "Could not reorder the questions.");
  }
}

export async function removeQuestionFromPart(rowId: string): Promise<DataResult<null>> {
  const client = getSupabaseClient();
  try {
    const { error } = await client
      .from("listening_part_questions")
      .delete()
      .eq("id", rowId);
    if (error) return { ok: false, error: describeDataError(error.message) };
    return { ok: true, data: null };
  } catch (caught) {
    return wrapFailure(caught, "Could not remove the question.");
  }
}

// ---------------------------------------------------------------------------
// Validation + publish gate (server RPCs are authoritative)
// ---------------------------------------------------------------------------

export async function validateListeningTest(
  testId: string,
): Promise<DataResult<TestValidationResult>> {
  const client = getSupabaseClient();
  try {
    const { data, error } = await client.rpc("listening_validate_test", {
      p_test_id: testId,
    });
    if (error) return { ok: false, error: describeDataError(error.message) };
    return { ok: true, data: data as TestValidationResult };
  } catch (caught) {
    return wrapFailure(caught, "Could not validate the test.");
  }
}

export async function setListeningTestStatus(
  testId: string,
  status: "draft" | "published" | "archived",
): Promise<DataResult<TestValidationResult>> {
  const client = getSupabaseClient();
  try {
    const { data, error } = await client.rpc("listening_set_test_status", {
      p_test_id: testId,
      p_status: status,
    });
    if (error) return { ok: false, error: describeDataError(error.message) };
    const result = data as { ok: boolean; status?: string; issues?: unknown[] };
    if (!result.ok) {
      return {
        ok: true,
        data: {
          ok: false,
          issues: (result.issues ?? []) as TestValidationResult["issues"],
        },
      };
    }
    return { ok: true, data: { ok: true, issues: [] } };
  } catch (caught) {
    return wrapFailure(caught, "Could not change the test status.");
  }
}
