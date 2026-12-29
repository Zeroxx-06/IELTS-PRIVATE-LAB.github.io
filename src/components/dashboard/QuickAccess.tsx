import {
  BookOpen,
  CalendarDays,
  ClipboardList,
  Headphones,
  Layers,
  Mic,
  Notebook,
  PenLine,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { DashboardLinkCard } from "./DashboardLinkCard";

interface QuickAccessItem {
  title: string;
  description: string;
  icon: LucideIcon;
  to: string;
  stage: number;
}

/**
 * The eight study shortcuts requested for the dashboard. Every one links
 * to an existing route of the app; every underlying module is still being
 * built, so each card honestly says which future stage delivers it — none
 * of them pretend to be a working examination module.
 */
const QUICK_ACCESS_ITEMS: QuickAccessItem[] = [
  {
    title: "Listening",
    description: "Train your ear. Build accuracy.",
    icon: Headphones,
    to: "/listening",
    stage: 5,
  },
  {
    title: "Reading",
    description: "Read faster. Find the evidence.",
    icon: BookOpen,
    to: "/reading",
    stage: 6,
  },
  {
    title: "Writing",
    description: "Structure ideas with clarity.",
    icon: PenLine,
    to: "/writing",
    stage: 7,
  },
  {
    title: "Speaking",
    description: "Speak naturally and confidently.",
    icon: Mic,
    to: "/speaking",
    stage: 8,
  },
  {
    title: "Full Mock Test",
    description: "A complete timed examination.",
    icon: ClipboardList,
    to: "/mock-exams",
    stage: 9,
  },
  {
    title: "Vocabulary",
    description: "Word lists for your target band.",
    icon: Notebook,
    to: "/vocabulary",
    stage: 9,
  },
  {
    title: "Flashcards",
    description: "Repetition that makes words stick.",
    icon: Layers,
    to: "/vocabulary",
    stage: 9,
  },
  {
    title: "Study Plan",
    description: "Plan and track your preparation.",
    icon: CalendarDays,
    to: "/study-plan",
    stage: 9,
  },
];

/** Quick-access grid for the dashboard. */
export function QuickAccess() {
  return (
    <section aria-label="Quick access to IELTS modules">
      <h2 className="text-lg font-semibold text-text-primary">Quick access</h2>
      <p className="mt-1 text-sm text-text-secondary">
        Jump straight into any study area. Modules that are still being built
        say so clearly and show the stage that delivers them.
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {QUICK_ACCESS_ITEMS.map((item) => (
          <DashboardLinkCard
            key={item.title}
            title={item.title}
            description={item.description}
            icon={item.icon}
            to={item.to}
            stage={item.stage}
          />
        ))}
      </div>
    </section>
  );
}
