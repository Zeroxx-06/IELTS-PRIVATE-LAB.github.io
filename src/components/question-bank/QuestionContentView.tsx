/* eslint-disable react-refresh/only-export-components --
 * this file intentionally exports shared helpers next to its
 * components; fast-refresh remounting consumers is acceptable here
 * (same trade-off as src/auth/AuthContext.tsx).
 */

/**
 * Read-only question renderers — Stage 4.
 *
 * Renders a saved question's type-specific content for the details page,
 * together with its (owner-only) answer key. Pure display: no editing, no
 * invented data — everything shown comes from the database rows.
 */

import type { ReactNode } from "react";
import type {
  AnswerKeyInput,
  CompletionContent,
  MatchingContent,
  McqContent,
  QuestionContent,
  QuestionType,
  SpeakingPart1Content,
  SpeakingPart2Content,
  StatementContent,
  WritingTask1Content,
  WritingTask2Content,
} from "../../types/questionBank";
import {
  LETTER_REGISTER_LABELS,
  QUESTION_TYPES,
  WRITING_CHART_TYPE_LABELS,
} from "../../lib/question-bank/constants";

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-text-muted">
        {label}
      </p>
      <div className="mt-1 text-sm text-text-primary">{children}</div>
    </div>
  );
}

export function QuestionContentView({
  questionType,
  content,
  answer,
}: {
  questionType: QuestionType;
  content: QuestionContent;
  answer: AnswerKeyInput;
}) {
  switch (questionType) {
    case "mcq": {
      const c = content as McqContent;
      const selected = answer && "selected_index" in answer ? answer.selected_index : null;
      return (
        <div className="space-y-3">
          <Labelled label="Prompt">{c.prompt}</Labelled>
          <Labelled label="Options">
            <ul className="space-y-1.5">
              {c.options.map((option, index) => (
                <li key={index} className="flex items-center gap-2">
                  <span className="w-6 text-xs font-semibold uppercase text-text-secondary">
                    {String.fromCharCode(65 + index)}
                  </span>
                  <span className={selected === index ? "font-semibold text-success" : ""}>
                    {option}
                    {selected === index ? " — correct answer" : ""}
                  </span>
                </li>
              ))}
            </ul>
          </Labelled>
        </div>
      );
    }
    case "tfng":
    case "ynng": {
      const c = content as StatementContent;
      return (
        <div className="space-y-3">
          <Labelled label="Statement">{c.statement}</Labelled>
          <Labelled label="Correct answer">
            {answer && "value" in answer ? answer.value.replace("_", " ") : "Not set"}
          </Labelled>
        </div>
      );
    }
    case "matching":
    case "matching_headings":
    case "matching_information":
    case "matching_features":
    case "matching_sentence_endings": {
      const c = content as MatchingContent;
      const mapping = answer && "mapping" in answer ? answer.mapping : null;
      return (
        <div className="space-y-3">
          {c.instructions ? <Labelled label="Instruction">{c.instructions}</Labelled> : null}
          <Labelled label="Items">
            <ul className="space-y-1.5">
              {c.items.map((item) => {
                const mapped = mapping?.[item.id];
                const optionText = c.options.find(
                  (option) => option.id === mapped,
                )?.text;
                return (
                  <li key={item.id} className="flex flex-wrap items-baseline gap-2">
                    {item.label ? (
                      <span className="text-xs font-semibold uppercase text-text-secondary">
                        {item.label}
                      </span>
                    ) : null}
                    <span>{item.text}</span>
                    <span className={optionText ? "text-xs text-success" : "text-xs text-text-muted"}>
                      {optionText ? `→ ${optionText}` : "→ not keyed"}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Labelled>
          <Labelled label="Options">
            <ul className="list-inside list-disc space-y-1 text-text-secondary">
              {c.options.map((option) => (
                <li key={option.id}>{option.text}</li>
              ))}
            </ul>
          </Labelled>
        </div>
      );
    }
    case "plan_map_labelling":
    case "form_completion":
    case "note_completion":
    case "table_completion":
    case "flow_chart_completion":
    case "sentence_completion":
    case "summary_completion":
    case "short_answer": {
      const c = content as CompletionContent;
      const blanks = answer && "blanks" in answer ? answer.blanks : null;
      return (
        <div className="space-y-3">
          {c.instructions ? <Labelled label="Instruction">{c.instructions}</Labelled> : null}
          {c.audio_ref ? <Labelled label="Audio reference">{c.audio_ref}</Labelled> : null}
          <Labelled label="Gaps">
            <ol className="list-inside list-decimal space-y-1.5">
              {c.items.map((item) => {
                const accepted = blanks?.[item.id]?.accepted ?? [];
                return (
                  <li key={item.id} className="flex flex-wrap items-baseline gap-2">
                    <span>{item.prompt}</span>
                    {item.word_limit !== undefined ? (
                      <span className="text-xs text-text-muted">
                        (max {item.word_limit} word{item.word_limit > 1 ? "s" : ""})
                      </span>
                    ) : null}
                    <span className={accepted.length > 0 ? "text-xs text-success" : "text-xs text-text-muted"}>
                      {accepted.length > 0
                        ? `accepted: ${accepted.join(" / ")}`
                        : "accepted: not keyed"}
                    </span>
                  </li>
                );
              })}
            </ol>
          </Labelled>
        </div>
      );
    }
    case "writing_task_1": {
      const c = content as WritingTask1Content;
      return (
        <div className="space-y-3">
          <Labelled label="Prompt">{c.prompt}</Labelled>
          {c.chart_type ? (
            <Labelled label="Visual type">
              {WRITING_CHART_TYPE_LABELS[c.chart_type] ?? c.chart_type}
            </Labelled>
          ) : null}
          {c.letter_register ? (
            <Labelled label="Letter tone">
              {LETTER_REGISTER_LABELS[c.letter_register] ?? c.letter_register}
            </Labelled>
          ) : null}
          {c.visual_description ? (
            <Labelled label="Visual description">{c.visual_description}</Labelled>
          ) : null}
          {c.visual_ref ? <Labelled label="Visual reference">{c.visual_ref}</Labelled> : null}
          <div className="flex gap-6">
            <Labelled label="Minimum words">{c.min_words ?? "—"}</Labelled>
            <Labelled label="Suggested time">
              {c.suggested_minutes ? `${c.suggested_minutes} min` : "—"}
            </Labelled>
          </div>
        </div>
      );
    }
    case "writing_task_2": {
      const c = content as WritingTask2Content;
      return (
        <div className="space-y-3">
          <Labelled label="Prompt">{c.prompt}</Labelled>
          <div className="flex gap-6">
            <Labelled label="Minimum words">{c.min_words ?? "—"}</Labelled>
            <Labelled label="Suggested time">
              {c.suggested_minutes ? `${c.suggested_minutes} min` : "—"}
            </Labelled>
          </div>
        </div>
      );
    }
    case "speaking_part_1":
    case "speaking_part_3": {
      const c = content as SpeakingPart1Content;
      return (
        <div className="space-y-3">
          <Labelled label="Topic">{c.topic}</Labelled>
          <Labelled label="Questions">
            <ol className="list-inside list-decimal space-y-1">
              {c.questions.map((question, index) => (
                <li key={index}>{question}</li>
              ))}
            </ol>
          </Labelled>
          {c.examiner_instructions ? (
            <Labelled label="Examiner instructions">{c.examiner_instructions}</Labelled>
          ) : null}
        </div>
      );
    }
    case "speaking_part_2": {
      const c = content as SpeakingPart2Content;
      return (
        <div className="space-y-3">
          <Labelled label="Topic">{c.topic}</Labelled>
          <Labelled label="Cue card">
            <p className="font-semibold">{c.cue_card.title}</p>
            <ul className="mt-1 list-inside list-disc text-text-secondary">
              {c.cue_card.points.map((point, index) => (
                <li key={index}>{point}</li>
              ))}
            </ul>
          </Labelled>
          <div className="flex gap-6">
            <Labelled label="Preparation">
              {c.preparation_seconds !== undefined ? `${c.preparation_seconds}s` : "—"}
            </Labelled>
            <Labelled label="Speaking time">
              {c.speaking_seconds !== undefined ? `${c.speaking_seconds}s` : "—"}
            </Labelled>
          </div>
          {c.follow_ups && c.follow_ups.length > 0 ? (
            <Labelled label="Follow-up questions">
              <ul className="list-inside list-decimal space-y-1">
                {c.follow_ups.map((question, index) => (
                  <li key={index}>{question}</li>
                ))}
              </ul>
            </Labelled>
          ) : null}
        </div>
      );
    }
  }
}

/** One-line human label for a question type (used in lists and details). */
export function questionTypeLabel(questionType: QuestionType): string {
  return QUESTION_TYPES[questionType]?.label ?? questionType;
}
