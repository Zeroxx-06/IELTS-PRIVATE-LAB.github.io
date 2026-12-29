/**
 * Stage 4 tests — question bank validation.
 *
 * Covers the prompt's required creation cases: valid content, missing
 * required fields, invalid question type, invalid answer structure — plus
 * the passage validator and the draft/publish answer-key gate.
 */

import { describe, expect, it } from "vitest";
import {
  isValid,
  isKnownQuestionType,
  validateAnswerKey,
  validatePassageDraft,
  validateQuestionContent,
  validateQuestionDraft,
} from "./validation";
import { initialAnswerFor } from "../../components/question-bank/AnswerKeyEditor";
import { initialContentFor } from "../../components/question-bank/contentEditors";
import type { QuestionDraftInput } from "../../types/questionBank";

function validMcqDraft(): QuestionDraftInput {
  const content = {
    prompt: "What is the main idea of paragraph B?",
    options: ["Urban growth", "Farming decline", "Tourism", "Trade routes"],
  };
  return {
    title: "MCQ — main idea",
    description: null,
    test_type: "academic",
    module: "reading",
    section_number: 1,
    question_type: "mcq",
    instructions: "Choose the correct letter.",
    content,
    passage_id: null,
    group_id: null,
    difficulty: "medium",
    estimated_duration_seconds: 90,
    answer: { selected_index: 0 },
    explanation: "Paragraph B opens with the growth of cities.",
  };
}

describe("validateQuestionDraft — question creation", () => {
  it("accepts a fully valid multiple choice draft", () => {
    expect(validateQuestionDraft(validMcqDraft(), { requireAnswerKey: false })).toEqual({});
    expect(validateQuestionDraft(validMcqDraft(), { requireAnswerKey: true })).toEqual({});
  });

  it("rejects a missing title and over-long titles", () => {
    const draft = { ...validMcqDraft(), title: "   " };
    expect(validateQuestionDraft(draft).title).toContain("title");
    const long = { ...validMcqDraft(), title: "x".repeat(201) };
    expect(validateQuestionDraft(long).title).toContain("200");
  });

  it("rejects an invalid question type", () => {
    expect(isKnownQuestionType("banana")).toBe(false);
    const draft = {
      ...validMcqDraft(),
      // Deliberately invalid runtime value — the importer can send anything.
      question_type: "banana" as unknown as QuestionDraftInput["question_type"],
    };
    expect(validateQuestionDraft(draft).question_type).toBeTruthy();
  });

  it("rejects a module/type combination the database would refuse", () => {
    const draft = { ...validMcqDraft(), module: "writing" as const };
    expect(validateQuestionDraft(draft).question_type).toContain(
      "not available for the selected module",
    );
  });

  it("rejects out-of-range section numbers and durations", () => {
    expect(validateQuestionDraft({ ...validMcqDraft(), section_number: 5 }).section_number)
      .toBeTruthy();
    expect(validateQuestionDraft({ ...validMcqDraft(), estimated_duration_seconds: 0 })
      .estimated_duration_seconds).toBeTruthy();
    expect(
      validateQuestionDraft({ ...validMcqDraft(), estimated_duration_seconds: 7201 })
        .estimated_duration_seconds,
    ).toBeTruthy();
  });
});

describe("validateQuestionContent — per type structures", () => {
  it("requires an mcq prompt and 2-8 non-empty options", () => {
    const errors = validateQuestionContent("mcq", { prompt: "", options: ["A", ""] });
    expect(errors["content.prompt"]).toBeTruthy();
    expect(errors["content.options"]).toBeTruthy();
    expect(isValid(validateQuestionContent("mcq", initialContentFor("mcq")))).toBe(false);
    expect(
      isValid(
        validateQuestionContent("mcq", {
          prompt: "Pick one.",
          options: ["A", "B", "C", "D"],
        }),
      ),
    ).toBe(true);
  });

  it("requires a statement for True/False/Not Given", () => {
    expect(validateQuestionContent("tfng", {})["content.statement"]).toBeTruthy();
    expect(
      validateQuestionContent("tfng", { statement: "Coffee came from Brazil." }),
    ).toEqual({});
  });

  it("requires matching items and options with unique ids", () => {
    const errors = validateQuestionContent("matching_headings", {
      items: [{ id: "i1", text: "" }],
      options: [],
    });
    expect(errors["content.items"]).toBeTruthy();
    expect(errors["content.options"]).toBeTruthy();

    const duplicateIds = validateQuestionContent("matching", {
      items: [
        { id: "i1", text: "One" },
        { id: "i1", text: "Two" },
      ],
      options: [
        { id: "o1", text: "A" },
        { id: "o2", text: "B" },
      ],
    });
    expect(duplicateIds["content.items"]).toBeTruthy();
  });

  it("requires completion gaps and enforces word limits of 1-3", () => {
    expect(
      validateQuestionContent("note_completion", { items: [] })["content.items"],
    ).toBeTruthy();
    expect(
      validateQuestionContent("note_completion", {
        items: [{ id: "g1", prompt: "The library closes at ___", word_limit: 4 }],
      })["content.items"],
    ).toBeTruthy();
    expect(
      isValid(
        validateQuestionContent("sentence_completion", {
          items: [{ id: "g1", prompt: "He arrived at ___", word_limit: 2 }],
        }),
      ),
    ).toBe(true);
  });

  it("validates writing tasks and speaking parts", () => {
    expect(
      validateQuestionContent("writing_task_1", { prompt: "" })["content.prompt"],
    ).toBeTruthy();
    expect(
      validateQuestionContent("writing_task_1", {
        prompt: "Report the chart.",
        chart_type: "hologram",
      })["content.chart_type"],
    ).toBeTruthy();
    expect(
      validateQuestionContent("speaking_part_2", { topic: "Hometown" })[
        "content.cue_card"
      ],
    ).toBeTruthy();
    expect(
      isValid(
        validateQuestionContent("speaking_part_2", {
          topic: "Hometown",
          cue_card: { title: "Describe your hometown", points: ["Where it is"] },
          preparation_seconds: 60,
          speaking_seconds: 120,
        }),
      ),
    ).toBe(true);
    expect(
      validateQuestionContent("speaking_part_1", { topic: "Work" }).content
        ? undefined
        : undefined,
    );
    const part1 = validateQuestionContent("speaking_part_1", {
      topic: "Work",
      questions: [],
    });
    expect(part1["content.questions"]).toBeTruthy();
  });
});

