import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AccessDeniedPage } from "./AccessDenied";
import type { AuthContextValue } from "../auth/AuthContext";

/**
 * Access-denied page tests: the correct reason is explained for every denial
 * type, the caller's own email is shown for context, sign-out is real, and a
 * completed sign-out navigates back to the login screen.
 */

const { mockState } = vi.hoisted(() => ({
  mockState: {
    value: null as AuthContextValue | null,
    update: null as ((next: AuthContextValue) => void) | null,
  },
}));

vi.mock("../auth/AuthContext", () => ({
  useAuth: () => mockState.value,
}));

const { signOut } = vi.hoisted(() => ({
  signOut: vi.fn(async (): Promise<{ ok: boolean; error: string | null }> => ({
    ok: true,
    error: null,
  })),
}));

const baseAuth = (
  overrides: Partial<AuthContextValue> = {},
): AuthContextValue => ({
  status: "denied",
  session: null,
  user: null,
  profile: null,
  role: null,
  denialReason: "not-approved",
  errorMessage: null,
  isConfigured: true,
  signInWithGoogle: vi.fn(async () => ({ ok: true, error: null })),
  signOut,
  refreshProfile: vi.fn(async () => undefined),
  ...overrides,
});

/**
 * Harness that feeds the mocked context value through React state, so a
 * mocked sign-out can move the provider to "unauthenticated" exactly like
 * the real AuthProvider does — and the navigation can be observed.
 */
function renderPage(initial: AuthContextValue) {
  function Harness() {
    const [value, setValue] = useState(initial);
    mockState.value = value;
    mockState.update = setValue;
    return (
      <MemoryRouter initialEntries={["/access-denied"]}>
        <Routes>
          <Route path="/access-denied" element={<AccessDeniedPage />} />
          <Route path="/login" element={<div>login-page-marker</div>} />
        </Routes>
      </MemoryRouter>
    );
  }
  return render(<Harness />);
}

beforeEach(() => {
  signOut.mockClear();
  signOut.mockImplementation(async () => {
    mockState.update?.({
      ...baseAuth(),
      status: "unauthenticated",
    });
    return { ok: true, error: null };
  });
});

describe("AccessDeniedPage — honest denial states", () => {
  it("explains the not-approved reason and shows the signed-in email", () => {
    renderPage(
      baseAuth({
        user: { email: "stranger@example.com" } as AuthContextValue["user"],
      }),
    );

    expect(
      screen.getByRole("heading", { name: "Access denied" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/not on the private access list/i)).toBeInTheDocument();
    expect(screen.getByText(/stranger@example\.com/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /sign out/i })).toBeInTheDocument();
    expect(screen.getByText(/google authentication alone does not grant access/i)).toBeInTheDocument();
  });

  it("explains a suspension", () => {
    renderPage(baseAuth({ denialReason: "suspended" }));

    expect(
      screen.getByRole("heading", { name: "Account suspended" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/suspended by the owner/i)).toBeInTheDocument();
  });

  it("explains a missing profile", () => {
    renderPage(baseAuth({ denialReason: "missing-profile" }));

    expect(
      screen.getByRole("heading", { name: "Profile unavailable" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/private profile could not be loaded/i)).toBeInTheDocument();
  });

  it("performs a real sign out and navigates to /login on success", async () => {
    const user = userEvent.setup();
    renderPage(baseAuth());

    await user.click(screen.getByRole("button", { name: /sign out/i }));

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("login-page-marker")).toBeInTheDocument();
  });

  it("stays on the page with a safe error when sign out fails", async () => {
    signOut.mockResolvedValue({
      ok: false,
      error: "Sign out could not be completed because the request failed.",
    });
    const user = userEvent.setup();
    renderPage(baseAuth());

    await user.click(screen.getByRole("button", { name: /sign out/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /sign out could not be completed/i,
    );
    expect(
      screen.getByRole("heading", { name: "Access denied" }),
    ).toBeInTheDocument();
  });
});
