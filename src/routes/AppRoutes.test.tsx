import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AppRoutes } from "./AppRoutes";

/**
 * Routing smoke tests. A valid environment is stubbed so App-level
 * configuration gating does not intercept these tests; fetch is mocked so
 * the dashboard health check does not touch the network.
 */

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://abcdefgh.supabase.co");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_testfixture");
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, status: 200 }),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("routing smoke tests", () => {
  it("/ lands on the dashboard welcome", async () => {
    renderAt("/");
    const welcome = await screen.findByText(
      "Make every practice session count.",
    );
    expect(welcome).toBeInTheDocument();
  });

  it("/login renders the disabled Google button and contains no password input", async () => {
    renderAt("/login");
    const googleButton = await screen.findByRole("button", {
      name: /continue with google/i,
    });
    expect(googleButton).toBeDisabled();
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/forgot password/i)).not.toBeInTheDocument();
  });

  it("an unknown route renders the NotFoundPage", async () => {
    renderAt("/definitely-not-a-page");
    expect(await screen.findByText(/nothing here \(404\)/i)).toBeInTheDocument();
  });

  it("/listening renders the UnderConstructionPage mentioning Stage 5", async () => {
    renderAt("/listening");
    expect(await screen.findByText(/not built yet/i)).toBeInTheDocument();
    // Exact match: the stage badge reads exactly "Stage 5".
    expect(await screen.findByText("Stage 5")).toBeInTheDocument();
  });
});
