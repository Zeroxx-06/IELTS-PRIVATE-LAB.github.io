/**
 * Question bank validation — Stage 4.
 *
 * Mirrors the database CHECK constraints and triggers in
 * supabase/migrations/20261229120000_stage4_question_bank.sql and adds the
 * deeper cross-field rules the database cannot express (for example: every
 * matching item must have exactly one mapped option that exists).
 *
 * The database stays the authoritative enforcement — this module only gives
 * the editor and the importer immediate, field-keyed feedback. Invalid
 * structures can never be saved because BOTH layers reject them.
 */

import type {
  AnswerKeyInput,
  FieldErrors,
  IeltsModule,
  IeltsTestType,
  PassageDraftInput,
  PassageContent,
  QuestionContent,
  QuestionDraftInput,
  QuestionType,
} from "../../types/questionBank";
import {
  DIFFICULTIES,
  LETTER_REGISTERS,
  QUESTION_TYPES,
  TEST_TYPES,
  WRITING_CHART_TYPES,
} from "./constants";

const TITLE_MAX = 200;
const DESCRIPTION_MAX = 1000;
const TEXT_MAX = 4000;
const DURATION_MAX_SECONDS = 7200;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isIntIn(value: unknown, min: number, max: number): boolean {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}

function isStringArray(
  value: unknown,
  min: number,
  max: number,
): value is string[] {
  return (
    Array.isArray(value) &&
    value.length >= min &&
    value.length <= max &&
    value.every((entry) => isNonEmptyString(entry))
  );
}

function isValidId(id: unknown): id is string {
  return typeof id === "string" && id.trim().length > 0 && id.length <= 100;
}

function uniqueIds(entries: readonly { id: unknown }[]): boolean {
  const seen = new Set<string>();
  for (const entry of entries) {
    if (typeof entry.id !== "string") {
      return false;
    }
    if (seen.has(entry.id)) {
      return false;
    }
    seen.add(entry.id);
  }
  return true;
}

// ---------------------------------------------------------------------------
// Content validation, per editor family
// ---------------------------------------------------------------------------

/**
 * Validates the type-specific content object. Returns errors keyed with
 * `content.<field>` (or `content` for whole-object problems).
 */
