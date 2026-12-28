import { useId } from "react";
import { forwardRef } from "react";
import type { InputHTMLAttributes, ReactNode } from "react";
import { cn } from "../../utils/cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  /** Visible label rendered above the field. */
  label?: string;
  /** Quiet helper text rendered below the field when there is no error. */
  helperText?: string;
  /** Error message — replaces helper text and marks the field aria-invalid. */
  error?: string;
  /** Leading adornment (for example a search icon). */
  leadingIcon?: ReactNode;
}

const baseFieldClasses =
  "w-full rounded-md border bg-panel-secondary px-3 text-sm text-text-primary placeholder:text-text-muted transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-55";

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    { label, helperText, error, leadingIcon, id, className, ...rest },
    ref,
  ) => {
    const autoId = useId();
    const inputId = id ?? autoId;
    const messageId = `${inputId}-message`;

    return (
      <div className="flex w-full flex-col gap-1.5">
        {label ? (
          <label
            htmlFor={inputId}
            className="text-sm font-medium text-text-primary"
          >
            {label}
          </label>
        ) : null}
        <div className="relative">
          {leadingIcon ? (
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary">
              {leadingIcon}
            </span>
          ) : null}
          <input
            ref={ref}
            id={inputId}
            aria-invalid={error ? true : undefined}
            aria-describedby={
              helperText || error ? messageId : undefined
            }
            className={cn(
              baseFieldClasses,
              "h-10",
              leadingIcon ? "pl-9" : undefined,
              error
                ? "border-error/60 focus:border-error"
                : "border-border focus:border-accent/60",
              className,
            )}
            {...rest}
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

Input.displayName = "Input";
