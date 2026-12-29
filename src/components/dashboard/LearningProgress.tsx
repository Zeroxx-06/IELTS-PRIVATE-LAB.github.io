import { GraduationCap } from "lucide-react";
import { Link } from "react-router-dom";
import type { TestType } from "../../types/preferences";
import { TEST_TYPE_LABELS } from "../../utils/preferences";
import { formatBand } from "../../utils/preferences";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/Card";

export interface LearningProgressProps {
  testType: TestType | null;
  targetBand: number | null;
  preferencesLoading: boolean;
}

/**
 * Learning progress — honest by design. The examination modules have not
 * been built yet, so there is nothing to measure: this section shows the
 * user's REAL goal (from their saved preferences) and a clear empty state.
 * It never invents band scores, streaks or percentages.
 */
export function LearningProgress({
  testType,
  targetBand,
  preferencesLoading,
}: LearningProgressProps) {
  return (
    <section aria-label="Learning progress">
      <Card>
        <CardHeader>
          <CardTitle>Learning progress</CardTitle>
          <CardDescription>
            Scores, trends and analytics appear after your first completed
            test (examination engine, Stage 4).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!preferencesLoading && testType && typeof targetBand === "number" ? (
            <div className="mb-2 flex flex-wrap items-center gap-2 rounded-md border border-border bg-panel-secondary px-4 py-3">
              <GraduationCap className="h-4 w-4 text-accent" aria-hidden="true" />
              <p className="text-sm text-text-primary">
                Your current goal:{" "}
                <span className="font-semibold">
                  {formatBand(targetBand)} · {TEST_TYPE_LABELS[testType]}
                </span>
              </p>
            </div>
          ) : !preferencesLoading ? (
            <p className="mb-2 text-sm text-text-secondary">
              <Link
                to="/preferences"
                className="font-medium text-accent underline-offset-4 hover:underline"
              >
                Set your target band
              </Link>{" "}
              so progress can be measured against a goal once tests begin.
            </p>
          ) : null}

          <div className="rounded-md border border-dashed border-border px-6 py-6 text-center">
            <p className="text-sm font-medium text-text-primary">
              Nothing to chart yet
            </p>
            <p className="mx-auto mt-1 max-w-md text-sm text-text-secondary">
              Listening, Reading, Writing and Speaking results arrive with the
              examination engine (Stage 4). Until your first test is completed
              there is no meaningful progress to display — and none is invented.
            </p>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
