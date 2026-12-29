/**
 * Listening module domain types — Stage 5.
 *
 * These mirror the Stage 5 database migration
 * (supabase/migrations/20261230120000_stage5_listening_module.sql) column for
 * column. The question types reuse the Stage 4 question bank (see
 * questionBank.ts) — there is deliberately NO parallel question model here.
 *
 * SECURITY NOTES:
 *  - Answer keys are NEVER part of these types' exam-delivery payloads; they
 *    exist only in review data served by the SECURITY DEFINER RPC after
 *    submission (and in the owner/admin editor).
 *  - Attempt timing is server-authoritative: started_at/expires_at come from
 *    the database; the client timer is display-only.
 */

import type {
  ContentStatus,
  Difficulty,
  IeltsModule,
  IeltsTestType,
  QuestionContent,
  QuestionType,
} from "./questionBank";

export type ListeningMode = "practice" | "exam";

export type ListeningAttemptStatus =
  | "in_progress"
  | "submitted"
  | "expired"
  | "cancelled";

export type ListeningReviewPolicy = "after_submission" | "admin_only";

/** Whitelisted keys of listening_tests.config (see the migration validator). */
export interface ListeningTestConfig {
  review_policy?: ListeningReviewPolicy;
  practice_replays_allowed?: boolean;
  practice_replay_limit?: number;
  exam_replay_limit?: number;
  playback_speed_allowed?: boolean;
  case_sensitive?: boolean;
  punctuation_sensitive?: boolean;
  grace_seconds?: number;
}

/** Row of public.listening_tests. */
export interface ListeningTestRow {
  id: string;
  title: string;
  description: string | null;
  status: ContentStatus;
  test_type: IeltsTestType;
  default_duration_seconds: number;
  config: ListeningTestConfig;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Row of public.listening_audio_assets. */
export interface ListeningAudioAssetRow {
  id: string;
  bucket: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  byte_size: number;
  duration_seconds: number | null;
  title: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Row of public.listening_test_parts. */
export interface ListeningPartRow {
  id: string;
  test_id: string;
  part_number: number;
  title: string;
  instructions: string | null;
  audio_asset_id: string | null;
  created_at: string;
  updated_at: string;
}

/** A part with its resolved audio metadata (player needs it). */
export interface ListeningPartDetail extends ListeningPartRow {
  audio: ListeningAudioAssetRow | null;
}

/** Row of public.listening_part_questions. */
export interface ListeningPartQuestionRow {
  id: string;
  part_id: string;
  question_id: string;
  question_number: number;
  marks_override: number | null;
  created_at: string;
}

/** A question record as delivered to students (no answer key anywhere). */
export interface ListeningExamQuestion {
  id: string;
  title: string;
  part_id: string;
  part_number: number;
  question_id: string;
  /** Number of the FIRST gradeable unit (completions expand from here). */
  question_number: number;
  marks_override: number | null;
  question_type: QuestionType;
  instructions: string | null;
  content: QuestionContent;
  difficulty: Difficulty;
  /** Filled only for listening storage convenience (media_ref etc.). */
  module: IeltsModule;
}

export interface ListeningTestDetail {
  test: ListeningTestRow;
  parts: ListeningPartDetail[];
  /** Exam-ordered questions (part order, then question_number). */
  questions: ListeningExamQuestion[];
}

/** Row of public.listening_attempts. */
export interface ListeningAttemptRow {
  id: string;
  test_id: string;
  student_id: string;
  mode: ListeningMode;
  status: ListeningAttemptStatus;
  started_at: string;
  expires_at: string;
  duration_seconds: number;
  grace_seconds: number;
  config: ListeningTestConfig;
  current_part: number | null;
  current_question: number | null;
  submitted_at: string | null;
  scored_at: string | null;
  raw_score: number | null;
  total_marks: number | null;
  band_score: number | null;
  band_table_version: number | null;
  result_summary: AttemptSummary | null;
  created_at: string;
  updated_at: string;
}

export interface AttemptPartSummary {
  correct: number;
  total: number;
}

export interface AttemptSummary {
  correct: number;
  incorrect: number;
  unanswered: number;
  by_part: AttemptPartSummary[];
}

export interface StartAttemptResult {
  id: string;
  test_id: string;
  mode: ListeningMode;
  status: ListeningAttemptStatus;
  started_at: string;
  expires_at: string;
  duration_seconds: number;
  grace_seconds: number;
  config: ListeningTestConfig;
  resumed: boolean;
}

export interface SubmitAttemptResult {
  status: "submitted" | "expired";
  duplicate?: boolean;
  raw_score?: number | null;
  total_marks?: number | null;
  band_score?: number | null;
  band_table_version?: number | null;
  summary?: AttemptSummary | null;
}

/** One gradeable unit of the post-submission review. */
export interface ReviewItem {
  number: number;
  question_id: string;
  question_type: QuestionType;
  prompt: string;
  student_response: string | null;
  correct_answer: string | null;
  is_correct: boolean | null;
  explanation: string | null;
}

export interface AttemptReview {
  status: ListeningAttemptStatus;
  review_available: boolean;
  raw_score: number | null;
  total_marks: number | null;
  band_score: number | null;
  band_table_version: number | null;
  result_summary: AttemptSummary | null;
  items: ReviewItem[];
}

export interface ValidationIssue {
  severity: "error" | "warning";
  code: string;
  message: string;
}

export interface TestValidationResult {
  ok: boolean;
  issues: ValidationIssue[];
}

/** Student response payloads (one row per question record). */
export interface McqResponse {
  selected_index?: number;
  selected_indices?: number[];
}

export interface MatchingResponse {
  mapping: Record<string, string>;
}

export interface CompletionResponse {
  blanks: Record<string, string>;
}

export type ListeningResponse =
  | McqResponse
  | MatchingResponse
  | CompletionResponse;

/** Attempt list entry (history views). */
export interface ListeningAttemptListEntry extends ListeningAttemptRow {
  test_title?: string;
}
