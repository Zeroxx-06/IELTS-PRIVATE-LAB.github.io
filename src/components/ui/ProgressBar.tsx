import { cn } from "../../utils/cn";

function clampValue(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

export interface ProgressBarProps {
  /** Progress from 0 to 100. Values outside the range are clamped. */
  value: number;
  /** Accessible name announced to screen readers. */
  label: string;
  /** Shows the numeric percentage next to the track. */
  showPercentage?: boolean;
  size?: "sm" | "md";
  className?: string;
}

/** Accessible progress bar with an accent fill. */
export function ProgressBar({
  value,
  label,
  showPercentage = false,
  size = "md",
  className,
}: ProgressBarProps) {
  const clamped = clampValue(value);
  return (
    <div
      className={cn(
        "flex items-center gap-2.5",
        className,
      )}
    >
      <div
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
        className={cn(
          "min-w-0 flex-1 overflow-hidden rounded-full bg-panel-secondary",
          size === "sm" ? "h-1.5" : "h-2",
        )}
      >
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-300 ease-out"
          style={{ width: `${clamped}%` }}
        />
      </div>
      {showPercentage ? (
        <span className="tabular-nums text-xs font-medium text-text-secondary">
          {Math.round(clamped)}%
        </span>
      ) : null}
    </div>
  );
}
