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
  it("/ lands on the dashboard welcome for an approved member", async () => {
    renderAt("/");
    const welcome = await screen.findByText(
      "Make every practice session count.",
    );
    expect(welcome).toBeInTheDocument();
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
    expect(screen.queryByText("Make every practice session count.")).not.toBeInTheDocument();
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

  it("/listening renders the UnderConstructionPage mentioning Stage 5", async () => {
    renderAt("/listening");
    expect(await screen.findByText(/not built yet/i)).toBeInTheDocument();
    // Exact match: the stage badge reads exactly "Stage 5".
    expect(await screen.findByText("Stage 5")).toBeInTheDocument();
  });
});