export function validateQuestionContent(
  questionType: QuestionType,
  content: unknown,
): FieldErrors {
  const errors: FieldErrors = {};
  const family = QUESTION_TYPES[questionType]?.family;

  if (family === undefined) {
    errors.question_type = "Choose a supported question type.";
    return errors;
  }
  if (
    content === null ||
    typeof content !== "object" ||
    Array.isArray(content)
  ) {
    errors.content = "The question structure is missing or invalid.";
    return errors;
  }

  const c = content as Record<string, unknown>;

  switch (family) {
    case "choice": {
      if (!isNonEmptyString(c.prompt)) {
        errors["content.prompt"] = "Enter the question prompt.";
      } else if (c.prompt.length > TEXT_MAX) {
        errors["content.prompt"] = `Keep the prompt under ${TEXT_MAX} characters.`;
      }
      if (!isStringArray(c.options, 2, 8)) {
        errors["content.options"] =
          "Provide between 2 and 8 non-empty answer options.";
      }
      break;
    }
    case "statement": {
      if (!isNonEmptyString(c.statement)) {
        errors["content.statement"] = "Enter the statement to evaluate.";
      } else if (c.statement.length > TEXT_MAX) {
        errors["content.statement"] =
          `Keep the statement under ${TEXT_MAX} characters.`;
      }
      break;
    }
    case "matching": {
      const items = c.items as { id: unknown; text: unknown }[] | undefined;
      const options = c.options as { id: unknown; text: unknown }[] | undefined;
      if (
        !Array.isArray(items) ||
        items.length < 2 ||
        items.length > 20 ||
        !items.every((item) => isValidId(item?.id) && isNonEmptyString(item?.text))
      ) {
        errors["content.items"] =
          "Provide 2-20 matching items, each with a text and an identifier.";
      } else if (!uniqueIds(items)) {
        errors["content.items"] = "Matching item identifiers must be unique.";
      }
      if (
        !Array.isArray(options) ||
        options.length < 2 ||
        options.length > 20 ||
        !options.every(
          (option) => isValidId(option?.id) && isNonEmptyString(option?.text),
        )
      ) {
        errors["content.options"] =
          "Provide 2-20 options, each with a text and an identifier.";
      } else if (!uniqueIds(options)) {
        errors["content.options"] = "Option identifiers must be unique.";
      }
      if (c.instructions !== undefined && !isNonEmptyString(c.instructions)) {
        errors["content.instructions"] =
          "Leave the extra instruction empty or write real text.";
      }
      break;
    }
    case "completion": {
      const items = c.items as
        | { id: unknown; prompt: unknown; word_limit?: unknown }[]
        | undefined;
      if (
        !Array.isArray(items) ||
        items.length < 1 ||
        items.length > 30 ||
        !items.every(
          (item) =>
            isValidId(item?.id) &&
            isNonEmptyString(item?.prompt) &&
            (item?.word_limit === undefined ||
              (isIntIn(item.word_limit, 1, 3))),
        )
      ) {
        errors["content.items"] =
          "Provide 1-30 gaps, each with a prompt (word limits are 1-3 words).";
      } else if (!uniqueIds(items)) {
        errors["content.items"] = "Gap identifiers must be unique.";
      }
      break;
    }
    case "writing": {
      if (!isNonEmptyString(c.prompt)) {
        errors["content.prompt"] = "Enter the task prompt.";
      } else if (c.prompt.length > TEXT_MAX) {
        errors["content.prompt"] = `Keep the prompt under ${TEXT_MAX} characters.`;
      }
      if (
        c.min_words !== undefined &&
        !isIntIn(c.min_words, 1, 500)
      ) {
        errors["content.min_words"] =
          "The minimum word count must be a whole number between 1 and 500.";
      }
      if (
        c.suggested_minutes !== undefined &&
        !isIntIn(c.suggested_minutes, 1, 120)
      ) {
        errors["content.suggested_minutes"] =
          "The suggested time must be a whole number between 1 and 120 minutes.";
      }
      if (questionType === "writing_task_1") {
        if (
          c.chart_type !== undefined &&
          !WRITING_CHART_TYPES.includes(c.chart_type as never)
        ) {
          errors["content.chart_type"] = "Choose a visual type from the list.";
        }
        if (
          c.letter_register !== undefined &&
          !LETTER_REGISTERS.includes(c.letter_register as never)
        ) {
          errors["content.letter_register"] =
            "Choose a letter tone from the list.";
        }
        if (c.visual_description !== undefined) {
          if (
            !isNonEmptyString(c.visual_description) ||
            c.visual_description.length > 2000
          ) {
            errors["content.visual_description"] =
              "Describe the visual in up to 2000 characters, or leave it empty.";
          }
        }
      }
      break;
    }
    case "speaking": {
      if (!isNonEmptyString(c.topic)) {
        errors["content.topic"] = "Enter the speaking topic.";
      }
      if (questionType === "speaking_part_2") {
        const cueCard = c.cue_card as
          | { title?: unknown; points?: unknown }
          | undefined;
        if (
          cueCard === null ||
          typeof cueCard !== "object" ||
          !isNonEmptyString(cueCard?.title)
        ) {
          errors["content.cue_card"] = "Enter the cue card title.";
        } else if (!isStringArray(cueCard.points, 1, 10)) {
          errors["content.cue_card"] =
            "Provide 1-10 cue card points as non-empty lines.";
        }
        if (
          c.preparation_seconds !== undefined &&
          !isIntIn(c.preparation_seconds, 0, 180)
        ) {
          errors["content.preparation_seconds"] =
            "Preparation time must be between 0 and 180 seconds.";
        }
        if (
          c.speaking_seconds !== undefined &&
          !isIntIn(c.speaking_seconds, 30, 300)
        ) {
          errors["content.speaking_seconds"] =
            "Speaking time must be between 30 and 300 seconds.";
        }
        if (
          c.follow_ups !== undefined &&
          c.follow_ups !== null &&
          !isStringArray(c.follow_ups, 0, 10)
        ) {
          errors["content.follow_ups"] =
            "Provide up to 10 follow-up questions as non-empty lines.";
        }
      } else {
        if (!isStringArray(c.questions, 1, 20)) {
          errors["content.questions"] =
            "Provide 1-20 questions as non-empty lines.";
        }
      }
      break;
    }
  }

  return errors;
}

