import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AppRoutes } from "./AppRoutes";
import type { AuthContextValue } from "../auth/AuthContext";

/**
 * Routing smoke tests. A valid environment is stubbed so App-level
 * configuration gating does not intercept these tests; fetch is mocked so
 * the dashboard health check does not touch the network; the Stage 2 auth
 * state machine is mocked to a specific status per test so routing can be
 * verified for signed-in, signed-out and refused visitors.
 */

const { mockState } = vi.hoisted(() => ({
  mockState: { value: null as AuthContextValue | null },
}));

vi.mock("../auth/AuthContext", () => ({
  useAuth: () => mockState.value,
}));

// Stage 3: the dashboard reads learning preferences on mount — mock the
// data module so routing smoke tests never touch the network layer.
vi.mock("../lib/data/preferences", () => ({
  fetchMyPreferences: vi.fn().mockResolvedValue({ kind: "missing" }),
  saveMyPreferences: vi.fn(),
}));

const authorizedValue = (): AuthContextValue => ({
  status: "authorized",
  session: null,
  user: {
    id: "a0000000-0000-0000-0000-000000000001",
    email: "owner@example.com",
    aud: "authenticated",
    user_metadata: {},
    app_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
  } as AuthContextValue["user"],
  profile: {
    id: "a0000000-0000-0000-0000-000000000001",
    email: "owner@example.com",
    full_name: "Lab Owner",
    avatar_url: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
  role: "owner",
  denialReason: null,
  errorMessage: null,
  isConfigured: true,
  signInWithGoogle: vi.fn(async () => ({ ok: true, error: null })),
  signOut: vi.fn(async () => ({ ok: true, error: null })),
  refreshProfile: vi.fn(async () => undefined),
});

const unauthenticatedValue = (): AuthContextValue => ({
  ...authorizedValue(),
  status: "unauthenticated",
  profile: null,
  role: null,
  user: null,
});

const deniedValue = (): AuthContextValue => ({
  ...authorizedValue(),
  status: "denied",
  denialReason: "not-approved",
  profile: null,
  role: null,
});

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mockState.value = authorizedValue();
  vi.stubEnv("VITE_SUPABASE_URL", "https://abcdefgh.supabase.co");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_testfixture");
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, status: 200 }),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("routing smoke tests", () => {
  it("/ lands on the personalized dashboard for an approved member", async () => {
    renderAt("/");
    // The greeting contains the real profile's first name; the exact
    // time-of-day prefix varies with the clock, so it is matched loosely.
    const greeting = await screen.findByText(/, Lab\.$/);
    expect(greeting).toBeInTheDocument();
    expect(
      screen.getByText(/your private ielts preparation workspace/i),
    ).toBeInTheDocument();
  });

  it("/profile renders the dedicated profile page", async () => {
    renderAt("/profile");
    expect(
      await screen.findByRole("heading", { name: "My profile" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("owner@example.com")).toBeInTheDocument();
  });

  it("/preferences renders the learning preferences page", async () => {
    renderAt("/preferences");
    expect(
      await screen.findByRole("heading", {
        name: "Learning preferences",
        level: 1,
      }),
    ).toBeInTheDocument();
    expect(
      await screen.findByLabelText(/IELTS test type/i),
    ).toBeInTheDocument();
  });

  it("/settings renders the tabbed settings page", async () => {
    renderAt("/settings");
    expect(
      await screen.findByRole("heading", { name: "Settings" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: "Preferences" }),
    ).toBeInTheDocument();
  });

  it("/progress shows the honest no-tests empty state", async () => {
    renderAt("/progress");
    expect(
      await screen.findByText("No completed tests yet"),
    ).toBeInTheDocument();
  });

  it("/login renders the Google button and contains no password input", async () => {
    mockState.value = unauthenticatedValue();
    renderAt("/login");
    const googleButton = await screen.findByRole("button", {
      name: /continue with google/i,
    });
    expect(googleButton).toBeEnabled();
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/forgot password/i)).not.toBeInTheDocument();
  });

  it("an unauthenticated visitor to a private route is sent to /login", async () => {
    mockState.value = unauthenticatedValue();
    renderAt("/");
    expect(await screen.findByRole("button", { name: /continue with google/i })).toBeInTheDocument();
    expect(screen.queryByText(/, Lab\.$/)).not.toBeInTheDocument();
  });

  it("a refused visitor sees the access-denied page, never the app", async () => {
    mockState.value = deniedValue();
    renderAt("/reading");
    expect(await screen.findByRole("heading", { name: "Access denied" })).toBeInTheDocument();
    expect(screen.queryByText(/not built yet/i)).not.toBeInTheDocument();
  });

  it("an unknown route renders the NotFoundPage", async () => {
    renderAt("/definitely-not-a-page");
    expect(await screen.findByText(/nothing here \(404\)/i)).toBeInTheDocument();
  });

  // Stage 5 made Listening live: the route now renders the real module
  // (published tests + attempts), NOT the under-construction stub.
  it("/listening renders the live Stage 5 module home", async () => {
    renderAt("/listening");
    expect(await screen.findByText("Available tests")).toBeInTheDocument();
    expect(screen.getByText("Your previous attempts")).toBeInTheDocument();
    expect(screen.queryByText(/not built yet/i)).not.toBeInTheDocument();
  });
});
