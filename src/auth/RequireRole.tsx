import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ShieldX } from "lucide-react";
import type { UserRole } from "../types/auth";
import { useAuth } from "./AuthContext";
import { Button } from "../components/ui/Button";

/**
 * Role gate for the Stage 4 management area (and any later owner/admin
 * surface). This is the USER EXPERIENCE layer only — the authoritative
 * enforcement is Row Level Security in PostgreSQL: a student who reaches
 * these routes anyway (for example by typing the URL) still cannot read or
 * write a single content row, because every policy and the qb_bank_stats()
 * RPC require an ACTIVE owner/admin allowlist entry.
 *
 * Renders children only when the session is authorized AND the role from
 * the sealed allowlist (via get_my_access()) is one of the required roles.
 */
export function RequireRole({
  roles,
  children,
}: {
  roles: readonly UserRole[];
  children: ReactNode;
}) {
  const { role, status } = useAuth();

  if (status !== "authorized") {
    // The enclosing ProtectedRoute already renders the correct gate for
    // every other state; render nothing here to avoid double screens.
    return null;
  }

  if (role === null || !roles.includes(role)) {
    return <RoleDeniedPanel />;
  }

  return <>{children}</>;
}

function RoleDeniedPanel() {
  return (
    <div className="mx-auto mt-10 max-w-lg rounded-lg border border-border bg-panel p-8 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md border border-error/30 bg-error/10">
        <ShieldX className="h-6 w-6 text-error" aria-hidden="true" />
      </div>
      <h1 className="mt-4 text-xl font-semibold tracking-tight text-text-primary">
        Owner or admin access required
      </h1>
      <p className="mt-2 text-sm leading-6 text-text-secondary">
        This area manages examination content and is restricted to owner and
        admin accounts. Your role comes from the platform's private access
        list — ask the owner if you believe you should have access.
      </p>
      <div className="mt-6">
        <Link to="/">
          <Button variant="secondary">Back to the dashboard</Button>
        </Link>
      </div>
    </div>
  );
}
