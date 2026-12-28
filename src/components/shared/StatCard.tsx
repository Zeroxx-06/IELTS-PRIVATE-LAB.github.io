import type { LucideIcon } from "lucide-react";
import { cn } from "../../utils/cn";
import { DEMO_DATA_NOTE } from "../../types/common";
import { Badge } from "../ui/Badge";
import { Card, CardContent } from "../ui/Card";
import { ProgressBar } from "../ui/ProgressBar";

export interface StatCardProps {
  icon: LucideIcon;
  label: string;
  /** Large display value, for example "7.5 / 9.0" or "6". */
  value: string;
  /** Unit or qualifier, for example "days" or "sessions". */
  unit?: string;
  /** Small qualifier under the value, for example "IELTS Academic". */
  qualifier?: string;
  /** Optional progress 0-100 shown under the value. */
  progress?: number;
  progressLabel?: string;
  /** Marks the card as showing demonstration values (default true). */
  isDemo?: boolean;
  className?: string;
}

/**
 * Polished statistics card. Demonstration values are always labelled as
 * demo — they must never read as real saved student data.
 */
export function StatCard({
  icon: Icon,
  label,
  value,
  unit,
  qualifier,
  progress,
  progressLabel,
  isDemo = true,
  className,
}: StatCardProps) {
  return (
    <Card className={cn("min-w-0", className)}>
      <CardContent className="pt-5">
        <div className="flex items-start justify-between gap-3">
          <span
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border bg-panel-secondary text-accent"
            aria-hidden="true"
          >
            <Icon className="h-5 w-5" />
          </span>
          {isDemo ? <Badge variant="warning">Demo</Badge> : null}
        </div>
        <p className="mt-3 text-sm text-text-secondary">{label}</p>
        <p className="mt-1 flex items-baseline gap-1.5">
          <span className="tabular-nums text-3xl font-semibold tracking-tight text-text-primary">
            {value}
          </span>
          {unit ? (
            <span className="text-sm text-text-secondary">{unit}</span>
          ) : null}
        </p>
        {qualifier ? (
          <p className="mt-0.5 text-xs font-medium uppercase tracking-[0.12em] text-text-muted">
            {qualifier}
          </p>
        ) : null}
        {typeof progress === "number" ? (
          <div className="mt-3">
            <ProgressBar
              value={progress}
              label={progressLabel ?? label}
              size="sm"
            />
          </div>
        ) : null}
        {isDemo ? (
          <p className="mt-3 text-[11px] leading-4 text-text-muted">
            {DEMO_DATA_NOTE}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
