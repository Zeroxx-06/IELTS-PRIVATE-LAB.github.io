/* eslint-disable react-refresh/only-export-components --
 * this file intentionally exports shared helpers next to its
 * components; fast-refresh remounting consumers is acceptable here
 * (same trade-off as src/auth/AuthContext.tsx).
 */

/**
 * Type-specific question content editors — Stage 4.
 *
 * One editor per editor family (choice / statement / matching / completion /
 * writing / speaking), dispatched by the question-type registry. Every
 * editor reports changes upward and renders the validation errors produced
 * by src/lib/question-bank/validation.ts. The database re-validates on
 * save, so an invalid structure can never reach the bank.
 */

import { Plus, Trash2 } from "lucide-react";
import type {
  CompletionContent,
  FieldErrors,
  IeltsTestType,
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
  LETTER_REGISTERS,
  LETTER_REGISTER_LABELS,
  WRITING_CHART_TYPES,
  WRITING_CHART_TYPE_LABELS,
} from "../../lib/question-bank/constants";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { Textarea } from "../ui/Textarea";

/** Stable unique ids for items/options/gaps. */
export function newContentId(): string {
  const uuid =
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : Math.random().toString(36).slice(2);
  return `item-${uuid}`;
}

/** A fresh content object for a newly chosen question type. */
export function initialContentFor(questionType: QuestionType): QuestionContent {
  switch (questionType) {
    case "mcq":
      return { prompt: "", options: ["", "", "", ""] } satisfies McqContent;
    case "tfng":
    case "ynng":
      return { statement: "" } satisfies StatementContent;
    case "matching":
    case "matching_headings":
    case "matching_information":
    case "matching_features":
    case "matching_sentence_endings":
      return {
        items: [
          { id: newContentId(), text: "" },
          { id: newContentId(), text: "" },
        ],
        options: [
          { id: newContentId(), text: "" },
          { id: newContentId(), text: "" },
          { id: newContentId(), text: "" },
        ],
      } satisfies MatchingContent;
    case "plan_map_labelling":
    case "form_completion":
    case "note_completion":
    case "table_completion":
    case "flow_chart_completion":
    case "sentence_completion":
    case "summary_completion":
    case "short_answer":
      return {
        items: [{ id: newContentId(), prompt: "" }],
      } satisfies CompletionContent;
    case "writing_task_1":
      return {
        prompt: "",
        min_words: 150,
        suggested_minutes: 20,
        visual_description: "",
      } satisfies WritingTask1Content;
    case "writing_task_2":
      return {
        prompt: "",
        min_words: 250,
        suggested_minutes: 40,
      } satisfies WritingTask2Content;
    case "speaking_part_1":
    case "speaking_part_3":
      return { topic: "", questions: [""] } satisfies SpeakingPart1Content;
    case "speaking_part_2":
      return {
        topic: "",
        cue_card: { title: "", points: [""] },
        preparation_seconds: 60,
        speaking_seconds: 120,
        follow_ups: [],
      } satisfies SpeakingPart2Content;
  }
}

export interface ContentEditorProps {
  questionType: QuestionType;
  content: QuestionContent;
  onChange: (next: QuestionContent) => void;
  errors: FieldErrors;
  testType: IeltsTestType;
}

function err(errors: FieldErrors, key: string): string | undefined {
  return errors[`content.${key}`];
}

/** Renders the correct family editor for the selected question type. */
export function QuestionContentEditor(props: ContentEditorProps) {
  switch (props.questionType) {
    case "mcq":
      return <ChoiceContentEditor {...props} content={props.content as McqContent} />;
    case "tfng":
    case "ynng":
      return (
        <StatementContentEditor {...props} content={props.content as StatementContent} />
      );
    case "matching":
    case "matching_headings":
    case "matching_information":
    case "matching_features":
    case "matching_sentence_endings":
      return (
        <MatchingContentEditor {...props} content={props.content as MatchingContent} />
      );
    case "plan_map_labelling":
    case "form_completion":
    case "note_completion":
    case "table_completion":
    case "flow_chart_completion":
    case "sentence_completion":
    case "summary_completion":
    case "short_answer":
      return (
        <CompletionContentEditor {...props} content={props.content as CompletionContent} />
      );
    case "writing_task_1":
    case "writing_task_2":
      return <WritingContentEditor {...props} />;
    case "speaking_part_1":
    case "speaking_part_2":
    case "speaking_part_3":
      return <SpeakingContentEditor {...props} />;
  }
}

