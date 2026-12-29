/**
 * Question bank constants — Stage 4.
 *
 * The single registry that drives the editor, the filters, the list badges
 * and the validation. Every question type the database accepts appears here
 * exactly once, with its module scope, editor family and answer-key rule.
 */

import type {
  ContentStatus,
  Difficulty,
  EditorFamily,
  IeltsModule,
  IeltsTestType,
  QuestionType,
} from "../../types/questionBank";

export interface QuestionTypeMeta {
  label: string;
  description: string;
  /** Modules this type is legal for (mirrors qb_module_type_ok). */
  modules: IeltsModule[];
  /** Which editor form renders and validates this type. */
  family: EditorFamily;
  /** Whether an answer key row is required (writing/speaking: false). */
  needsAnswerKey: boolean;
}

export const QUESTION_TYPES: Record<QuestionType, QuestionTypeMeta> = {
  mcq: {
    label: "Multiple choice",
    description: "One statement or question with selectable options.",
    modules: ["listening", "reading"],
    family: "choice",
    needsAnswerKey: true,
  },
  matching: {
    label: "Matching",
    description: "Match items to a list of options.",
    modules: ["listening"],
    family: "matching",
    needsAnswerKey: true,
  },
  plan_map_labelling: {
    label: "Plan / map / diagram labelling",
    description: "Label parts of a plan, map or diagram.",
    modules: ["listening", "reading"],
    family: "completion",
    needsAnswerKey: true,
  },
  form_completion: {
    label: "Form completion",
    description: "Complete gaps in a form with the heard or read words.",
    modules: ["listening", "reading"],
    family: "completion",
    needsAnswerKey: true,
  },
  note_completion: {
    label: "Note completion",
    description: "Complete gaps in a set of notes.",
    modules: ["listening", "reading"],
    family: "completion",
    needsAnswerKey: true,
  },
  table_completion: {
    label: "Table completion",
    description: "Complete gaps in a table.",
    modules: ["listening", "reading"],
    family: "completion",
    needsAnswerKey: true,
  },
  flow_chart_completion: {
    label: "Flow-chart completion",
    description: "Complete gaps in a flow-chart.",
    modules: ["listening", "reading"],
    family: "completion",
    needsAnswerKey: true,
  },
  sentence_completion: {
    label: "Sentence completion",
    description: "Complete sentences with a word or short phrase.",
    modules: ["listening", "reading"],
    family: "completion",
    needsAnswerKey: true,
  },
  short_answer: {
    label: "Short-answer questions",
    description: "Answer questions in a word or number.",
    modules: ["listening", "reading"],
    family: "completion",
    needsAnswerKey: true,
  },
  tfng: {
    label: "True / False / Not Given",
    description: "Decide whether a statement agrees with the passage.",
    modules: ["reading"],
    family: "statement",
    needsAnswerKey: true,
  },
  ynng: {
    label: "Yes / No / Not Given",
    description: "Decide whether a statement agrees with the writer's claims.",
    modules: ["reading"],
    family: "statement",
    needsAnswerKey: true,
  },
  matching_headings: {
    label: "Matching headings",
    description: "Match the correct heading to each paragraph or section.",
    modules: ["reading"],
    family: "matching",
    needsAnswerKey: true,
  },
  matching_information: {
    label: "Matching information",
    description: "Match information to the paragraph it appears in.",
    modules: ["reading"],
    family: "matching",
    needsAnswerKey: true,
  },
  matching_features: {
    label: "Matching features",
    description: "Match statements to the people, places or things they describe.",
    modules: ["reading"],
    family: "matching",
    needsAnswerKey: true,
  },
  matching_sentence_endings: {
    label: "Matching sentence endings",
    description: "Complete sentences by matching them to the correct endings.",
    modules: ["reading"],
    family: "matching",
    needsAnswerKey: true,
  },
  summary_completion: {
    label: "Summary completion",
    description: "Complete a summary of part of the passage.",
    modules: ["reading"],
    family: "completion",
    needsAnswerKey: true,
  },
  writing_task_1: {
    label: "Writing Task 1",
    description:
      "Academic: report on a visual. General Training: a formal, semi-formal or informal letter.",
    modules: ["writing"],
    family: "writing",
    needsAnswerKey: false,
  },
  writing_task_2: {
    label: "Writing Task 2",
    description: "An essay responding to a point of view, argument or problem.",
    modules: ["writing"],
    family: "writing",
    needsAnswerKey: false,
  },
  speaking_part_1: {
    label: "Speaking Part 1",
    description: "Introduction and interview questions on a familiar topic.",
    modules: ["speaking"],
    family: "speaking",
    needsAnswerKey: false,
  },
  speaking_part_2: {
    label: "Speaking Part 2",
    description: "A cue card with a long-turn task and follow-up questions.",
    modules: ["speaking"],
    family: "speaking",
    needsAnswerKey: false,
  },
  speaking_part_3: {
    label: "Speaking Part 3",
    description: "Two-way discussion questions linked to the Part 2 topic.",
    modules: ["speaking"],
    family: "speaking",
    needsAnswerKey: false,
  },
};