// ---------------------------------------------------------------------------
// Answer-key validation (structure + cross-checks against the content)
// ---------------------------------------------------------------------------

/**
 * Validates the answer key for a question: the database enforces the shape
 * (qb_validate_answer trigger); this adds the checks that need the content
 * object, such as "the selected option index must exist".
 *
 * By default a missing key is an error (the publication gate). Pass
 * `{ required: false }` while editing a DRAFT — a draft may be saved without
 * its key, but the database still refuses to publish it.
 */
export function validateAnswerKey(
  questionType: QuestionType,
  content: unknown,
  answer: AnswerKeyInput,
  options: { required?: boolean } = {},
): FieldErrors {
  const errors: FieldErrors = {};
  const meta = QUESTION_TYPES[questionType];
  if (!meta) {
    errors.answer = "Choose a supported question type first.";
    return errors;
  }

  if (!meta.needsAnswerKey) {
    // Writing/speaking never carry a key; the database trigger rejects one.
    return errors;
  }

  if (answer === null || answer === undefined) {
    if (options.required !== false) {
      errors.answer =
        "This question type requires an answer key before publishing.";
    }
    return errors;
  }

  const c = (content ?? {}) as Record<string, unknown>;

  if ("selected_index" in answer) {
    const options = c.options as string[] | undefined;
    const index = answer.selected_index;
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      (options !== undefined && index >= options.length)
    ) {
      errors.answer = "Choose which option is correct.";
    }
    return errors;
  }

  if ("value" in answer) {
    if (questionType === "tfng" && !["TRUE", "FALSE", "NOT_GIVEN"].includes(answer.value)) {
      errors.answer = "Choose TRUE, FALSE or NOT GIVEN.";
    }
    if (questionType === "ynng" && !["YES", "NO", "NOT_GIVEN"].includes(answer.value)) {
      errors.answer = "Choose YES, NO or NOT GIVEN.";
    }
    return errors;
  }

  if ("mapping" in answer) {
    const items = (c.items as { id: string }[] | undefined) ?? [];
    const options = (c.options as { id: string }[] | undefined) ?? [];
    const optionIds = new Set(options.map((option) => option.id));
    const mappedKeys = Object.keys(answer.mapping);
    const usedOptions = new Set<string>();

    if (items.length === 0) {
      errors.answer = "Add the matching items before setting the key.";
      return errors;
    }
    for (const item of items) {
      const mapped = answer.mapping[item.id];
      if (mapped === undefined || mapped === "") {
        errors.answer = "Every item needs a correct match.";
        return errors;
      }
      if (!optionIds.has(mapped)) {
        errors.answer = "A mapping points to an option that no longer exists.";
        return errors;
      }
      usedOptions.add(mapped);
    }
    if (usedOptions.size !== mappedKeys.length) {
      errors.answer = "Each option may be the correct match for one item only.";
    }
    return errors;
  }

  if ("blanks" in answer) {
    const items = (c.items as { id: string; word_limit?: number }[] | undefined) ?? [];
    const itemById = new Map(items.map((item) => [item.id, item]));

    if (items.length === 0) {
      errors.answer = "Add the gaps before setting the key.";
      return errors;
    }
    for (const item of items) {
      const blank = answer.blanks[item.id];
      if (!blank || !Array.isArray(blank.accepted) || blank.accepted.length === 0) {
        errors.answer = "Every gap needs at least one accepted answer.";
        return errors;
      }
      for (const accepted of blank.accepted) {
        if (typeof accepted !== "string" || accepted.trim().length === 0) {
          errors.answer = "Accepted answers cannot be empty.";
          return errors;
        }
        const wordLimit = item?.word_limit;
        if (
          typeof wordLimit === "number" &&
          accepted.trim().split(/\s+/).length > wordLimit
        ) {
          errors.answer = `An accepted answer for gap ${item.id} exceeds its ${wordLimit}-word limit.`;
          return errors;
        }
      }
    }
    // Blank keys must not reference removed items.
    for (const key of Object.keys(answer.blanks)) {
      if (!itemById.has(key)) {
        errors.answer = "An answer key entry points to a gap that no longer exists.";
        return errors;
      }
    }
    return errors;
  }

  errors.answer = "The answer key structure does not match this question type.";
  return errors;
}

