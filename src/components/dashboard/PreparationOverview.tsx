import { GraduationCap, Globe, Target, UserRound } from "lucide-react";
import { Link } from "react-router-dom";
import type { Profile } from "../../types/auth";
import type { TestType } from "../../types/preferences";
import { TEST_TYPE_LABELS } from "../../utils/preferences";
import { formatBand } from "../../utils/preferences";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/Card";
import { Skeleton } from "../ui/Skeleton";

export interface PreparationOverviewProps {
  profile: Profile;
  testType: TestType | null;
  targetBand: number | null;
  timezone: string | null;
  preferencesLoading: boolean;
  /** True when the account has no stored preferences row yet. */
  preferencesMissing: boolean;
}

function formatMemberSince(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

interface OverviewItem {
  icon: typeof GraduationCap;
  label: string;
  value: string;
  helper: string;
}

/**
 * The student's real preparation snapshot: IELTS test type, target band,
 * timezone and membership date — all read from Supabase, never invented.
 */
export function PreparationOverview({
  profile,
  testType,
  targetBand,
  timezone,
  preferencesLoading,
  preferencesMissing,
}: PreparationOverviewProps) {
  const items: Array<OverviewItem | null> = preferencesLoading
    ? [null, null, null, null]
    : [
        {
          icon: GraduationCap,
          label: "IELTS test type",
          value: testType ? TEST_TYPE_LABELS[testType] : "Not set",
          helper: testType
            ? "Saved in your learning preferences"
            : "Choose Academic or General Training",
        },
        {
          icon: Target,
          label: "Target band score",
          value: typeof targetBand === "number" ? formatBand(targetBand) : "Not set",
          helper:
            typeof targetBand === "number"
              ? "Out of a maximum 9.0"
              : "Set the band you are aiming for",
        },
        {
          icon: Globe,
          label: "Timezone",
          value: timezone ?? "Not set",
          helper: timezone
            ? "Used for all dates and times in this app"
            : "Dates and times currently use your device timezone",
        },
        {
          icon: UserRound,
          label: "Member since",
          value: profile.created_at
            ? formatMemberSince(profile.created_at)
            : "—",
          helper: "Your private, approved account",
        },
      ];

  return (
    <section aria-label="Preparation overview">
      <Card>
        <CardHeader>
          <CardTitle>Preparation overview</CardTitle>
          <CardDescription>
            Your saved study settings — update them any time in learning
            preferences.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {items.map((item, index) =>
              item === null ? (
                <div
                  key={index}
                  className="rounded-md border border-border bg-panel-secondary p-4"
                >
                  <Skeleton className="h-10 w-10 rounded-md" />
                  <Skeleton className="mt-3 h-3 w-24" />
                  <Skeleton className="mt-2 h-6 w-28" />
                  <Skeleton className="mt-2 h-3 w-32" />
                </div>
              ) : (
                <div
                  key={item.label}
                  className="rounded-md border border-border bg-panel-secondary p-4"
                >
                  <span
                    className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border bg-panel text-accent"
                    aria-hidden="true"
                  >
                    <item.icon className="h-5 w-5" />
                  </span>
                  <p className="mt-3 text-sm text-text-secondary">{item.label}</p>
                  <p className="mt-1 break-words text-lg font-semibold text-text-primary">
                    {item.value}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-text-muted">
                    {item.helper}
                  </p>
                </div>
              ),
            )}
          </div>

          {preferencesMissing && !preferencesLoading ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-accent/25 bg-accent-soft px-4 py-3">
              <p className="text-sm text-text-primary">
                No learning preferences are saved yet. Set your test type,
                target band and timezone so the dashboard reflects your
                preparation.
              </p>
              <Link
                to="/preferences"
                className="rounded-sm text-sm font-medium text-accent underline-offset-4 hover:underline"
              >
                Set learning preferences
              </Link>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </section>
  );
}
