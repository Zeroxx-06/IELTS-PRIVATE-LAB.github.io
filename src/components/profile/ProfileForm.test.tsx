import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "../ui/Toast";
import { ProfileForm } from "./ProfileForm";
import { updateMyProfile } from "../../lib/data/profile";
import type { AuthContextValue } from "../../auth/AuthContext";
import type { Profile } from "../../types/auth";

/**
 * Profile editing tests. updateMyProfile is mocked at the data boundary;
 * the form's own behaviour (dirty tracking, success flow, error flow, and
 * the guarantee that neither email nor role can be edited) is exercised.
 */

const { mockState } = vi.hoisted(() => ({
  mockState: {
    auth: null as AuthContextValue | null,
  },
}));

vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => mockState.auth,
}));

vi.mock("../../lib/data/profile", () => ({
  updateMyProfile: vi.fn(),
}));

const PROFILE: Profile = {
  id: "a0000000-0000-0000-0000-000000000001",
  email: "owner@example.com",
  full_name: "Lab Owner",
  avatar_url: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

function baseAuth(): AuthContextValue {
  return {
    status: "authorized",
    session: null,
    user: null,
    profile: PROFILE,
    role: "owner",
    denialReason: null,
    errorMessage: null,
    isConfigured: true,
    signInWithGoogle: vi.fn(),
    signOut: vi.fn(),
    refreshProfile: vi.fn(async () => undefined),
  } as unknown as AuthContextValue;
}

function renderForm() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <ProfileForm />
      </ToastProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mockState.auth = baseAuth();
  vi.mocked(updateMyProfile).mockReset();
});

describe("ProfileForm", () => {
  it("shows the real name from the profile row", () => {
    renderForm();
    const nameInput = screen.getByLabelText(/full name/i) as HTMLInputElement;
    expect(nameInput.value).toBe("Lab Owner");
  });

  it("disables saving until something changes, then saves and syncs auth state", async () => {
    const refreshProfile = vi.fn(async () => undefined);
    mockState.auth = { ...baseAuth(), refreshProfile };
    vi.mocked(updateMyProfile).mockResolvedValue({
      ok: true,
      profile: { ...PROFILE, full_name: "Dibash K." },
    });

    renderForm();
    const saveButton = screen.getByRole("button", { name: /save changes/i });
    expect(saveButton).toBeDisabled();

    const nameInput = screen.getByLabelText(/full name/i);
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, "Dibash K.");
    expect(saveButton).toBeEnabled();

    await userEvent.click(saveButton);

    await waitFor(() =>
      expect(updateMyProfile).toHaveBeenCalledWith({
        full_name: "Dibash K.",
        avatar_url: null,
      }),
    );
    expect(refreshProfile).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/profile saved/i)).toBeInTheDocument();
  });

  it("shows the safe error message and does not touch auth state on failure", async () => {
    const refreshProfile = vi.fn(async () => undefined);
    mockState.auth = { ...baseAuth(), refreshProfile };
    vi.mocked(updateMyProfile).mockResolvedValue({
      ok: false,
      error: "The database refused this request because required permissions are missing.",
    });

    renderForm();
    const nameInput = screen.getByLabelText(/full name/i);
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, "Dibash");
    await userEvent.click(screen.getByRole("button", { name: /save changes/i }));

    expect(
      await screen.findByText(/permissions are missing/i),
    ).toBeInTheDocument();
    expect(refreshProfile).not.toHaveBeenCalled();
    expect(screen.queryByText(/profile saved/i)).not.toBeInTheDocument();
  });

  it("offers no way to edit email or role", () => {
    renderForm();
    // Only two editable fields exist.
    expect(screen.getByLabelText(/full name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/avatar image url/i)).toBeInTheDocument();
    // No email or role inputs anywhere in the form.
    expect(screen.queryByLabelText(/^email$/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/role/i)).not.toBeInTheDocument();
    // The email is displayed as fact, not as an editable field.
    expect(screen.getByText(/your role is granted by the owner/i)).toBeInTheDocument();
    expect(screen.getByText(/email comes from your/i)).toBeInTheDocument();
  });

  it("resyncs the fields when the authoritative profile changes", async () => {
    const { rerender } = renderForm();
    mockState.auth = {
      ...baseAuth(),
      profile: { ...PROFILE, full_name: "Fresh From Db" },
    };
    rerender(
      <MemoryRouter>
        <ToastProvider>
          <ProfileForm />
        </ToastProvider>
      </MemoryRouter>,
    );
    await waitFor(() =>
      expect(
        (screen.getByLabelText(/full name/i) as HTMLInputElement).value,
      ).toBe("Fresh From Db"),
    );
  });
});
