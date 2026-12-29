import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "../../utils/cn";
import { Badge } from "../ui/Badge";

export interface DashboardLinkCardProps {
  title: string;
  description: string;
  icon: LucideIcon;
  /** Destination route (always an existing route of the app). */
  to: string;
  /** Stage that builds the module, or null when it is live now. */
  stage: number | null;
  className?: string;
}

/**
 * A dashboard shortcut card. Unbuilt modules are honest: they carry a
 * "Stage N" badge and a "Coming in a future stage" note, and they still
 * navigate to the real (under-construction) module page instead of
 * pretending to be finished features.
 */
export function DashboardLinkCard({
  title,
  description,
  icon: Icon,
  to,
  stage,
  className,
}: DashboardLinkCardProps) {
  const isFuture = stage !== null;
  return (
    <Link
      to={to}
      className={cn(
        "group block rounded-lg border border-border bg-panel shadow-[0_1px_2px_rgba(0,0,0,0.35)] transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-[0_10px_28px_rgba(0,0,0,0.35)] focus-visible:-translate-y-0.5",
        className,
      )}
      aria-label={`${title} — open module`}
    >
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <span
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border bg-panel-secondary text-accent"
            aria-hidden="true"
          >
            <Icon className="h-5 w-5" />
          </span>
          {isFuture ? (
            <Badge
              variant="neutral"
              className="shrink-0 px-1.5 text-[10px]"
              aria-label={`${title} arrives in Stage ${stage}`}
            >
              Stage {stage}
            </Badge>
          ) : (
            <ArrowUpRight
              className="h-4 w-4 text-text-muted transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent"
              aria-hidden="true"
            />
          )}
        </div>
        <h3 className="mt-3 text-base font-semibold text-text-primary">
          {title}
        </h3>
        <p className="mt-1 text-sm text-text-secondary">{description}</p>
        {isFuture ? (
          <p className="mt-3 text-[11px] font-medium uppercase tracking-[0.12em] text-text-muted">
            Coming in a future stage
          </p>
        ) : null}
      </div>
    </Link>
  );
}
