/**
 * Question bank import/export — Stage 4.
 *
 * Pure (client-side, testable) logic:
 *   - parse + validate the documented import format,
 *   - detect duplicates against the existing bank,
 *   - assemble the owner-only export payload.
 *
 * The DATABASE still validates every imported draft on insert — this module
 * only decides what is worth submitting and what must be reported to the
 * user first. Import always creates DRAFTS; nothing is auto-published.
 *
 * NOTE: the export file is a full owner/admin backup INCLUDING answer keys
 * (they can only be read by owner/admin accounts). The import format is the
 * simpler `items` list documented in docs/STAGE-4-QUESTION-BANK.md.
 */

import type {
  AnswerKeyInput,
  Difficulty,
  FieldErrors,
  IeltsModule,
  IeltsTestType,
  PassageContent,
  PassageDraftInput,
  PassageRow,
  QuestionContent,
  QuestionGroupRow,
  QuestionRow,
  QuestionType,
} from "../../types/questionBank";
import { DIFFICULTIES, QUESTION_TYPES, needsAnswerKey } from "./constants";
import {
  isKnownQuestionType,
  validateAnswerKey,
  validatePassageContent,
  validateQuestionContent,
} from "./validation";

export const IMPORT_FORMAT = "ielts-lab-question-bank";
export const IMPORT_FORMAT_VERSION = 1;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ExportPayload {
  format: typeof IMPORT_FORMAT;
  version: number;
  exported_at: string;
  questions: QuestionRow[];
  answers: { question_id: string; answer: unknown; explanation: string | null }[];
  passages: PassageRow[];
  groups: QuestionGroupRow[];
}

/** One importable item (a question, optionally with an inline passage). */
export interface ImportItem {
  title: string;
  description: string | null;
  test_type: IeltsTestType;
  module: IeltsModule;
  question_type: QuestionType;
  section_number: number | null;
  instructions: string | null;
  content: QuestionContent;
  answer: AnswerKeyInput;
  explanation: string | null;
  difficulty: Difficulty;
  estimated_duration_seconds: number | null;
  group_id: string | null;
  passage: (PassageDraftInput & { content: PassageContent }) | null;
}

export type ImportItemStatus = "valid" | "invalid" | "duplicate";

export interface ImportPreviewRow {
  index: number;
  title: string;
  module: string;
  questionType: string;
  status: ImportItemStatus;
  detail: string | null;
  errors: FieldErrors;
  item: ImportItem | null;
}

export interface RawImportPayload {
  format?: unknown;
  version?: unknown;
  items?: unknown;
}

export interface ParsedImportPayload {
  format: typeof IMPORT_FORMAT;
  version: number;
  items: Record<string, unknown>[];
}

export type ParseResult =
  | { ok: true; payload: ParsedImportPayload }
  | { ok: false; error: string };

// ---------------------------------------------------------------------------
// Duplicate detection
// ---------------------------------------------------------------------------

/** The identity used to detect duplicates (title + module + type + test). */
export function importKeyOf(item: {
  title: string;
  test_type: string;
  module: string;
  question_type: string;
}): string {
  return [
    item.title.trim().toLowerCase(),
    item.test_type,
    item.module,
    item.question_type,
  ].join("|");
}

/** Builds the set of existing keys from the rows the caller can read. */
export function collectImportKeys(
  questions: {
    title: string;
    test_type: string;
    module: string;
    question_type: string;
  }[],
): Set<string> {
  return new Set(questions.map((row) => importKeyOf(row)));
}

// ---------------------------------------------------------------------------
// Item validation (structure only — the DB re-checks on insert)
// ---------------------------------------------------------------------------

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function normalizeOptionalString(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed === "") {
    return null;
  }
  return trimmed.slice(0, maxLength);
}

function firstError(errors: FieldErrors): string {
  const key = Object.keys(errors)[0];
  return key !== undefined ? errors[key] : "Invalid item.";
}

/**
 * Validates one raw imported item. Returns the normalized item on success
 * or the field errors that must be shown in the preview.
 */
