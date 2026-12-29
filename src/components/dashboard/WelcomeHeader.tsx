/*
 * firstNameFromProfile is exported alongside the WelcomeHeader component
 * because the dashboard page and tests share it; both belong to the same
 * welcome feature.
 */
/* eslint-disable react-refresh/only-export-components */
import { GraduationCap, Target } from "lucide-react";
import { Link } from "react-router-dom";
import { avatarInitials } from "../layout/ProfileModal";
import type { Profile, UserRole } from "../../types/auth";
import type { TestType } from "../../types/preferences";
import { TEST_TYPE_LABELS } from "../../utils/preferences";
import { formatBand } from "../../utils/preferences";
import { formatTodayIn, getSystemTimezone, greetingForTimezone } from "../../utils/timezone";
import { Badge } from "../ui/Badge";
import { Skeleton } from "../ui/Skeleton";

export interface WelcomeHeaderProps {
  profile: Profile;
  role: UserRole | null;
  /** Stored timezone preference, or null when not set / still loading. */
  timezone: string | null;
  testType: TestType | null;
  targetBand: number | null;
  /** True while the preferences row is still being loaded. */
  preferencesLoading: boolean;
}

const roleBadgeVariant: Record<string, "accent" | "neutral"> = {
  owner: "accent",
  admin: "accent",
  student: "neutral",
};

const ROLE_LABELS: Record<UserRole, string> = {
  owner: "Owner",
  admin: "Admin",
  student: "Student",
};

/** First name for the greeting, or null when there is nothing usable. */
export function firstNameFromProfile(profile: Profile | null): string | null {
  const name = profile?.full_name?.trim();
  if (name) {
    const first = name.split(/\s+/)[0];
    if (first) {
      return first;
    }
  }
  return null;
}

/**
 * Personalised dashboard welcome: real name (graceful fallback), the
 * current date in the user's stored timezone, the real avatar and the
 * real test type / target band from the database. Nothing here is
 * hardcoded — when a value is missing the UI says so and offers the fix.
 */
export function WelcomeHeader({
  profile,
  role,
  timezone,
  testType,
  targetBand,
  preferencesLoading,
}: WelcomeHeaderProps) {
  const activeTimezone = timezone ?? getSystemTimezone();
  const greeting = greetingForTimezone(activeTimezone);
  const firstName = firstNameFromProfile(profile);

  return (
    <section
      aria-label="Welcome"
      className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between"
    >
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-text-secondary">
          {formatTodayIn(activeTimezone)}
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-text-primary sm:text-4xl">
          {firstName ? `${greeting}, ${firstName}.` : `${greeting}.`}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-text-secondary sm:text-base">
          Your private IELTS preparation workspace — everything shown here is
          your own saved data.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {role ? (
            <Badge variant={roleBadgeVariant[role] ?? "neutral"}>
              {ROLE_LABELS[role]}
            </Badge>
          ) : null}
          {preferencesLoading ? (
            <>
              <Skeleton className="h-[22px] w-24 rounded-full" />
              <Skeleton className="h-[22px] w-20 rounded-full" />
            </>
          ) : testType ? (
            <Badge variant="neutral" className="gap-1.5 py-1">
              <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
              {TEST_TYPE_LABELS[testType]}
            </Badge>
          ) : null}
          {preferencesLoading ? null : typeof targetBand === "number" ? (
            <Badge variant="accent" className="gap-1.5 py-1">
              <Target className="h-3.5 w-3.5" aria-hidden="true" />
              Target {formatBand(targetBand)}
            </Badge>
          ) : null}
          {!preferencesLoading && (!testType || typeof targetBand !== "number") ? (
            <Link
              to="/preferences"
              className="text-xs font-medium text-accent underline-offset-4 hover:underline"
            >
              Set your learning preferences
            </Link>
          ) : null}
        </div>
      </div>

      {profile.avatar_url ? (
        <img
          src={profile.avatar_url}
          alt=""
          className="h-14 w-14 shrink-0 rounded-full border border-border object-cover sm:h-16 sm:w-16"
        />
      ) : (
        <span
          aria-hidden="true"
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-border bg-panel-secondary text-base font-semibold text-text-secondary sm:h-16 sm:w-16"
        >
          {avatarInitials(profile.full_name, profile.email)}
        </span>
      )}
    </section>
  );
}
