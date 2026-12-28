import {
  BookOpen,
  ClipboardList,
  Flame,
  Headphones,
  Mic,
  PenLine,
  Target,
} from "lucide-react";
import { usePageTitle } from "../hooks/usePageTitle";
import { formatToday } from "../utils/date";
import { BuildPlanCard } from "../components/shared/BuildPlanCard";
import { MilestoneCard } from "../components/shared/MilestoneCard";
import { ModuleCard } from "../components/shared/ModuleCard";
import { StatCard } from "../components/shared/StatCard";
import { StudyPlanCard } from "../components/shared/StudyPlanCard";
import { SystemStatusCard } from "../components/shared/SystemStatusCard";

/**
 * Workspace overview (dashboard). The statistics shown here are labelled
 * demonstration values — real student records and statistics arrive in
 * Stage 3. The system status card is real live data.
 */
export default function Overview() {
  usePageTitle("Overview");

  return (
    <div className="space-y-8">
      {/* Welcome section — the date is computed at render time, never hardcoded */}
      <section>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-text-secondary">
          {formatToday()}
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-text-primary sm:text-4xl">
          Make every practice session count.
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-text-secondary sm:text-base">
          A focused space to prepare, practise, and see your progress — one
          session at a time.
        </p>
      </section>

      {/* Statistics cards (demonstration values, clearly labelled) */}
      <section
        aria-label="Demonstration statistics"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
      >
        <StatCard
          icon={Target}
          label="Overall Band Target"
          value="7.5"
          unit="/ 9.0"
          qualifier="IELTS Academic"
          progress={75}
          progressLabel="Progress toward the 7.5 band target (demonstration)"
        />
        <StatCard
          icon={Flame}
          label="Study Streak"
          value="6"
          unit="days"
          progress={85}
          progressLabel="This week's streak progress (demonstration)"
        />
        <StatCard
          icon={ClipboardList}
          label="Practice Completed"
          value="24"
          unit="sessions"
          progress={60}
          progressLabel="This week's practice progress (demonstration)"
          className="sm:col-span-2 xl:col-span-1"
        />
      </section>

      {/* Practice modules */}
      <section aria-label="Practice modules">
        <h2 className="text-lg font-semibold text-text-primary">
          Practice modules
        </h2>
        <p className="mt-1 text-sm text-text-secondary">
          Four skill areas, each with its own workspace. The full practice
          engines arrive in Stages 5-8; progress shown here is a
          demonstration value.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <ModuleCard
            title="Listening"
            description="Train your ear. Build accuracy."
            icon={Headphones}
            progress={42}
            to="/listening"
          />
          <ModuleCard
            title="Reading"
            description="Read faster. Find the evidence."
            icon={BookOpen}
            progress={35}
            to="/reading"
          />
          <ModuleCard
            title="Writing"
            description="Structure ideas with clarity."
            icon={PenLine}
            progress={28}
            to="/writing"
          />
          <ModuleCard
            title="Speaking"
            description="Speak naturally and confidently."
            icon={Mic}
            progress={18}
            to="/speaking"
          />
        </div>
      </section>

      {/* Study plan + milestone + live system status */}
      <section
        aria-label="Study plan and system status"
        className="grid gap-4 lg:grid-cols-3"
      >
        <div className="min-w-0 lg:col-span-2">
          <StudyPlanCard />
        </div>
        <div className="min-w-0 space-y-4">
          <MilestoneCard />
          <SystemStatusCard />
        </div>
      </section>

      {/* The real 13-stage build plan */}
      <BuildPlanCard />
    </div>
  );
}
