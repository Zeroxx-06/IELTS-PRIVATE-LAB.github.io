import { createContext, useContext } from "react";

/** Toast kinds. */
export type ToastKind = "info" | "success" | "error" | "warning";

/** What a caller passes to showToast. */
export interface ToastInput {
  kind: ToastKind;
  title: string;
  description?: string;
}

/** Internal toast record with an id. */
export interface ToastItem extends ToastInput {
  id: number;
}

export interface ToastContextValue {
  showToast: (toast: ToastInput) => void;
}

export const ToastContext = createContext<ToastContextValue | null>(null);

/** Access the toast system. Must be used inside a ToastProvider. */
export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within a ToastProvider.");
  }
  return context;
}
