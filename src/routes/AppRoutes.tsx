import { Suspense, lazy, useEffect } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { AppShell } from "../layouts/AppShell";
import { Spinner } from "../components/ui/Spinner";
import { ToastProvider } from "../components/ui/Toast";

/*
 * ROUTE PROTECTION IS DELIBERATELY NOT IMPLEMENTED IN STAGE 1.
 * Authentication arrives in Stage 2 (Google-only sign-in with an
 * approved-email allowlist). No private data exists at this point, so all
 * routes are open until Stage 2 adds the real auth gate. Do not add a
 * fake security guard component here.
 */

const Overview = lazy(() => import("../pages/Overview"));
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
          <Route element={<AppShell />}>
            <Route path="/" element={<Overview />} />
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
          <Route path="/login" element={<Login />} />
        </Routes>
      </Suspense>
    </ToastProvider>
  );
}
