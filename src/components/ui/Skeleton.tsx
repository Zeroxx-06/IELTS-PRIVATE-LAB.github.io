import { cn } from "../../utils/cn";

export interface SkeletonProps {
  className?: string;
  /** Accessible description of what is loading; visually hidden. */
  label?: string;
}

/** Shimmering block placeholder for loading content. */
export function Skeleton({ className, label }: SkeletonProps) {
  return (
    <>
      {label ? <span className="sr-only">{label}</span> : null}
      <div
        aria-hidden={label ? undefined : true}
        className={cn("skeleton rounded-md", className)}
      />
    </>
  );
}

export interface SkeletonTextProps {
  /** Number of text lines to render. */
  lines?: number;
  className?: string;
  label?: string;
}

/** Shimmering multi-line text placeholder. */
export function SkeletonText({
  lines = 3,
  className,
  label,
}: SkeletonTextProps) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {label ? <span className="sr-only">{label}</span> : null}
      {Array.from({ length: lines }, (_, index) => (
        <div
          key={index}
          aria-hidden="true"
          className="skeleton h-3 rounded-sm"
          style={{
            width: index === lines - 1 ? "62%" : "100%",
          }}
        />
      ))}
    </div>
  );
}
