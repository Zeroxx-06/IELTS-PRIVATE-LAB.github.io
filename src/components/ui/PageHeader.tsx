import type { ReactNode } from "react";
import { cn } from "../../utils/cn";

export interface PageHeaderProps {
  title: string;
  description?: string;
  /** Right-aligned actions slot (buttons, badges, links). */
  actions?: ReactNode;
  className?: string;
}

/** Consistent page heading block: title, description and an actions slot. */
export function PageHeader({
  title,
  description,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between",
        className,
      )}
    >
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-text-primary">
          {title}
        </h1>
        {description ? (
          <p className="mt-1.5 max-w-2xl text-sm text-text-secondary">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      ) : null}
    </div>
  );
}
