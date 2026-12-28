import { useRef } from "react";
import type { KeyboardEvent } from "react";
import { cn } from "../../utils/cn";

export interface TabItem {
  id: string;
  label: string;
}

export interface TabsProps {
  tabs: TabItem[];
  /** Currently selected tab id (controlled). */
  activeId: string;
  onChange: (id: string) => void;
  /** Accessible name for the tab list. */
  ariaLabel: string;
  className?: string;
}

/**
 * Accessible tab list (role="tablist") with roving tabindex and full
 * arrow-key navigation. Render the matching panel yourself with
 * role="tabpanel", id={`panel-${id}`} and aria-labelledby={`tab-${id}`}.
 */
export function Tabs({
  tabs,
  activeId,
  onChange,
  ariaLabel,
  className,
}: TabsProps) {
  const listRef = useRef<HTMLDivElement>(null);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = tabs.findIndex((tab) => tab.id === activeId);
    const findNextIndex = (): number | null => {
      switch (event.key) {
        case "ArrowRight":
          return (currentIndex + 1) % tabs.length;
        case "ArrowLeft":
          return (currentIndex - 1 + tabs.length) % tabs.length;
        case "Home":
          return 0;
        case "End":
          return tabs.length - 1;
        default:
          return null;
      }
    };

    const nextIndex = findNextIndex();
    if (nextIndex === null) {
      return;
    }

    event.preventDefault();
    const nextTab = tabs[nextIndex];
    if (!nextTab) return;
    onChange(nextTab.id);
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>(
      '[role="tab"]',
    );
    buttons?.[nextIndex]?.focus();
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-border bg-panel-secondary p-1",
        className,
      )}
    >
      {tabs.map((tab) => {
        const selected = tab.id === activeId;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={selected}
            aria-controls={`panel-${tab.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={cn(
              "rounded-sm px-3 py-1.5 text-sm font-medium transition-colors duration-150",
              selected
                ? "bg-accent-soft text-accent"
                : "text-text-secondary hover:text-text-primary",
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
