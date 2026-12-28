import { useState } from "react";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { usePageTitle } from "../hooks/usePageTitle";
import { getEnvProblemMessages, validateEnv } from "../lib/config/env";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Logo } from "../components/ui/Logo";

/**
 * Safe missing-configuration state. When environment validation fails,
 * the app renders this page instead of crashing. It lists which variable
 * NAMES are missing or invalid — never any value — quotes the exact
 * .env.local lines to add, and re-runs validation on demand.
 */
export function SetupRequired() {
  usePageTitle("Setup required");
  const [validation, setValidation] = useState(() => validateEnv());
  const messages = getEnvProblemMessages(validation);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-2xl rounded-lg border border-border bg-panel p-8 shadow-[0_24px_64px_rgba(0,0,0,0.45)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Logo size="md" />
          <Badge variant="warning">
            <TriangleAlert className="h-3 w-3" aria-hidden="true" />
            Setup required
          </Badge>
        </div>

        <h1 className="mt-6 text-2xl font-semibold tracking-tight text-text-primary">
          Environment configuration needed
        </h1>
        <p className="mt-2 text-sm text-text-secondary">
          The Supabase environment variables are not configured correctly
          yet, so the app stays in this safe state instead of starting.
          Variable names are shown below — values are never displayed.
        </p>

        <ul className="mt-4 space-y-2">
          {messages.map((message) => (
            <li
              key={message}
              className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2.5 text-xs leading-5 text-text-primary"
            >
              <TriangleAlert
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning"
                aria-hidden="true"
              />
              <span>{message}</span>
            </li>
          ))}
        </ul>

        <div className="mt-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-text-secondary">
            Add these two lines to .env.local
          </p>
          <pre className="mt-2 overflow-x-auto rounded-md border border-border bg-panel-secondary p-3.5 text-xs leading-5 text-text-primary">
            <code>
              {`VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_YOUR_KEY`}
            </code>
          </pre>
          <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-xs leading-5 text-text-secondary">
            <li>
              Copy <code className="text-text-primary">.env.example</code> to{" "}
              <code className="text-text-primary">.env.local</code> in the
              project folder.
            </li>
            <li>
              Paste your real project URL and publishable key (it starts with
              sb_publishable_) from the Supabase dashboard.
            </li>
            <li>
              Restart the dev server, then press "Check again" below.
            </li>
          </ol>
        </div>

        <div className="mt-6">
          <Button
            variant="accent"
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            onClick={() => setValidation(validateEnv())}
          >
            Check again
          </Button>
        </div>
      </div>
      <p className="mt-6 text-center text-xs text-text-muted">
        Full walkthrough: docs/SETUP.md — Steps 4 and 5.
      </p>
    </div>
  );
}
