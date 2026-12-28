import { cloneElement, useId, useRef, useState } from "react";
import type {
  FocusEvent,
  MouseEvent as ReactMouseEvent,
  ReactElement,
} from "react";
import { cn } from "../../utils/cn";

export type TooltipPlacement = "top" | "bottom" | "right" | "left";

export interface TooltipProps {
  content: string;
  /** A single element (usually an icon button or link) that receives the tooltip. */
  children: ReactElement;
  placement?: TooltipPlacement;
  /** Delay before the tooltip appears, in milliseconds. */
  delay?: number;
  className?: string;
}

/**
 * Tooltip shown on hover AND keyboard focus. Implemented with a wrapper so
 * it works on any child element, including disabled buttons.
 */
export function Tooltip({
  content,
  children,
  placement = "top",
  delay = 250,
  className,
}: TooltipProps) {
  const tooltipId = useId();
  const [open, setOpen] = useState(false);
  const timerRef = useRef<number | null>(null);

  const show = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setOpen(true);
      timerRef.current = null;
    }, delay);
  };

  const hide = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setOpen(false);
  };

  const handleBlur = (event: FocusEvent) => {
    // Hide unless focus moved to something inside this wrapper.
    if (!event.currentTarget.contains(event.relatedTarget as Node)) {
      hide();
    }
  };

  const handleMouseLeave = (event: ReactMouseEvent) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node)) {
      hide();
    }
  };

  const child = children as ReactElement<Record<string, unknown>>;
  const enhancedChild = cloneElement(child, {
    "aria-describedby": open ? tooltipId : child.props["aria-describedby"],
  });

  const placementClasses: Record<TooltipPlacement, string> = {
    top: "bottom-full mb-1.5 left-1/2 -translate-x-1/2",
    bottom: "top-full mt-1.5 left-1/2 -translate-x-1/2",
    right: "left-full ml-1.5 top-1/2 -translate-y-1/2",
    left: "right-full mr-1.5 top-1/2 -translate-y-1/2",
  };

  return (
    <span
      className={cn("relative inline-flex", className)}
      onMouseEnter={show}
      onMouseLeave={handleMouseLeave}
      onFocusCapture={show}
      onBlurCapture={handleBlur}
    >
      {enhancedChild}
      {open ? (
        <span
          role="tooltip"
          id={tooltipId}
          className={cn(
            "pointer-events-none absolute z-50 w-max max-w-56 rounded-sm border border-border bg-panel-secondary px-2.5 py-1.5 text-xs text-text-primary shadow-[0_4px_12px_rgba(0,0,0,0.4)]",
            placementClasses[placement],
          )}
        >
          {content}
        </span>
      ) : null}
    </span>
  );
}