export const MODULES: IeltsModule[] = [
  "listening",
  "reading",
  "writing",
  "speaking",
];

/** Modules a passage can belong to (passages are Reading/Listening only). */
export const MODULES_PASSAGE = ["listening", "reading"] as const;

export const MODULE_LABELS: Record<IeltsModule, string> = {
  listening: "Listening",
  reading: "Reading",
  writing: "Writing",
  speaking: "Speaking",
};

export const TEST_TYPES: IeltsTestType[] = [
  "academic",
  "general_training",
];

export const TEST_TYPE_LABELS: Record<IeltsTestType, string> = {
  academic: "Academic",
  general_training: "General Training",
};

export const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard"];

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
};

export const STATUSES: ContentStatus[] = [
  "draft",
  "published",
  "archived",
];

export const STATUS_LABELS: Record<ContentStatus, string> = {
  draft: "Draft",
  published: "Published",
  archived: "Archived",
};

/** Badge variant per status, for consistent list rendering. */
export const STATUS_BADGE_VARIANT: Record<
  ContentStatus,
  "neutral" | "success" | "warning"
> = {
  draft: "warning",
  published: "success",
  archived: "neutral",
};

export const SECTION_NUMBERS = [1, 2, 3, 4];

export const WRITING_CHART_TYPES = [
  "line_graph",
  "bar_chart",
  "pie_chart",
  "table",
  "process",
  "map",
  "diagram",
] as const;

export const WRITING_CHART_TYPE_LABELS: Record<string, string> = {
  line_graph: "Line graph",
  bar_chart: "Bar chart",
  pie_chart: "Pie chart",
  table: "Table",
  process: "Process",
  map: "Map",
  diagram: "Diagram",
};

export const LETTER_REGISTERS = [
  "formal",
  "semi_formal",
  "informal",
] as const;

export const LETTER_REGISTER_LABELS: Record<string, string> = {
  formal: "Formal letter",
  semi_formal: "Semi-formal letter",
  informal: "Informal letter",
};

/** Roles allowed into the question bank management area (DB-verified too). */
export const CONTENT_MANAGER_ROLES = ["owner", "admin"] as const;

/** Page size for the question list — pagination stays database-side. */
export const QUESTION_PAGE_SIZE = 10;

/** Default timing suggestions per writing task. */
export const WRITING_DEFAULTS: Record<
  "writing_task_1" | "writing_task_2",
  { minWords: number; suggestedMinutes: number }
> = {
  writing_task_1: { minWords: 150, suggestedMinutes: 20 },
  writing_task_2: { minWords: 250, suggestedMinutes: 40 },
};

/** Default speaking timings (IELTS part 2: 1 minute prep, 1-2 minutes talk). */
export const SPEAKING_PART_2_DEFAULTS = {
  preparationSeconds: 60,
  speakingSeconds: 120,
};

/** Question types that accept an answer key row in qb_answers. */
export function needsAnswerKey(questionType: QuestionType): boolean {
  return QUESTION_TYPES[questionType]?.needsAnswerKey ?? false;
}

/** Which question types are legal for a module (mirrors the DB check). */
export function typesForModule(module: IeltsModule): QuestionType[] {
  return (Object.keys(QUESTION_TYPES) as QuestionType[]).filter(
    (type) => QUESTION_TYPES[type].modules.includes(module),
  );
}
