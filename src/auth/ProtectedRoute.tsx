import { useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { useAuth } from "./AuthContext";
import { Button } from "../components/ui/Button";
import { Spinner } from "../components/ui/Spinner";
import { AccessDeniedPage } from "../pages/AccessDenied";

/**
 * Route protection for the private app.
 *
 * IMPORTANT: this is the USER EXPERIENCE layer of authorization only.
 * The authoritative enforcement lives in PostgreSQL (RLS policies plus the
 * native Before User Created auth hook that gates sign-up). No private data
 * can ever reach this component that the database has not already cleared.
 *
 * States:
 *   loading / checking-access -> neutral gate screen, never protected content
 *   unauthenticated           -> redirect to /login (remembering the origin)
 *   denied                    -> AccessDeniedPage rendered in place (no
 *                                redirect chains, so no redirect loops)
 *   error                     -> recovery screen (retry / back to sign in)
 *   authorized                -> children
 */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === "loading" || status === "checking-access") {
    return (
      <div
        aria-busy="true"
        aria-live="polite"
        className="flex min-h-[60vh] flex-col items-center justify-center gap-3"
      >
        <Spinner size="lg" />
        <p className="text-sm text-text-secondary">
          {status === "loading"
            ? "Starting IELTS LAB…"
            : "Checking your private access…"}
        </p>
      </div>
    );
  }

  if (status === "unauthenticated") {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname === "/login" ? null : location.pathname }}
      />
    );
  }

  if (status === "denied") {
    return <AccessDeniedPage />;
  }

  if (status === "error") {
    return <AuthErrorGate />;
  }

  return <>{children}</>;
}

/**
 * Recovery screen for configuration/connectivity failures while signed in
 * (or during the session lookup). Offers a real retry via the database
 * access check and a way back to the sign-in screen.
 */
function AuthErrorGate() {
  const { errorMessage, refreshProfile, signOut, isConfigured } = useAuth();
  const [retrying, setRetrying] = useState(false);

  const handleRetry = async () => {
    setRetrying(true);
    await refreshProfile();
    // The refreshed evaluation updates the status; keep the button available
    // in case the failure persists. A short settle avoids a flicker.
    window.setTimeout(() => setRetrying(false), 400);
  };

  const handleBackToSignIn = async () => {
    await signOut();
    // On success the gate switches to "unauthenticated" and redirects.
  };

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="w-full max-w-md rounded-lg border border-border bg-panel p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md border border-warning/30 bg-warning/10">
          <TriangleAlert className="h-6 w-6 text-warning" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-xl font-semibold tracking-tight text-text-primary">
          {isConfigured ? "Connection problem" : "Setup required"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-text-secondary">
          {errorMessage ??
            "The authentication state could not be verified. Check your connection and try again."}
        </p>
        <div className="mt-6 flex flex-col items-center gap-2">
          <Button
            variant="accent"
            loading={retrying}
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            onClick={() => void handleRetry()}
          >
            Try again
          </Button>
          <Button variant="ghost" onClick={() => void handleBackToSignIn()}>
            Back to sign in
          </Button>
        </div>
      </div>
    </div>
  );
}
