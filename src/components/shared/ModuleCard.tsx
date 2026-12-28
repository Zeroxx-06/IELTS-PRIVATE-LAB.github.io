import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "../../utils/cn";
import { ProgressBar } from "../ui/ProgressBar";

export interface ModuleCardProps {
  title: string;
  description: string;
  icon: LucideIcon;
  /** Demonstration progress 0-100. */
  progress: number;
  /** Target route of the module page. */
  to: string;
}

/**
 * Interactive practice-module card with hover animation and working
 * navigation to the module page. Progress values are demonstration values
 * until real records exist (Stage 3).
 */
export function ModuleCard({
  title,
  description,
  icon: Icon,
  progress,
  to,
}: ModuleCardProps) {
  return (
    <Link
      to={to}
      className="group block rounded-lg border border-border bg-panel shadow-[0_1px_2px_rgba(0,0,0,0.35)] transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-[0_10px_28px_rgba(0,0,0,0.35)] focus-visible:-translate-y-0.5"
      aria-label={`${title} — open module`}
    >
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <span
            className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border bg-panel-secondary text-accent"
            aria-hidden="true"
          >
            <Icon className="h-5 w-5" />
          </span>
          <ArrowUpRight
            className={cn(
              "h-4 w-4 text-text-muted transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent",
            )}
            aria-hidden="true"
          />
        </div>
        <h3 className="mt-3 text-base font-semibold text-text-primary">
          {title}
        </h3>
        <p className="mt-1 text-sm text-text-secondary">{description}</p>
        <div className="mt-4">
          <ProgressBar
            value={progress}
            label={`${title} practice progress (demonstration value)`}
            showPercentage
            size="sm"
          />
        </div>
      </div>
    </Link>
  );
}
