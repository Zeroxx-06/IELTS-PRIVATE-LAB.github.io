import { useMemo, useState } from "react";
import { ArrowLeft, Info, LockKeyhole, TriangleAlert } from "lucide-react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { usePageTitle } from "../hooks/usePageTitle";
import { useAuth } from "../auth/AuthContext";
import {
  describeOauthCallbackError,
  readOauthCallbackError,
} from "../auth/authErrors";
import { AuthLayout } from "../layouts/AuthLayout";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Logo } from "../components/ui/Logo";

/** The official four-color Google "G" as an inline SVG (brand asset). */
function GoogleG() {
  return (
    <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

/**
 * Login page — the only public entry point of the private platform.
 *
 * Google-only sign-in through Supabase Auth (no email/password, no other
 * providers, no public registration). The database allowlist decides who
 * gets in AFTER Google authenticates: an unapproved account is refused and
 * the reason is shown honestly. When Supabase is not configured, the page
 * explains what setup is required instead of offering a fake sign-in.
 */
export default function Login() {
  usePageTitle("Sign in");
  const { status, user, signInWithGoogle, signOut, isConfigured } = useAuth();
  const location = useLocation();

  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [signingOutDenied, setSigningOutDenied] = useState(false);

  // OAuth error parameters, if the provider redirected back with an error
  // (for example when the auth trigger rejected an unapproved account).
  const callbackError = useMemo(
    () => readOauthCallbackError(location.search, location.hash),
    [location.search, location.hash],
  );

  // Signed-in users do not need the login page; refused sessions are sent
  // to the dedicated access-denied screen instead of ping-ponging here.
  if (status === "authorized") {
    const from = (location.state as { from?: string | null } | null)?.from;
    return <Navigate to={from ?? "/"} replace />;
  }

  const handleGoogleSignIn = async () => {
    setSubmitting(true);
    setActionError(null);
    const result = await signInWithGoogle();
    if (!result.ok) {
      setActionError(result.error);
      setSubmitting(false);
    }
    // On success the browser redirects to Google; keep showing the
    // loading state until navigation takes over.
  };

  const handleSignOutDeniedSession = async () => {
    setSigningOutDenied(true);
    const result = await signOut();
    if (!result.ok) {
      setActionError(result.error);
      setSigningOutDenied(false);
    }
  };

  const accessNotice = callbackError
    ? describeOauthCallbackError(callbackError)
    : actionError;
  const gateBusy = status === "loading" || status === "checking-access";

  return (
    <AuthLayout>
      <div className="space-y-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-sm text-sm text-text-secondary transition-colors hover:text-text-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Overview
        </Link>

        <div className="flex flex-col items-center gap-3 text-center">
          <Logo size="lg" />
          <Badge variant="accent">Private Edition</Badge>
        </div>

        <div className="text-center">
          <h1 className="text-2xl font-semibold tracking-tight text-text-primary">
            Your private learning space.
          </h1>
          <p className="mt-1.5 text-sm text-text-secondary">
            Sign in with your approved Google account to continue your IELTS
            preparation.
          </p>
        </div>

        {accessNotice ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-error/30 bg-error/10 px-3 py-2.5 text-xs leading-5 text-text-primary"
          >
            <TriangleAlert
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-error"
              aria-hidden="true"
            />
            <span>{accessNotice}</span>
          </div>
        ) : null}

        {status === "denied" && user?.email ? (
          <div className="flex items-start gap-2.5 rounded-md border border-border bg-panel-secondary px-3.5 py-3">
            <LockKeyhole
              className="mt-0.5 h-4 w-4 shrink-0 text-accent"
              aria-hidden="true"
            />
            <div className="text-xs leading-5 text-text-secondary">
              <p>
                Your current session (
                <span className="text-text-primary">{user.email}</span>) is not
                approved for this private platform.
              </p>
              <div className="mt-2">
                <Button
                  variant="secondary"
                  size="sm"
                  loading={signingOutDenied}
                  onClick={() => void handleSignOutDeniedSession()}
                >
                  Sign out this session
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        {!isConfigured ? (
          <div className="rounded-md border border-warning/30 bg-warning/10 px-3.5 py-3 text-xs leading-5 text-text-primary">
            <p className="font-semibold">Authentication setup required</p>
            <p className="mt-1 text-text-secondary">
              The Supabase environment variables are missing, so sign-in is
              unavailable. Add VITE_SUPABASE_URL and
              VITE_SUPABASE_PUBLISHABLE_KEY to .env.local and restart the dev
              server (see docs/STAGE-2-SUPABASE-SETUP.md, Step 1).
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <Button
              variant="primary"
              size="lg"
              fullWidth
              loading={submitting}
              disabled={gateBusy}
              title={
                gateBusy
                  ? "Checking your session…"
                  : "Continue with your approved Google account"
              }
              leftIcon={<GoogleG />}
              onClick={() => void handleGoogleSignIn()}
            >
              Continue with Google
            </Button>
            <p
              className="flex items-start gap-1.5 text-xs leading-5 text-text-secondary"
              aria-live="polite"
            >
              <Info
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>
                {submitting
                  ? "Redirecting to Google — nothing is signed in until you come back and the private access list approves this account."
                  : "You will be redirected to Google to choose your account. No password is ever entered in this app."}
              </span>
            </p>
          </div>
        )}

        <div className="flex items-start gap-2.5 rounded-md border border-border bg-panel-secondary px-3.5 py-3">
          <LockKeyhole
            className="mt-0.5 h-4 w-4 shrink-0 text-accent"
            aria-hidden="true"
          />
          <p className="text-xs leading-5 text-text-secondary">
            This platform is private. Only accounts approved by the owner can
            sign in, and every session is re-checked against the private
            access list by the database. There is no public registration.
          </p>
        </div>
      </div>
    </AuthLayout>
  );
}
