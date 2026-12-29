import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateMyProfile, validateProfilePatch } from "./profile";

const { authApi, fromApi, mockState } = vi.hoisted(() => ({
  authApi: { getSession: vi.fn() },
  fromApi: vi.fn(),
  mockState: { configured: true },
}));

vi.mock("../supabase/client", () => ({
  getSupabaseClient: () => {
    if (!mockState.configured) {
      throw new Error("not configured");
    }
    return { auth: authApi, from: fromApi };
  },
}));

const SESSION = {
  session: {
    user: { id: "a0000000-0000-0000-0000-000000000001" },
  },
};

beforeEach(() => {
  authApi.getSession.mockReset();
  fromApi.mockReset();
  mockState.configured = true;
});

describe("validateProfilePatch", () => {
  it("accepts a normal name with or without an avatar URL", () => {
    expect(validateProfilePatch({ full_name: "Dibash", avatar_url: null })).toBeNull();
    expect(
      validateProfilePatch({
        full_name: "Dibash",
        avatar_url: "https://example.com/a.png",
      }),
    ).toBeNull();
    expect(validateProfilePatch({ full_name: "Dibash", avatar_url: "" })).toBeNull();
  });

  it("rejects empty names and over-long names", () => {
    expect(validateProfilePatch({ full_name: "   ", avatar_url: null })).toContain(
      "empty",
    );
    expect(
      validateProfilePatch({ full_name: "x".repeat(81), avatar_url: null }),
    ).toContain("80 characters");
  });

  it("rejects non-http avatar URLs", () => {
    expect(
      validateProfilePatch({ full_name: "Dibash", avatar_url: "javascript:alert(1)" }),
    ).toContain("valid http(s)");
    expect(
      validateProfilePatch({ full_name: "Dibash", avatar_url: "not a url" }),
    ).toContain("valid http(s)");
  });
});

describe("updateMyProfile", () => {
  it("patches ONLY full_name/avatar_url filtered by the SESSION user id", async () => {
    authApi.getSession.mockResolvedValue({
      data: SESSION,
      error: null,
    });
    const updateBuilder = {
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: {
          id: "a0000000-0000-0000-0000-000000000001",
          email: "owner@example.com",
          full_name: "New Name",
          avatar_url: null,
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-02T00:00:00Z",
        },
        error: null,
      }),
    };
    fromApi.mockReturnValue(updateBuilder);

    const result = await updateMyProfile({ full_name: "New Name", avatar_url: null });

    expect(result.ok).toBe(true);
    expect(updateBuilder.update).toHaveBeenCalledWith({
      full_name: "New Name",
      avatar_url: null,
    });
    // Identity comes from the session, never from client input.
    expect(updateBuilder.eq).toHaveBeenCalledWith(
      "id",
      "a0000000-0000-0000-0000-000000000001",
    );
    // Only the two RLS-permitted columns are ever sent.
    const patch = updateBuilder.update.mock.calls[0][0] as Record<string, unknown>;
    expect(Object.keys(patch).sort()).toEqual(["avatar_url", "full_name"]);
    expect("role" in patch).toBe(false);
    expect("id" in patch).toBe(false);
    expect("email" in patch).toBe(false);
  });

  it("rejects invalid input before touching the database", async () => {
    const result = await updateMyProfile({ full_name: "", avatar_url: null });
    expect(result.ok).toBe(false);
    expect(fromApi).not.toHaveBeenCalled();
  });

  it("refuses to act without a session", async () => {
    authApi.getSession.mockResolvedValue({ data: { session: null }, error: null });
    const result = await updateMyProfile({ full_name: "Dibash", avatar_url: null });
    expect(result.ok).toBe(false);
    expect(fromApi).not.toHaveBeenCalled();
  });

  it("maps database errors through describeDataError", async () => {
    authApi.getSession.mockResolvedValue({ data: SESSION, error: null });
    fromApi.mockReturnValue({
      update: () => ({
        eq: () => ({
          select: () => ({
            single: () =>
              Promise.resolve({
                data: null,
                error: {
                  message:
                    'relation "public.profiles" does not exist',
                },
              }),
          }),
        }),
      }),
    });

    const result = await updateMyProfile({ full_name: "Dibash", avatar_url: null });
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error).toContain(
      "Stage 2 migration has not been applied",
    );
  });

  it("maps session-expired errors to a re-auth message", async () => {
    authApi.getSession.mockResolvedValue({
      data: SESSION,
      error: { message: "JWT expired and no refresh token" },
    });
    const result = await updateMyProfile({ full_name: "Dibash", avatar_url: null });
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error).toContain("session has expired");
  });
});
