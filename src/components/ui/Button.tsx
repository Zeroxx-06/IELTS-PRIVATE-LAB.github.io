import { forwardRef } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../../utils/cn";
import { Spinner } from "./Spinner";

export type ButtonVariant =
  | "primary"
  | "accent"
  | "secondary"
  | "ghost"
  | "danger";

export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner in place of the label and blocks further clicks. */
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-white text-on-accent border border-transparent hover:bg-[#e7e9ef] active:bg-[#dcdfe8]",
  accent:
    "bg-accent text-on-accent border border-transparent hover:bg-accent-hover",
  secondary:
    "bg-panel-secondary text-text-primary border border-border hover:border-[#39404f] hover:bg-[#1a1f2b]",
  ghost:
    "bg-transparent text-text-secondary border border-transparent hover:bg-white/5 hover:text-text-primary",
  danger: "bg-error text-white border border-transparent hover:bg-error/85",
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: "h-9 px-3 text-sm gap-1.5 rounded-sm",
  md: "h-10 px-4 text-sm gap-2 rounded-md",
  lg: "h-12 px-5 text-base gap-2 rounded-md",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = "primary",
      size = "md",
      loading = false,
      disabled = false,
      leftIcon,
      rightIcon,
      fullWidth = false,
      className,
      children,
      type = "button",
      ...rest
    },
    ref,
  ) => {
    const isDisabled = disabled || loading;
    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={cn(
          "inline-flex select-none items-center justify-center font-medium transition-colors duration-150",
          "disabled:pointer-events-none disabled:opacity-55",
          sizeClasses[size],
          variantClasses[variant],
          fullWidth && "w-full",
          className,
        )}
        {...rest}
      >
        {loading ? (
          <>
            <Spinner size="sm" />
            <span className="sr-only">
              {typeof children === "string" ? children : "Loading"}
            </span>
          </>
        ) : (
          <>
            {leftIcon ? (
              <span className="inline-flex shrink-0">{leftIcon}</span>
            ) : null}
            {children}
            {rightIcon ? (
              <span className="inline-flex shrink-0">{rightIcon}</span>
            ) : null}
          </>
        )}
      </button>
    );
  },
);

Button.displayName = "Button";
