import type { ReactNode } from "react";

/**
 * Login page layout: full-screen centered layout on the background color
 * with a single surface card and the private-access footer line.
 */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md rounded-lg border border-border bg-panel p-8 shadow-[0_24px_64px_rgba(0,0,0,0.45)]">
        {children}
      </div>
      <p className="mt-6 text-center text-xs text-text-muted">
        Private access — owner-controlled invitations only.
      </p>
    </div>
  );
}
