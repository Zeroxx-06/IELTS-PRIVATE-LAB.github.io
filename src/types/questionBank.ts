/**
 * Question bank domain types — Stage 4.
 *
 * These types mirror the Stage 4 database migration
 * (supabase/migrations/20261229120000_stage4_question_bank.sql) column for
 * column. The database CHECK constraints are the authoritative structure
 * rules; src/lib/question-bank/validation.ts mirrors them so the editor can
 * give immediate feedback, and the database still rejects anything invalid.
 *
 * CORRECT ANSWERS are a separate database table (public.qb_answers) that
 * students can never read. They are typed here only for the owner/admin
 * editor, the version history and the owner-only export.
 */

export type IeltsTestType = "academic" | "general_training";

export type IeltsModule = "listening" | "reading" | "writing" | "speaking";

export type Difficulty = "easy" | "medium" | "hard";

export type ContentStatus = "draft" | "published" | "archived";

/** Every question type the bank supports, across all four modules. */
export type QuestionType =
  // Listening + Reading
  | "mcq"
  | "matching"
  | "plan_map_labelling"
  | "form_completion"
  | "note_completion"
  | "table_completion"
  | "flow_chart_completion"
  | "sentence_completion"
  | "short_answer"
  // Reading only
  | "tfng"
  | "ynng"
  | "matching_headings"
  | "matching_information"
  | "matching_features"
  | "matching_sentence_endings"
  | "summary_completion"
  // Writing
  | "writing_task_1"
  | "writing_task_2"
  // Speaking
  | "speaking_part_1"
  | "speaking_part_2"
  | "speaking_part_3";

/**
 * Editor family: which editor form renders the type-specific content.
 * Types in the same family share one editor component and one validator.
 */
export type EditorFamily =
  | "choice"
  | "statement"
  | "matching"
  | "completion"
  | "writing"
  | "speaking";

// ---------------------------------------------------------------------------
// Per-type content structures (stored in qb_questions.content)
// ---------------------------------------------------------------------------

export interface McqContent {
  prompt: string;
  /** Option texts in display order; the answer key stores the index. */
  options: string[];
  /** Optional future media reference (audio snippet for listening). */
  media_ref?: string;
  /**
   * Stage 5 (additive): when true the question has MULTIPLE correct answers
   * and students tick checkboxes; the key then stores {selected_indices}.
   * The Stage 5 migration extends qb_answer_shape_ok accordingly.
   */
  multiple?: boolean;
}

export interface StatementContent {
  statement: string;
}

export interface MatchingItem {
  id: string;
  text: string;
  /** Optional short label, e.g. "Paragraph A". */
  label?: string;
}

export interface MatchingOption {
  id: string;
  text: string;
}

export interface MatchingContent {
  items: MatchingItem[];
  options: MatchingOption[];
  instructions?: string;
}

export interface CompletionItem {
  id: string;
  prompt: string;
  /** Optional short label shown before the prompt (e.g. a table cell name). */
  label?: string;
  /** Maximum words allowed in the answer (1-3), mirroring IELTS rules. */
  word_limit?: number;
}

export interface CompletionContent {
  items: CompletionItem[];
  instructions?: string;
  /** Optional future audio reference (listening completions). */
  audio_ref?: string;
  /** Rendering hint for the future examination UI. */
  layout_hint?: "form" | "notes" | "table" | "flow_chart";
}

export type WritingChartType =
  | "line_graph"
  | "bar_chart"
  | "pie_chart"
  | "table"
  | "process"
  | "map"
  | "diagram";

export type LetterRegister = "formal" | "semi_formal" | "informal";

export interface WritingTask1Content {
  prompt: string;
  min_words?: number;
  suggested_minutes?: number;
  /** Academic Task 1: what the visual shows. */
  chart_type?: WritingChartType;
  /** General Training Task 1: letter tone. */
  letter_register?: LetterRegister;
  visual_description?: string;
  /** Future image reference; storage uploads arrive in a later stage. */
  visual_ref?: string;
}

export interface WritingTask2Content {
  prompt: string;
  min_words?: number;
  suggested_minutes?: number;
}

export interface SpeakingPart1Content {
  topic: string;
  questions: string[];
  examiner_instructions?: string;
}

export interface SpeakingPart2Content {
  topic: string;
  cue_card: {
    title: string;
    points: string[];
  };
  preparation_seconds?: number;
  speaking_seconds?: number;
  follow_ups?: string[];
}

export interface SpeakingPart3Content {
  topic: string;
  questions: string[];
  examiner_instructions?: string;
}

