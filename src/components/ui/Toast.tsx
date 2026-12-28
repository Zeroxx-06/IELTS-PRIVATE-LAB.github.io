import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
  XCircle,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "../../utils/cn";
import { ToastContext } from "./useToast";
import type {
  ToastContextValue,
  ToastInput,
  ToastItem,
  ToastKind,
} from "./useToast";

const MAX_VISIBLE_TOASTS = 4;

const AUTO_DISMISS_MS: Record<ToastKind, number> = {
  info: 4000,
  success: 4000,
  warning: 4000,
  error: 6000,
};

const kindConfig: Record<
  ToastKind,
  { icon: LucideIcon; className: string }
> = {
  info: { icon: Info, className: "text-text-secondary" },
  success: { icon: CheckCircle2, className: "text-success" },
  error: { icon: XCircle, className: "text-error" },
  warning: { icon: AlertTriangle, className: "text-warning" },
};

/**
 * Toast system: ToastProvider + useToast() (in useToast.ts) + the toast
 * view. Toasts auto-dismiss after 4 seconds (errors after 6), can be
 * dismissed manually, are capped at 4 visible, and stack bottom-right
 * (top on mobile). The container is an aria-live="polite" region.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef<Map<number, number>>(new Map());

  const removeToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const showToast = useCallback(
    (toast: ToastInput) => {
      const id = nextIdRef.current;
      nextIdRef.current += 1;
      setToasts((current) =>
        [...current, { ...toast, id }].slice(-MAX_VISIBLE_TOASTS),
      );
      const timer = window.setTimeout(() => {
        timersRef.current.delete(id);
        removeToast(id);
      }, AUTO_DISMISS_MS[toast.kind]);
      timersRef.current.set(id, timer);
    },
    [removeToast],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({ showToast }),
    [showToast],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 top-4 z-[60] flex flex-col gap-2 sm:inset-x-auto sm:bottom-4 sm:right-4 sm:top-auto sm:w-80"
      >
        {toasts.map((toast) => {
          const config = kindConfig[toast.kind];
          const Icon = config.icon;
          return (
            <div
              key={toast.id}
              role="status"
              className="pointer-events-auto flex items-start gap-3 rounded-md border border-border bg-panel p-3.5 shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
            >
              <Icon
                className={cn("mt-0.5 h-4 w-4 shrink-0", config.className)}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-text-primary">
                  {toast.title}
                </p>
                {toast.description ? (
                  <p className="mt-0.5 text-xs text-text-secondary">
                    {toast.description}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => removeToast(toast.id)}
                aria-label="Dismiss notification"
                className="-mr-1 rounded-sm p-1 text-text-secondary transition-colors hover:bg-white/5 hover:text-text-primary"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
