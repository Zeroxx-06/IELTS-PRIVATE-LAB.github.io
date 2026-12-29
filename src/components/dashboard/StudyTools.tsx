import {
  Bookmark,
  Notebook,
  SlidersHorizontal,
  TrendingUp,
  UserRound,
  Wrench,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { DashboardLinkCard } from "./DashboardLinkCard";

interface StudyToolItem {
  title: string;
  description: string;
  icon: LucideIcon;
  to: string;
  stage: number | null;
}

/**
 * Study tools and personal-area shortcuts. Live features (Progress,
 * Profile, Preferences, Settings) show a normal arrow; tools that arrive
 * in Stage 9 carry their stage badge. Nothing is misrepresented.
 */
const STUDY_TOOLS: StudyToolItem[] = [
  {
    title: "Study Plan",
    description: "Plan sessions across the week.",
    icon: Notebook,
    to: "/study-plan",
    stage: 9,
  },
  {
    title: "Bookmarks",
    description: "Saved questions and passages.",
    icon: Bookmark,
    to: "/bookmarks",
    stage: 9,
  },
  {
    title: "Progress",
    description: "Your results, once tests begin.",
    icon: TrendingUp,
    to: "/progress",
    stage: null,
  },
  {
    title: "My profile",
    description: "Name, avatar and account details.",
    icon: UserRound,
    to: "/profile",
    stage: null,
  },
  {
    title: "Preferences",
    description: "Test type, target band, timezone.",
    icon: SlidersHorizontal,
    to: "/preferences",
    stage: null,
  },
  {
    title: "Settings",
    description: "Account information and sign out.",
    icon: Wrench,
    to: "/settings",
    stage: null,
  },
];

/** Study tools grid for the dashboard (includes the settings shortcut). */
export function StudyTools() {
  return (
    <section aria-label="Study tools">
      <h2 className="text-lg font-semibold text-text-primary">Study tools</h2>
      <p className="mt-1 text-sm text-text-secondary">
        Everything around your preparation — planning, personal data and
        account settings.
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {STUDY_TOOLS.map((tool) => (
          <DashboardLinkCard
            key={tool.title}
            title={tool.title}
            description={tool.description}
            icon={tool.icon}
            to={tool.to}
            stage={tool.stage}
          />
        ))}
      </div>
    </section>
  );
}