describe("validateAnswerKey — answer structures", () => {
  const mcqContent = { prompt: "Pick one.", options: ["A", "B", "C"] };

  it("requires a key before publishing but allows keyless drafts", () => {
    const required = validateAnswerKey("mcq", mcqContent, null);
    expect(required.answer).toContain("answer key");
    const draft = validateAnswerKey("mcq", mcqContent, null, { required: false });
    expect(draft).toEqual({});
  });

  it("rejects an mcq index outside the options", () => {
    expect(validateAnswerKey("mcq", mcqContent, { selected_index: 3 }).answer).toBeTruthy();
    expect(validateAnswerKey("mcq", mcqContent, { selected_index: 1 })).toEqual({});
  });

  it("restricts tfng/ynng values", () => {
    expect(validateAnswerKey("tfng", {}, { value: "MAYBE" as never }).answer).toBeTruthy();
    expect(validateAnswerKey("ynng", {}, { value: "NOT_GIVEN" })).toEqual({});
  });

  it("requires every matching item to map to an existing option", () => {
    const content = {
      items: [
        { id: "i1", text: "Paragraph A" },
        { id: "i2", text: "Paragraph B" },
      ],
      options: [
        { id: "o1", text: "Heading one" },
        { id: "o2", text: "Heading two" },
      ],
    };
    expect(
      validateAnswerKey("matching_headings", content, {
        mapping: { i1: "o1" },
      }).answer,
    ).toContain("Every item");
    expect(
      validateAnswerKey("matching_headings", content, {
        mapping: { i1: "missing", i2: "o2" },
      }).answer,
    ).toContain("no longer exists");
    expect(
      validateAnswerKey("matching_headings", content, {
        mapping: { i1: "o1", i2: "o1" },
      }).answer,
    ).toContain("one item only");
    expect(
      validateAnswerKey("matching_headings", content, {
        mapping: { i1: "o2", i2: "o1" },
      }),
    ).toEqual({});
  });

  it("requires accepted answers for every completion gap and honours word limits", () => {
    const content = {
      items: [
        { id: "g1", prompt: "The library closes at ___", word_limit: 2 },
        { id: "g2", prompt: "It opens at ___" },
      ],
    };
    expect(
      validateAnswerKey("note_completion", content, {
        blanks: { g1: { accepted: [] }, g2: { accepted: ["9 am"] } },
      }).answer,
    ).toContain("at least one accepted");
    expect(
      validateAnswerKey("note_completion", content, {
        blanks: { g1: { accepted: ["six pm today"] }, g2: { accepted: ["9 am"] } },
      }).answer,
    ).toContain("word limit");
    expect(
      validateAnswerKey("note_completion", content, {
        blanks: { g1: { accepted: ["6 pm"] }, g2: { accepted: ["9 am", "nine"] } },
      }),
    ).toEqual({});
  });

  it("writing and speaking never need a key", () => {
    expect(validateAnswerKey("writing_task_2", { prompt: "x" }, null)).toEqual({});
    expect(initialAnswerFor("writing_task_2", { prompt: "x" })).toBeNull();
  });
});

describe("validatePassageDraft", () => {
  it("requires a title and real content", () => {
    const empty = validatePassageDraft({
      title: "  ",
      description: null,
      module: "reading",
      test_type: "academic",
      instructions: null,
      content: {},
    });
    expect(empty.title).toBeTruthy();
    expect(empty.content).toBeTruthy();
  });

  it("accepts labelled paragraphs and plain text", () => {
    expect(
      validatePassageDraft({
        title: "Coffee",
        description: null,
        module: "reading",
        test_type: "academic",
        instructions: null,
        content: { paragraphs: [{ label: "A", text: "Coffee has a long history." }] },
      }),
    ).toEqual({});
    expect(
      validatePassageDraft({
        title: "Section 1",
        description: null,
        module: "listening",
        test_type: "general_training",
        instructions: null,
        content: { text: "Agent: How can I help?" },
      }),
    ).toEqual({});
  });

  it("rejects paragraphs without text", () => {
    const errors = validatePassageDraft({
      title: "Coffee",
      description: null,
      module: "reading",
      test_type: "academic",
      instructions: null,
      content: { paragraphs: [{ label: "A", text: "" }] },
    });
    expect(errors["content.paragraphs.0"]).toBeTruthy();
  });
});
