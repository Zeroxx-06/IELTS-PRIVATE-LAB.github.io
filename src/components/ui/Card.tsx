import type { HTMLAttributes } from "react";
import { cn } from "../../utils/cn";

export type CardProps = HTMLAttributes<HTMLDivElement>;

export function Card({ className, ...rest }: CardProps) {
  return (
    <div
      className={cn(
        "rounded-lg border border-border bg-panel shadow-[0_1px_2px_rgba(0,0,0,0.35)]",
        className,
      )}
      {...rest}
    />
  );
}

export type CardHeaderProps = HTMLAttributes<HTMLDivElement>;

export function CardHeader({ className, ...rest }: CardHeaderProps) {
  return (
    <div
      className={cn("flex flex-col gap-1 px-5 pb-1 pt-5", className)}
      {...rest}
    />
  );
}

export type CardTitleProps = HTMLAttributes<HTMLHeadingElement>;

export function CardTitle({ className, ...rest }: CardTitleProps) {
  return (
    <h3
      className={cn("text-base font-semibold text-text-primary", className)}
      {...rest}
    />
  );
}

export type CardDescriptionProps = HTMLAttributes<HTMLParagraphElement>;

export function CardDescription({ className, ...rest }: CardDescriptionProps) {
  return (
    <p
      className={cn("text-sm text-text-secondary", className)}
      {...rest}
    />
  );
}

export type CardContentProps = HTMLAttributes<HTMLDivElement>;

export function CardContent({ className, ...rest }: CardContentProps) {
  return <div className={cn("px-5 pb-5 pt-3", className)} {...rest} />;
}

export type CardFooterProps = HTMLAttributes<HTMLDivElement>;

export function CardFooter({ className, ...rest }: CardFooterProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-3 border-t border-border px-5 py-3.5",
        className,
      )}
      {...rest}
    />
  );
}
