import { forwardRef, useId } from "react";
import type { ReactNode, SelectHTMLAttributes } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "../../utils/cn";

export interface SelectProps
  extends SelectHTMLAttributes<HTMLSelectElement> {
  /** Visible label rendered above the field. */
  label?: string;
  /** Quiet helper text rendered below the field when there is no error. */
  helperText?: string;
  /** Error message — replaces helper text and marks the field aria-invalid. */
  error?: string;
  /** `<option>` elements rendered inside the select. */
  children: ReactNode;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, helperText, error, id, className, children, ...rest }, ref) => {
    const autoId = useId();
    const fieldId = id ?? autoId;
    const messageId = `${fieldId}-message`;

    return (
      <div className="flex w-full flex-col gap-1.5">
        {label ? (
          <label
            htmlFor={fieldId}
            className="text-sm font-medium text-text-primary"
          >
            {label}
          </label>
        ) : null}
        <div className="relative">
          <select
            ref={ref}
            id={fieldId}
            aria-invalid={error ? true : undefined}
            aria-describedby={helperText || error ? messageId : undefined}
            className={cn(
              "h-10 w-full appearance-none rounded-md border bg-panel-secondary px-3 pr-9 text-sm text-text-primary transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-55",
              error
                ? "border-error/60 focus:border-error"
                : "border-border focus:border-accent/60",
              className,
            )}
            {...rest}
          >
            {children}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary"
            aria-hidden="true"
          />
        </div>
        {error ? (
          <p id={messageId} className="text-xs text-error">
            {error}
          </p>
        ) : helperText ? (
          <p id={messageId} className="text-xs text-text-secondary">
            {helperText}
          </p>
        ) : null}
      </div>
    );
  },
);

Select.displayName = "Select";
