import { forwardRef, useId } from "react";
import type { TextareaHTMLAttributes } from "react";
import { cn } from "../../utils/cn";

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  /** Visible label rendered above the field. */
  label?: string;
  /** Quiet helper text rendered below the field when there is no error. */
  helperText?: string;
  /** Error message — replaces helper text and marks the field aria-invalid. */
  error?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, helperText, error, id, className, rows = 4, ...rest }, ref) => {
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
        <textarea
          ref={ref}
          id={fieldId}
          rows={rows}
          aria-invalid={error ? true : undefined}
          aria-describedby={helperText || error ? messageId : undefined}
          className={cn(
            "w-full resize-y rounded-md border bg-panel-secondary px-3 py-2 text-sm text-text-primary placeholder:text-text-muted transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-55",
            error
              ? "border-error/60 focus:border-error"
              : "border-border focus:border-accent/60",
            className,
          )}
          {...rest}
        />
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

Textarea.displayName = "Textarea";
