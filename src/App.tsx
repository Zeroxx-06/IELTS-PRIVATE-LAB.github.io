import { BrowserRouter } from "react-router-dom";
import { AppRoutes } from "./routes/AppRoutes";
import { ErrorBoundary } from "./components/shared/ErrorBoundary";
import { SetupRequired } from "./pages/SetupRequired";
import { validateEnv } from "./lib/config/env";

/**
 * Application root.
 * - Missing or invalid environment configuration renders SetupRequiredPage
 *   (variable names only — never values) instead of crashing.
 * - Render errors are caught by the ErrorBoundary.
 * - The ToastProvider is mounted at the root of the route tree (inside
 *   AppRoutes) so every page, including the login page, can use toasts.
 */
export default function App() {
  const envValidation = validateEnv();
  if (!envValidation.ok) {
    return <SetupRequired />;
  }

  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </ErrorBoundary>
  );
}
