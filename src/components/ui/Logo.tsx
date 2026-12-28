import { FlaskConical } from "lucide-react";
import { cn } from "../../utils/cn";

export interface LogoProps {
  size?: "sm" | "md" | "lg";
  /** Shows the small "Private Edition" subtitle under the wordmark. */
  showSubtitle?: boolean;
  className?: string;
}

const markSizes: Record<NonNullable<LogoProps["size"]>, string> = {
  sm: "h-7 w-7 rounded-sm",
  md: "h-9 w-9 rounded-md",
  lg: "h-11 w-11 rounded-md",
};

const titleSizes: Record<NonNullable<LogoProps["size"]>, string> = {
  sm: "text-sm",
  md: "text-lg",
  lg: "text-xl",
};

/**
 * IELTS LAB wordmark with an accent mark and the "Private Edition"
 * subtitle. Used in the sidebar, the login page and the top bar.
 */
export function Logo({ size = "md", showSubtitle = true, className }: LogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        className={cn(
          "inline-flex items-center justify-center border border-border bg-panel-secondary text-accent",
          markSizes[size],
        )}
        aria-hidden="true"
      >
        <FlaskConical className="h-[58%] w-[58%]" />
      </span>
      <span className="flex min-w-0 flex-col leading-tight">
        <span
          className={cn(
            "font-semibold tracking-tight text-text-primary",
            titleSizes[size],
          )}
        >
          IELTS LAB
        </span>
        {showSubtitle ? (
          <span className="text-[10px] font-medium uppercase tracking-[0.18em] text-text-secondary">
            Private Edition
          </span>
        ) : null}
      </span>
    </span>
  );
}
