import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { cn } from "../utils/cn";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { Sidebar } from "../components/layout/Sidebar";
import { TopBar } from "../components/layout/TopBar";
import { SearchDialog } from "../components/layout/SearchDialog";

const TABLET_UP_QUERY = "(min-width: 768px)";
const DESKTOP_QUERY = "(min-width: 1024px)";

/**
 * Authenticated-app layout shell (used by every in-app page).
 * Desktop (>=1024px): fixed 260px sidebar. Tablet (768-1023px): 72px icon
 * rail, toggleable to a full overlay sidebar. Mobile (<768px): hamburger
 * drawer with a backdrop that closes on Escape, backdrop click or navigation.
 */
export function AppShell() {
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const isTabletUp = useMediaQuery(TABLET_UP_QUERY);
  const location = useLocation();

  const [railExpanded, setRailExpanded] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const overlayOpen = drawerOpen || railExpanded;

  // Close transient layers on navigation.
  useEffect(() => {
    setDrawerOpen(false);
    setRailExpanded(false);
  }, [location.pathname]);

  // Close the overlay sidebar on Escape.
  useEffect(() => {
    if (!overlayOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
        setRailExpanded(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [overlayOpen]);

  const closeOverlay = () => {
    setDrawerOpen(false);
    setRailExpanded(false);
  };

  return (
    <div className="min-h-screen bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-md focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-on-accent"
      >
        Skip to content
      </a>

      {/* Desktop fixed sidebar */}
      {isDesktop ? (
        <aside
          aria-label="Primary navigation"
          className="fixed inset-y-0 left-0 z-30 w-[260px]"
        >
          <Sidebar variant="full" />
        </aside>
      ) : null}

      {/* Tablet icon rail */}
      {isTabletUp && !isDesktop ? (
        <aside
          aria-label="Primary navigation"
          className="fixed inset-y-0 left-0 z-30 w-[72px]"
        >
          <Sidebar variant="rail" onExpand={() => setRailExpanded(true)} />
        </aside>
      ) : null}

      {/* Overlay sidebar (mobile drawer / expanded tablet sidebar) */}
      {!isDesktop ? (
        <>
          <div
            className={cn(
              "fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity duration-200",
              overlayOpen ? "opacity-100" : "pointer-events-none opacity-0",
            )}
            onClick={closeOverlay}
            aria-hidden="true"
          />
          <aside
            aria-label="Primary navigation"
            aria-hidden={!overlayOpen}
            inert={!overlayOpen || undefined}
            className={cn(
              "fixed inset-y-0 left-0 z-50 w-[260px] transition-transform duration-200 ease-out",
              overlayOpen ? "translate-x-0" : "-translate-x-full",
            )}
          >
            <Sidebar variant="full" onCollapse={closeOverlay} />
          </aside>
        </>
      ) : null}

      {/* Main column */}
      <div
        className={cn(
          "flex min-h-screen flex-col",
          isDesktop && "pl-[260px]",
          isTabletUp && !isDesktop && "pl-[72px]",
        )}
      >
        <TopBar
          showMobileNavButton={!isTabletUp}
          onOpenMobileNav={() => setDrawerOpen(true)}
          showRailToggleButton={isTabletUp && !isDesktop}
          onToggleRail={() => setRailExpanded((value) => !value)}
          onOpenSearch={() => setSearchOpen(true)}
        />
        <main
          id="main-content"
          className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-6 lg:px-8"
        >
          <Outlet />
        </main>
        <footer className="border-t border-border px-4 py-4 sm:px-6 lg:px-8">
          <p className="text-center text-xs text-text-muted">
            IELTS LAB — Private Edition · Stage 3 · Real dashboard, profile
            and learning preferences on a private, database-checked access
            list
          </p>
        </footer>
      </div>

      <SearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