// ---------------------------------------------------------------------------
// Choice (multiple choice)
// ---------------------------------------------------------------------------

function ChoiceContentEditor({
  content,
  onChange,
  errors,
}: ContentEditorProps & { content: McqContent }) {
  const setOption = (index: number, value: string) => {
    const options = [...content.options];
    options[index] = value;
    onChange({ ...content, options });
  };
  const addOption = () => {
    if (content.options.length < 8) {
      onChange({ ...content, options: [...content.options, ""] });
    }
  };
  const removeOption = (index: number) => {
    const options = content.options.filter((_, i) => i !== index);
    onChange({ ...content, options });
  };

  return (
    <div className="space-y-4">
      <Textarea
        label="Question prompt"
        required
        value={content.prompt}
        onChange={(event) => onChange({ ...content, prompt: event.target.value })}
        error={err(errors, "prompt")}
        helperText="The question or instruction shown above the options."
        rows={3}
      />
      <div className="space-y-2">
        <p className="text-sm font-medium text-text-primary">
          Answer options <span className="text-error">*</span>
        </p>
        {content.options.map((option, index) => (
          <div key={index} className="flex items-start gap-2">
            <span
              aria-hidden="true"
              className="mt-2.5 w-6 shrink-0 text-center text-xs font-semibold uppercase text-text-secondary"
            >
              {String.fromCharCode(65 + index)}
            </span>
            <Input
              value={option}
              onChange={(event) => setOption(index, event.target.value)}
              aria-label={`Option ${String.fromCharCode(65 + index)}`}
              error={errors["content.options"]}
              className="flex-1"
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => removeOption(index)}
              disabled={content.options.length <= 2}
              aria-label={`Remove option ${String.fromCharCode(65 + index)}`}
              className="mt-0.5"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        ))}
        {errors["content.options"] ? (
          <p className="text-xs text-error">{errors["content.options"]}</p>
        ) : null}
        <Button
          variant="secondary"
          size="sm"
          onClick={addOption}
          disabled={content.options.length >= 8}
          leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
        >
          Add option
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Statement (True/False/Not Given, Yes/No/Not Given)
// ---------------------------------------------------------------------------

function StatementContentEditor({
  content,
  onChange,
  errors,
}: ContentEditorProps & { content: StatementContent }) {
  return (
    <Textarea
      label="Statement"
      required
      value={content.statement}
      onChange={(event) => onChange({ ...content, statement: event.target.value })}
      error={err(errors, "statement")}
      helperText="The statement the student evaluates against the passage."
      rows={3}
    />
  );
}

// ---------------------------------------------------------------------------
// Matching (all four reading variants + listening matching)
// ---------------------------------------------------------------------------

function MatchingContentEditor({
  content,
  onChange,
  errors,
}: ContentEditorProps & { content: MatchingContent }) {
  const setItem = (id: string, patch: Partial<{ text: string; label: string }>) => {
    onChange({
      ...content,
      items: content.items.map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      ),
    });
  };
  const setOption = (id: string, text: string) => {
    onChange({
      ...content,
      options: content.options.map((option) =>
        option.id === id ? { ...option, text } : option,
      ),
    });
  };

  return (
    <div className="space-y-5">
      <Textarea
        label="Extra instruction (optional)"
        value={content.instructions ?? ""}
        onChange={(event) => onChange({ ...content, instructions: event.target.value })}
        error={err(errors, "instructions")}
        helperText="For example: Choose the correct heading for each paragraph."
        rows={2}
      />

      <div className="space-y-2">
        <p className="text-sm font-medium text-text-primary">
          Items to match <span className="text-error">*</span>
        </p>
        {content.items.map((item) => (
          <div key={item.id} className="flex items-start gap-2">
            <Input
              value={item.label ?? ""}
              onChange={(event) => setItem(item.id, { label: event.target.value })}
              placeholder="Label (optional)"
              aria-label="Item label"
              className="w-32 shrink-0"
            />
            <Input
              value={item.text}
              onChange={(event) => setItem(item.id, { text: event.target.value })}
              placeholder="Item text"
              aria-label="Item text"
              error={errors["content.items"]}
              className="flex-1"
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                onChange({
                  ...content,
                  items: content.items.filter((entry) => entry.id !== item.id),
                })
              }
              disabled={content.items.length <= 2}
              aria-label="Remove item"
              className="mt-0.5"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        ))}
        {errors["content.items"] ? (
          <p className="text-xs text-error">{errors["content.items"]}</p>
        ) : null}
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            onChange({
              ...content,
              items: [...content.items, { id: newContentId(), text: "" }],
            })
          }
          leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
        >
          Add item
        </Button>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium text-text-primary">
          Available options <span className="text-error">*</span>
        </p>
        {content.options.map((option) => (
          <div key={option.id} className="flex items-start gap-2">
            <Input
              value={option.text}
              onChange={(event) => setOption(option.id, event.target.value)}
              placeholder="Option text"
              aria-label="Option text"
              error={errors["content.options"]}
              className="flex-1"
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                onChange({
                  ...content,
                  options: content.options.filter((entry) => entry.id !== option.id),
                })
              }
              disabled={content.options.length <= 2}
              aria-label="Remove option"
              className="mt-0.5"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        ))}
        {errors["content.options"] ? (
          <p className="text-xs text-error">{errors["content.options"]}</p>
        ) : null}
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            onChange({
              ...content,
              options: [...content.options, { id: newContentId(), text: "" }],
            })
          }
          leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
        >
          Add option
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Completion (form / notes / table / flow-chart / sentences / summary /
// short answers / plan-map labelling)
// ---------------------------------------------------------------------------

function CompletionContentEditor({
  content,
  onChange,
  errors,
}: ContentEditorProps & { content: CompletionContent }) {
  const setItem = (
    id: string,
    patch: Partial<{ prompt: string; label: string; word_limit: number | undefined }>,
  ) => {
    onChange({
      ...content,
      items: content.items.map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      ),
    });
  };

  return (
    <div className="space-y-5">
      <Textarea
        label="Extra instruction (optional)"
        value={content.instructions ?? ""}
        onChange={(event) => onChange({ ...content, instructions: event.target.value })}
        error={err(errors, "instructions")}
        helperText="For example: Complete the notes below. Use NO MORE THAN TWO WORDS."
        rows={2}
      />
      <Input
        label="Audio reference (optional, future stage)"
        value={content.audio_ref ?? ""}
        onChange={(event) => onChange({ ...content, audio_ref: event.target.value })}
        error={err(errors, "audio_ref")}
        helperText="A short reference for the future listening audio; uploads arrive in a later stage."
      />

      <div className="space-y-2">
        <p className="text-sm font-medium text-text-primary">
          Gaps to complete <span className="text-error">*</span>
        </p>
        {content.items.map((item, index) => (
          <div
            key={item.id}
            className="flex flex-col gap-2 rounded-md border border-border bg-panel-secondary p-3 sm:flex-row sm:items-start"
          >
            <Input
              value={item.label ?? ""}
              onChange={(event) => setItem(item.id, { label: event.target.value })}
              placeholder="Label (optional)"
              aria-label={`Gap ${index + 1} label`}
              className="w-full shrink-0 sm:w-32"
            />
            <Input
              value={item.prompt}
              onChange={(event) => setItem(item.id, { prompt: event.target.value })}
              placeholder="Prompt, with the gap marked as ___"
              aria-label={`Gap ${index + 1} prompt`}
              error={errors["content.items"]}
              className="flex-1"
            />
            <Select
              value={item.word_limit === undefined ? "" : String(item.word_limit)}
              onChange={(event) =>
                setItem(item.id, {
                  word_limit:
                    event.target.value === "" ? undefined : Number(event.target.value),
                })
              }
              aria-label={`Gap ${index + 1} word limit`}
              className="w-full shrink-0 sm:w-36"
            >
              <option value="">No word limit</option>
              <option value="1">One word only</option>
              <option value="2">Max two words</option>
              <option value="3">Max three words</option>
            </Select>
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                onChange({
                  ...content,
                  items: content.items.filter((entry) => entry.id !== item.id),
                })
              }
              disabled={content.items.length <= 1}
              aria-label={`Remove gap ${index + 1}`}
              className="mt-0.5"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        ))}
        {errors["content.items"] ? (
          <p className="text-xs text-error">{errors["content.items"]}</p>
        ) : null}
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            onChange({
              ...content,
              items: [...content.items, { id: newContentId(), prompt: "" }],
            })
          }
          leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
        >
          Add gap
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Writing (Task 1 Academic/GT + Task 2 essay)
// ---------------------------------------------------------------------------

