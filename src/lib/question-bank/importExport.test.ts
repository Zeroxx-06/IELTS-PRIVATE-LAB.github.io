/**
 * Stage 4 tests — question bank import/export.
 *
 * Covers the prompt's required import/export cases: valid import parsing,
 * invalid imports, duplicate detection (against the bank AND inside the
 * file), authorization-sensitive serialization, and the restricted
 * answer-data handling (writing/speaking never keep a key).
 */

import { describe, expect, it } from "vitest";
import {
  IMPORT_FORMAT,
  IMPORT_FORMAT_VERSION,
  collectImportKeys,
  exportFileName,
  importKeyOf,
  parseImportPayload,
  previewImport,
  serializeExport,
} from "./importExport";
import type { ExportPayload } from "./importExport";

function validTfngItem(): Record<string, unknown> {
  return {
    title: "TFNG — coffee history",
    test_type: "academic",
    module: "reading",
    question_type: "tfng",
    section_number: 1,
    instructions: "Do the following statements agree with the information?",
    content: { statement: "Coffee was first grown in Brazil." },
    answer: { value: "TRUE" },
    explanation: "Stated in paragraph A.",
    difficulty: "easy",
  };
}

describe("parseImportPayload", () => {
  it("rejects files that are not JSON", () => {
    const result = parseImportPayload("{not json");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("not valid JSON");
    }
  });

  it("rejects the wrong format and version", () => {
    expect(
      parseImportPayload(JSON.stringify({ format: "other", version: 1, items: [] })).ok,
    ).toBe(false);
    expect(
      parseImportPayload(
        JSON.stringify({ format: IMPORT_FORMAT, version: 99, items: [] }),
      ).ok,
    ).toBe(false);
  });

  it("rejects empty and oversized item lists", () => {
    const empty = parseImportPayload(
      JSON.stringify({ format: IMPORT_FORMAT, version: IMPORT_FORMAT_VERSION, items: [] }),
    );
    expect(empty.ok).toBe(false);
    const oversized = parseImportPayload(
      JSON.stringify({
        format: IMPORT_FORMAT,
        version: IMPORT_FORMAT_VERSION,
        items: Array.from({ length: 501 }, () => ({ ...validTfngItem() })),
      }),
    );
    expect(oversized.ok).toBe(false);
  });

  it("parses a valid items file", () => {
    const result = parseImportPayload(
      JSON.stringify({
        format: IMPORT_FORMAT,
        version: IMPORT_FORMAT_VERSION,
        items: [validTfngItem()],
      }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.payload.items).toHaveLength(1);
    }
  });
});

describe("previewImport — validation and duplicate detection", () => {
  it("marks valid items as importable drafts", () => {
    const rows = previewImport([validTfngItem()], new Set());
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("valid");
    expect(rows[0].item?.answer).toEqual({ value: "TRUE" });
    expect(rows[0].item?.title).toBe("TFNG — coffee history");
  });

  it("reports invalid items with a readable reason", () => {
    const rows = previewImport(
      [{ title: "", test_type: "academic", module: "reading", question_type: "tfng" }],
      new Set(),
    );
    expect(rows[0].status).toBe("invalid");
    expect(rows[0].detail).toContain("title");
    expect(rows[0].item).toBeNull();
  });

  it("rejects unknown question types and illegal module/type pairs", () => {
    const rows = previewImport(
      [
        { ...validTfngItem(), question_type: "banana" },
        { ...validTfngItem(), module: "writing" },
      ],
      new Set(),
    );
    expect(rows[0].status).toBe("invalid");
    expect(rows[1].status).toBe("invalid");
  });

  it("marks items whose identity already exists in the bank as duplicates", () => {
    const existing = collectImportKeys([
      {
        title: "tfng — coffee history",
        test_type: "academic",
        module: "reading",
        question_type: "tfng",
      },
    ]);
    const rows = previewImport([validTfngItem()], existing);
    expect(rows[0].status).toBe("duplicate");
    expect(rows[0].detail).toContain("already exists");
  });

  it("marks in-file duplicates as duplicates too", () => {
    const rows = previewImport([validTfngItem(), validTfngItem()], new Set());
    expect(rows[0].status).toBe("valid");
    expect(rows[1].status).toBe("duplicate");
  });

  it("drops answer keys for writing and speaking content", () => {
    const rows = previewImport(
      [
        {
          title: "GT letter task",
          test_type: "general_training",
          module: "writing",
          question_type: "writing_task_1",
          content: {
            prompt: "Write a letter to your landlord about a broken heater.",
            letter_register: "formal",
            min_words: 150,
            suggested_minutes: 20,
          },
          answer: { value: "TRUE" },
        },
      ],
      new Set(),
    );
    expect(rows[0].status).toBe("valid");
    expect(rows[0].item?.answer).toBeNull();
  });

  it("accepts an optional inline passage", () => {
    const rows = previewImport(
      [
        {
          ...validTfngItem(),
          passage: {
            title: "Coffee history",
            content: { paragraphs: [{ label: "A", text: "Coffee is old." }] },
          },
        },
      ],
      new Set(),
    );
    expect(rows[0].status).toBe("valid");
    expect(rows[0].item?.passage?.title).toBe("Coffee history");
    expect(rows[0].item?.passage?.module).toBe("reading");
  });

  it("rejects broken inline passages", () => {
    const rows = previewImport(
      [
        {
          ...validTfngItem(),
          passage: { title: "Broken", content: { paragraphs: [{ label: "A" }] } },
        },
      ],
      new Set(),
    );
    expect(rows[0].status).toBe("invalid");
    expect(rows[0].detail).toContain("paragraph");
  });
});

describe("identity keys", () => {
  it("normalizes titles case-insensitively", () => {
    expect(
      importKeyOf({
        title: "  Coffee Set  ",
        test_type: "academic",
        module: "reading",
        question_type: "tfng",
      }),
    ).toBe("coffee set|academic|reading|tfng");
  });
});

describe("export serialization", () => {
  it("serializes a full payload including answer keys", () => {
    const payload: ExportPayload = {
      format: IMPORT_FORMAT,
      version: IMPORT_FORMAT_VERSION,
      exported_at: "2026-12-29T00:00:00.000Z",
      questions: [],
      answers: [
        {
          question_id: "b0000000-0000-0000-0000-000000000001",
          answer: { value: "TRUE" },
          explanation: "Stated in paragraph A.",
        },
      ],
      passages: [],
      groups: [],
    };
    const json = serializeExport(payload);
    const parsed = JSON.parse(json) as ExportPayload;
    expect(parsed.format).toBe(IMPORT_FORMAT);
    expect(parsed.answers).toHaveLength(1);
    expect(parsed.answers[0].answer).toEqual({ value: "TRUE" });
  });

  it("produces a timestamped file name", () => {
    expect(exportFileName(new Date("2026-12-29T10:20:30Z"))).toMatch(
      /^ielts-lab-question-bank-2026-12-29T10-20-30\.json$/,
    );
  });
});
