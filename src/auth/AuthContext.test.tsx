import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { AuthProvider, useAuth } from "./AuthContext";
import type { Profile } from "../types/auth";

/**
 * AuthProvider behaviour tests with the Supabase client module mocked out.
 * They cover the full Stage 2 state machine: loading -> unauthenticated /
 * checking-access -> authorized / denied / error, the auth event listener
 * (synchronous-only, no deadlocks), sign-in initiation, sign-out, session
 * restoration and the missing-configuration path.
 */

const { authApi, rpcApi, fromApi, emitAuthEvent, mockState } = vi.hoisted(() => {
  const listeners: Array<(event: string, session: unknown) => void> = [];
  const authApi = {
    getSession: vi.fn(),
    onAuthStateChange: vi.fn(
      (callback: (event: string, session: unknown) => void) => {
        listeners.push(callback);
        return {
          data: {
            subscription: {
              unsubscribe: () => {
                const index = listeners.indexOf(callback);
                if (index >= 0) {
                  listeners.splice(index, 1);
                }
              },
            },
          },
        };
      },
    ),
    signInWithOAuth: vi.fn(),
    signOut: vi.fn(),
  };
  return {
    authApi,
    rpcApi: vi.fn(),
    fromApi: vi.fn(),
    emitAuthEvent: (event: string, session: unknown) => {
      for (const callback of [...listeners]) {
        callback(event, session);
      }
    },
    mockState: { configured: true },
  };
});

vi.mock("../lib/supabase/client", () => ({
  getSupabaseClient: () =>
    mockState.configured
      ? { auth: authApi, rpc: rpcApi, from: fromApi }
      : null,
  resetSupabaseClientForTests: () => {},
}));

const OWNER_SESSION = {
  access_token: "test-access-token",
  token_type: "bearer",
  expires_in: 3600,
  expires_at: 9999999999,
  user: {
    id: "a0000000-0000-0000-0000-000000000001",
    email: "owner@example.com",
    aud: "authenticated",
    user_metadata: {},
    app_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
  },
} as unknown as Session;

const PROFILE: Profile = {
  id: "a0000000-0000-0000-0000-000000000001",
  email: "owner@example.com",
  full_name: "Lab Owner",
  avatar_url: "https://example.com/avatar.png",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

/** Builds a from("profiles")…maybeSingle() query chain mock. */
function mockProfileQuery(
  profile: Profile | null,
  error: { message: string } | null = null,
) {
  fromApi.mockImplementation(() => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      maybeSingle: () => Promise.resolve({ data: profile, error }),
    };
    return chain;
  });
}

function AuthProbe() {
  const auth = useAuth();
  const [signInResult, setSignInResult] = useState<string>("none");
  return (
    <div>
      <span data-testid="auth-status">{auth.status}</span>
      <span data-testid="auth-role">{auth.role ?? "none"}</span>
      <span data-testid="auth-profile">
        {auth.profile ? auth.profile.email : "none"}
      </span>
      <span data-testid="auth-denial">{auth.denialReason ?? "none"}</span>
      <span data-testid="auth-error">{auth.errorMessage ?? "none"}</span>
      <span data-testid="auth-configured">{String(auth.isConfigured)}</span>
      <span data-testid="signin-result">{signInResult}</span>
      <button
        type="button"
        onClick={() =>
          void auth.signInWithGoogle().then((result) => {
            setSignInResult(result.ok ? "ok" : (result.error ?? "error"));
          })
        }
      >
        Start Google sign-in
      </button>
      <button type="button" onClick={() => void auth.signOut()}>
        Sign out
      </button>
    </div>
  );
}

function renderProvider() {
  return render(
    <AuthProvider>
      <AuthProbe />
    </AuthProvider>,
  );
}

beforeEach(() => {
  mockState.configured = true;
  authApi.getSession.mockResolvedValue({ data: { session: null }, error: null });
  authApi.signInWithOAuth.mockResolvedValue({ data: {}, error: null });
  authApi.signOut.mockResolvedValue({ error: null });
  rpcApi.mockResolvedValue({ data: [], error: null });
  mockProfileQuery(PROFILE);
});

