/* eslint-disable react-refresh/only-export-components --
 * this file intentionally exports shared helpers next to its
 * components; fast-refresh remounting consumers is acceptable here
 * (same trade-off as src/auth/AuthContext.tsx).
 */

/**
 * Answer-key editor — Stage 4.
 *
 * Edits the CORRECT ANSWER for a question (stored in the protected
 * public.qb_answers table, never inside the question content). One variant
 * per editor family. Only owner/admin accounts can reach this editor — the
 * same rule the database enforces.
 */

import type {
  AnswerKeyInput,
  CompletionAnswer,
  CompletionContent,
  FieldErrors,
  MatchingAnswer,
  MatchingContent,
  McqAnswer,
  McqContent,
  QuestionType,
} from "../../types/questionBank";
import { needsAnswerKey } from "../../lib/question-bank/constants";
import { Input } from "../ui/Input";
import { Select as SelectField } from "../ui/Select";

export interface AnswerKeyEditorProps {
  questionType: QuestionType;
  content: unknown;
  answer: AnswerKeyInput;
  onChange: (next: AnswerKeyInput) => void;
  errors: FieldErrors;
}

/** A fresh answer key matching the question type (when one is needed). */
export function initialAnswerFor(
  questionType: QuestionType,
  content: unknown,
): AnswerKeyInput {
  if (!needsAnswerKey(questionType)) {
    return null;
  }
  switch (questionType) {
    case "mcq":
      return { selected_index: 0 } satisfies McqAnswer;
    case "tfng":
      return { value: "TRUE" };
    case "ynng":
      return { value: "YES" };
    case "matching":
    case "matching_headings":
    case "matching_information":
    case "matching_features":
    case "matching_sentence_endings": {
      const items = ((content as MatchingContent)?.items ?? []) as { id: string }[];
      const options = ((content as MatchingContent)?.options ?? []) as {
        id: string;
      }[];
      const mapping: Record<string, string> = {};
      for (const item of items) {
        mapping[item.id] = options[0]?.id ?? "";
      }
      return { mapping } satisfies MatchingAnswer;
    }
    case "plan_map_labelling":
    case "form_completion":
    case "note_completion":
    case "table_completion":
    case "flow_chart_completion":
    case "sentence_completion":
    case "summary_completion":
    case "short_answer": {
      const items = ((content as CompletionContent)?.items ?? []) as {
        id: string;
      }[];
      const blanks: CompletionAnswer["blanks"] = {};
      for (const item of items) {
        blanks[item.id] = { accepted: [""] };
      }
      return { blanks } satisfies CompletionAnswer;
    }
    default:
      return null;
  }
}

export function AnswerKeyEditor({
  questionType,
  content,
  answer,
  onChange,
  errors,
}: AnswerKeyEditorProps) {
  if (!needsAnswerKey(questionType)) {
    return (
      <p className="text-sm text-text-secondary">
        Writing and speaking content has no answer key. Evaluation arrives in
        a later stage.
      </p>
    );
  }

  if (answer === null) {
    return (
      <div className="space-y-2">
        <p className="text-sm font-medium text-text-primary">Answer key</p>
        <p className="text-sm text-text-secondary">
          No answer key yet — add it before publishing. The database refuses
          to publish a question without one.
        </p>
        <button
          type="button"
          className="text-sm font-medium text-accent underline-offset-2 hover:underline"
          onClick={() => onChange(initialAnswerFor(questionType, content))}
        >
          Add the answer key now
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm font-medium text-text-primary">
        Answer key <span className="text-error">*</span>
      </p>
      {errors.answer ? <p className="text-xs text-error">{errors.answer}</p> : null}
      <AnswerKeyFields
        questionType={questionType}
        content={content}
        answer={answer}
        onChange={onChange}
        errors={errors}
      />
    </div>
  );
}

function AnswerKeyFields({
  questionType,
  content,
  answer,
  onChange,
  errors,
}: AnswerKeyEditorProps) {
  if (answer === null) {
    return null;
  }

  if ("selected_index" in answer) {
    const options = ((content as McqContent)?.options ?? []) as string[];
    return (
      <SelectField
        label="Correct option"
        value={String(answer.selected_index)}
        onChange={(event) =>
          onChange({ ...answer, selected_index: Number(event.target.value) })
        }
      >
        {options.map((option, index) => (
          <option key={index} value={index}>
            {String.fromCharCode(65 + index)}. {option || "(empty option)"}
          </option>
        ))}
      </SelectField>
    );
  }

  if ("value" in answer) {
    const values =
      questionType === "tfng"
        ? ["TRUE", "FALSE", "NOT_GIVEN"]
        : ["YES", "NO", "NOT_GIVEN"];
    return (
      <SelectField
        label="Correct answer"
        value={answer.value}
        onChange={(event) =>
          onChange({ ...answer, value: event.target.value as typeof answer.value })
        }
      >
        {values.map((value) => (
          <option key={value} value={value}>
            {value.replace("_", " ")}
          </option>
        ))}
      </SelectField>
    );
  }

  if ("mapping" in answer) {
    const c = (content ?? {}) as MatchingContent;
    return (
      <div className="space-y-3">
        <p className="text-xs text-text-secondary">
          Choose the correct option for every item. Each option may be used
          once.
        </p>
        {c.items.map((item) => (
          <SelectField
            key={item.id}
            label={item.label ? `${item.label} — ${item.text}` : item.text}
            value={answer.mapping[item.id] ?? ""}
            onChange={(event) =>
              onChange({
                mapping: { ...answer.mapping, [item.id]: event.target.value },
              })
            }
          >
            <option value="">Choose an option…</option>
            {c.options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.text || "(empty option)"}
              </option>
            ))}
          </SelectField>
        ))}
      </div>
    );
  }

  if ("blanks" in answer) {
    const c = (content ?? {}) as CompletionContent;
    return (
      <div className="space-y-3">
        <p className="text-xs text-text-secondary">
          Accepted answers per gap. Separate alternative accepted answers with
          commas.
        </p>
        {c.items.map((item, index) => {
          const accepted = (answer.blanks[item.id]?.accepted ?? []).join(", ");
          return (
            <Input
              key={item.id}
              label={`Gap ${index + 1}: ${item.prompt || "(no prompt yet)"}`}
              value={accepted}
              onChange={(event) =>
                onChange({
                  blanks: {
                    ...answer.blanks,
                    [item.id]: {
                      accepted: event.target.value
                        .split(",")
                        .map((entry) => entry.trim())
                        .filter((entry) => entry !== ""),
                    },
                  },
                })
              }
              error={errors.answer}
              helperText={
                item.word_limit !== undefined
                  ? `Word limit: ${item.word_limit} word${item.word_limit > 1 ? "s" : ""}`
                  : undefined
              }
            />
          );
        })}
      </div>
    );
  }

  return (
    <p className="text-sm text-error">
      The answer key structure does not match this question type.
    </p>
  );
}
