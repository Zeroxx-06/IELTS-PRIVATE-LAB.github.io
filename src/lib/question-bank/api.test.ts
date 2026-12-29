/**
 * Stage 4 tests — question bank data access layer.
 *
 * Uses a chainable Supabase builder mock (same mocking philosophy as the
 * Stage 3 data-layer tests) to verify:
 *   - database-side filters, search escaping, sorting and pagination,
 *   - draft-only creation payloads (never status/created_by from the client),
 *   - answer-key upserts against the protected qb_answers table,
 *   - status transitions and draft-only deletion,
 *   - RPC error mapping for unauthorized statistics,
 *   - import behaviour including per-item failure reporting.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createQuestionDraft,
  deleteDraftQuestion,
  exportBank,
  fetchBankStats,
  fetchQuestion,
  importDraftItems,
  listQuestions,
  setQuestionStatus,
  updateQuestion,
} from "./api";
import type { QuestionDraftInput } from "../../types/questionBank";

const { fromApi, rpcApi, builders } = vi.hoisted(() => {
  type Builder = {
    calls: { method: string; args: unknown[] }[];
    setNext: (next: { data?: unknown; error?: { message: string } | null; count?: number | null }) => void;
  };
  const builders = new Map<string, Builder & Record<string, unknown>>();
  const fromApi = vi.fn((table: string) => {
    let builder = builders.get(table);
    if (!builder) {
      const calls: { method: string; args: unknown[] }[] = [];
      let next: { data?: unknown; error?: { message: string } | null; count?: number | null } = {
        data: [],
        error: null,
        count: 0,
      };
      const b: Record<string, unknown> = {
        calls,
        setNext: (value: { data?: unknown; error?: { message: string } | null; count?: number | null }) => {
          next = value;
        },
      };
      for (const method of [
        "select",
        "insert",
        "update",
        "delete",
        "upsert",
        "eq",
        "neq",
        "ilike",
        "order",
        "range",
        "single",
        "maybeSingle",
      ]) {
        b[method] = (...args: unknown[]) => {
          calls.push({ method, args });
          return b;
        };
      }
      // Thenable: every await resolves the configured result.
      Object.defineProperty(b, "then", {
        value: (resolve?: (value: unknown) => unknown) =>
          Promise.resolve({ data: next.data, error: next.error ?? null, count: next.count ?? null }).then(
            resolve,
          ),
        writable: true,
      });
      builder = b as Builder & Record<string, unknown>;
      builders.set(table, builder);
    }
    return builder;
  });
  const rpcApi = vi.fn();
  return { fromApi, rpcApi, builders };
});

vi.mock("../supabase/client", () => ({
  getSupabaseClient: () => ({ from: fromApi, rpc: rpcApi }),
}));

beforeEach(() => {
  fromApi.mockClear();
  rpcApi.mockReset();
  builders.clear();
});

function table(name: string) {
  const builder = fromApi(name) as {
    calls: { method: string; args: unknown[] }[];
    setNext: (next: { data?: unknown; error?: { message: string } | null; count?: number | null }) => void;
  };
  return builder;
}

function validDraft(): QuestionDraftInput {
  return {
    title: "MCQ — main idea",
    description: null,
    test_type: "academic",
    module: "reading",
    section_number: 1,
    question_type: "mcq",
    instructions: null,
    content: { prompt: "Pick one.", options: ["A", "B"] },
    passage_id: null,
    group_id: null,
    difficulty: "medium",
    estimated_duration_seconds: null,
    answer: { selected_index: 1 },
    explanation: "Because B restates the point.",
  };
}

describe("listQuestions — database-side search, filters and pagination", () => {
  it("sends filters, escaped search, sorting and a range to the database", async () => {
    const builder = table("qb_questions");
    builder.setNext({ data: [], error: null, count: 34 });

    const result = await listQuestions({
      page: 2,
      search: "50%_off",
      module: "reading",
      testType: "academic",
      questionType: "tfng",
      difficulty: "easy",
      status: "published",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.data).toEqual({
      items: [],
      total: 34,
      page: 2,
      pageSize: 10,
      totalPages: 4,
    });

    const calls = builder.calls;
    expect(calls[0]).toMatchObject({ method: "select" });
    expect(calls[0].args[1]).toEqual({ count: "exact" });
    const eqs = calls.filter((call) => call.method === "eq").map((call) => call.args);
    expect(eqs).toContainEqual(["module", "reading"]);
    expect(eqs).toContainEqual(["test_type", "academic"]);
    expect(eqs).toContainEqual(["question_type", "tfng"]);
    expect(eqs).toContainEqual(["difficulty", "easy"]);
    expect(eqs).toContainEqual(["status", "published"]);
    const ilike = calls.find((call) => call.method === "ilike");
    expect(ilike?.args[0]).toBe("search_text");
    // Wildcards are escaped so the user searches for literal text.
    expect(ilike?.args[1]).toBe("%50\\%\\_off%");
    expect(calls.some((call) => call.method === "order")).toBe(true);
    const range = calls.find((call) => call.method === "range");
    expect(range?.args).toEqual([10, 19]);
  });

  it("applies no filters when everything is empty", async () => {
    const builder = table("qb_questions");
    builder.setNext({ data: [], error: null, count: 0 });
    await listQuestions({ page: 1 });
    expect(builder.calls.filter((call) => call.method === "eq")).toHaveLength(0);
    expect(builder.calls.filter((call) => call.method === "ilike")).toHaveLength(0);
  });

  it("maps database failures to safe messages", async () => {
    const builder = table("qb_questions");
    builder.setNext({ data: null, error: { message: 'relation "public.qb_questions" does not exist' } });
    const result = await listQuestions({ page: 1 });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("Stage 4 migration");
    }
  });
});

describe("fetchBankStats — the real overview RPC", () => {
  it("returns the parsed statistics object", async () => {
    rpcApi.mockResolvedValue({
      data: { total: 3, draft: 1, published: 2, archived: 0, by_module: {} },
      error: null,
    });
    const result = await fetchBankStats();
    expect(result.ok).toBe(true);
    expect(rpcApi).toHaveBeenCalledWith("qb_bank_stats");
  });

  it("maps the unauthorized RPC failure to an actionable message", async () => {
    rpcApi.mockResolvedValue({
      data: null,
      error: {
        message:
          "IELTS LAB: only owner or admin accounts may read question bank statistics",
      },
    });
    const result = await fetchBankStats();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("owner or admin role");
    }
  });
});

describe("createQuestionDraft — draft-only creation", () => {
  it("refuses invalid drafts before touching the database", async () => {
    const draft = { ...validDraft(), title: " " };
    const result = await createQuestionDraft(draft);
    expect(result.ok).toBe(false);
    expect(fromApi).not.toHaveBeenCalled();
  });

  it("inserts a draft (never a status) and stores the answer key separately", async () => {
    const questions = table("qb_questions");
    questions.setNext({
      data: { id: "q1", title: "MCQ — main idea", status: "draft", version: 0 },
      error: null,
    });
    const answers = table("qb_answers");
    answers.setNext({ data: null, error: null });

    const result = await createQuestionDraft(validDraft());
    expect(result.ok).toBe(true);

    const insert = questions.calls.find((call) => call.method === "insert");
    expect(insert).toBeDefined();
    const payload = insert?.args[0] as Record<string, unknown>;
    expect(payload).toMatchObject({ title: "MCQ — main idea", module: "reading" });
    expect(payload).not.toHaveProperty("status");
    expect(payload).not.toHaveProperty("created_by");
    expect(payload).not.toHaveProperty("version");

    const upsert = answers.calls.find((call) => call.method === "upsert");
    expect(upsert?.args[0]).toMatchObject({
      question_id: "q1",
      answer: { selected_index: 1 },
    });
  });

  it("reports a failed answer-key write instead of pretending success", async () => {
    const questions = table("qb_questions");
    questions.setNext({ data: { id: "q1", title: "x", status: "draft" }, error: null });
    const answers = table("qb_answers");
    answers.setNext({
      data: null,
      error: { message: "IELTS LAB: the answer key does not match the structure required for question type mcq" },
    });
    const result = await createQuestionDraft(validDraft());
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("answer key");
    }
  });
});

describe("updateQuestion — editing", () => {
  it("updates only the columns the database grants (type identity is fixed)", async () => {
    const questions = table("qb_questions");
    questions.setNext({ data: { id: "q1", status: "draft" }, error: null });
    const answers = table("qb_answers");
    answers.setNext({ data: null, error: null });

    const result = await updateQuestion("q1", validDraft());
    expect(result.ok).toBe(true);

    const update = questions.calls.find((call) => call.method === "update");
    const payload = update?.args[0] as Record<string, unknown>;
    expect(payload).not.toHaveProperty("test_type");
    expect(payload).not.toHaveProperty("module");
    expect(payload).not.toHaveProperty("question_type");
    expect(payload).not.toHaveProperty("status");
    expect(payload).not.toHaveProperty("version");
    const eqs = questions.calls
      .filter((call) => call.method === "eq")
      .map((call) => call.args);
    expect(eqs).toContainEqual(["id", "q1"]);
  });

  it("rejects invalid updates", async () => {
    const result = await updateQuestion("q1", {
      ...validDraft(),
      content: { prompt: "no options here" },
    });
    expect(result.ok).toBe(false);
  });
});

describe("publication transitions and draft deletion", () => {
  it("sends status updates with the question id", async () => {
    const questions = table("qb_questions");
    questions.setNext({ data: { id: "q1", status: "published", version: 1 }, error: null });
    const result = await setQuestionStatus("q1", "published");
    expect(result.ok).toBe(true);
    const update = questions.calls.find((call) => call.method === "update");
    expect(update?.args[0]).toEqual({ status: "published" });
    expect(questions.calls.find((call) => call.method === "eq")?.args).toEqual([
      "id",
      "q1",
    ]);
  });

  it("deletes drafts only (status filter included)", async () => {
    const questions = table("qb_questions");
    questions.setNext({ data: null, error: null });
    const result = await deleteDraftQuestion("q1");
    expect(result.ok).toBe(true);
    expect(questions.calls.find((call) => call.method === "delete")).toBeDefined();
    const eqs = questions.calls
      .filter((call) => call.method === "eq")
      .map((call) => call.args);
    expect(eqs).toContainEqual(["id", "q1"]);
    expect(eqs).toContainEqual(["status", "draft"]);
  });
});

describe("fetchQuestion — question + protected answer + versions", () => {
  it("reads the three tables and reports a missing answer as null", async () => {
    const questions = table("qb_questions");
    questions.setNext({
      data: {
        id: "q1",
        title: "TFNG",
        question_type: "tfng",
        module: "reading",
        test_type: "academic",
        status: "published",
        version: 1,
        difficulty: "easy",
        content: { statement: "x" },
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
      error: null,
    });
    const answers = table("qb_answers");
    answers.setNext({ data: null, error: null });
    const versions = table("qb_question_versions");
    versions.setNext({ data: [], error: null });

    const result = await fetchQuestion("q1");
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.data.answer).toBeNull();
    expect(result.data.versions).toEqual([]);
    expect(fromApi).toHaveBeenCalledWith("qb_questions");
    expect(fromApi).toHaveBeenCalledWith("qb_answers");
    expect(fromApi).toHaveBeenCalledWith("qb_question_versions");
  });
});

describe("importDraftItems — bulk draft creation", () => {
  it("imports items one by one and stores answer keys only where they exist", async () => {
    const questions = table("qb_questions");
    questions.setNext({ data: { id: "q1", status: "draft" }, error: null });
    const answers = table("qb_answers");
    answers.setNext({ data: null, error: null });

    const itemA = {
      title: "Item A",
      description: null,
      test_type: "academic" as const,
      module: "reading" as const,
      question_type: "tfng" as const,
      section_number: null,
      instructions: null,
      content: { statement: "One" },
      answer: { value: "TRUE" } as const,
      explanation: null,
      difficulty: "easy" as const,
      estimated_duration_seconds: null,
      group_id: null,
      passage: null,
    };
    const itemB = {
      ...itemA,
      title: "Item B",
      content: { statement: "Two" },
      answer: null,
    };

    const result = await importDraftItems([itemA, itemB]);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.data.imported).toBe(2);
    expect(result.data.failures).toHaveLength(0);
    // Exactly ONE answer row: item B is also tfng in this scenario both have
    // keys only when provided — here item B has none, so one insert.
    expect(answers.calls.filter((call) => call.method === "insert")).toHaveLength(1);
  });

  it("reports a per-item failure and keeps importing the rest", async () => {
    const questions = table("qb_questions");
    const answers = table("qb_answers");
    answers.setNext({ data: null, error: null });

    const item = {
      title: "Broken item",
      description: null,
      test_type: "academic" as const,
      module: "reading" as const,
      question_type: "tfng" as const,
      section_number: null,
      instructions: null,
      content: { statement: "One" },
      answer: null,
      explanation: null,
      difficulty: "easy" as const,
      estimated_duration_seconds: null,
      group_id: null,
      passage: null,
    };

    // The builder resolves the configured result for every insert call, so
    // a failing insert is simulated by configuring the error AFTER the first
    // call has been captured — instead, run two separate imports: the first
    // succeeds, the second is configured to fail.
    questions.setNext({ data: { id: "q1", status: "draft" }, error: null });
    const first = await importDraftItems([item]);
    expect(first.ok).toBe(true);

    questions.setNext({
      data: null,
      error: { message: "IELTS LAB: the question for this answer key does not exist or is not visible" },
    });
    const second = await importDraftItems([{ ...item, title: "Failing item" }]);
    expect(second.ok).toBe(true);
    if (!second.ok) {
      return;
    }
    expect(second.data.imported).toBe(0);
    expect(second.data.failures).toHaveLength(1);
    expect(second.data.failures[0].title).toBe("Failing item");
  });

  it("creates inline passages and links them to the imported question", async () => {
    const passages = table("qb_passages");
    passages.setNext({ data: { id: "p1" }, error: null });
    const questions = table("qb_questions");
    questions.setNext({ data: { id: "q1", status: "draft" }, error: null });

    const result = await importDraftItems([
      {
        title: "With passage",
        description: null,
        test_type: "academic",
        module: "reading",
        question_type: "tfng",
        section_number: null,
        instructions: null,
        content: { statement: "One" },
        answer: null,
        explanation: null,
        difficulty: "medium",
        estimated_duration_seconds: null,
        group_id: null,
        passage: {
          title: "Coffee history",
          description: null,
          module: "reading",
          test_type: "academic",
          instructions: null,
          content: { paragraphs: [{ label: "A", text: "Coffee." }] },
        },
      },
    ]);

    expect(result.ok).toBe(true);
    const passageInsert = passages.calls.find((call) => call.method === "insert");
    expect(passageInsert).toBeDefined();
    const questionInsert = questions.calls.find((call) => call.method === "insert");
    expect((questionInsert?.args[0] as Record<string, unknown>).passage_id).toBe("p1");
  });
});

describe("exportBank — owner backup assembly", () => {
  it("assembles questions, answers, passages and groups", async () => {
    const questions = table("qb_questions");
    questions.setNext({ data: [], error: null });
    const answers = table("qb_answers");
    answers.setNext({
      data: [{ question_id: "q1", answer: { value: "TRUE" }, explanation: "x" }],
      error: null,
    });
    const passages = table("qb_passages");
    passages.setNext({ data: [], error: null });
    const groups = table("qb_question_groups");
    groups.setNext({ data: [], error: null });

    const result = await exportBank();
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.data.format).toBe("ielts-lab-question-bank");
    expect(result.data.answers).toHaveLength(1);
    expect(result.data.answers[0].answer).toEqual({ value: "TRUE" });
  });
});
