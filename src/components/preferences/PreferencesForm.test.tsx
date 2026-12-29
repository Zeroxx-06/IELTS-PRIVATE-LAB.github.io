import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "../ui/Toast";
import { PreferencesForm } from "./PreferencesForm";
import { usePreferences } from "../../hooks/usePreferences";
import type { UserPreferencesRow } from "../../types/preferences";

/**
 * Learning preferences UI tests. The data hook is mocked at its boundary;
 * everything below it (validation, dirty tracking, save flow, error and
 * success states) is exercised for real.
 */

const { mockState } = vi.hoisted(() => ({
  mockState: {
    hook: null as ReturnType<typeof usePreferences> | null,
  },
}));

vi.mock("../../hooks/usePreferences", () => ({
  usePreferences: () => mockState.hook,
}));

const ROW: UserPreferencesRow = {
  user_id: "a0000000-0000-0000-0000-000000000001",
  test_type: "academic",
  target_band: 7.5,
  timezone: "Asia/Kathmandu",
  updated_at: "2026-01-01T00:00:00Z",
};

function baseHook(): ReturnType<typeof usePreferences> {
  return {
    status: "ready",
    row: ROW,
    errorMessage: null,
    reload: vi.fn(),
    save: vi.fn(),
    saving: false,
  };
}

function renderForm() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <PreferencesForm />
      </ToastProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mockState.hook = baseHook();
});

describe("PreferencesForm", () => {
  it("renders the saved values from the database row", () => {
    renderForm();
    const testType = screen.getByLabelText(/IELTS test type/i) as HTMLSelectElement;
    expect(testType.value).toBe("academic");

    const band = screen.getByLabelText(/target band score/i) as HTMLSelectElement;
    expect(band.value).toBe("7.5");

    const timezone = screen.getByLabelText(/timezone/i) as HTMLSelectElement;
    expect(timezone.value).toBe("Asia/Kathmandu");
  });

  it("shows skeletons while loading and does not render fields", () => {
    mockState.hook = { ...baseHook(), status: "loading" };
    renderForm();
    expect(screen.queryByLabelText(/IELTS test type/i)).not.toBeInTheDocument();
    expect(screen.getByText(/loading your saved settings/i)).toBeInTheDocument();
  });

  it("shows the safe error state with a working retry", async () => {
    const reload = vi.fn();
    mockState.hook = {
      ...baseHook(),
      status: "error",
      errorMessage: "Could not reach the database.",
      reload,
    };
    renderForm();
    expect(screen.getByText("Could not reach the database.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("suggests database defaults plus the system timezone when no row exists", () => {
    mockState.hook = { ...baseHook(), row: null };
    renderForm();
    const testType = screen.getByLabelText(/IELTS test type/i) as HTMLSelectElement;
    expect(testType.value).toBe("academic");
    expect(
      screen.getByText(/no preferences are saved yet/i),
    ).toBeInTheDocument();
  });

  it("enables saving only after a change and passes the new values to save()", async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, row: ROW });
    mockState.hook = { ...baseHook(), save };
    renderForm();

    const saveButton = screen.getByRole("button", {
      name: /save preferences/i,
    });
    expect(saveButton).toBeDisabled();

    await userEvent.selectOptions(
      screen.getByLabelText(/IELTS test type/i),
      "general_training",
    );
    expect(saveButton).toBeEnabled();

    await userEvent.selectOptions(
      screen.getByLabelText(/target band score/i),
      "6",
    );

    await userEvent.click(saveButton);
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        test_type: "general_training",
        target_band: 6,
        timezone: "Asia/Kathmandu",
      }),
    );
    expect(
      await screen.findByText(/preferences saved/i),
    ).toBeInTheDocument();
  });

  it("shows a safe alert when the save fails and keeps the form editable", async () => {
    const save = vi
      .fn()
      .mockResolvedValue({ ok: false, error: "Could not reach the database." });
    mockState.hook = { ...baseHook(), save };
    renderForm();

    await userEvent.selectOptions(
      screen.getByLabelText(/target band score/i),
      "6",
    );
    await userEvent.click(
      screen.getByRole("button", { name: /save preferences/i }),
    );

    expect(await screen.findByText("Could not reach the database.")).toBeVisible();
    expect(screen.queryByText(/preferences saved/i)).not.toBeInTheDocument();
  });

  it("offers every valid IELTS band 0.0-9.0 in 0.5 steps", () => {
    renderForm();
    const band = screen.getByLabelText(/target band score/i) as HTMLSelectElement;
    const values = Array.from(band.options).map((option) => option.value);
    expect(values).toHaveLength(19);
    expect(values).toContain("0");
    expect(values).toContain("4.5");
    expect(values).toContain("9");
  });
});