export type QuestionContent =
  | McqContent
  | StatementContent
  | MatchingContent
  | CompletionContent
  | WritingTask1Content
  | WritingTask2Content
  | SpeakingPart1Content
  | SpeakingPart2Content
  | SpeakingPart3Content;

// ---------------------------------------------------------------------------
// Answer keys (stored ONLY in public.qb_answers — never in questions)
// ---------------------------------------------------------------------------

export type McqAnswer =
  | { selected_index: number }
  /** Stage 5 (additive): multiple-correct questions key all indices. */
  | { selected_indices: number[] };

export type TfngAnswer = { value: "TRUE" | "FALSE" | "NOT_GIVEN" };

export type YnngAnswer = { value: "YES" | "NO" | "NOT_GIVEN" };

export type MatchingAnswer = { mapping: Record<string, string> };

export type CompletionAnswer = {
  blanks: Record<string, { accepted: string[] }>;
};

export type AnswerKey =
  | McqAnswer
  | TfngAnswer
  | YnngAnswer
  | MatchingAnswer
  | CompletionAnswer;

/** What the editor submits: null for writing/speaking (no key exists). */
export type AnswerKeyInput = AnswerKey | null;

// ---------------------------------------------------------------------------
// Database rows
// ---------------------------------------------------------------------------

export interface QuestionRow {
  id: string;
  title: string;
  description: string | null;
  test_type: IeltsTestType;
  module: IeltsModule;
  section_number: number | null;
  question_type: QuestionType;
  instructions: string | null;
  content: QuestionContent;
  passage_id: string | null;
  group_id: string | null;
  difficulty: Difficulty;
  estimated_duration_seconds: number | null;
  status: ContentStatus;
  version: number;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Row of public.qb_answers — owner/admin only. */
export interface AnswerRow {
  id: string;
  question_id: string;
  answer: AnswerKey;
  explanation: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Paragraph {
  label?: string;
  text: string;
}

export interface PassageContent {
  text?: string;
  paragraphs?: Paragraph[];
  audio_ref?: string;
}

/** Row of public.qb_passages. */
export interface PassageRow {
  id: string;
  title: string;
  description: string | null;
  module: "listening" | "reading";
  test_type: IeltsTestType;
  instructions: string | null;
  content: PassageContent;
  status: ContentStatus;
  version: number;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Row of public.qb_question_groups. */
export interface QuestionGroupRow {
  id: string;
  title: string;
  instructions: string | null;
  module: "listening" | "reading";
  test_type: IeltsTestType;
  passage_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Row of public.qb_question_versions — immutable publish snapshots. */
export interface QuestionVersionRow {
  id: string;
  question_id: string;
  version: number;
  title: string;
  instructions: string | null;
  content: QuestionContent;
  question_type: QuestionType;
  module: IeltsModule;
  test_type: IeltsTestType;
  passage_id: string | null;
  group_id: string | null;
  difficulty: Difficulty;
  estimated_duration_seconds: number | null;
  answer: AnswerKey | null;
  explanation: string | null;
  published_by: string | null;
  published_at: string;
}

/** Row of public.qb_passage_versions. */
export interface PassageVersionRow {
  id: string;
  passage_id: string;
  version: number;
  title: string;
  instructions: string | null;
  content: PassageContent;
  module: "listening" | "reading";
  test_type: IeltsTestType;
  published_by: string | null;
  published_at: string;
}

/** Result of the qb_bank_stats() RPC — real counts, never invented. */
export interface BankStats {
  total: number;
  draft: number;
  published: number;
  archived: number;
  passages_total: number;
  passages_published: number;
  groups_total: number;
  by_module: Partial<
    Record<IeltsModule, { total: number; draft: number; published: number; archived: number }>
  >;
}

// ---------------------------------------------------------------------------
// Editor inputs
// ---------------------------------------------------------------------------

/** The question the editor submits (created as a DRAFT by the database). */
export interface QuestionDraftInput {
  title: string;
  description: string | null;
  test_type: IeltsTestType;
  module: IeltsModule;
  section_number: number | null;
  question_type: QuestionType;
  instructions: string | null;
  content: QuestionContent;
  passage_id: string | null;
  group_id: string | null;
  difficulty: Difficulty;
  estimated_duration_seconds: number | null;
  answer: AnswerKeyInput;
  explanation: string | null;
}

export interface PassageDraftInput {
  title: string;
  description: string | null;
  module: "listening" | "reading";
  test_type: IeltsTestType;
  instructions: string | null;
  content: PassageContent;
}

/** Field-keyed validation errors (empty object = valid). */
export type FieldErrors = Record<string, string>;
