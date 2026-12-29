/*
 * This file intentionally exports both the provider component and the
 * useAuth() hook — the standard React context pattern. Fast-refresh of the
 * provider re-mounts consumers, which is acceptable for an auth provider.
 */
/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { getSupabaseClient } from "../lib/supabase/client";
import {
  SUPABASE_CONFIG_ERROR_MESSAGE,
  describeAuthError,
} from "./authErrors";
import type {
  AccessCheckRow,
  AuthActionResult,
  AuthStatus,
  DenialReason,
  Profile,
  UserRole,
} from "../types/auth";

export interface AuthContextValue {
  /** Current position in the authentication state machine. */
  status: AuthStatus;
  /** The Supabase session, when one exists. */
  session: Session | null;
  /** Convenience alias for session?.user. */
  user: User | null;
  /** The user's own profile row (never another user's). */
  profile: Profile | null;
  /** Role from the protected allowlist (owner/admin/student) or null. */
  role: UserRole | null;
  /** Why access was refused, when status is "denied". */
  denialReason: DenialReason | null;
  /** Safe explanation for configuration/network failures. */
  errorMessage: string | null;
  /** False only when the Supabase client could not be created. */
  isConfigured: boolean;
  /** Starts the real Google OAuth flow (browser redirects to Google). */
  signInWithGoogle: () => Promise<AuthActionResult>;
  /** Signs out and clears all protected in-memory state. */
  signOut: () => Promise<AuthActionResult>;
  /** Re-runs the database access check and reloads the profile. */
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Evaluates a signed-in session against the database allowlist:
 *
 *   1. RPC get_my_access() — identity comes ONLY from the server-side JWT.
 *      Empty result = email not approved. status 'suspended' = refused.
 *   2. Loads the caller's OWN profile row (owner-checked by RLS).
 *
 * Only after both succeed does the app reach status "authorized". This is
 * the client-side half of authorization; the other half is enforced by
 * Row Level Security in PostgreSQL (see supabase/migrations/).
 */
async function evaluateSessionAccess(
  client: NonNullable<ReturnType<typeof getSupabaseClient>>,
  session: Session,
  onResult: (next: {
    status: AuthStatus;
    denialReason: DenialReason | null;
    errorMessage: string | null;
    profile: Profile | null;
    role: UserRole | null;
  }) => void,
): Promise<void> {
  onResult({
    status: "checking-access",
    denialReason: null,
    errorMessage: null,
    profile: null,
    role: null,
  });

  try {
    const { data: accessData, error: accessError } = await client.rpc(
      "get_my_access",
    );
    if (accessError) {
      onResult({
        status: "error",
        denialReason: null,
        errorMessage: describeAuthError(accessError.message),
        profile: null,
        role: null,
      });
      return;
    }

    const accessRow = (accessData as AccessCheckRow[] | null)?.[0] ?? null;
    if (!accessRow || !accessRow.approved) {
      onResult({
        status: "denied",
        denialReason: "not-approved",
        errorMessage: null,
        profile: null,
        role: null,
      });
      return;
    }
    if (accessRow.status === "suspended") {
      onResult({
        status: "denied",
        denialReason: "suspended",
        errorMessage: null,
        profile: null,
        role: null,
      });
      return;
    }

    // 'active' here (or 'invited' that get_my_access has just promoted).
    const { data: profileRow, error: profileError } = await client
      .from("profiles")
      .select("id, email, full_name, avatar_url, created_at, updated_at")
      .eq("id", session.user.id)
      .maybeSingle();

    if (profileError) {
      onResult({
        status: "error",
        denialReason: null,
        errorMessage: describeAuthError(profileError.message),
        profile: null,
        role: null,
      });
      return;
    }
    if (!profileRow) {
      // Authenticated, allowlisted, but no profile row (should not happen
      // for accounts created after the migration; fail closed anyway).
      onResult({
        status: "denied",
        denialReason: "missing-profile",
        errorMessage: null,
        profile: null,
        role: null,
      });
      return;
    }

    onResult({
      status: "authorized",
      denialReason: null,
      errorMessage: null,
      profile: profileRow as Profile,
      role: accessRow.role ?? null,
    });
  } catch {
    onResult({
      status: "error",
      denialReason: null,
      errorMessage:
        "Unexpected network error while verifying your access. Check your " +
        "connection and try again.",
      profile: null,
      role: null,
    });
  }
}

/**
 * Authentication provider (Stage 2).
 *
 * Design notes:
 * - The onAuthStateChange callback performs ONLY synchronous state updates.
 *   Supabase warns that awaiting other client calls inside the callback can
 *   deadlock; the database access check therefore runs in an effect that
 *   reacts to session changes instead.
 * - Evaluation is de-duplicated by user id + a refresh nonce, so duplicate
 *   SIGNED_IN events and silent token refreshes do not re-query the database
 *   (and do not flash the app). refreshProfile() bumps the nonce to force a
 *   fresh database check.
 * - Sign-out clears protected in-memory state only after the Supabase call
 *   has succeeded, and never claims success before it has.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useMemo(() => {
    try {
      return getSupabaseClient();
    } catch {
      // getSupabaseConfig() already produced safe messages; the provider
      // surfaces a configuration explanation instead of crashing.
      return null;
    }
  }, []);

  const isConfigured = client !== null;

  // Without a client there is nothing to bootstrap: the provider reports the
  // configuration error immediately so the UI stays understandable.
  const [status, setStatus] = useState<AuthStatus>(
    isConfigured ? "loading" : "error",
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(
    isConfigured ? null : SUPABASE_CONFIG_ERROR_MESSAGE,
  );
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [role, setRole] = useState<UserRole | null>(null);
  const [denialReason, setDenialReason] = useState<DenialReason | null>(null);
  const [bootstrapped, setBootstrapped] = useState(!isConfigured);
  const [evaluationNonce, setEvaluationNonce] = useState(0);

  // De-duplication guard: { user id, nonce } of the last evaluation.
  const evaluatedRef = useRef<{ userId: string; nonce: number } | null>(null);

  const applyEvaluation = useCallback(
    (next: {
      status: AuthStatus;
      denialReason: DenialReason | null;
      errorMessage: string | null;
      profile: Profile | null;
      role: UserRole | null;
    }) => {
      setStatus(next.status);
      setDenialReason(next.denialReason);
      setErrorMessage(next.errorMessage);
      setProfile(next.profile);
      setRole(next.role);
    },
    [],
  );

  // Initial session lookup + auth state listener.
  useEffect(() => {
    if (!client) {
      return;
    }
    let active = true;

    client.auth
      .getSession()
      .then(({ data }) => {
        if (active) {
          setSession(data.session ?? null);
        }
      })
      .catch(() => {
        // A failed lookup must not crash the app: treat as signed out.
        if (active) {
          setSession(null);
        }
      })
      .finally(() => {
        if (active) {
          setBootstrapped(true);
        }
      });

    const { data } = client.auth.onAuthStateChange((_event, nextSession) => {
      // SYNCHRONOUS UPDATES ONLY in this callback (no awaits, no queries) —
      // the evaluation effect below reacts to the session change.
      setSession(nextSession);
      setBootstrapped(true);
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [client]);

  // Access evaluation — runs whenever the session identity or the nonce
  // changes; de-duplicated so token refreshes and duplicate events are free.
  useEffect(() => {
    if (!client || !bootstrapped) {
      return;
    }
    if (!session) {
      evaluatedRef.current = null;
      setProfile(null);
      setRole(null);
      setDenialReason(null);
      setErrorMessage(null);
      setStatus("unauthenticated");
      return;
    }

    const guard = evaluatedRef.current;
    if (guard && guard.userId === session.user.id && guard.nonce === evaluationNonce) {
      return;
    }
    evaluatedRef.current = { userId: session.user.id, nonce: evaluationNonce };

    let cancelled = false;
    void evaluateSessionAccess(client, session, (next) => {
      if (!cancelled) {
        applyEvaluation(next);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [client, bootstrapped, session, evaluationNonce, applyEvaluation]);

  const signInWithGoogle = useCallback(async (): Promise<AuthActionResult> => {
    if (!client) {
      return { ok: false, error: SUPABASE_CONFIG_ERROR_MESSAGE };
    }
    try {
      const { error } = await client.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}`,
        },
      });
      if (error) {
        return { ok: false, error: describeAuthError(error.message) };
      }
      // The browser is about to redirect to Google. No success message is
      // shown here: access is granted only after the allowlist check that
      // runs when the user comes back.
      return { ok: true, error: null };
    } catch {
      return {
        ok: false,
        error:
          "Google sign-in could not be started. Check your internet " +
          "connection and try again.",
      };
    }
  }, [client]);

  const signOut = useCallback(async (): Promise<AuthActionResult> => {
    if (!client) {
      return { ok: false, error: SUPABASE_CONFIG_ERROR_MESSAGE };
    }
    try {
      const { error } = await client.auth.signOut();
      if (error) {
        // The server-side sign-out failed — keep the current state and let
        // the caller decide (nothing is cleared, nothing is claimed).
        return { ok: false, error: describeAuthError(error.message) };
      }
      // Confirmed success: clear every piece of protected in-memory state.
      evaluatedRef.current = null;
      setSession(null);
      setProfile(null);
      setRole(null);
      setDenialReason(null);
      setErrorMessage(null);
      setStatus("unauthenticated");
      return { ok: true, error: null };
    } catch {
      return {
        ok: false,
        error:
          "Sign out could not be completed because the request failed. " +
          "You are still signed in — check your connection and try again.",
      };
    }
  }, [client]);

  const refreshProfile = useCallback(async (): Promise<void> => {
    setEvaluationNonce((nonce) => nonce + 1);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      user: session?.user ?? null,
      profile,
      role,
      denialReason,
      errorMessage,
      isConfigured,
      signInWithGoogle,
      signOut,
      refreshProfile,
    }),
    [
      status,
      session,
      profile,
      role,
      denialReason,
      errorMessage,
      isConfigured,
      signInWithGoogle,
      signOut,
      refreshProfile,
    ],
  );

  return (
    <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
  );
}

/** Access the authentication state. Must be used inside <AuthProvider>. */
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return context;
}