function WritingContentEditor({
  questionType,
  content,
  onChange,
  errors,
  testType,
}: ContentEditorProps) {
  if (questionType === "writing_task_2") {
    const c = content as WritingTask2Content;
    return (
      <div className="space-y-4">
        <Textarea
          label="Essay prompt"
          required
          value={c.prompt}
          onChange={(event) => onChange({ ...c, prompt: event.target.value })}
          error={err(errors, "prompt")}
          helperText="The full Task 2 prompt as the student will see it."
          rows={5}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Minimum words"
            type="number"
            min={1}
            max={500}
            value={c.min_words ?? 250}
            onChange={(event) =>
              onChange({ ...c, min_words: event.target.valueAsNumber || undefined })
            }
            error={err(errors, "min_words")}
          />
          <Input
            label="Suggested time (minutes)"
            type="number"
            min={1}
            max={120}
            value={c.suggested_minutes ?? 40}
            onChange={(event) =>
              onChange({ ...c, suggested_minutes: event.target.valueAsNumber || undefined })
            }
            error={err(errors, "suggested_minutes")}
          />
        </div>
      </div>
    );
  }

  const c = content as WritingTask1Content;
  const isGeneralTraining = testType === "general_training";
  return (
    <div className="space-y-4">
      <Textarea
        label="Task prompt"
        required
        value={c.prompt}
        onChange={(event) => onChange({ ...c, prompt: event.target.value })}
        error={err(errors, "prompt")}
        helperText={
          isGeneralTraining
            ? "The letter situation as the student will see it."
            : "The report instruction as the student will see it."
        }
        rows={5}
      />
      {isGeneralTraining ? (
        <Select
          label="Letter tone"
          value={c.letter_register ?? ""}
          onChange={(event) =>
            onChange({
              ...c,
              letter_register:
                event.target.value === ""
                  ? undefined
                  : (event.target.value as WritingTask1Content["letter_register"]),
            })
          }
          error={err(errors, "letter_register")}
        >
          <option value="">Not specified</option>
          {LETTER_REGISTERS.map((register) => (
            <option key={register} value={register}>
              {LETTER_REGISTER_LABELS[register]}
            </option>
          ))}
        </Select>
      ) : (
        <>
          <Select
            label="Visual type"
            value={c.chart_type ?? ""}
            onChange={(event) =>
              onChange({
                ...c,
                chart_type:
                  event.target.value === ""
                    ? undefined
                    : (event.target.value as WritingTask1Content["chart_type"]),
              })
            }
            error={err(errors, "chart_type")}
          >
            <option value="">Not specified</option>
            {WRITING_CHART_TYPES.map((chart) => (
              <option key={chart} value={chart}>
                {WRITING_CHART_TYPE_LABELS[chart]}
              </option>
            ))}
          </Select>
          <Textarea
            label="Visual description (optional)"
            value={c.visual_description ?? ""}
            onChange={(event) =>
              onChange({ ...c, visual_description: event.target.value })
            }
            error={err(errors, "visual_description")}
            helperText="Describe the chart, table, map or process in words until image support arrives."
            rows={3}
          />
          <Input
            label="Visual reference (optional, future stage)"
            value={c.visual_ref ?? ""}
            onChange={(event) => onChange({ ...c, visual_ref: event.target.value })}
            error={err(errors, "visual_ref")}
            helperText="A short reference for the future task image; uploads arrive in a later stage."
          />
        </>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Minimum words"
          type="number"
          min={1}
          max={500}
          value={c.min_words ?? 150}
          onChange={(event) =>
            onChange({ ...c, min_words: event.target.valueAsNumber || undefined })
          }
          error={err(errors, "min_words")}
        />
        <Input
          label="Suggested time (minutes)"
          type="number"
          min={1}
          max={120}
          value={c.suggested_minutes ?? 20}
          onChange={(event) =>
            onChange({ ...c, suggested_minutes: event.target.valueAsNumber || undefined })
          }
          error={err(errors, "suggested_minutes")}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Speaking (parts 1-3)
// ---------------------------------------------------------------------------

function SpeakingContentEditor({
  questionType,
  content,
  onChange,
  errors,
}: ContentEditorProps) {
  if (questionType === "speaking_part_2") {
    const c = content as SpeakingPart2Content;
    return (
      <div className="space-y-4">
        <Input
          label="Topic"
          required
          value={c.topic}
          onChange={(event) => onChange({ ...c, topic: event.target.value })}
          error={err(errors, "topic")}
        />
        <Input
          label="Cue card title"
          required
          value={c.cue_card.title}
          onChange={(event) =>
            onChange({
              ...c,
              cue_card: { ...c.cue_card, title: event.target.value },
            })
          }
          error={err(errors, "cue_card")}
          helperText="For example: Describe a place you like to visit."
        />
        <Textarea
          label="Cue card points"
          required
          value={c.cue_card.points.join("\n")}
          onChange={(event) =>
            onChange({
              ...c,
              cue_card: {
                ...c.cue_card,
                points: event.target.value.split("\n"),
              },
            })
          }
          error={err(errors, "cue_card")}
          helperText="One point per line — exactly as the printed cue card shows."
          rows={5}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Preparation time (seconds)"
            type="number"
            min={0}
            max={180}
            value={c.preparation_seconds ?? 60}
            onChange={(event) =>
              onChange({
                ...c,
                preparation_seconds: event.target.valueAsNumber || undefined,
              })
            }
            error={err(errors, "preparation_seconds")}
          />
          <Input
            label="Speaking time (seconds)"
            type="number"
            min={30}
            max={300}
            value={c.speaking_seconds ?? 120}
            onChange={(event) =>
              onChange({
                ...c,
                speaking_seconds: event.target.valueAsNumber || undefined,
              })
            }
            error={err(errors, "speaking_seconds")}
          />
        </div>
        <Textarea
          label="Follow-up questions (optional)"
          value={(c.follow_ups ?? []).join("\n")}
          onChange={(event) =>
            onChange({
              ...c,
              follow_ups: event.target.value === "" ? [] : event.target.value.split("\n"),
            })
          }
          error={err(errors, "follow_ups")}
          helperText="One question per line, asked after the long turn."
          rows={3}
        />
      </div>
    );
  }

  const c = content as SpeakingPart1Content;
  return (
    <div className="space-y-4">
      <Input
        label="Topic"
        required
        value={c.topic}
        onChange={(event) => onChange({ ...c, topic: event.target.value })}
        error={err(errors, "topic")}
      />
      <Textarea
        label={questionType === "speaking_part_1" ? "Examiner questions" : "Discussion questions"}
        required
        value={c.questions.join("\n")}
        onChange={(event) => onChange({ ...c, questions: event.target.value.split("\n") })}
        error={err(errors, "questions")}
        helperText="One question per line."
        rows={6}
      />
      <Textarea
        label="Examiner instructions (optional)"
        value={c.examiner_instructions ?? ""}
        onChange={(event) =>
          onChange({ ...c, examiner_instructions: event.target.value })
        }
        error={err(errors, "examiner_instructions")}
        rows={2}
      />
    </div>
  );
}
