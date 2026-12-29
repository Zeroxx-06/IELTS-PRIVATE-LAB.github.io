import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import Overview from "./Overview";
import { usePreferences } from "../hooks/usePreferences";
import type { AuthContextValue } from "../auth/AuthContext";
import type { Profile } from "../types/auth";
import type { UserPreferencesRow } from "../types/preferences";

/**
 * Dashboard behaviour tests (Stage 3):
 * - loading state shows skeletons, never fake numbers
 * - success renders the REAL name, test type and target band
 * - a missing preferences row offers the real fix, never invented values
 * - load failures show a safe message with a retry
 * - empty progress/history states are honest
 */

const { mockState } = vi.hoisted(() => ({
  mockState: {
    auth: null as AuthContextValue | null,
    prefs: null as ReturnType<typeof usePreferences> | null,
  },
}));

vi.mock("../auth/AuthContext", () => ({
  useAuth: () => mockState.auth,
}));

vi.mock("../hooks/usePreferences", () => ({
  usePreferences: () => mockState.prefs,
}));

const PROFILE: Profile = {
  id: "a0000000-0000-0000-0000-000000000001",
  email: "student@example.com",
  full_name: "Dibash",
  avatar_url: "https://lh3.example.com/avatar.png",
  created_at: "2026-01-15T00:00:00Z",
  updated_at: "2026-01-15T00:00:00Z",
};

const ROW: UserPreferencesRow = {
  user_id: "a0000000-0000-0000-0000-000000000001",
  test_type: "academic",
  target_band: 7.5,
  timezone: "Asia/Kathmandu",
  updated_at: "2026-01-15T00:00:00Z",
};

function baseAuth(): AuthContextValue {
  return {
    status: "authorized",
    session: null,
    user: null,
    profile: PROFILE,
    role: "student",
    denialReason: null,
    errorMessage: null,
    isConfigured: true,
    signInWithGoogle: vi.fn(),
    signOut: vi.fn(),
    refreshProfile: vi.fn(async () => undefined),
  } as unknown as AuthContextValue;
}

function basePrefs(): ReturnType<typeof usePreferences> {
  return {
    status: "ready",
    row: ROW,
    errorMessage: null,
    reload: vi.fn(),
    save: vi.fn(),
    saving: false,
  };
}

function renderDashboard() {
  return render(
    <MemoryRouter>
      <Overview />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mockState.auth = baseAuth();
  mockState.prefs = basePrefs();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Overview dashboard", () => {
  it("greets the user with their real first name", async () => {
    renderDashboard();
    expect(await screen.findByText(/, Dibash\.$/)).toBeInTheDocument();
  });

  it("uses the real avatar when present", () => {
    const { container } = renderDashboard();
    // alt="" marks the avatar decorative (role none), so query the DOM.
    const img = container.querySelector("img");
    expect(img?.getAttribute("src")).toBe("https://lh3.example.com/avatar.png");
  });

  it("shows the real test type and target band from preferences", async () => {
    renderDashboard();
    expect(await screen.findByText(/Target 7\.5/)).toBeInTheDocument();
    expect(screen.getAllByText(/^Academic$/i).length).toBeGreaterThan(0);
  });

  it("shows skeletons instead of numbers while preferences load", () => {
    mockState.prefs = { ...basePrefs(), status: "loading", row: null };
    const { container } = renderDashboard();
    expect(screen.getByText(/, Dibash\.$/)).toBeInTheDocument();
    expect(screen.queryByText(/Target/)).not.toBeInTheDocument();
    // No progress bars or big fake numbers while loading.
    expect(screen.queryAllByRole("progressbar")).toHaveLength(0);
    expect(container.querySelectorAll(".skeleton").length).toBeGreaterThan(0);
  });

  it("shows Not set and the real fix when no preferences row exists", async () => {
    mockState.prefs = { ...basePrefs(), row: null };
    renderDashboard();
    expect(await screen.findAllByText("Not set").then((nodes) => nodes.length)).toBeGreaterThan(0);
    expect(
      screen.getAllByText(/set your learning preferences/i).length,
    ).toBeGreaterThan(0);
    // No fake values anywhere.
    expect(screen.queryByText("7.5")).not.toBeInTheDocument();
  });

  it("shows a safe load-failure alert with a working retry", async () => {
    const reload = vi.fn();
    mockState.prefs = {
      ...basePrefs(),
      status: "error",
      row: null,
      errorMessage: "Could not reach the database.",
      reload,
    };
    renderDashboard();
    expect(
      await screen.findByText(/could not reach the database/i),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("keeps the honest empty states for progress and activity", async () => {
    renderDashboard();
    expect(await screen.findByText(/nothing to chart yet/i)).toBeInTheDocument();
    expect(
      screen.getAllByText(/no completed tests yet/i).length,
    ).toBeGreaterThan(0);
    // The single real activity entry uses the real created_at date.
    expect(screen.getByText(/became active on 15 January 2026/i)).toBeInTheDocument();
    // Demonstration badges from Stage 1/2 are gone.
    expect(screen.queryByText("Demo")).not.toBeInTheDocument();
  });

  it("links to the real module routes with future-stage labels", async () => {
    renderDashboard();
    const listening = await screen.findByRole("link", {
      name: /listening — open module/i,
    });
    expect(listening).toHaveAttribute("href", "/listening");
    // 8 quick-access modules + Study Plan/Bookmarks tools are future-stage.
    expect(screen.getAllByText(/coming in a future stage/i).length).toBe(10);
  });

  it("provides the account settings shortcut", async () => {
    renderDashboard();
    const settings = await screen.findByRole("link", {
      name: /settings — open module/i,
    });
    expect(settings).toHaveAttribute("href", "/settings");
  });
});
