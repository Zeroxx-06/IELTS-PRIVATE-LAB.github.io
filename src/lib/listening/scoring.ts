/**
 * Client-side scoring engine — Stage 5.
 *
 * This is an EXACT mirror of the authoritative PostgreSQL scoring
 * (private.listening_normalize_text + listening_submit_attempt). It exists
 * for three purposes only:
 *   1. unit tests that pin the scoring behaviour,
 *   2. the admin builder's live "expected score" preview,
 *   3. nothing else — the SERVER decides every real mark. A client result is
 *      never persisted and never shown as official.
 *
 * Grading model (matches the migration):
 *  - Every question record contributes one or more gradeable UNITS
 *    (mcq: 1; matching / completion family: one per item).
 *  - Each unit is worth 1 mark, unless listening_part_questions.marks_override
 *    makes the whole record all-or-nothing for that many marks.
 *  - Text answers are normalized (trim + collapse whitespace; case and
 *    punctuation per the test config) before comparison.
 */

import type { QuestionType } from "../../types/questionBank";
import type {
  CompletionResponse,
  ListeningResponse,
  ListeningTestConfig,
  MatchingResponse,
  McqResponse,
} from "../../types/listening";

/** Listening question types that grade as blanks-per-item. */
export const COMPLETION_TYPES: QuestionType[] = [
  "form_completion",
  "note_completion",
  "table_completion",
  "flow_chart_completion",
  "sentence_completion",
  "short_answer",
  "plan_map_labelling",
];

/** Listening question types whose content carries items[] (per-unit). */
export const PER_ITEM_TYPES: QuestionType[] = [
  "matching",
  ...COMPLETION_TYPES,
];

