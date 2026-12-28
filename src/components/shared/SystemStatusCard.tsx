import { RefreshCw } from "lucide-react";
import { useSupabaseHealth } from "../../hooks/useSupabaseHealth";
import type { SupabaseHealthStatus } from "../../lib/supabase/health";
import { Badge } from "../ui/Badge";
import type { BadgeVariant } from "../ui/Badge";
import { Button } from "../ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../ui/Card";
import { Skeleton, SkeletonText } from "../ui/Skeleton";

const statusBadge: Record<
  SupabaseHealthStatus,
  { variant: BadgeVariant; label: string } | null
> = {
  checking: null,
  connected: { variant: "success", label: "Connected" },
  unreachable: { variant: "error", label: "Unreachable" },
  error: { variant: "warning", label: "Unexpected response" },
  unconfigured: { variant: "warning", label: "Unconfigured" },
};

/**
 * Live system status card: real Supabase connectivity from the health
 * check. Shows the project host only — never any key or URL with keys.
 */
export function SystemStatusCard() {
  const { status, projectHost, detail, recheck, isChecking } =
    useSupabaseHealth();
  const badge = statusBadge[status];

  return (
    <Card>
      <CardHeader>
        <CardTitle>System status</CardTitle>
        <CardDescription>
          Live connectivity of the private Supabase project behind this
          workspace.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap items-center gap-2.5">
          {badge ? (
            <Badge variant={badge.variant}>{badge.label}</Badge>
          ) : (
            <Badge variant="neutral">Checking...</Badge>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={recheck}
            loading={isChecking}
            leftIcon={
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            }
          >
            Check again
          </Button>
        </div>

        {isChecking ? (
          <div className="mt-3 space-y-2">
            <Skeleton className="h-4 w-44" label="Checking Supabase connection" />
            <SkeletonText lines={2} />
          </div>
        ) : (
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex gap-2">
              <dt className="shrink-0 text-text-secondary">Project host</dt>
              <dd className="min-w-0 truncate font-medium text-text-primary">
                {projectHost ?? "Not configured"}
              </dd>
            </div>
            <div className="flex gap-2">
              <dt className="shrink-0 text-text-secondary">Detail</dt>
              <dd className="min-w-0 text-text-primary">{detail}</dd>
            </div>
          </dl>
        )}

        <p className="mt-4 rounded-md border border-border bg-panel-secondary px-3 py-2.5 text-xs text-text-secondary">
          Sign-in, database tables and security policies are added in Stage 2.
        </p>
      </CardContent>
    </Card>
  );
}
