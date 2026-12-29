import { useNavigate } from "react-router-dom";
import { ArrowRight, Target } from "lucide-react";
import type { TestType } from "../../types/preferences";
import { TEST_TYPE_LABELS } from "../../utils/preferences";
import { formatBand } from "../../utils/preferences";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";

export interface MilestoneCardProps {
  /** The user's REAL saved target band, or null when not set yet. */
  targetBand: number | null;
  /** The user's REAL saved test type, or null when not set yet. */
  testType: TestType | null;
}

/**
 * Next-milestone card showing the user's own target band from the
 * database. When no target is saved yet it says so honestly and offers
 * the real fix — it never shows a made-up number.
 */
export function MilestoneCard({ targetBand, testType }: MilestoneCardProps) {
  const navigate = useNavigate();

  if (typeof targetBand !== "number") {
    return (
      <div className="relative overflow-hidden rounded-lg border border-accent/25 bg-gradient-to-br from-panel-secondary to-panel p-6">
        <div
          className="pointer-events-none absolute -right-14 -top-14 h-44 w-44 rounded-full bg-accent-soft blur-2xl"
          aria-hidden="true"
        />
        <div className="relative">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-accent" aria-hidden="true" />
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-text-secondary">
              Next milestone
            </p>
          </div>
          <p className="mt-4 text-lg font-medium text-text-primary">
            No target band set yet
          </p>
          <p className="mt-2 text-sm text-text-secondary">
            Choose your IELTS test type and the band you are aiming for —
            progress will be measured against it once tests begin.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button
              variant="accent"
              onClick={() => navigate("/preferences")}
              rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
            >
              Set your target
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-lg border border-accent/25 bg-gradient-to-br from-panel-secondary to-panel p-6">
      <div
        className="pointer-events-none absolute -right-14 -top-14 h-44 w-44 rounded-full bg-accent-soft blur-2xl"
        aria-hidden="true"
      />
      <div className="relative">
        <div className="flex items-center gap-2">
          <Target className="h-4 w-4 text-accent" aria-hidden="true" />
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-text-secondary">
            Next milestone
          </p>
        </div>
        <p className="mt-4 tabular-nums text-5xl font-semibold tracking-tight text-accent">
          {formatBand(targetBand)}
        </p>
        <p className="mt-1 text-lg font-medium text-text-primary">
          Target band
          {testType ? (
            <span className="ml-2 text-sm text-text-secondary">
              {TEST_TYPE_LABELS[testType]}
            </span>
          ) : null}
        </p>
        <p className="mt-2 text-sm italic text-text-secondary">
          "Consistency is your quiet advantage."
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button
            variant="accent"
            onClick={() => navigate("/study-plan")}
            rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
          >
            Open Study Plan
          </Button>
          <Badge variant="neutral">Planner arrives in Stage 9</Badge>
        </div>
      </div>
    </div>
  );
}
