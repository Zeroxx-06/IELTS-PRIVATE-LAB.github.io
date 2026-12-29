/**
 * Stage 4 tests — the owner/admin role gate.
 *
 * The gate shapes the user experience only; the pgTAP suite proves the
 * database denies the same actions to students independently.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const { mockAuth } = vi.hoisted(() => ({
  mockAuth: { status: "authorized" as string, role: null as string | null },
}));

vi.mock("./AuthContext", () => ({
  useAuth: () => mockAuth,
}));

import { RequireRole } from "./RequireRole";

function renderGate() {
  return render(
    <MemoryRouter>
      <RequireRole roles={["owner", "admin"]}>
        <div>PROTECTED CONTENT</div>
      </RequireRole>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mockAuth.status = "authorized";
  mockAuth.role = null;
});

describe("RequireRole", () => {
  it("renders children for an owner", () => {
    mockAuth.role = "owner";
    renderGate();
    expect(screen.getByText("PROTECTED CONTENT")).toBeInTheDocument();
  });

  it("renders children for an admin", () => {
    mockAuth.role = "admin";
    renderGate();
    expect(screen.getByText("PROTECTED CONTENT")).toBeInTheDocument();
  });

  it("refuses a student with the role explanation", () => {
    mockAuth.role = "student";
    renderGate();
    expect(screen.queryByText("PROTECTED CONTENT")).not.toBeInTheDocument();
    expect(screen.getByText(/owner or admin access required/i)).toBeInTheDocument();
    expect(screen.getByText(/private access list/i)).toBeInTheDocument();
  });

  it("refuses when no role is available (fail closed)", () => {
    mockAuth.role = null;
    renderGate();
    expect(screen.queryByText("PROTECTED CONTENT")).not.toBeInTheDocument();
    expect(screen.getByText(/owner or admin access required/i)).toBeInTheDocument();
  });

  it("renders nothing while the auth state machine is still resolving", () => {
    mockAuth.status = "checking-access";
    mockAuth.role = "owner";
    const { container } = renderGate();
    expect(container.textContent).toBe("");
    expect(screen.queryByText(/owner or admin access required/i)).not.toBeInTheDocument();
  });
});
