import { useState } from "react";
import { NavLink } from "react-router-dom";
import {
  FlaskConical,
  LockKeyhole,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
} from "lucide-react";
import { NAV_SECTIONS } from "../../types/navigation";
import { cn } from "../../utils/cn";
import { useAuth } from "../../auth/AuthContext";
import { Badge } from "../ui/Badge";
import { Input } from "../ui/Input";
import { Logo } from "../ui/Logo";
import { Tooltip } from "../ui/Tooltip";

export type SidebarVariant = "full" | "rail";

export interface SidebarProps {
  variant: SidebarVariant;
  /** Rail only: switches back to the full sidebar. */
  onExpand?: () => void;
  /** Full variant (overlay mode only): closes the overlay sidebar. */
  onCollapse?: () => void;
  /** Called after a navigation link is activated (closes the mobile drawer). */
  onNavigate?: () => void;
}

/**
 * Primary navigation sidebar, rendered from the typed navigation config.
 * Desktop: fixed 260px sidebar. Tablet: 72px icon rail with tooltips.
 * The full variant is also used inside the mobile/tablet overlay drawer.
 */
export function Sidebar({
  variant,
  onExpand,
  onCollapse,
  onNavigate,
}: SidebarProps) {
  const [query, setQuery] = useState("");
  const { role } = useAuth();
  const isRail = variant === "rail";
  const trimmedQuery = query.trim().toLowerCase();
  const matches = (label: string) =>
    trimmedQuery === "" || label.toLowerCase().includes(trimmedQuery);
  /** Role-aware visibility: items with `roles` show only for those roles. */
  const roleAllows = (roles: typeof NAV_SECTIONS[number]["items"][number]["roles"]) =>
    roles === undefined || (role !== null && roles.includes(role));
  const anyMatch = NAV_SECTIONS.some((section) =>
    section.items.some(
      (item) => roleAllows(item.roles) && matches(item.label),
    ),
  );

  const linkClasses = ({
    isActive,
  }: {
    isActive: boolean;
  }) =>
    cn(
      "flex items-center gap-3 rounded-md text-sm font-medium transition-colors duration-150",
      isRail ? "h-11 w-11 justify-center" : "h-10 px-2.5",
      isActive
        ? "bg-accent-soft text-accent"
        : "text-text-secondary hover:bg-white/5 hover:text-text-primary",
    );

  return (
    <div className="flex h-full flex-col border-r border-border bg-sidebar">
      {/* Brand */}
      <div
        className={cn(
          "flex h-16 shrink-0 items-center border-b border-border",
          isRail ? "justify-center" : "justify-between px-4",
        )}
      >
        {isRail ? (
          <Tooltip content="IELTS LAB — Private Edition" placement="right">
            <NavLink
              to="/"
              onClick={onNavigate}
              aria-label="IELTS LAB — Private Edition, go to Overview"
              className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border bg-panel-secondary text-accent transition-colors hover:text-accent-hover"
            >
              <FlaskConical className="h-5 w-5" aria-hidden="true" />
            </NavLink>
          </Tooltip>
        ) : (
          <>
            <NavLink
              to="/"
              onClick={onNavigate}
              aria-label="IELTS LAB — Private Edition, go to Overview"
              className="rounded-md"
            >
              <Logo size="md" />
            </NavLink>
            {onCollapse ? (
              <button
                type="button"
                onClick={onCollapse}
                aria-label="Close navigation"
                className="inline-flex h-9 w-9 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-white/5 hover:text-text-primary"
              >
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </>
        )}
      </div>

      {/* Navigation filter (full sidebar only) */}
      {!isRail ? (
        <div className="px-3 py-3">
          <Input
            type="search"
            aria-label="Filter navigation"
            placeholder="Filter navigation"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            leadingIcon={<Search className="h-4 w-4" aria-hidden="true" />}
          />
        </div>
      ) : null}

      {/* Sections */}
      <nav
        aria-label="Primary"
        className="min-h-0 flex-1 overflow-y-auto px-3 pb-4"
      >
        {NAV_SECTIONS.map((section) => {
          const visibleItems = section.items.filter(
            (item) => roleAllows(item.roles) && matches(item.label),
          );
          if (visibleItems.length === 0) {
            return null;
          }
          return (
            <div key={section.id} className="mt-4 first:mt-1">
              {isRail ? (
                <div className="mx-2 mb-2 mt-3 h-px bg-border first:mt-2" />
              ) : (
                <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                  {section.label}
                </p>
              )}
              <ul className="space-y-1">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const stageHint =
                    item.stage !== null
                      ? `${item.label} — arrives in Stage ${item.stage}`
                      : item.label;
                  return (
                    <li key={item.id}>
                      {isRail ? (
                        <Tooltip content={stageHint} placement="right">
                          <NavLink
                            to={item.path}
                            onClick={onNavigate}
                            className={linkClasses}
                            end={item.path === "/"}
                          >
                            <Icon className="h-5 w-5" aria-hidden="true" />
                          </NavLink>
                        </Tooltip>
                      ) : (
                        <NavLink
                          to={item.path}
                          onClick={onNavigate}
                          className={linkClasses}
                          end={item.path === "/"}
                        >
                          <Icon
                            className="h-[18px] w-[18px] shrink-0"
                            aria-hidden="true"
                          />
                          <span className="min-w-0 flex-1 truncate">
                            {item.label}
                          </span>
                          {item.stage !== null ? (
                            <Badge
                              variant="neutral"
                              className="shrink-0 px-1.5 text-[10px]"
                            >
                              S{item.stage}
                            </Badge>
                          ) : null}
                        </NavLink>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
        {trimmedQuery !== "" && !anyMatch ? (
          <p className="px-2 py-4 text-sm text-text-muted">
            No navigation matches "{query}"
          </p>
        ) : null}
      </nav>

      {/* Private workspace indicator + footer */}
      <div
        className={cn(
          "shrink-0 border-t border-border",
          isRail
            ? "flex flex-col items-center gap-2 px-2 py-3"
            : "px-4 py-3",
        )}
      >
        {isRail ? (
          <>
            <Tooltip
              content="Private workspace — invitation only"
              placement="right"
            >
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-md text-text-secondary">
                <LockKeyhole className="h-4 w-4" aria-hidden="true" />
              </span>
            </Tooltip>
            {onExpand ? (
              <Tooltip content="Expand sidebar" placement="right">
                <button
                  type="button"
                  onClick={onExpand}
                  aria-label="Expand sidebar"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-white/5 hover:text-text-primary"
                >
                  <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
                </button>
              </Tooltip>
            ) : null}
          </>
        ) : (
          <>
            <div className="flex items-center gap-2.5 rounded-md border border-border bg-panel px-3 py-2.5">
              <LockKeyhole
                className="h-4 w-4 shrink-0 text-accent"
                aria-hidden="true"
              />
              <span className="min-w-0">
                <span className="block text-xs font-medium text-text-primary">
                  Private workspace
                </span>
                <span className="block text-[11px] text-text-secondary">
                  Invitation-only access
                </span>
              </span>
            </div>
            <p className="pt-2 text-[11px] text-text-muted">
              Private Edition — Stage 4
            </p>
          </>
        )}
      </div>
    </div>
  );
}
