import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { ErrorState } from "../ui/ErrorState";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Class-based error boundary wrapping the whole app. It catches render
 * errors and shows an ErrorState fallback with real recovery actions,
 * logging the raw error to the console only.
 */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Raw details go to the console only — never into the UI.
    console.error("[error-boundary] render error caught", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-background px-4">
          <div className="w-full max-w-lg rounded-lg border border-border bg-panel">
            <ErrorState
              description="A rendering problem stopped this view. You can reload the application or return to the dashboard."
              onRetry={() => window.location.reload()}
            />
            <div className="flex justify-center pb-6">
              <button
                type="button"
                onClick={() => window.location.assign("/")}
                className="text-sm font-medium text-text-secondary underline-offset-4 transition-colors hover:text-text-primary hover:underline"
              >
                Return to dashboard
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