// ---------------------------------------------------------------------------
// Whole-draft validation
// ---------------------------------------------------------------------------

function isValidEnum<T extends string>(value: unknown, values: readonly T[]): value is T {
  return typeof value === "string" && (values as readonly string[]).includes(value);
}

/**
 * Validates the complete question draft (metadata + content + answer key).
 * Returns a field-keyed error map; an empty map means the draft is safe to
 * submit (the database re-checks everything independently).
 *
 * With `{ requireAnswerKey: true }` (default) a missing key is an error —
 * used before publishing. Draft saves pass `{ requireAnswerKey: false }`.
 */
export function validateQuestionDraft(
  draft: QuestionDraftInput,
  options: { requireAnswerKey?: boolean } = {},
): FieldErrors {
  const errors: FieldErrors = {};

  if (!isNonEmptyString(draft.title)) {
    errors.title = "Enter a title for this content.";
  } else if (draft.title.trim().length > TITLE_MAX) {
    errors.title = `Keep the title under ${TITLE_MAX} characters.`;
  }

  if (
    draft.description !== null &&
    draft.description !== undefined &&
    draft.description.trim().length > DESCRIPTION_MAX
  ) {
    errors.description = `Keep the description under ${DESCRIPTION_MAX} characters.`;
  }

  if (!isValidEnum(draft.test_type, TEST_TYPES)) {
    errors.test_type = "Choose Academic or General Training.";
  }
  if (!["listening", "reading", "writing", "speaking"].includes(draft.module)) {
    errors.module = "Choose a module.";
  }
  if (!isValidEnum(draft.question_type, Object.keys(QUESTION_TYPES) as QuestionType[])) {
    errors.question_type = "Choose a supported question type.";
  } else if (
    isValidEnum(draft.module, ["listening", "reading", "writing", "speaking"] as const) &&
    !QUESTION_TYPES[draft.question_type].modules.includes(draft.module)
  ) {
    errors.question_type =
      "This question type is not available for the selected module.";
  }

  if (
    draft.section_number !== null &&
    draft.section_number !== undefined &&
    !isIntIn(draft.section_number, 1, 4)
  ) {
    errors.section_number = "The section number must be between 1 and 4.";
  }

  if (!isValidEnum(draft.difficulty, DIFFICULTIES)) {
    errors.difficulty = "Choose a difficulty.";
  }

  if (
    draft.estimated_duration_seconds !== null &&
    draft.estimated_duration_seconds !== undefined &&
    !isIntIn(draft.estimated_duration_seconds, 1, DURATION_MAX_SECONDS)
  ) {
    errors.estimated_duration_seconds =
      "The estimated duration must be between 1 and 7200 seconds.";
  }

  if (
    draft.instructions !== null &&
    draft.instructions !== undefined &&
    draft.instructions.trim().length > TEXT_MAX
  ) {
    errors.instructions = `Keep the instructions under ${TEXT_MAX} characters.`;
  }

  Object.assign(errors, validateQuestionContent(draft.question_type, draft.content));
  Object.assign(
    errors,
    validateAnswerKey(draft.question_type, draft.content, draft.answer, {
      required: options.requireAnswerKey !== false,
    }),
  );

  if (draft.answer !== null && draft.answer !== undefined) {
    if (
      draft.explanation !== null &&
      draft.explanation !== undefined &&
      draft.explanation.trim().length > TEXT_MAX
    ) {
      errors.explanation = `Keep the explanation under ${TEXT_MAX} characters.`;
    }
  }

  return errors;
}