export function normalizeImportItem(
  raw: Record<string, unknown>,
): { ok: true; item: ImportItem } | { ok: false; errors: FieldErrors } {
  const errors: FieldErrors = {};

  if (!isNonEmptyString(raw.title)) {
    errors.title = "Every item needs a title.";
  } else if (raw.title.trim().length > 200) {
    errors.title = "Keep titles under 200 characters.";
  }

  const testType = raw.test_type;
  const module = raw.module;
  const questionType = raw.question_type;

  if (testType !== "academic" && testType !== "general_training") {
    errors.test_type = "test_type must be academic or general_training.";
  }
  if (
    module !== "listening" &&
    module !== "reading" &&
    module !== "writing" &&
    module !== "speaking"
  ) {
    errors.module = "module must be listening, reading, writing or speaking.";
  }
  if (!isKnownQuestionType(questionType)) {
    errors.question_type = "question_type is not supported by this bank.";
  }
  if (errors.module === undefined && errors.question_type === undefined) {
    if (!QUESTION_TYPES[questionType as QuestionType].modules.includes(module as IeltsModule)) {
      errors.question_type =
        "This question_type is not legal for the given module.";
    }
  }

  if (
    raw.section_number !== undefined &&
    raw.section_number !== null &&
    (typeof raw.section_number !== "number" ||
      !Number.isInteger(raw.section_number) ||
      raw.section_number < 1 ||
      raw.section_number > 4)
  ) {
    errors.section_number = "section_number must be null or 1-4.";
  }

  const difficulty = DIFFICULTIES.includes(raw.difficulty as Difficulty)
    ? (raw.difficulty as Difficulty)
    : "medium";

  if (
    raw.estimated_duration_seconds !== undefined &&
    raw.estimated_duration_seconds !== null &&
    (typeof raw.estimated_duration_seconds !== "number" ||
      !Number.isInteger(raw.estimated_duration_seconds) ||
      raw.estimated_duration_seconds < 1 ||
      raw.estimated_duration_seconds > 7200)
  ) {
    errors.estimated_duration_seconds =
      "estimated_duration_seconds must be null or 1-7200.";
  }

  // Content must pass the same validation as the editor.
  if (isKnownQuestionType(questionType)) {
    const contentErrors = validateQuestionContent(questionType, raw.content);
    for (const [key, value] of Object.entries(contentErrors)) {
      errors[key.replace("content.", "content.")] = value;
    }
  }

  // Answer key: optional for drafts, but if present it must be valid.
  // Writing/speaking NEVER keep a key (the database trigger would refuse it).
  let answer: AnswerKeyInput = null;
  const typeIsKnown = isKnownQuestionType(questionType);
  const typeNeedsKey = typeIsKnown && needsAnswerKey(questionType);
  if (raw.answer !== undefined && raw.answer !== null) {
    if (!typeIsKnown) {
      errors.answer = "The answer key could not be checked (unknown type).";
    } else {
      const answerErrors = validateAnswerKey(
        questionType,
        raw.content,
        raw.answer as AnswerKeyInput,
      );
      if (Object.keys(answerErrors).length > 0) {
        errors.answer = firstError(answerErrors);
      } else if (!typeNeedsKey) {
        answer = null;
      } else {
        answer = raw.answer as AnswerKeyInput;
      }
    }
  }

  // Optional inline passage.
  let passage: ImportItem["passage"] = null;
  if (raw.passage !== undefined && raw.passage !== null) {
    const p = raw.passage as Record<string, unknown>;
    if (!isNonEmptyString(p.title)) {
      errors.passage = "An inline passage needs a title.";
    } else {
      const passageModule =
        p.module === "listening" || p.module === "reading"
          ? p.module
          : module === "listening" || module === "reading"
            ? (module as "listening" | "reading")
            : null;
      if (passageModule === null) {
        errors.passage =
          "Inline passages need module listening or reading (they inherit the question's module when valid).";
      } else {
        const passageContentErrors = validatePassageContent(p.content);
        if (Object.keys(passageContentErrors).length > 0) {
          errors.passage = firstError(passageContentErrors);
        } else {
          passage = {
            title: p.title.trim().slice(0, 200),
            description: normalizeOptionalString(p.description, 1000),
            module: passageModule,
            test_type:
              p.test_type === "academic" || p.test_type === "general_training"
                ? p.test_type
                : (testType as IeltsTestType),
            instructions: normalizeOptionalString(p.instructions, 4000),
            content: p.content as PassageContent,
          };
        }
      }
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    item: {
      title: (raw.title as string).trim().slice(0, 200),
      description: normalizeOptionalString(raw.description, 1000),
      test_type: testType as IeltsTestType,
      module: module as IeltsModule,
      question_type: questionType as QuestionType,
      section_number:
        typeof raw.section_number === "number" ? raw.section_number : null,
      instructions: normalizeOptionalString(raw.instructions, 4000),
      content: raw.content as QuestionContent,
      answer,
      explanation: normalizeOptionalString(raw.explanation, 4000),
      difficulty,
      estimated_duration_seconds:
        typeof raw.estimated_duration_seconds === "number"
          ? raw.estimated_duration_seconds
          : null,
      group_id: null,
      passage,
    },
  };
}

// ---------------------------------------------------------------------------
// Payload parsing + preview
// ---------------------------------------------------------------------------

export function parseImportPayload(rawText: string): ParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: "The file is not valid JSON. Check the file and try again.",
    };
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "The import file must contain a JSON object." };
  }

  const payload = parsed as RawImportPayload;
  if (payload.format !== IMPORT_FORMAT) {
    return {
      ok: false,
      error: `Unsupported import format. Expected "${IMPORT_FORMAT}" with an "items" list — the export backup file uses a different format and is not importable in this stage.`,
    };
  }
  if (payload.version !== IMPORT_FORMAT_VERSION) {
    return {
      ok: false,
      error: `Unsupported import format version. Expected version ${IMPORT_FORMAT_VERSION}.`,
    };
  }
  if (!Array.isArray(payload.items)) {
    return { ok: false, error: 'The import file needs an "items" array.' };
  }
  if (payload.items.length === 0) {
    return { ok: false, error: "The import file contains no items." };
  }
  if (payload.items.length > 500) {
    return {
      ok: false,
      error: "Import at most 500 items per file. Split larger files.",
    };
  }
  if (
    !payload.items.every(
      (item) => item !== null && typeof item === "object" && !Array.isArray(item),
    )
  ) {
    return { ok: false, error: "Every item must be a JSON object." };
  }

  return {
    ok: true,
    payload: {
      format: IMPORT_FORMAT,
      version: IMPORT_FORMAT_VERSION,
      items: payload.items as Record<string, unknown>[],
    },
  };
}

