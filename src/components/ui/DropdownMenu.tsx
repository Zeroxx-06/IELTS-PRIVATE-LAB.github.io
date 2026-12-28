import { useCallback, useEffect, useRef, useState } from "react";
import type {
  FocusEvent as ReactFocusEvent,
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode,
} from "react";
import { cn } from "../../utils/cn";
import { Tooltip } from "./Tooltip";

export type DropdownMenuItem =
  | {
      kind: "item";
      id: string;
      label: string;
      icon?: ReactNode;
      /** Disabled items are announced and visually muted but not selectable. */
      disabled?: boolean;
      /** Explanation shown on hover/focus (useful for disabled items). */
      tooltip?: string;
      /** Persistent secondary line rendered under the label. */
      note?: string;
      onSelect?: () => void;
    }
  | { kind: "divider" };

export interface DropdownMenuProps {
  /** Accessible label for the trigger button and the menu. */
  triggerLabel: string;
  /** Trigger content — usually a Lucide icon. */
  trigger: ReactNode;
  items: DropdownMenuItem[];
  /** Alignment of the menu relative to the trigger. */
  align?: "start" | "end";
  className?: string;
}

type SelectableItem = Extract<DropdownMenuItem, { kind: "item" }>;

/**
 * Keyboard-operable dropdown menu: trigger + items, ArrowUp/ArrowDown
 * navigation, Home/End jumps, Enter/Space selection, Escape and outside
 * click to close, focus returned to the trigger on close.
 */
export function DropdownMenu({
  triggerLabel,
  trigger,
  items,
  align = "end",
  className,
}: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const selectableItems = items.filter(
    (item): item is SelectableItem => item.kind === "item",
  );

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  // Close when a pointer press happens outside the menu root.
  useEffect(() => {
    if (!open) {
      return;
    }
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        close(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [open, close]);

  // Close when Tab moves focus out of the menu root.
  const handleBlurCapture = (event: ReactFocusEvent) => {
    if (
      open &&
      !rootRef.current?.contains(event.relatedTarget as Node)
    ) {
      close(false);
    }
  };

  // Keep DOM focus on the active item while navigating with the keyboard.
  useEffect(() => {
    if (!open) {
      return;
    }
    const buttons = menuRef.current?.querySelectorAll<HTMLButtonElement>(
      '[role="menuitem"]:not([aria-disabled="true"])',
    );
    buttons?.[activeIndex]?.focus();
  }, [open, activeIndex]);

  const moveActive = (direction: 1 | -1) => {
    const count = selectableItems.length;
    if (count === 0) {
      return;
    }
    setActiveIndex((current) => {
      let next = current;
      for (let step = 0; step < count; step += 1) {
        next = (next + direction + count) % count;
        if (!selectableItems[next].disabled) {
          return next;
        }
      }
      return current;
    });
  };

  const selectActive = () => {
    const item = selectableItems[activeIndex];
    if (!item || item.disabled) {
      return;
    }
    item.onSelect?.();
    close(true);
  };

  const openMenu = () => {
    const firstEnabled = selectableItems.findIndex((item) => !item.disabled);
    setActiveIndex(firstEnabled >= 0 ? firstEnabled : 0);
    setOpen(true);
  };

  const handleTriggerKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key === "ArrowDown" && !open) {
      event.preventDefault();
      openMenu();
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      close(true);
    }
  };

  const handleMenuKeyDown = (event: ReactKeyboardEvent) => {
    switch (event.key) {
      case "Escape":
        event.preventDefault();
        close(true);
        break;
      case "ArrowDown":
        event.preventDefault();
        moveActive(1);
        break;
      case "ArrowUp":
        event.preventDefault();
        moveActive(-1);
        break;
      case "Home": {
        event.preventDefault();
        const first = selectableItems.findIndex((item) => !item.disabled);
        setActiveIndex(first >= 0 ? first : 0);
        break;
      }
      case "End": {
        event.preventDefault();
        let lastEnabled = -1;
        for (let i = selectableItems.length - 1; i >= 0; i -= 1) {
          if (!selectableItems[i].disabled) {
            lastEnabled = i;
            break;
          }
        }
        setActiveIndex(lastEnabled >= 0 ? lastEnabled : 0);
        break;
      }
      case "Enter":
      case " ":
        event.preventDefault();
        selectActive();
        break;
      default:
        break;
    }
  };

  return (
    <div
      ref={rootRef}
      className={cn("relative inline-flex", className)}
      onBlurCapture={handleBlurCapture}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={triggerLabel}
        onClick={() => (open ? close(false) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
        className="inline-flex h-10 w-10 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-white/5 hover:text-text-primary"
      >
        {trigger}
      </button>
      {open ? (
        <div
          ref={menuRef}
          role="menu"
          aria-label={triggerLabel}
          onKeyDown={handleMenuKeyDown}
          className={cn(
            "absolute top-full z-40 mt-1.5 min-w-60 rounded-md border border-border bg-panel p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.5)]",
            align === "end" ? "right-0" : "left-0",
          )}
        >
          {items.map((item, renderIndex) => {
            if (item.kind === "divider") {
              return (
                <div
                  key={`divider-${renderIndex}`}
                  role="separator"
                  className="my-1.5 h-px bg-border"
                />
              );
            }
            const selectableIndex = selectableItems.indexOf(item);
            const isActive = selectableIndex === activeIndex;
            const button = (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                aria-disabled={item.disabled || undefined}
                tabIndex={-1}
                onClick={() => {
                  if (item.disabled) {
                    return;
                  }
                  item.onSelect?.();
                  close(true);
                }}
                onMouseEnter={() => setActiveIndex(selectableIndex)}
                className={cn(
                  "flex w-full items-start gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm transition-colors",
                  item.disabled
                    ? "cursor-not-allowed text-text-muted"
                    : isActive
                      ? "bg-white/5 text-text-primary"
                      : "text-text-secondary hover:text-text-primary",
                )}
              >
                {item.icon ? (
                  <span className="mt-0.5 shrink-0">{item.icon}</span>
                ) : null}
                <span className="min-w-0 flex-1">
                  <span className="block">{item.label}</span>
                  {item.note ? (
                    <span
                      className={cn(
                        "mt-0.5 block text-xs",
                        item.disabled
                          ? "text-text-muted"
                          : "text-text-secondary",
                      )}
                    >
                      {item.note}
                    </span>
                  ) : null}
                </span>
              </button>
            );
            return item.tooltip ? (
              <Tooltip
                key={item.id}
                content={item.tooltip}
                placement="bottom"
                className="w-full"
              >
                {button}
              </Tooltip>
            ) : (
              button
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