// ---------------------------------------------------------------------------
// Passage validation
// ---------------------------------------------------------------------------

export function validatePassageContent(content: unknown): FieldErrors {
  const errors: FieldErrors = {};
  const c = (content ?? {}) as PassageContent;

  const hasText = typeof c.text === "string" && c.text.trim().length > 0;
  const paragraphs = c.paragraphs;

  if (!hasText && !(Array.isArray(paragraphs) && paragraphs.length > 0)) {
    errors.content =
      "Add the passage text or at least one labelled paragraph.";
    return errors;
  }

  if (hasText && c.text && c.text.length > 20000) {
    errors["content.text"] = "Keep the passage text under 20000 characters.";
  }

  if (paragraphs !== undefined && paragraphs !== null) {
    if (!Array.isArray(paragraphs) || paragraphs.length > 40) {
      errors["content.paragraphs"] = "A passage can have up to 40 paragraphs.";
    } else {
      paragraphs.forEach((paragraph, index) => {
        if (!isNonEmptyString(paragraph?.text)) {
          errors[`content.paragraphs.${index}`] =
            "Every paragraph needs text.";
        } else if (paragraph.text.length > 20000) {
          errors[`content.paragraphs.${index}`] =
            "Keep each paragraph under 20000 characters.";
        }
        if (
          paragraph?.label !== undefined &&
          paragraph.label !== null &&
          (typeof paragraph.label !== "string" || paragraph.label.length > 10)
        ) {
          errors[`content.paragraphs.${index}`] =
            "Paragraph labels are at most 10 characters (A, B, C…).";
        }
      });
    }
  }

  if (c.audio_ref !== undefined && c.audio_ref !== null) {
    if (typeof c.audio_ref !== "string" || c.audio_ref.length > 512) {
      errors["content.audio_ref"] =
        "The audio reference must be a short identifier (storage uploads arrive in a later stage).";
    }
  }

  return errors;
}

export function validatePassageDraft(draft: PassageDraftInput): FieldErrors {
  const errors: FieldErrors = {};

  if (!isNonEmptyString(draft.title)) {
    errors.title = "Enter a title for this passage.";
  } else if (draft.title.trim().length > TITLE_MAX) {
    errors.title = `Keep the title under ${TITLE_MAX} characters.`;
  }

  if (
    draft.description !== null &&
    draft.description !== undefined &&
    draft.description.trim().length > DESCRIPTION_MAX
  ) {
    errors.description = `Keep the description under ${DESCRIPTION_MAX} characters.`;
  }

  if (!isValidEnum(draft.test_type, TEST_TYPES)) {
    errors.test_type = "Choose Academic or General Training.";
  }
  if (!["listening", "reading"].includes(draft.module)) {
    errors.module = "Passages belong to the Listening or Reading module.";
  }

  if (
    draft.instructions !== null &&
    draft.instructions !== undefined &&
    draft.instructions.trim().length > TEXT_MAX
  ) {
    errors.instructions = `Keep the instructions under ${TEXT_MAX} characters.`;
  }

  Object.assign(errors, validatePassageContent(draft.content));
  return errors;
}

/** Convenience: true when the error map is empty. */
export function isValid(errors: FieldErrors): boolean {
  return Object.keys(errors).length === 0;
}

/** Module/test-type guard used by the importer. */
export function isKnownModule(module: unknown): module is IeltsModule {
  return module === "listening" || module === "reading" || module === "writing" || module === "speaking";
}

export function isKnownTestType(testType: unknown): testType is IeltsTestType {
  return testType === "academic" || testType === "general_training";
}

/** Guard used by the importer to reject unknown question types. */
export function isKnownQuestionType(value: unknown): value is QuestionType {
  return typeof value === "string" && value in QUESTION_TYPES;
}

/** Content shape guard used by the importer (needs a known type). */
export function isKnownContent(content: unknown): content is QuestionContent {
  return content !== null && typeof content === "object" && !Array.isArray(content);
}
