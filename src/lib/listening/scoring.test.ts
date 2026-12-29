import { describe, expect, it } from "vitest";
import {
  bandForRawScore,
  canAcceptAnswers,
  canTransition,
  formatDuration,
  isWithinSubmitGrace,
  normalizeText,
  numberUnits,
  remainingSeconds,
  scoreQuestionRecord,
  scoreUnits,
  unitCount,
} from "./scoring";

const MCQ_CONTENT = {
  prompt: "Where will they meet?",
  options: ["At the office", "At the station", "At the cafe", "At the hotel"],
};

const COMPLETION_CONTENT = {
  items: [
    { id: "b1", prompt: "Name:" },
    { id: "b2", prompt: "Date:" },
    { id: "b3", prompt: "Time:" },
  ],
};

const MATCHING_CONTENT = {
  items: [
    { id: "i1", text: "Books" },
    { id: "i2", text: "Photos" },
    { id: "i3", text: "Maps" },
  ],
  options: [
    { id: "o1", text: "Ann" },
    { id: "o2", text: "Ben" },
    { id: "o3", text: "Cara" },
  ],
};

describe("normalizeText — mirrors private.listening_normalize_text", () => {
  it("trims and collapses whitespace", () => {
    expect(normalizeText("  smith   Johnson ")).toBe("smith johnson");
  });
  it("folds case by default", () => {
    expect(normalizeText("SMITH")).toBe("smith");
  });
  it("keeps case when configured sensitive", () => {
    expect(
      normalizeText("SMITH", { caseSensitive: true, punctuationSensitive: false }),
    ).toBe("SMITH");
  });
  it("strips punctuation by default", () => {
    expect(normalizeText("7.30 pm")).toBe("730 pm");
    expect(normalizeText("7:30 pm")).toBe("730 pm");
  });
  it("keeps punctuation when configured sensitive", () => {
    expect(
      normalizeText("7.30 pm", { caseSensitive: false, punctuationSensitive: true }),
    ).toBe("7.30 pm");
  });
});

describe("unitCount — mirrors private.listening_unit_count", () => {
  it("mcq is one unit", () => {
    expect(unitCount("mcq", MCQ_CONTENT)).toBe(1);
  });
  it("matching counts one unit per item", () => {
    expect(unitCount("matching", MATCHING_CONTENT)).toBe(3);
  });
  it("completion counts one unit per blank", () => {
    expect(unitCount("form_completion", COMPLETION_CONTENT)).toBe(3);
  });
  it("missing items still grade one unit", () => {
    expect(unitCount("short_answer", {})).toBe(1);
  });
});

describe("scoreUnits — mirrors listening_submit_attempt per-unit logic", () => {
  const key = {
    blanks: {
      b1: { accepted: ["Smith"] },
      b2: { accepted: ["May 5", "5 May"] },
      b3: { accepted: ["7:30 pm", "19:30"] },
    },
  };

  it("grades whitespace/case/punctuation-insensitive matches as correct", () => {
    const results = scoreUnits(
      "form_completion",
      COMPLETION_CONTENT,
      key,
      { blanks: { b1: " smith ", b2: "5 May", b3: "7.30 pm" } },
      {},
    );
    expect(results.map((r) => r.correct)).toEqual([true, true, true]);
  });

  it("marks unanswered blanks as unanswered, never correct", () => {
    const results = scoreUnits("form_completion", COMPLETION_CONTENT, key, {
      blanks: { b1: "Smith" },
    });
    expect(results[0]).toMatchObject({ answered: true, correct: true });
    expect(results[1]).toMatchObject({ answered: false, correct: false });
    expect(results[2]).toMatchObject({ answered: false, correct: false });
  });

  it("respects case-sensitive config", () => {
    const results = scoreUnits(
      "form_completion",
      COMPLETION_CONTENT,
      { blanks: { b1: { accepted: ["Smith"] } } },
      { blanks: { b1: "smith" } },
      { case_sensitive: true },
    );
    expect(results[0].correct).toBe(false);
  });

  it("matches mcq single answers by index", () => {
    const results = scoreUnits("mcq", MCQ_CONTENT, { selected_index: 1 }, { selected_index: 1 });
    expect(results[0]).toMatchObject({ answered: true, correct: true });
    const wrong = scoreUnits("mcq", MCQ_CONTENT, { selected_index: 1 }, { selected_index: 0 });
    expect(wrong[0]).toMatchObject({ answered: true, correct: false });
  });

  it("grades mcq multiple answers as sorted-set equality", () => {
    const key = { selected_indices: [0, 2] };
    expect(
      scoreUnits("mcq", MCQ_CONTENT, key, { selected_indices: [2, 0] })[0],
    ).toMatchObject({ answered: true, correct: true });
    expect(
      scoreUnits("mcq", MCQ_CONTENT, key, { selected_indices: [0, 1, 2] })[0],
    ).toMatchObject({ answered: true, correct: false });
  });

  it("grades matching per item with exact option ids", () => {
    const key = { mapping: { i1: "o2", i2: "o1", i3: "o3" } };
    const results = scoreUnits(
      "matching",
      MATCHING_CONTENT,
      key,
      { mapping: { i1: "o2", i2: "o1", i3: "o3" } },
    );
    expect(results.every((r) => r.correct)).toBe(true);
    const partial = scoreUnits("matching", MATCHING_CONTENT, key, {
      mapping: { i1: "o1", i2: "o1" },
    });
    expect(partial.map((r) => r.correct)).toEqual([false, true, false]);
    expect(partial[2]).toMatchObject({ answered: false, correct: false });
  });

  it("a missing key grades every unit as incorrect-unanswered", () => {
    const results = scoreUnits("form_completion", COMPLETION_CONTENT, null, {
      blanks: { b1: "Smith" },
    });
    expect(results.every((r) => !r.correct && !r.answered)).toBe(true);
  });
});

