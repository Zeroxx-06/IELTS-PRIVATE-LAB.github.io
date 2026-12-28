import { AlertTriangle } from "lucide-react";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";

export interface ErrorStateProps {
  /** Human-readable description of what failed. Never include raw errors, stack traces, or values. */
  description?: string;
  /** Called when the user activates the Retry button. */
  onRetry?: () => void;
  className?: string;
}

/**
 * Standard error state with a human-readable message and a Retry action.
 * Raw error details go to the console only — never into this UI.
 */
export function ErrorState({
  description = "An unexpected problem occurred. You can try again — if the problem continues, check the application console for details.",
  onRetry,
  className,
}: ErrorStateProps) {
  return (
    <EmptyState
      className={className}
      icon={<AlertTriangle className="h-5 w-5" />}
      title="Something went wrong"
      description={description}
      action={
        onRetry ? (
          <Button variant="secondary" onClick={onRetry}>
            Retry
          </Button>
        ) : undefined
      }
    />
  );
}
