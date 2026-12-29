import { useEffect, useState } from "react";
import type { ListeningExamQuestion, ListeningResponse } from "../../types/listening";
import { cn } from "../../utils/cn";

/**
 * Question renderers — Stage 5.
 *
 * One accessible renderer per Stage 4 listening question-type family:
 *   mcq (radio + checkbox), matching (selects), plan_map_labelling (image +
 *   labelled fields), and the completion family (form / note / table /
 *   flow-chart / sentence / short-answer layouts driven by layout_hint).
 *
 * Every renderer is fully keyboard accessible, labels each numbered unit,
 * and never invents content: the structure comes from the Stage 4 bank.
 */

export interface RendererProps {
  question: ListeningExamQuestion;
  response: ListeningResponse | null;
  /** item-id -> displayed question number (completions/matching expand). */
  numbering: Record<string, number>;
  onChange: (next: ListeningResponse) => void;
  disabled?: boolean;
}

const inputClasses =
  "w-full rounded-md border border-border bg-panel-secondary px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/30 disabled:opacity-55";

function asCompletion(content: unknown): {
  items: { id: string; prompt?: string; label?: string; word_limit?: number }[];
  instructions?: string;
  layout_hint?: string;
  image_ref?: string;
} {
  const c = (content ?? {}) as Record<string, unknown>;
  return {
    items: Array.isArray(c.items) ? (c.items as never) : [],
    instructions: typeof c.instructions === "string" ? c.instructions : undefined,
    layout_hint: typeof c.layout_hint === "string" ? c.layout_hint : undefined,
    image_ref: typeof c.image_ref === "string" ? c.image_ref : undefined,
  };
}

function BlankField({
  id,
  number,
  value,
  onChange,
  disabled,
  wordLimit,
  ariaLabel,
}: {
  id: string;
  number: number;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  wordLimit?: number;
  ariaLabel: string;
}) {
  return (
    <span className="inline-flex items-baseline gap-2">
      <span
        className="inline-flex h-6 min-w-6 flex-none items-center justify-center rounded-full bg-accent/15 px-2 text-xs font-semibold text-accent"
        aria-hidden="true"
      >
        {number}
      </span>
      <input
        id={`blank-${id}`}
        name={`blank-${id}`}
        aria-label={ariaLabel}
        value={value}
        disabled={disabled}
        maxLength={120}
        onChange={(e) => onChange(e.target.value)}
        placeholder={wordLimit ? `${wordLimit} word${wordLimit > 1 ? "s" : ""} max` : "Your answer"}
        className={cn(inputClasses, "inline-block min-w-40 max-w-64 py-1.5")}
      />
    </span>
  );
}

// ---------------------------------------------------------------------------
// MCQ (single + multiple correct)
// ---------------------------------------------------------------------------

export function McqView({ question, response, onChange, disabled }: RendererProps) {
  const content = (question.content ?? {}) as {
    prompt?: string;
    options?: string[];
    multiple?: boolean;
  };
  const options = content.options ?? [];
  const multiple = content.multiple === true;

  if (multiple) {
    const selected = (response && "selected_indices" in response ? response.selected_indices : null) ?? [];
    function toggle(index: number) {
      const next = selected.includes(index)
        ? selected.filter((i) => i !== index)
        : [...selected, index].sort((a, b) => a - b);
      onChange({ selected_indices: next });
    }
    return (
      <fieldset className="flex flex-col gap-2" disabled={disabled}>
        <legend className="text-sm font-medium text-text-primary">
          {content.prompt}
          <span className="ml-2 text-xs text-text-secondary">
            Select all correct answers.
          </span>
        </legend>
        {options.map((option, index) => (
          <label
            key={index}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm transition-colors",
              selected.includes(index)
                ? "border-accent/60 bg-accent/10 text-text-primary"
                : "border-border bg-panel-secondary text-text-secondary hover:border-accent/40",
            )}
          >
            <input
              type="checkbox"
              className="h-4 w-4 accent-[#C9F36A]"
              checked={selected.includes(index)}
              onChange={() => toggle(index)}
              disabled={disabled}
              aria-label={option}
            />
            <span>{option}</span>
          </label>
        ))}
      </fieldset>
    );
  }

  const selected = response && "selected_index" in response ? response.selected_index : null;
  return (
    <fieldset className="flex flex-col gap-2" disabled={disabled}>
      <legend className="text-sm font-medium text-text-primary">{content.prompt}</legend>
      {options.map((option, index) => (
        <label
          key={index}
          className={cn(
            "flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm transition-colors",
            selected === index
              ? "border-accent/60 bg-accent/10 text-text-primary"
              : "border-border bg-panel-secondary text-text-secondary hover:border-accent/40",
          )}
        >
          <input
            type="radio"
            name={`mcq-${question.question_id}`}
            className="h-4 w-4 accent-[#C9F36A]"
            checked={selected === index}
            onChange={() => onChange({ selected_index: index })}
            disabled={disabled}
            aria-label={option}
          />
          <span>{option}</span>
        </label>
      ))}
    </fieldset>
  );
}