const PUNCTUATION_RE = /[.,;:!?"'()[\]{}]/g;

/**
 * Mirrors private.listening_normalize_text: punctuation (unless configured
 * sensitive), trim, collapse internal whitespace, then case-fold (unless
 * configured sensitive).
 */
export function normalizeText(
  text: string,
  options: { caseSensitive?: boolean; punctuationSensitive?: boolean } = {},
): string {
  let out = text;
  if (!options.punctuationSensitive) {
    out = out.replace(PUNCTUATION_RE, "");
  }
  out = out.trim().replace(/\s+/g, " ");
  if (!options.caseSensitive) {
    out = out.toLowerCase();
  }
  return out;
}

/** Mirrors private.listening_unit_count. */
export function unitCount(questionType: QuestionType, content: unknown): number {
  const items = (content as { items?: unknown[] } | null)?.items;
  if (questionType === "mcq") return 1;
  if (PER_ITEM_TYPES.includes(questionType)) {
    return Math.max(Array.isArray(items) ? items.length : 1, 1);
  }
  return 1;
}

/** Item ids in content order (for matching/completion families). */
export function itemIds(content: unknown): string[] {
  const items = (content as { items?: { id?: string }[] } | null)?.items;
  if (!Array.isArray(items)) return [];
  return items.map((item) => String(item?.id ?? ""));
}

function isMcqResponse(r: ListeningResponse): r is McqResponse {
  return "selected_index" in r || "selected_indices" in r;
}
function isMatchingResponse(r: ListeningResponse): r is MatchingResponse {
  return "mapping" in r;
}
function isCompletionResponse(r: ListeningResponse): r is CompletionResponse {
  return "blanks" in r;
}

export interface ScoreUnitResult {
  unitIndex: number;
  answered: boolean;
  correct: boolean;
}

/**
 * Grades one question record unit-by-unit. Mirrors the per-unit logic of
 * listening_submit_attempt exactly.
 */
export function scoreUnits(
  questionType: QuestionType,
  content: unknown,
  answerKey: unknown,
  response: ListeningResponse | null,
  config: ListeningTestConfig = {},
): ScoreUnitResult[] {
  const units = unitCount(questionType, content);
  const results: ScoreUnitResult[] = [];
  const caseSensitive = config.case_sensitive ?? false;
  const punctuationSensitive = config.punctuation_sensitive ?? false;

  if (!answerKey || typeof answerKey !== "object") {
    // No key -> every unit is unanswered-incorrect (matches the server:
    // v_unit_ok stays false when the key is missing).
    for (let i = 0; i < units; i++) {
      results.push({ unitIndex: i, answered: false, correct: false });
    }
    return results;
  }

  if (questionType === "mcq") {
    const key = answerKey as McqResponse;
    const r = response && isMcqResponse(response) ? response : null;
    let answered = false;
    let correct = false;
    if (Array.isArray(key.selected_indices)) {
      const keySet = [...key.selected_indices].map(String).sort();
      const respSet =
        r && Array.isArray(r.selected_indices)
          ? r.selected_indices.map(String).sort()
          : null;
      answered = respSet !== null && respSet.length > 0;
      correct =
        respSet !== null &&
        respSet.length === keySet.length &&
        respSet.every((v, i) => v === keySet[i]);
    } else if (typeof key.selected_index === "number") {
      const picked = r && typeof r.selected_index === "number" ? r.selected_index : null;
      answered = picked !== null;
      correct = picked === key.selected_index;
    }
    results.push({ unitIndex: 0, answered, correct });
    return results;
  }

  const ids = itemIds(content);
  for (let i = 0; i < units; i++) {
    const itemId = ids[i] ?? "";
    if (questionType === "matching") {
      const key = answerKey as MatchingResponse;
      const r = response && isMatchingResponse(response) ? response : null;
      const picked = r?.mapping?.[itemId];
      const expected = key.mapping?.[itemId];
      results.push({
        unitIndex: i,
        answered: picked != null && picked !== "",
        correct: picked != null && expected != null && picked === expected,
      });
    } else {
      // completion family + short answer + plan/map labelling
      const key = answerKey as CompletionResponse & {
        blanks: Record<string, { accepted?: string[] }>;
      };
      const r = response && isCompletionResponse(response) ? response : null;
      const raw = r?.blanks?.[itemId];
      const answered = raw != null && String(raw).trim() !== "";
      const accepted = key.blanks?.[itemId]?.accepted;
      let correct = false;
      if (answered && Array.isArray(accepted)) {
        const normalized = normalizeText(String(raw), {
          caseSensitive,
          punctuationSensitive,
        });
        correct = accepted.some(
          (candidate) =>
            normalizeText(candidate, {
              caseSensitive,
              punctuationSensitive,
            }) === normalized,
        );
      }
      results.push({ unitIndex: i, answered, correct });
    }
  }
  return results;
}

export interface ScoreRecordResult {
  earned: number;
  total: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  units: ScoreUnitResult[];
}

/** Grades one question record (per-unit marks or all-or-nothing override). */
export function scoreQuestionRecord(
  question: { question_type: QuestionType; content: unknown },
  answerKey: unknown,
  response: ListeningResponse | null,
  marksOverride: number | null,
  config: ListeningTestConfig = {},
): ScoreRecordResult {
  const units = scoreUnits(
    question.question_type,
    question.content,
    answerKey,
    response,
    config,
  );
  const earnedUnits = units.filter((u) => u.correct).length;
  const answeredUnits = units.filter((u) => u.answered).length;
  const totalUnits = units.length;

  let earned: number;
  let total: number;
  if (marksOverride != null) {
    total = marksOverride;
    earned = earnedUnits === totalUnits ? marksOverride : 0;
  } else {
    total = totalUnits;
    earned = earnedUnits;
  }

  return {
    earned,
    total,
    correct: earnedUnits,
    incorrect: answeredUnits - earnedUnits,
    unanswered: totalUnits - answeredUnits,
    units,
  };
}

/** Numbered questions for the exam: expands records into numbered units. */
export interface NumberedUnit {
  question: {
    id: string;
    question_type: QuestionType;
    content: unknown;
    instructions: string | null;
  };
  questionNumber: number;
  unitIndex: number;
  totalUnits: number;
}

export function numberUnits(
  ordered: {
    question: {
      id: string;
      question_type: QuestionType;
      content: unknown;
      instructions: string | null;
    };
    questionNumber: number;
    marksOverride: number | null;
  }[],
): NumberedUnit[] {
  const out: NumberedUnit[] = [];
  for (const entry of ordered) {
    const total = unitCount(entry.question.question_type, entry.question.content);
    for (let i = 0; i < total; i++) {
      out.push({
        question: entry.question,
        questionNumber: entry.questionNumber + i,
        unitIndex: i,
        totalUnits: total,
      });
    }
  }
  return out;
}

/**
 * Raw-score to band lookup against a configured conversion table.
 * Returns null when no table covers the score — the UI then shows
 * "band unavailable" instead of inventing a conversion.
 */
export function bandForRawScore(
  rawScore: number,
  totalMarks: number,
  table: { table_version: number; raw_min: number; raw_max: number; band: number }[] | null,
): { band: number; tableVersion: number } | null {
  if (totalMarks !== 40 || !table || table.length === 0) return null;
  const versions = table.map((r) => r.table_version);
  const latest = Math.max(...versions);
  const row = table.find(
    (r) =>
      r.table_version === latest &&
      rawScore >= r.raw_min &&
      rawScore <= r.raw_max,
  );
  return row ? { band: row.band, tableVersion: row.table_version } : null;
}

// ---------------------------------------------------------------------------
// Attempt state machine (mirror of the server-side rules)
// ---------------------------------------------------------------------------

export type AttemptStatus = "in_progress" | "submitted" | "expired" | "cancelled";

/** Can answers still be written? Mirrors the RLS write policy exactly. */
export function canAcceptAnswers(
  attempt: { status: AttemptStatus; expires_at: string; grace_seconds: number },
  now: Date = new Date(),
): boolean {
  if (attempt.status !== "in_progress") return false;
  const expires = new Date(attempt.expires_at).getTime();
  return now.getTime() < expires + attempt.grace_seconds * 1000;
}

/** Valid lifecycle transitions (server RPCs enforce the same rules). */
const VALID_TRANSITIONS: Record<AttemptStatus, AttemptStatus[]> = {
  in_progress: ["submitted", "expired", "cancelled"],
  submitted: [],
  expired: [],
  cancelled: [],
};

export function canTransition(
  from: AttemptStatus,
  to: AttemptStatus,
): boolean {
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

/** Seconds remaining, floored at 0. Display only — the server decides. */
export function remainingSeconds(
  expiresAt: string,
  now: Date = new Date(),
): number {
  const ms = new Date(expiresAt).getTime() - now.getTime();
  return Math.max(Math.floor(ms / 1000), 0);
}

/** Is a submit still scorable? Mirrors the submit RPC's grace rule. */
export function isWithinSubmitGrace(
  attempt: { expires_at: string; grace_seconds: number },
  now: Date = new Date(),
): boolean {
  const expires = new Date(attempt.expires_at).getTime();
  return now.getTime() <= expires + attempt.grace_seconds * 1000;
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(totalSeconds, 0);
  const minutes = Math.floor(s / 60);
  const seconds = s % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
