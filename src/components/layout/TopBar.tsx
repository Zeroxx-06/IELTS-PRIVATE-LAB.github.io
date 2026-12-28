import { useLocation } from "react-router-dom";
import { Link } from "react-router-dom";
import { ChevronRight, LockKeyhole, Menu, PanelLeft, Search } from "lucide-react";
import { findNavItem, findSectionLabelForItem } from "../../types/navigation";
import { Badge } from "../ui/Badge";
import { Tooltip } from "../ui/Tooltip";
import { ProfileMenu } from "./ProfileMenu";

export interface TopBarProps {
  /** Shows the hamburger button (mobile only). */
  showMobileNavButton: boolean;
  onOpenMobileNav: () => void;
  /** Shows the sidebar toggle button (tablet only). */
  showRailToggleButton: boolean;
  onToggleRail: () => void;
  onOpenSearch: () => void;
}

/**
 * Top bar: breadcrumb + current page title on the left; Private Edition
 * indicator, page search and the account menu on the right.
 */
export function TopBar({
  showMobileNavButton,
  onOpenMobileNav,
  showRailToggleButton,
  onToggleRail,
  onOpenSearch,
}: TopBarProps) {
  const location = useLocation();
  const current = findNavItem(location.pathname);
  const sectionLabel = current
    ? findSectionLabelForItem(current.path)
    : "Workspace";
  const pageTitle = current?.label ?? "Not found";

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-border bg-background/85 px-4 backdrop-blur sm:px-6">
      {showMobileNavButton ? (
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-white/5 hover:text-text-primary"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>
      ) : null}
      {showRailToggleButton ? (
        <Tooltip content="Toggle sidebar" placement="bottom">
          <button
            type="button"
            onClick={onToggleRail}
            aria-label="Toggle sidebar"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-white/5 hover:text-text-primary"
          >
            <PanelLeft className="h-5 w-5" aria-hidden="true" />
          </button>
        </Tooltip>
      ) : null}

      {/* Breadcrumb + page title */}
      <div className="min-w-0 flex-1">
        <nav
          aria-label="Breadcrumb"
          className="hidden items-center gap-1 text-xs text-text-secondary min-[420px]:flex"
        >
          <Link
            to="/"
            className="rounded-sm transition-colors hover:text-text-primary"
          >
            IELTS LAB
          </Link>
          <ChevronRight
            className="h-3 w-3 shrink-0 text-text-muted"
            aria-hidden="true"
          />
          <span>{sectionLabel}</span>
          <ChevronRight
            className="h-3 w-3 shrink-0 text-text-muted"
            aria-hidden="true"
          />
          <span aria-current="page" className="text-text-primary">
            {pageTitle}
          </span>
        </nav>
        <p className="truncate text-sm font-semibold text-text-primary sm:text-base">
          {pageTitle}
        </p>
      </div>

      <Badge variant="accent" className="hidden sm:inline-flex">
        <LockKeyhole className="h-3 w-3" aria-hidden="true" />
        Private Edition
      </Badge>

      <Tooltip content="Search pages" placement="bottom">
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Search pages"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-white/5 hover:text-text-primary"
        >
          <Search className="h-5 w-5" aria-hidden="true" />
        </button>
      </Tooltip>

      <ProfileMenu />
    </header>
  );
}
