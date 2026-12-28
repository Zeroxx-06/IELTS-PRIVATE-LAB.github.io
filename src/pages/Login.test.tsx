import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Login from "./Login";
import type { AuthContextValue } from "../auth/AuthContext";

/**
 * Login page tests: Google-only sign-in UI, honest loading/error states,
 * OAuth callback error handling, zero other providers, and safe behaviour
 * for authorized / denied / unconfigured situations.
 */

const { mockState } = vi.hoisted(() => ({
  mockState: { value: null as AuthContextValue | null },
}));

vi.mock("../auth/AuthContext", () => ({
  useAuth: () => mockState.value,
}));

const { signInWithGoogle, signOut } = vi.hoisted(() => ({
  signInWithGoogle: vi.fn(
    async (): Promise<{ ok: boolean; error: string | null }> => ({
      ok: true,
      error: null,
    }),
  ),
  signOut: vi.fn(async (): Promise<{ ok: boolean; error: string | null }> => ({
    ok: true,
    error: null,
  })),
}));

const baseAuth = (
  overrides: Partial<AuthContextValue> = {},
): AuthContextValue => ({
  status: "unauthenticated",
  session: null,
  user: null,
  profile: null,
  role: null,
  denialReason: null,
  errorMessage: null,
  isConfigured: true,
  signInWithGoogle,
  signOut,
  refreshProfile: vi.fn(async () => undefined),
  ...overrides,
});

function renderLogin(path = "/login") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<div>dashboard-marker</div>} />
        <Route path="/access-denied" element={<div>denied-marker</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  signInWithGoogle.mockClear();
  signInWithGoogle.mockResolvedValue({ ok: true, error: null });
  signOut.mockClear();
  signOut.mockResolvedValue({ ok: true, error: null });
});

describe("Login — the single public entry point", () => {
  it("shows the private branding, the Google button and the invitation notice", () => {
    mockState.value = baseAuth();
    renderLogin();

    expect(screen.getByText("Your private learning space.")).toBeInTheDocument();
    // The wordmark subtitle AND the badge both say "Private Edition".
    expect(screen.getAllByText(/private edition/i).length).toBeGreaterThan(0);
    expect(
      screen.getByRole("button", { name: /continue with google/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/only accounts approved by the owner can sign in/i),
    ).toBeInTheDocument();
  });

  it("contains no email/password fields, no registration and no other providers", () => {
    mockState.value = baseAuth();
    renderLogin();

    expect(screen.queryByLabelText(/email/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/create account/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/sign up/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/github/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/facebook/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/forgot password/i)).not.toBeInTheDocument();
  });

  it("starts the real Google OAuth flow and never claims an instant success", async () => {
    mockState.value = baseAuth();
    const user = userEvent.setup();
    renderLogin();

    await user.click(
      screen.getByRole("button", { name: /continue with google/i }),
    );

    expect(signInWithGoogle).toHaveBeenCalledTimes(1);
    // While redirecting: busy state + honest wording, no "signed in" claim.
    expect(screen.getByText(/redirecting to google/i)).toBeInTheDocument();
    expect(screen.queryByText(/signed in successfully/i)).not.toBeInTheDocument();
  });

  it("shows a safe error when the OAuth flow cannot be started", async () => {
    signInWithGoogle.mockResolvedValue({
      ok: false,
      error: "Google sign-in is not enabled on the Supabase project yet.",
    });
    mockState.value = baseAuth();
    const user = userEvent.setup();
    renderLogin();

    await user.click(
      screen.getByRole("button", { name: /continue with google/i }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /google sign-in is not enabled/i,
    );
  });

  it("explains an OAuth callback rejection (unapproved account)", () => {
    mockState.value = baseAuth();
    renderLogin(
      "/login?error=server_error&error_description=Database%20error%20saving%20new%20user",
    );

    expect(screen.getByRole("alert")).toHaveTextContent(/not approved/i);
  });

  it("explains a cancelled Google sign-in", () => {
    mockState.value = baseAuth();
    renderLogin("/login?error=access_denied");

    expect(screen.getByRole("alert")).toHaveTextContent(/was cancelled/i);
  });

  it("sends already-authorized visitors to the app instead of showing the form", () => {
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
    renderLogin();

    expect(screen.getByText("dashboard-marker")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /continue with google/i }),
    ).not.toBeInTheDocument();
  });

  it("offers a real sign-out for a denied session instead of a redirect loop", async () => {
    mockState.value = baseAuth({
      status: "denied",
      denialReason: "not-approved",
      user: { email: "stranger@example.com" } as AuthContextValue["user"],
    });
    const user = userEvent.setup();
    renderLogin();

    expect(screen.getByText(/not approved for this private platform/i)).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: /sign out this session/i }),
    );
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("explains required setup when Supabase is not configured (no fake button)", () => {
    mockState.value = baseAuth({ isConfigured: false });
    renderLogin();

    expect(screen.getByText(/authentication setup required/i)).toBeInTheDocument();
    expect(screen.getByText(/VITE_SUPABASE_URL/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /continue with google/i }),
    ).not.toBeInTheDocument();
  });
});
