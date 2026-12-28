import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { usePageTitle } from "../hooks/usePageTitle";
import { useAuth } from "../auth/AuthContext";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";

const denialCopy: Record<string, { title: string; explanation: string }> = {
  "not-approved": {
    title: "Access denied",
    explanation:
      "This Google account is not on the private access list. IELTS LAB is invitation-only: the owner must add your email to the allowlist before you can enter. Google authentication alone does not grant access.",
  },
  suspended: {
    title: "Account suspended",
    explanation:
      "This account has been suspended by the owner and no longer has access to the platform. If you believe this is a mistake, contact the owner.",
  },
  "missing-profile": {
    title: "Profile unavailable",
    explanation:
      "Your account passed the access check, but its private profile could not be loaded. For safety, the app stays closed. Contact the owner so the account can be checked.",
  },
  unknown: {
    title: "Access denied",
    explanation:
      "Your account could not be authorized for this private platform. For safety, access stays closed. Contact the owner if you believe this is a mistake.",
  },
};

/**
 * Access-denied page. Rendered by the route gate for refused sessions and
 * available as a standalone route (/access-denied). It states the concrete
 * reason, shows the caller's own email for context, and offers a real
 * sign-out — it never pretends the account has access.
 */
export function AccessDeniedPage() {
  usePageTitle("Access denied");
  const { status, user, denialReason, signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  // After a successful sign-out from this page, land on the login screen.
  if (status === "unauthenticated") {
    return <Navigate to="/login" replace />;
  }

  const copy = denialCopy[denialReason ?? "unknown"];

  const handleSignOut = async () => {
    setSigningOut(true);
    setSignOutError(null);
    const result = await signOut();
    if (!result.ok) {
      setSignOutError(result.error);
      setSigningOut(false);
    }
    // On success the provider switches to "unauthenticated" and the
    // navigation above fires.
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md rounded-lg border border-border bg-panel p-8 text-center shadow-[0_24px_64px_rgba(0,0,0,0.45)]">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md border border-error/30 bg-error/10">
          <ShieldAlert className="h-6 w-6 text-error" aria-hidden="true" />
        </div>

        <Badge variant="accent" className="mt-4">
          Private Edition
        </Badge>

        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-text-primary">
          {copy.title}
        </h1>
        <p className="mt-2 text-sm leading-6 text-text-secondary">
          {copy.explanation}
        </p>

        {user?.email ? (
          <p className="mt-4 rounded-md border border-border bg-panel-secondary px-3 py-2 text-xs leading-5 text-text-secondary">
            Signed in as <span className="text-text-primary">{user.email}</span>
          </p>
        ) : null}

        {signOutError ? (
          <p
            role="alert"
            className="mt-4 rounded-md border border-error/30 bg-error/10 px-3 py-2 text-xs leading-5 text-text-primary"
          >
            {signOutError}
          </p>
        ) : null}

        <div className="mt-6 flex flex-col items-center gap-2">
          <Button
            variant="primary"
            loading={signingOut}
            onClick={() => void handleSignOut()}
          >
            Sign out
          </Button>
          <Link
            to="/login"
            className="inline-flex h-10 items-center rounded-md px-4 text-sm font-medium text-text-secondary transition-colors hover:bg-white/5 hover:text-text-primary"
          >
            Back to sign in
          </Link>
        </div>

        <p className="mt-6 text-xs leading-5 text-text-muted">
          The owner manages the private access list. Every session is
          re-checked against it by the database.
        </p>
      </div>
    </div>
  );
}

export default AccessDeniedPage;
