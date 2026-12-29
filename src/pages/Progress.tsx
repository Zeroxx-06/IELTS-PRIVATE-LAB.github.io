import { Link } from "react-router-dom";
import { BookOpen, ClipboardList, PenLine, TrendingUp } from "lucide-react";
import { usePageTitle } from "../hooks/usePageTitle";
import { useAuth } from "../auth/AuthContext";
import { usePreferences } from "../hooks/usePreferences";
import { PageHeader } from "../components/ui/PageHeader";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/Card";
import { EmptyState } from "../components/ui/EmptyState";
import { TEST_TYPE_LABELS } from "../utils/preferences";
import { formatBand } from "../utils/preferences";
import type { TestType } from "../types/preferences";

/**
 * Progress — honest from day one. The examination engine arrives in a
 * later stage, so there are no scores yet. This page explains exactly
 * what will appear here and never invents numbers.
 */
export default function Progress() {
  usePageTitle("Progress");
  const { profile } = useAuth();
  const { row: preferencesRow } = usePreferences();

  const testType: TestType | null = preferencesRow?.test_type ?? null;
  const targetBand = typeof preferencesRow?.target_band === "number"
    ? preferencesRow.target_band
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Progress"
        description="Your scores, trends and analytics will build up here as you complete practice and examinations."
      />

      <Card>
        <CardHeader>
          <CardTitle>Completed tests</CardTitle>
          <CardDescription>
            Every finished examination will be listed here with its band
            scores.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border border-dashed border-border">
            <EmptyState
              icon={<ClipboardList className="h-5 w-5" />}
              title="No completed tests yet"
              description="Your examination history will appear here after your first test. The examination engine (timers, autosave, scoring) arrives in Stage 4."
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-accent" aria-hidden="true" />
            What will appear here
          </CardTitle>
          <CardDescription>
            Planned for the coming stages — nothing below exists yet.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-2 sm:grid-cols-2">
            {[
              {
                icon: BookOpen,
                label: "Listening and Reading results",
                detail: "Section scores and accuracy trends (Stages 5-6)",
              },
              {
                icon: PenLine,
                label: "Writing and Speaking evaluations",
                detail: "Criterion-level feedback (Stages 7-8)",
              },
              {
                icon: ClipboardList,
                label: "Full mock test history",
                detail: "Overall band per attempt (Stage 4)",
              },
              {
                icon: TrendingUp,
                label: "Progress toward your target",
                detail: "Measured against your saved goal",
              },
            ].map((item) => (
              <li
                key={item.label}
                className="flex items-start gap-3 rounded-md border border-border bg-panel-secondary px-4 py-3"
              >
                <item.icon
                  className="mt-0.5 h-4 w-4 shrink-0 text-text-secondary"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-text-primary">
                    {item.label}
                  </p>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    {item.detail}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {testType && targetBand !== null ? (
        <p className="text-sm text-text-secondary">
          {profile?.full_name?.trim() ? `${profile.full_name.trim()}, your` : "Your"}{" "}
          current goal is{" "}
          <span className="font-semibold text-text-primary">
            {formatBand(targetBand)} ({TEST_TYPE_LABELS[testType]})
          </span>
          . You can change it any time in{" "}
          <Link
            to="/preferences"
            className="font-medium text-accent underline-offset-4 hover:underline"
          >
            learning preferences
          </Link>
          .
        </p>
      ) : (
        <p className="text-sm text-text-secondary">
          <Link
            to="/preferences"
            className="font-medium text-accent underline-offset-4 hover:underline"
          >
            Set your target band
          </Link>{" "}
          so progress can be measured against a goal once tests begin.
        </p>
      )}
    </div>
  );
}