describe("AuthContext — the Stage 2 authentication state machine", () => {
  it("an unauthenticated visitor reaches the unauthenticated state without any access query", async () => {
    renderProvider();
    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe(
        "unauthenticated",
      ),
    );
    expect(rpcApi).not.toHaveBeenCalled();
  });

  it("an approved owner session is authorized with profile and role", async () => {
    authApi.getSession.mockResolvedValue({
      data: { session: OWNER_SESSION },
      error: null,
    });
    rpcApi.mockResolvedValue({
      data: [{ approved: true, role: "owner", status: "active" }],
      error: null,
    });

    renderProvider();
    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe("authorized"),
    );
    expect(screen.getByTestId("auth-role").textContent).toBe("owner");
    expect(screen.getByTestId("auth-profile").textContent).toBe(
      "owner@example.com",
    );
    expect(rpcApi).toHaveBeenCalledWith("get_my_access");
  });

  it("an approved student session is authorized with the student role", async () => {
    authApi.getSession.mockResolvedValue({
      data: { session: OWNER_SESSION },
      error: null,
    });
    rpcApi.mockResolvedValue({
      data: [{ approved: true, role: "student", status: "active" }],
      error: null,
    });

    renderProvider();
    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe("authorized"),
    );
    expect(screen.getByTestId("auth-role").textContent).toBe("student");
  });

  it("a session whose email is not approved is denied with reason not-approved", async () => {
    authApi.getSession.mockResolvedValue({
      data: { session: OWNER_SESSION },
      error: null,
    });
    // Empty result = the database found no allowlist entry.
    rpcApi.mockResolvedValue({ data: [], error: null });

    renderProvider();
    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe("denied"),
    );
    expect(screen.getByTestId("auth-denial").textContent).toBe("not-approved");
    expect(screen.getByTestId("auth-profile").textContent).toBe("none");
  });

  it("a suspended session is denied with reason suspended", async () => {
    authApi.getSession.mockResolvedValue({
      data: { session: OWNER_SESSION },
      error: null,
    });
    rpcApi.mockResolvedValue({
      data: [{ approved: true, role: "student", status: "suspended" }],
      error: null,
    });

    renderProvider();
    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe("denied"),
    );
    expect(screen.getByTestId("auth-denial").textContent).toBe("suspended");
  });

  it("an access-check failure surfaces a safe error message (no tokens)", async () => {
    authApi.getSession.mockResolvedValue({
      data: { session: OWNER_SESSION },
      error: null,
    });
    rpcApi.mockResolvedValue({
      data: null,
      error: { message: "Database error saving new user" },
    });

    renderProvider();
    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe("error"),
    );
    expect(screen.getByTestId("auth-error").textContent).toMatch(
      /not approved/i,
    );
    expect(screen.getByTestId("auth-error").textContent).not.toMatch(/token/i);
  });

  it("a signed-in but profile-less account is denied, never authorized", async () => {
    authApi.getSession.mockResolvedValue({
      data: { session: OWNER_SESSION },
      error: null,
    });
    rpcApi.mockResolvedValue({
      data: [{ approved: true, role: "owner", status: "active" }],
      error: null,
    });
    mockProfileQuery(null);

    renderProvider();
    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe("denied"),
    );
    expect(screen.getByTestId("auth-denial").textContent).toBe(
      "missing-profile",
    );
  });

  it("a profile query failure surfaces an error state", async () => {
    authApi.getSession.mockResolvedValue({
      data: { session: OWNER_SESSION },
      error: null,
    });
    rpcApi.mockResolvedValue({
      data: [{ approved: true, role: "owner", status: "active" }],
      error: null,
    });
    mockProfileQuery(null, { message: "permission denied" });

    renderProvider();
    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe("error"),
    );
  });

  it("restores a persisted session after a simulated reload", async () => {
    // A stored session means getSession() resolves with it on mount.
    authApi.getSession.mockResolvedValue({
      data: { session: OWNER_SESSION },
      error: null,
    });
    rpcApi.mockResolvedValue({
      data: [{ approved: true, role: "owner", status: "active" }],
      error: null,
    });

    renderProvider();
    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe("authorized"),
    );
    expect(rpcApi).toHaveBeenCalledTimes(1);
  });

  it("authorizes on a SIGNED_IN event without any await inside the event callback", async () => {
    // No stored session at first: the app starts unauthenticated.
    renderProvider();
    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe(
        "unauthenticated",
      ),
    );

    rpcApi.mockResolvedValue({
      data: [{ approved: true, role: "owner", status: "active" }],
      error: null,
    });
    act(() => {
      emitAuthEvent("SIGNED_IN", OWNER_SESSION);
    });

    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe("authorized"),
    );
  });

  it("does not re-run the access check for duplicate sign-in events or token refreshes of the same user", async () => {
    authApi.getSession.mockResolvedValue({
      data: { session: OWNER_SESSION },
      error: null,
    });
    rpcApi.mockResolvedValue({
      data: [{ approved: true, role: "owner", status: "active" }],
      error: null,
    });

    renderProvider();
    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe("authorized"),
    );
    expect(rpcApi).toHaveBeenCalledTimes(1);

    // A duplicate SIGNED_IN with a NEW session object but the SAME user.
    act(() => {
      emitAuthEvent("SIGNED_IN", { ...OWNER_SESSION });
    });
    // A silent token refresh of the same user.
    act(() => {
      emitAuthEvent("TOKEN_REFRESHED", {
        ...OWNER_SESSION,
        access_token: "refreshed-token",
      });
    });

    expect(rpcApi).toHaveBeenCalledTimes(1);
  });

  it("returns to the unauthenticated state on a SIGNED_OUT event", async () => {
    authApi.getSession.mockResolvedValue({
      data: { session: OWNER_SESSION },
      error: null,
    });
    rpcApi.mockResolvedValue({
      data: [{ approved: true, role: "owner", status: "active" }],
      error: null,
    });

    renderProvider();
    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe("authorized"),
    );

    act(() => {
      emitAuthEvent("SIGNED_OUT", null);
    });

    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe(
        "unauthenticated",
      ),
    );
    expect(screen.getByTestId("auth-profile").textContent).toBe("none");
  });

  it("sign out clears protected in-memory state only after success", async () => {
    authApi.getSession.mockResolvedValue({
      data: { session: OWNER_SESSION },
      error: null,
    });
    rpcApi.mockResolvedValue({
      data: [{ approved: true, role: "owner", status: "active" }],
      error: null,
    });

    const user = userEvent.setup();
    renderProvider();
    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe("authorized"),
    );

    await user.click(screen.getByRole("button", { name: "Sign out" }));

    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe(
        "unauthenticated",
      ),
    );
    expect(authApi.signOut).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("auth-profile").textContent).toBe("none");
  });

  it("a failed sign out keeps the session and reports the error", async () => {
    authApi.getSession.mockResolvedValue({
      data: { session: OWNER_SESSION },
      error: null,
    });
    rpcApi.mockResolvedValue({
      data: [{ approved: true, role: "owner", status: "active" }],
      error: null,
    });
    authApi.signOut.mockResolvedValue({
      error: { message: "network unreachable" },
    });

    const user = userEvent.setup();
    renderProvider();
    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe("authorized"),
    );

    await user.click(screen.getByRole("button", { name: "Sign out" }));
    await expect
      .poll(() => screen.getByTestId("auth-status").textContent, {
        timeout: 500,
      })
      .toBe("authorized");
    expect(screen.getByTestId("auth-profile").textContent).toBe(
      "owner@example.com",
    );
  });

  it("starts the Google OAuth flow with the app origin as redirect target", async () => {
    const user = userEvent.setup();
    renderProvider();
    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe(
        "unauthenticated",
      ),
    );

    await user.click(
      screen.getByRole("button", { name: "Start Google sign-in" }),
    );

    await expect
      .poll(() => screen.getByTestId("signin-result").textContent)
      .toBe("ok");
    expect(authApi.signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}`,
      },
    });
  });

  it("maps a provider failure to a safe, actionable message", async () => {
    authApi.signInWithOAuth.mockResolvedValue({
      data: null,
      error: { message: "Provider not enabled" },
    });

    const user = userEvent.setup();
    renderProvider();
    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe(
        "unauthenticated",
      ),
    );

    await user.click(
      screen.getByRole("button", { name: "Start Google sign-in" }),
    );

    await expect
      .poll(() => screen.getByTestId("signin-result").textContent)
      .toMatch(/not enabled/i);
  });

  it("a network failure during the initial lookup stays unauthenticated (no crash)", async () => {
    authApi.getSession.mockRejectedValue(new Error("offline"));

    renderProvider();
    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe(
        "unauthenticated",
      ),
    );
  });

  it("a missing Supabase configuration yields the configuration error state", async () => {
    mockState.configured = false;

    renderProvider();
    await waitFor(() =>
      expect(screen.getByTestId("auth-status").textContent).toBe("error"),
    );
    expect(screen.getByTestId("auth-configured").textContent).toBe("false");
    expect(screen.getByTestId("auth-error").textContent).toMatch(
      /not configured/i,
    );
  });
});
