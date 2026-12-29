import type { LucideIcon } from "lucide-react";
import {
  Headphones,
  BookOpen,
  PenLine,
  Mic,
  ClipboardList,
  CalendarDays,
  Notebook,
  Bookmark,
  TrendingUp,
  Settings,
  LayoutDashboard,
  UserRound,
  SlidersHorizontal,
  Database,
  ListMusic,
} from "lucide-react";
import type { UserRole } from "./auth";

/** The stage that will build a module, or null when the module is live in Stage 1. */
export type StageNumber = number | null;

export interface NavItem {
  id: string;
  label: string;
  path: string;
  icon: LucideIcon;
  /** Stage that builds this module — null means it exists now (Stage 1). */
  stage: StageNumber;
  description: string;
  /** When set, only these allowlist roles see the item (Stage 4 admin area). */
  roles?: UserRole[];
}

export interface NavSection {
  id: "workspace" | "practice" | "learn" | "insights";
  label: string;
  items: NavItem[];
}

/**
 * Single typed navigation configuration. The sidebar renders from this
 * config; unbuilt items show a small badge with the stage number.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    id: "workspace",
    label: "Workspace",
    items: [
      {
        id: "overview",
        label: "Overview",
        path: "/",
        icon: LayoutDashboard,
        stage: null,
        description: "Your private workspace overview",
      },
      {
        id: "profile",
        label: "My profile",
        path: "/profile",
        icon: UserRound,
        stage: null,
        description: "Your account and personal details",
      },
      {
        id: "question-bank",
        label: "Question bank",
        path: "/admin/question-bank",
        icon: Database,
        stage: null,
        roles: ["owner", "admin"],
        description: "Create and manage examination content",
      },
      {
        id: "listening-tests",
        label: "Listening tests",
        path: "/admin/listening",
        icon: ListMusic,
        stage: null,
        roles: ["owner", "admin"],
        description: "Build and publish listening examinations",
      },
    ],
  },
  {
    id: "practice",
    label: "Practice",
    items: [
      {
        id: "listening",
        label: "Listening",
        path: "/listening",
        icon: Headphones,
        stage: null,
        description: "Practice and simulated examinations.",
      },
      {
        id: "reading",
        label: "Reading",
        path: "/reading",
        icon: BookOpen,
        stage: 6,
        description: "Read faster. Find the evidence.",
      },
      {
        id: "writing",
        label: "Writing",
        path: "/writing",
        icon: PenLine,
        stage: 7,
        description: "Structure ideas with clarity.",
      },
      {
        id: "speaking",
        label: "Speaking",
        path: "/speaking",
        icon: Mic,
        stage: 8,
        description: "Speak naturally and confidently.",
      },
      {
        id: "mock-exams",
        label: "Mock Exams",
        path: "/mock-exams",
        icon: ClipboardList,
        stage: 9,
        description: "Full timed mock examinations",
      },
    ],
  },
  {
    id: "learn",
    label: "Learn",
    items: [
      {
        id: "study-plan",
        label: "Study Plan",
        path: "/study-plan",
        icon: CalendarDays,
        stage: 9,
        description: "Plan and track your preparation",
      },
      {
        id: "vocabulary",
        label: "Vocabulary",
        path: "/vocabulary",
        icon: Notebook,
        stage: 9,
        description: "Flashcards and word lists",
      },
      {
        id: "bookmarks",
        label: "Bookmarks",
        path: "/bookmarks",
        icon: Bookmark,
        stage: 9,
        description: "Saved questions and passages",
      },
    ],
  },
  {
    id: "insights",
    label: "Insights",
    items: [
      {
        id: "progress",
        label: "Progress",
        path: "/progress",
        icon: TrendingUp,
        stage: null,
        description: "Your examination history and trends",
      },
      {
        id: "preferences",
        label: "Preferences",
        path: "/preferences",
        icon: SlidersHorizontal,
        stage: null,
        description: "Test type, target band and timezone",
      },
      {
        id: "settings",
        label: "Settings",
        path: "/settings",
        icon: Settings,
        stage: null,
        description: "Account and app settings",
      },
    ],
  },
];

/** Flattened navigation items — used by the top bar and page search. */
export const NAV_ITEMS: NavItem[] = NAV_SECTIONS.flatMap((section) => section.items);

export function findNavItem(path: string): NavItem | undefined {
  const exact = NAV_ITEMS.find((item) => item.path === path);
  if (exact) {
    return exact;
  }
  // Detail pages (for example /admin/question-bank/<id>) inherit the
  // breadcrumb and title of the closest matching navigation entry.
  const prefixes = NAV_ITEMS.filter(
    (item) => item.path !== "/" && path.startsWith(`${item.path}/`),
  ).sort((a, b) => b.path.length - a.path.length);
  return prefixes[0];
}

export function findSectionLabelForItem(path: string): string {
  const section = NAV_SECTIONS.find((s) =>
    s.items.some((item) => item.path === path),
  );
  return section?.label ?? "Workspace";
}

/** The 13-stage build plan — real project information, shown on the dashboard. */
export interface BuildStage {
  stage: number;
  title: string;
  description: string;
}

export const BUILD_STAGES: BuildStage[] = [
  {
    stage: 1,
    title: "Foundation",
    description:
      "Scaffold, design system, layouts, routing and the Supabase connection layer.",
  },
  {
    stage: 2,
    title: "Database & Security",
    description:
      "SQL migrations, Row Level Security policies, Google-only sign-in with an approved-email allowlist, private storage.",
  },
  {
    stage: 3,
    title: "Dashboard & Personal Data",
    description:
      "Real student dashboard, profile management and learning preferences on the existing database tables.",
  },
  {
    stage: 4,
    title: "Question Bank & Content Management",
    description:
      "IELTS question bank database, owner/admin content management, publication workflow, versioning and import/export.",
  },
  {
    stage: 5,
    title: "Listening",
    description: "Full listening practice and examinations.",
  },
  {
    stage: 6,
    title: "Reading",
    description: "Passage-based reading practice and examinations.",
  },
  {
    stage: 7,
    title: "Writing",
    description: "Writing tasks with structured evaluation.",
  },
  {
    stage: 8,
    title: "Speaking",
    description: "Speaking practice with recording and evaluation.",
  },
  {
    stage: 9,
    title: "Mock Exams & Study Tools",
    description:
      "Full timed mock examinations built on the question bank, plus flashcards, bookmarks and study planning.",
  },
  {
    stage: 10,
    title: "Administration",
    description:
      "Admin dashboard, user management, test creation and audit logs.",
  },
  {
    stage: 11,
    title: "AI Features",
    description: "Assisted feedback and evaluation features.",
  },
  {
    stage: 12,
    title: "Master-Plan Milestone",
    description:
      "Title and scope for this stage are defined in the master development plan.",
  },
  {
    stage: 13,
    title: "Deployment",
    description:
      "Production environment configuration and Cloudflare Pages deployment.",
  },
];
