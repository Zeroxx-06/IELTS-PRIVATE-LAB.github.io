import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ProtectedRoute } from "./ProtectedRoute";
import type { AuthContextValue } from "./AuthContext";

/**
 * Route-gate tests. useAuth() is mocked so each state machine position can
 * be produced directly: the gate must never leak protected content while
 * loading/checking, must send unauthenticated visitors to /login, must show
 * the access-denied page in place (no redirect loops), and must offer a
 * real retry + exit on errors.
 */

const { mockState } = vi.hoisted(() => ({
  mockState: { value: null as AuthContextValue | null },
}));

vi.mock("./AuthContext", () => ({
  useAuth: () => mockState.value,
}));

const { refreshProfile, signOut } = vi.hoisted(() => ({
  refreshProfile: vi.fn(async () => undefined),
  signOut: vi.fn(async () => ({ ok: true, error: null })),
}));

const baseAuth = (overrides: Partial<AuthContextValue>): AuthContextValue => ({
  status: "loading",
  session: null,
  user: null,
  profile: null,
  role: null,
  denialReason: null,
  errorMessage: null,
  isConfigured: true,
  signInWithGoogle: vi.fn(async () => ({ ok: true, error: null })),
  signOut,
  refreshProfile,
  ...overrides,
});

function renderGate(path = "/listening") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<div>login-page-marker</div>} />
        <Route
          path="*"
          element={
            <ProtectedRoute>
              <div>protected-content-marker</div>
            </ProtectedRoute>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  refreshProfile.mockClear();
  signOut.mockClear();
});

describe("ProtectedRoute — the private route gate", () => {
  it("shows a neutral gate screen and NO protected content while loading", () => {
    mockState.value = baseAuth({ status: "loading" });
    renderGate();
    expect(screen.getByText(/starting ielts lab/i)).toBeInTheDocument();
    expect(screen.queryByText("protected-content-marker")).not.toBeInTheDocument();
  });

  it("shows the access check state and NO protected content while checking", () => {
    mockState.value = baseAuth({ status: "checking-access" });
    renderGate();
    expect(screen.getByText(/checking your private access/i)).toBeInTheDocument();
    expect(screen.queryByText("protected-content-marker")).not.toBeInTheDocument();
  });

  it("redirects unauthenticated visitors to /login", () => {
    mockState.value = baseAuth({ status: "unauthenticated" });
    renderGate();
    expect(screen.getByText("login-page-marker")).toBeInTheDocument();
    expect(screen.queryByText("protected-content-marker")).not.toBeInTheDocument();
  });

  it("renders the access-denied page in place for refused sessions (no redirect loop)", () => {
    mockState.value = baseAuth({
      status: "denied",
      denialReason: "not-approved",
      user: { email: "stranger@example.com" } as AuthContextValue["user"],
    });
    renderGate();
    expect(screen.getByRole("heading", { name: "Access denied" })).toBeInTheDocument();
    expect(screen.getByText(/not on the private access list/i)).toBeInTheDocument();
    expect(screen.queryByText("protected-content-marker")).not.toBeInTheDocument();
  });

  it("shows a recovery screen on errors with a working retry", async () => {
    mockState.value = baseAuth({
      status: "error",
      errorMessage: "Could not reach the authentication service.",
    });
    const user = userEvent.setup();
    renderGate();

    expect(screen.getByText("Connection problem")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(refreshProfile).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("protected-content-marker")).not.toBeInTheDocument();
  });

  it("renders protected content only when authorized", () => {
    mockState.value = baseAuth({
      status: "authorized",
      profile: {
        id: "a0000000-0000-0000-0000-000000000001",
        email: "owner@example.com",
        full_name: "Lab Owner",
        avatar_url: null,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
      role: "owner",
    });
    renderGate();
    expect(screen.getByText("protected-content-marker")).toBeInTheDocument();
  });
});
