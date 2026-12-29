import { Suspense, lazy, useEffect } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { AppShell } from "../layouts/AppShell";
import { ProtectedRoute } from "../auth/ProtectedRoute";
import { RequireRole } from "../auth/RequireRole";
import { CONTENT_MANAGER_ROLES } from "../lib/question-bank/constants";
import { AccessDeniedPage } from "../pages/AccessDenied";
import { Spinner } from "../components/ui/Spinner";
import { ToastProvider } from "../components/ui/Toast";

/*
 * STAGE 4 ROUTING:
 * - /login and /access-denied are the only public routes.
 * - Everything else lives behind <ProtectedRoute>, which requires a signed-in
 *   session that the database allowlist approves.
 * - The /admin/question-bank area additionally requires the owner or admin
 *   role (<RequireRole>). That gate shapes the user experience only: Row
 *   Level Security in PostgreSQL is the real boundary — students cannot read
 *   drafts or answer keys even by calling the API directly (see
 *   supabase/migrations/20261229120000_stage4_question_bank.sql).
 */

const Overview = lazy(() => import("../pages/Overview"));
const Profile = lazy(() => import("../pages/Profile"));
const Preferences = lazy(() => import("../pages/Preferences"));
const Listening = lazy(() => import("../pages/Listening"));
const ListeningTestInstructions = lazy(
  () => import("../pages/listening/TestInstructionsPage"),
);
const ListeningExamRunner = lazy(
  () => import("../pages/listening/ExamRunnerPage"),
);
const ListeningAttemptResults = lazy(
  () => import("../pages/listening/AttemptResultsPage"),
);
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

// Stage 4 — owner/admin content management area.
const QuestionBank = lazy(() => import("../pages/admin/QuestionBankPage"));
const QuestionEditor = lazy(() => import("../pages/admin/QuestionEditorPage"));
const QuestionDetail = lazy(() => import("../pages/admin/QuestionDetailPage"));
const Passages = lazy(() => import("../pages/admin/PassagesPage"));

// Stage 5 — owner/admin listening test management.
const ListeningTests = lazy(() => import("../pages/admin/ListeningTestsPage"));
const ListeningTestBuilder = lazy(
  () => import("../pages/admin/ListeningTestBuilderPage"),
);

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
            <Route path="/listening/:testId" element={<ListeningTestInstructions />} />
            <Route path="/listening/attempt/:attemptId" element={<ListeningAttemptResults />} />
            <Route path="/listening/attempt/:attemptId/run" element={<ListeningExamRunner />} />
            <Route path="/reading" element={<Reading />} />
            <Route path="/writing" element={<Writing />} />
            <Route path="/speaking" element={<Speaking />} />
            <Route path="/mock-exams" element={<MockExams />} />
            <Route path="/study-plan" element={<StudyPlan />} />
            <Route path="/vocabulary" element={<Vocabulary />} />
            <Route path="/bookmarks" element={<Bookmarks />} />
            <Route path="/progress" element={<Progress />} />
            <Route path="/settings" element={<Settings />} />

            {/* Stage 4 — owner/admin question bank management */}
            <Route
              path="/admin/question-bank"
              element={
                <RequireRole roles={CONTENT_MANAGER_ROLES}>
                  <QuestionBank />
                </RequireRole>
              }
            />
            <Route
              path="/admin/question-bank/new"
              element={
                <RequireRole roles={CONTENT_MANAGER_ROLES}>
                  <QuestionEditor />
                </RequireRole>
              }
            />
            <Route
              path="/admin/question-bank/passages"
              element={
                <RequireRole roles={CONTENT_MANAGER_ROLES}>
                  <Passages />
                </RequireRole>
              }
            />
            <Route
              path="/admin/question-bank/:id"
              element={
                <RequireRole roles={CONTENT_MANAGER_ROLES}>
                  <QuestionDetail />
                </RequireRole>
              }
            />
            <Route
              path="/admin/question-bank/:id/edit"
              element={
                <RequireRole roles={CONTENT_MANAGER_ROLES}>
                  <QuestionEditor />
                </RequireRole>
              }
            />

            {/* Stage 5 — owner/admin listening test management */}
            <Route
              path="/admin/listening"
              element={
                <RequireRole roles={CONTENT_MANAGER_ROLES}>
                  <ListeningTests />
                </RequireRole>
              }
            />
            <Route
              path="/admin/listening/:id"
              element={
                <RequireRole roles={CONTENT_MANAGER_ROLES}>
                  <ListeningTestBuilder />
                </RequireRole>
              }
            />

            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Suspense>
    </ToastProvider>
  );
}
