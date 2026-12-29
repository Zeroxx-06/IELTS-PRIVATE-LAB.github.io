import { usePageTitle } from "../hooks/usePageTitle";
import { useAuth } from "../auth/AuthContext";
import { usePreferences } from "../hooks/usePreferences";
import { LearningProgress } from "../components/dashboard/LearningProgress";
import { PreparationOverview } from "../components/dashboard/PreparationOverview";
import { QuickAccess } from "../components/dashboard/QuickAccess";
import { RecentActivity } from "../components/dashboard/RecentActivity";
import { StudyTools } from "../components/dashboard/StudyTools";
import { WelcomeHeader } from "../components/dashboard/WelcomeHeader";
import { BuildPlanCard } from "../components/shared/BuildPlanCard";
import { MilestoneCard } from "../components/shared/MilestoneCard";
import { SystemStatusCard } from "../components/shared/SystemStatusCard";

/**
 * The student dashboard (Stage 3). Every value comes from Supabase — the
 * profile and role from the Stage 2 authorization pipeline, the learning
 * preferences from public.user_preferences. Sections without data yet
 * (tests, results, streaks) show honest empty states; nothing is faked.
 */
export default function Overview() {
  usePageTitle("Overview");
  const { profile, role } = useAuth();
  const {
    status: preferencesStatus,
    row: preferencesRow,
    errorMessage,
    reload,
  } = usePreferences();

  if (!profile) {
    // The auth gate guarantees a profile for authorized sessions; this is
    // a defensive fallback, never a normal state.
    return null;
  }

  const preferencesLoading = preferencesStatus === "loading";
  const preferencesMissing = preferencesStatus === "ready" && preferencesRow === null;
  const testType = preferencesRow?.test_type ?? null;
  const targetBand = preferencesRow?.target_band ?? null;
  const timezone = preferencesRow?.timezone ?? null;

  return (
    <div className="space-y-8">
      <WelcomeHeader
        profile={profile}
        role={role}
        timezone={timezone}
        testType={testType}
        targetBand={targetBand}
        preferencesLoading={preferencesLoading}
      />

      {preferencesStatus === "error" ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3"
        >
          <p className="text-sm text-text-primary">
            {errorMessage ??
              "Your learning preferences could not be loaded — some dashboard details are unavailable."}
          </p>
          <button
            type="button"
            onClick={reload}
            className="rounded-sm text-sm font-medium text-accent underline-offset-4 hover:underline"
          >
            Try again
          </button>
        </div>
      ) : null}

      <PreparationOverview
        profile={profile}
        testType={testType}
        targetBand={targetBand}
        timezone={timezone}
        preferencesLoading={preferencesLoading}
        preferencesMissing={preferencesMissing}
      />

      {/* Goal (real) + honest empty progress state */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <LearningProgress
            testType={testType}
            targetBand={targetBand}
            preferencesLoading={preferencesLoading}
          />
        </div>
        <div className="min-w-0">
          <MilestoneCard targetBand={targetBand} testType={testType} />
        </div>
      </div>

      <QuickAccess />
      <RecentActivity createdAt={profile.created_at} />
      <StudyTools />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <BuildPlanCard />
        </div>
        <div className="min-w-0">
          <SystemStatusCard />
        </div>
      </div>
    </div>
  );
}