// ---------------------------------------------------------------------------
// Matching
// ---------------------------------------------------------------------------

export function MatchingView({ question, response, numbering, onChange, disabled }: RendererProps) {
  const content = (question.content ?? {}) as {
    items?: { id: string; text?: string }[];
    options?: { id: string; text?: string }[];
    instructions?: string;
  };
  const items = content.items ?? [];
  const options = content.options ?? [];
  const mapping = (response && "mapping" in response ? response.mapping : null) ?? {};

  return (
    <div className="flex flex-col gap-4">
      {content.instructions ? (
        <p className="text-xs text-text-secondary">{content.instructions}</p>
      ) : null}
      {items.map((item) => (
        <div key={item.id} className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
          <span className="inline-flex h-6 min-w-6 flex-none items-center justify-center rounded-full bg-accent/15 px-2 text-xs font-semibold text-accent" aria-hidden="true">
            {numbering[item.id] ?? "?"}
          </span>
          <span className="flex-1 text-sm text-text-primary">{item.text}</span>
          <select
            aria-label={`Answer for: ${item.text ?? item.id}`}
            value={mapping[item.id] ?? ""}
            disabled={disabled}
            onChange={(e) => onChange({ mapping: { ...mapping, [item.id]: e.target.value } })}
            className="h-9 w-full rounded-md border border-border bg-panel-secondary px-3 text-sm text-text-primary focus:border-accent/60 focus:outline-none sm:w-56"
          >
            <option value="">Choose…</option>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.text}
              </option>
            ))}
          </select>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Plan / map labelling
// ---------------------------------------------------------------------------

export function PlanMapLabellingView(props: RendererProps) {
  const content = asCompletion(props.question.content);
  return (
    <div className="flex flex-col gap-4">
      {content.image_ref ? (
        <PlanMapImage imageRef={content.image_ref} />
      ) : null}
      <CompletionItemsView {...props} variant="list" />
    </div>
  );
}

function PlanMapImage({ imageRef }: { imageRef: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    setFailed(false);
    import("../../lib/listening/api")
      .then(({ getListeningImageSignedUrl }) => getListeningImageSignedUrl(imageRef))
      .then((res) => {
        if (alive) setUrl(res.ok ? res.data : null);
        if (alive && !res.ok) setFailed(true);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [imageRef]);

  if (failed) {
    return (
      <p className="rounded-md border border-border bg-panel-secondary p-3 text-xs text-text-secondary">
        The map/diagram image could not be loaded. The answer fields below still work.
      </p>
    );
  }
  if (!url) {
    return <div className="h-40 animate-pulse rounded-md bg-panel-secondary" aria-hidden="true" />;
  }
  return (
    <img
      src={url}
      alt="Map or plan referenced by this section"
      className="max-h-96 w-auto max-w-full rounded-md border border-border bg-white object-contain"
    />
  );
}

// ---------------------------------------------------------------------------
// Completion family (form / note / table / flow-chart / sentence / short)
// ---------------------------------------------------------------------------

export function CompletionView(props: RendererProps) {
  const content = asCompletion(props.question.content);
  const hint = content.layout_hint;
  if (hint === "table") return <CompletionItemsView {...props} variant="table" />;
  if (hint === "flow_chart") return <CompletionItemsView {...props} variant="flow" />;
  return <CompletionItemsView {...props} variant="form" />;
}

function CompletionItemsView({
  question,
  response,
  numbering,
  onChange,
  disabled,
  variant,
}: RendererProps & { variant: "form" | "table" | "flow" | "list" }) {
  const content = asCompletion(question.content);
  const blanks = (response && "blanks" in response ? response.blanks : null) ?? {};

  function setBlank(id: string, value: string) {
    onChange({ blanks: { ...blanks, [id]: value } });
  }

  const rows = content.items.map((item) => {
    const number = numbering[item.id] ?? question.question_number;
    const field = (
      <BlankField
        id={item.id}
        number={number}
        value={blanks[item.id] ?? ""}
        onChange={(v) => setBlank(item.id, v)}
        disabled={disabled}
        wordLimit={item.word_limit}
        ariaLabel={`Answer ${number}: ${item.prompt ?? item.label ?? ""}`}
      />
    );
    const cue = item.prompt ?? item.label ?? "";
    return { item, number, field, cue };
  });

  if (variant === "table") {
    return (
      <div className="flex flex-col gap-2">
        {content.instructions ? (
          <p className="text-xs text-text-secondary">{content.instructions}</p>
        ) : null}
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full min-w-80 border-collapse text-sm">
            <thead>
              <tr className="bg-panel-secondary text-left text-xs uppercase tracking-wide text-text-secondary">
                <th scope="col" className="px-3 py-2">No.</th>
                <th scope="col" className="px-3 py-2">Detail</th>
                <th scope="col" className="px-3 py-2">Answer</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ item, number, field, cue }) => (
                <tr key={item.id} className="border-t border-border">
                  <td className="px-3 py-2 text-xs font-semibold text-accent">{number}</td>
                  <td className="px-3 py-2 text-text-primary">{cue}</td>
                  <td className="px-3 py-2">{field}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (variant === "flow") {
    return (
      <div className="flex flex-col gap-2">
        {content.instructions ? (
          <p className="text-xs text-text-secondary">{content.instructions}</p>
        ) : null}
        {rows.map(({ item, field, cue }, index) => (
          <div key={item.id}>
            <div className="flex flex-col gap-2 rounded-md border border-border bg-panel-secondary p-3 sm:flex-row sm:items-center">
              <span className="flex-1 text-sm text-text-primary">{cue}</span>
              {field}
            </div>
            {index < rows.length - 1 ? (
              <div className="ml-6 h-4 w-px bg-border" aria-hidden="true" />
            ) : null}
          </div>
        ))}
      </div>
    );
  }

  // form / notes / sentence / list — labelled prompt lines with inline blanks
  return (
    <div className="flex flex-col gap-3">
      {content.instructions ? (
        <p className="text-xs text-text-secondary">{content.instructions}</p>
      ) : null}
      {rows.map(({ item, field, cue }) => (
        <p key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-text-primary">
          <span>{cue}</span>
          {field}
        </p>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dispatcher
// ---------------------------------------------------------------------------

export function ListeningQuestionRenderer(props: RendererProps) {
  switch (props.question.question_type) {
    case "mcq":
      return <McqView {...props} />;
    case "matching":
      return <MatchingView {...props} />;
    case "plan_map_labelling":
      return <PlanMapLabellingView {...props} />;
    case "form_completion":
    case "note_completion":
    case "table_completion":
    case "flow_chart_completion":
    case "sentence_completion":
    case "short_answer":
      return <CompletionView {...props} />;
    default:
      return (
        <p className="rounded-md border border-border bg-panel-secondary p-3 text-sm text-text-secondary">
          This question type is not part of the listening module and cannot be
          rendered here.
        </p>
      );
  }
}
