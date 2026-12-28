import { ArrowLeft, Info, LockKeyhole } from "lucide-react";
import { Link } from "react-router-dom";
import { usePageTitle } from "../hooks/usePageTitle";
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
 * Login page shell. Google OAuth is NOT part of Stage 1: the Google
 * button is genuinely disabled and clearly says when it activates.
 * There is no fake authentication and no public registration anywhere.
 */
export default function Login() {
  usePageTitle("Sign in");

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
            Welcome to IELTS LAB
          </h1>
          <p className="mt-1.5 text-sm text-text-secondary">
            A private IELTS practice platform for invited members.
          </p>
        </div>

        <div className="space-y-2">
          <Button
            variant="primary"
            size="lg"
            fullWidth
            disabled
            aria-disabled="true"
            title="Google sign-in is activated in Stage 2 of the build plan."
            leftIcon={<GoogleG />}
          >
            Continue with Google
          </Button>
          <p className="flex items-start gap-1.5 text-xs leading-5 text-text-secondary">
            <Info
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
            <span>
              Google sign-in is activated in Stage 2 of the build plan. The
              button is disabled on purpose — this private app contains no
              fake authentication.
            </span>
          </p>
        </div>

        <div className="flex items-start gap-2.5 rounded-md border border-border bg-panel-secondary px-3.5 py-3">
          <LockKeyhole
            className="mt-0.5 h-4 w-4 shrink-0 text-accent"
            aria-hidden="true"
          />
          <p className="text-xs leading-5 text-text-secondary">
            This platform is private. Only accounts approved by the owner
            can sign in. Google authentication alone does not grant access.
          </p>
        </div>
      </div>
    </AuthLayout>
  );
}
