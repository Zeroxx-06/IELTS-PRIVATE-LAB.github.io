import type { ReactNode } from "react";
import { cn } from "../../utils/cn";

export interface EmptyStateProps {
  /** Lucide icon shown inside a circular frame. */
  icon: ReactNode;
  title: string;
  description?: string;
  /** Optional real action (for example a Button or Link). */
  action?: ReactNode;
  className?: string;
}

/** Centered empty state: icon, title, description and an optional action. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 px-6 py-10 text-center",
        className,
      )}
    >
      <span
        className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-border bg-panel-secondary text-text-secondary"
        aria-hidden="true"
      >
        {icon}
      </span>
      <div className="space-y-1">
        <h3 className="text-base font-semibold text-text-primary">{title}</h3>
        {description ? (
          <p className="mx-auto max-w-md text-sm text-text-secondary">
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="mt-1.5">{action}</div> : null}
    </div>
  );
}
