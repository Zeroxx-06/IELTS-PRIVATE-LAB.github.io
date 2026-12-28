import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { SetupRequired } from "./SetupRequired";

describe("SetupRequiredPage", () => {
  it("lists the missing variable NAMES and never shows any value", () => {
    // The test environment has no Supabase variables defined, so this
    // renders the missing-configuration state.
    render(<SetupRequired />);
    expect(
      screen.getByText(/environment configuration needed/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/VITE_SUPABASE_URL is not set/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/VITE_SUPABASE_PUBLISHABLE_KEY is not set/i),
    ).toBeInTheDocument();
    // The quoted template lines contain PLACEHOLDERS only.
    expect(screen.getByText(/sb_publishable_YOUR_KEY/)).toBeInTheDocument();
    // No real-looking value appears anywhere in the page.
    expect(document.body.textContent).not.toMatch(/sb_publishable_[A-Za-z0-9_-]{16,}/);
    expect(document.body.textContent).not.toMatch(/eyJ[A-Za-z0-9_-]{40,}/);
  });

  it("has a working Check-again control", () => {
    render(<SetupRequired />);
    expect(
      screen.getByRole("button", { name: /check again/i }),
    ).toBeEnabled();
  });
});
