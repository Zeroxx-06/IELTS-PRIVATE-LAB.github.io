import { Suspense, lazy, useEffect } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { AppShell } from "../layouts/AppShell";
import { ProtectedRoute } from "../auth/ProtectedRoute";
import { AccessDeniedPage } from "../pages/AccessDenied";
import { Spinner } from "../components/ui/Spinner";
import { ToastProvider } from "../components/ui/Toast";

/*
 * STAGE 3 ROUTING:
 * - /login and /access-denied are the only public routes.
 * - Everything else lives behind <ProtectedRoute>, which requires a signed-in
 *   session that the database allowlist approves. Stage 3 adds the dedicated
 *   profile (/profile) and learning-preferences (/preferences) pages. This
 *   gate shapes the user experience; the authoritative enforcement is Row
 *   Level Security in PostgreSQL (see
 *   supabase/migrations/20261228120000_private_auth_security.sql).
 */

const Overview = lazy(() => import("../pages/Overview"));
const Profile = lazy(() => import("../pages/Profile"));
const Preferences = lazy(() => import("../pages/Preferences"));
const Listening = lazy(() => import("../pages/Listening"));
const Reading = lazy(() => import("../pages/Reading"));
const Writing = lazy(() => import("../pages/Writing"));
const Speaking = lazy(() => import("../pages/Speaking"));
const MockExams = lazy(() => import("../pages/MockExams"));
const StudyPlan = lazy(() => import("../pages/StudyPlan"));
const Vocabulary = lazy(() => import("../pages/Vocabulary"));
const Bookmarks = lazy(() => import("../pages/Bookmarks"));
const Progress = lazy(() => import("../pages/Progress"));
const Settings = lazy(() => import("../pages/Settings"));
const Login = lazy(() => import("../pages/Login"));
const NotFound = lazy(() => import("../pages/NotFound"));

/*
 * AccessDenied is rendered by ProtectedRoute for refused sessions, so it is
 * part of the critical auth chunk and imported statically above.
 */

/** Resets the scroll position to the top on every navigation. */
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function RouteFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <Spinner size="lg" />
    </div>
  );
}

export function AppRoutes() {
  return (
    <ToastProvider>
      <ScrollToTop />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          {/* Public routes */}
          <Route path="/login" element={<Login />} />
          <Route path="/access-denied" element={<AccessDeniedPage />} />

          {/* Private app — requires an approved signed-in session */}
          <Route
            element={
              <ProtectedRoute>
                <AppShell />
              </ProtectedRoute>
            }
          >
            <Route path="/" element={<Overview />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/preferences" element={<Preferences />} />
            <Route path="/listening" element={<Listening />} />
            <Route path="/reading" element={<Reading />} />
            <Route path="/writing" element={<Writing />} />
            <Route path="/speaking" element={<Speaking />} />
            <Route path="/mock-exams" element={<MockExams />} />
            <Route path="/study-plan" element={<StudyPlan />} />
            <Route path="/vocabulary" element={<Vocabulary />} />
            <Route path="/bookmarks" element={<Bookmarks />} />
            <Route path="/progress" element={<Progress />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Suspense>
    </ToastProvider>
  );
}
