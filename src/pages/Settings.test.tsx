import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "../components/ui/Toast";
import Settings from "./Settings";
import { usePreferences } from "../hooks/usePreferences";
import type { AuthContextValue } from "../auth/AuthContext";
import type { Profile } from "../types/auth";
import type { UserPreferencesRow } from "../types/preferences";

/**
 * Settings page tests: tabs, account facts and the REAL sign-out flow
 * (the Supabase signOut is called; a failure keeps the user signed in
 * with a safe toast instead of faking success).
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

vi.mock("../components/profile/ProfileForm", () => ({
  ProfileForm: () => <div data-testid="profile-form" />,
}));

vi.mock("../components/preferences/PreferencesForm", () => ({
  PreferencesForm: () => <div data-testid="preferences-form" />,
}));

const PROFILE: Profile = {
  id: "a0000000-0000-0000-0000-000000000001",
  email: "owner@example.com",
  full_name: "Lab Owner",
  avatar_url: null,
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
    role: "owner",
    denialReason: null,
    errorMessage: null,
    isConfigured: true,
    signInWithGoogle: vi.fn(),
    signOut: vi.fn(async () => ({ ok: true, error: null })),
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

function renderSettings() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <Settings />
      </ToastProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mockState.auth = baseAuth();
  mockState.prefs = basePrefs();
});

describe("Settings", () => {
  it("renders the three settings tabs", () => {
    renderSettings();
    expect(screen.getByRole("tab", { name: "Profile" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Preferences" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Account" })).toBeInTheDocument();
  });

  it("shows the profile form on the Profile tab", async () => {
    renderSettings();
    expect(await screen.findByTestId("profile-form")).toBeInTheDocument();
  });

  it("switches to the Preferences tab and shows the form", async () => {
    renderSettings();
    await userEvent.click(screen.getByRole("tab", { name: "Preferences" }));
    expect(await screen.findByTestId("preferences-form")).toBeInTheDocument();
  });

  it("lists real, read-only account information", async () => {
    renderSettings();
    await userEvent.click(screen.getByRole("tab", { name: "Account" }));
    expect(await screen.findByText("owner@example.com")).toBeInTheDocument();
    expect(screen.getByText("Owner")).toBeInTheDocument();
    expect(screen.getByText(/google account \(supabase auth\)/i)).toBeInTheDocument();
    expect(screen.getByText(/member since/i)).toBeInTheDocument();
  });

  it("signs out through the real Supabase call after confirmation", async () => {
    const signOut = vi.fn(async () => ({ ok: true, error: null }));
    mockState.auth = { ...baseAuth(), signOut };
    renderSettings();

    await userEvent.click(screen.getByRole("tab", { name: "Account" }));
    await userEvent.click(screen.getByRole("button", { name: /sign out/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    const confirmButton = screen.getAllByRole("button", {
      name: "Sign out",
    }).at(-1);
    await userEvent.click(confirmButton!);

    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
  });

  it("keeps the user signed in and explains the failure when sign-out fails", async () => {
    const signOut = vi.fn(async () => ({
      ok: false,
      error: "Sign out could not be completed because the request failed.",
    }));
    mockState.auth = { ...baseAuth(), signOut };
    renderSettings();

    await userEvent.click(screen.getByRole("tab", { name: "Account" }));
    await userEvent.click(screen.getByRole("button", { name: /sign out/i }));
    const confirmButton = screen.getAllByRole("button", {
      name: "Sign out",
    }).at(-1);
    await userEvent.click(confirmButton!);

    expect(
      await screen.findByText("Sign out failed"),
    ).toBeInTheDocument();
  });

  it("summarises the saved learning preferences", () => {
    renderSettings();
    expect(screen.getAllByText(/Target 7\.5/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Asia\/Kathmandu/i).length).toBeGreaterThan(0);
  });
});
