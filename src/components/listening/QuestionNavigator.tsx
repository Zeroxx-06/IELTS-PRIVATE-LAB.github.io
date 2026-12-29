import { cn } from "../../utils/cn";

/**
 * Question navigator — Stage 5.
 *
 * Shows every numbered unit with its live state (answered / marked for
 * review / current) and lets the student jump anywhere. Jumping NEVER clears
 * an answer — the state lives in the parent and is only rendered here.
 */

export type UnitState = "answered" | "unanswered" | "marked" | "current";

export interface NavigatorUnit {
  questionNumber: number;
  state: UnitState;
}

function unitState(
  unitNumber: number,
  opts: {
    answeredNumbers: Set<number>;
    markedNumbers: Set<number>;
    currentNumber: number | null;
  },
): UnitState {
  if (opts.currentNumber === unitNumber) return "current";
  if (opts.markedNumbers.has(unitNumber)) return "marked";
  if (opts.answeredNumbers.has(unitNumber)) return "answered";
  return "unanswered";
}

const stateClasses: Record<UnitState, string> = {
  current: "border-accent bg-accent text-panel font-semibold",
  answered: "border-accent/50 bg-accent/15 text-accent",
  marked: "border-warning/60 bg-warning/15 text-warning",
  unanswered: "border-border bg-panel-secondary text-text-secondary",
};

const stateLabels: Record<UnitState, string> = {
  current: "current question",
  answered: "answered",
  marked: "marked for review",
  unanswered: "not answered",
};

export function QuestionNavigator({
  units,
  answeredNumbers,
  markedNumbers,
  currentNumber,
  onJump,
  disabled,
}: {
  units: { questionNumber: number }[];
  answeredNumbers: Set<number>;
  markedNumbers: Set<number>;
  currentNumber: number | null;
  onJump: (questionNumber: number) => void;
  disabled?: boolean;
}) {
  const answeredCount = units.filter((u) => answeredNumbers.has(u.questionNumber)).length;
  const markedCount = units.filter((u) => markedNumbers.has(u.questionNumber)).length;

  return (
    <nav aria-label="Question navigator" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-secondary">
        <span>
          {answeredCount}/{units.length} answered
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm border border-warning/60 bg-warning/15" aria-hidden="true" />
          {markedCount} marked
        </span>
      </div>
      <ol className="grid grid-cols-8 gap-1.5 sm:grid-cols-10">
        {units.map((unit) => {
          const state = unitState(unit.questionNumber, {
            answeredNumbers,
            markedNumbers,
            currentNumber,
          });
          return (
            <li key={unit.questionNumber}>
              <button
                type="button"
                disabled={disabled}
                aria-label={`Question ${unit.questionNumber} — ${stateLabels[state]}`}
                aria-current={state === "current" ? "true" : undefined}
                onClick={() => onJump(unit.questionNumber)}
                className={cn(
                  "h-9 w-full rounded-md border text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                  stateClasses[state],
                )}
              >
                {unit.questionNumber}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