/**
 * Builds the preview: normalizes every item, flags duplicates against the
 * existing bank, and keeps valid items in order for the confirm step.
 */
export function previewImport(
  rawItems: Record<string, unknown>[],
  existingKeys: Set<string>,
): ImportPreviewRow[] {
  const rows: ImportPreviewRow[] = [];
  const seenKeys = new Set<string>();

  rawItems.forEach((raw, index) => {
    const title =
      typeof raw.title === "string" && raw.title.trim() !== ""
        ? raw.title.trim()
        : `Item ${index + 1}`;
    const result = normalizeImportItem(raw);

    if (!result.ok) {
      rows.push({
        index,
        title,
        module: typeof raw.module === "string" ? raw.module : "—",
        questionType: typeof raw.question_type === "string" ? raw.question_type : "—",
        status: "invalid",
        detail: firstError(result.errors),
        errors: result.errors,
        item: null,
      });
      return;
    }

    const key = importKeyOf(result.item);
    if (existingKeys.has(key) || seenKeys.has(key)) {
      rows.push({
        index,
        title: result.item.title,
        module: result.item.module,
        questionType: result.item.question_type,
        status: "duplicate",
        detail:
          "A record with the same title, test type, module and question type already exists.",
        errors: {},
        item: null,
      });
      seenKeys.add(key);
      return;
    }

    seenKeys.add(key);
    rows.push({
      index,
      title: result.item.title,
      module: result.item.module,
      questionType: result.item.question_type,
      status: "valid",
      detail: null,
      errors: {},
      item: result.item,
    });
  });

  return rows;
}

// ---------------------------------------------------------------------------
// Export serialization
// ---------------------------------------------------------------------------

export function serializeExport(payload: ExportPayload): string {
  return JSON.stringify(payload, null, 2);
}

export function exportFileName(now: Date = new Date()): string {
  const stamp = now.toISOString().replace(/[:.]/g, "-").slice(0, 19);
  return `ielts-lab-question-bank-${stamp}.json`;
}