describe("scoreQuestionRecord — per-unit marks vs all-or-nothing override", () => {
  const key = { blanks: { b1: { accepted: ["Smith"] } } };

  it("per-unit marks by default", () => {
    const r = scoreQuestionRecord(
      { question_type: "note_completion", content: COMPLETION_CONTENT },
      {
        blanks: {
          b1: { accepted: ["Smith"] },
          b2: { accepted: ["May 5"] },
          b3: { accepted: ["19:30"] },
        },
      },
      { blanks: { b1: "Smith", b2: "6 May", b3: "19:30" } },
      null,
    );
    expect(r).toMatchObject({ earned: 2, total: 3, correct: 2, incorrect: 1, unanswered: 0 });
  });

  it("marks_override is all-or-nothing for the record", () => {
    const r = scoreQuestionRecord(
      { question_type: "note_completion", content: COMPLETION_CONTENT },
      key,
      { blanks: { b1: "Smith" } },
      2,
    );
    expect(r).toMatchObject({ earned: 0, total: 2, correct: 1, unanswered: 2 });
  });
});

describe("numberUnits — exam numbering expansion", () => {
  it("expands completion items into consecutive numbers", () => {
    const units = numberUnits([
      {
        question: { id: "q1", question_type: "form_completion", content: COMPLETION_CONTENT, instructions: null },
        questionNumber: 2,
        marksOverride: null,
      },
      {
        question: { id: "q2", question_type: "mcq", content: MCQ_CONTENT, instructions: null },
        questionNumber: 5,
        marksOverride: null,
      },
    ]);
    expect(units.map((u) => u.questionNumber)).toEqual([2, 3, 4, 5]);
    expect(units[0].question.id).toBe("q1");
    expect(units[3].unitIndex).toBe(0);
  });
});

describe("band conversion — configurable table, never invented", () => {
  const table = [
    { table_version: 1, raw_min: 39, raw_max: 40, band: 9 },
    { table_version: 1, raw_min: 34, raw_max: 38, band: 8 },
    { table_version: 1, raw_min: 0, raw_max: 33, band: 7 },
    { table_version: 2, raw_min: 35, raw_max: 40, band: 8.5 },
  ];

  it("uses the latest table version for 40-mark tests", () => {
    expect(bandForRawScore(40, 40, table)).toEqual({ band: 8.5, tableVersion: 2 });
    // v2 does not cover 34 -> band unavailable (server behaves identically)
    expect(bandForRawScore(34, 40, table)).toBeNull();
  });
  it("returns null for non-40-mark tests", () => {
    expect(bandForRawScore(8, 8, table)).toBeNull();
  });
  it("returns null without a configured table", () => {
    expect(bandForRawScore(40, 40, null)).toBeNull();
    expect(bandForRawScore(40, 40, [])).toBeNull();
  });
});

describe("attempt state machine — mirrors server rules", () => {
  const live = {
    status: "in_progress" as const,
    expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    grace_seconds: 30,
  };

  it("accepts answers while in progress and inside the window", () => {
    expect(canAcceptAnswers(live)).toBe(true);
  });
  it("rejects answers after expiry even with grace", () => {
    const expired = { ...live, expires_at: new Date(Date.now() - 60 * 1000).toISOString() };
    expect(canAcceptAnswers(expired)).toBe(false);
  });
  it("accepts answers inside the grace window after expiry", () => {
    const within = { ...live, expires_at: new Date(Date.now() - 10 * 1000).toISOString() };
    expect(canAcceptAnswers(within)).toBe(true);
  });
  it("submitted attempts never accept answers", () => {
    expect(canAcceptAnswers({ ...live, status: "submitted" })).toBe(false);
  });
  it("isWithinSubmitGrace mirrors the submit RPC rule", () => {
    const at = { expires_at: new Date(Date.now() - 29 * 1000).toISOString(), grace_seconds: 30 };
    expect(isWithinSubmitGrace(at)).toBe(true);
    const late = { expires_at: new Date(Date.now() - 31 * 1000).toISOString(), grace_seconds: 30 };
    expect(isWithinSubmitGrace(late)).toBe(false);
  });
  it("transitions follow in_progress -> submitted/expired/cancelled", () => {
    expect(canTransition("in_progress", "submitted")).toBe(true);
    expect(canTransition("in_progress", "expired")).toBe(true);
    expect(canTransition("in_progress", "cancelled")).toBe(true);
    expect(canTransition("submitted", "expired")).toBe(false);
    expect(canTransition("expired", "submitted")).toBe(false);
    expect(canTransition("submitted", "in_progress")).toBe(false);
  });
  it("remainingSeconds never goes negative", () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    expect(remainingSeconds(past)).toBe(0);
    const future = new Date(Date.now() + 90_000).toISOString();
    expect(remainingSeconds(future)).toBeGreaterThan(85);
  });
  it("formatDuration renders mm:ss", () => {
    expect(formatDuration(1500)).toBe("25:00");
    expect(formatDuration(0)).toBe("00:00");
  });
});
