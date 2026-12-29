import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchMyPreferences,
  saveMyPreferences,
  validatePreferenceValues,
} from "./preferences";

const { authApi, fromApi } = vi.hoisted(() => ({
  authApi: { getSession: vi.fn() },
  fromApi: vi.fn(),
}));

vi.mock("../supabase/client", () => ({
  getSupabaseClient: () => ({ auth: authApi, from: fromApi }),
}));

const USER_ID = "a0000000-0000-0000-0000-000000000001";
const SESSION = { session: { user: { id: USER_ID } } };

const ROW = {
  user_id: USER_ID,
  test_type: "academic",
  target_band: 7.5,
  timezone: "Asia/Kathmandu",
  updated_at: "2026-01-01T00:00:00Z",
};

beforeEach(() => {
  authApi.getSession.mockReset().mockResolvedValue({
    data: SESSION,
    error: null,
  });
  fromApi.mockReset();
});

describe("validatePreferenceValues", () => {
  it("accepts values the database CHECK constraints accept", () => {
    expect(
      validatePreferenceValues({
        test_type: "general_training",
        target_band: 6.5,
        timezone: "UTC",
      }),
    ).toEqual({});
  });

  it("rejects invalid bands, test types and timezones", () => {
    const errors = validatePreferenceValues({
      test_type: "IELTS specific" as never,
      target_band: 7.25,
      timezone: "Mars/Olympus",
    });
    expect(errors.test_type).toContain("Academic or General Training");
    expect(errors.target_band).toContain("0.5");
    expect(errors.timezone).toContain("valid timezone");
  });
});

describe("fetchMyPreferences", () => {
  it("returns the caller's own row, filtered by the session user id", async () => {
    const builder = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi
        .fn()
        .mockResolvedValue({ data: ROW, error: null }),
    };
    fromApi.mockReturnValue(builder);

    const result = await fetchMyPreferences();
    expect(result.kind).toBe("ok");
    if (result.kind === "ok") {
      expect(result.row.timezone).toBe("Asia/Kathmandu");
    }
    expect(builder.eq).toHaveBeenCalledWith("user_id", USER_ID);
  });

  it("reports a missing row as kind 'missing' (a normal state)", async () => {
    fromApi.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: () => Promise.resolve({ data: null, error: null }),
        }),
      }),
    });
    const result = await fetchMyPreferences();
    expect(result.kind).toBe("missing");
  });

  it("maps load errors to safe messages", async () => {
    fromApi.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: () =>
            Promise.resolve({
              data: null,
              error: { message: "permission denied for table user_preferences" },
            }),
        }),
      }),
    });
    const result = await fetchMyPreferences();
    expect(result.kind).toBe("error");
    if (result.kind === "error") {
      expect(result.message).toContain("permissions are missing");
    }
  });
});

describe("saveMyPreferences", () => {
  it("UPDATEs only the three permitted columns for an existing row", async () => {
    const maybeSingle = vi
      .fn()
      .mockResolvedValueOnce({ data: ROW, error: null }) // existence check
      .mockResolvedValueOnce({
        data: { ...ROW, target_band: 8 },
        error: null,
      }); // update result
    const updateBuilder = {
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      single: maybeSingle,
    };
    let call = 0;
    fromApi.mockImplementation(() => (call++ === 0
      ? {
          select: () => ({
            eq: () => ({ maybeSingle }),
          }),
        }
      : updateBuilder));

    const result = await saveMyPreferences({
      test_type: "academic",
      target_band: 8,
      timezone: "UTC",
    });

    expect(result.ok).toBe(true);
    const patch = updateBuilder.update.mock.calls[0][0] as Record<string, unknown>;
    expect(Object.keys(patch).sort()).toEqual([
      "target_band",
      "test_type",
      "timezone",
    ]);
    // user_id is NEVER part of an update — ownership cannot be moved.
    expect("user_id" in patch).toBe(false);
    expect(updateBuilder.eq).toHaveBeenCalledWith("user_id", USER_ID);
  });

  it("INSERTs the caller's own row when none exists yet", async () => {
    const maybeSingle = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: null });
    const insertBuilder = {
      insert: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      single: vi
        .fn()
        .mockResolvedValue({ data: { ...ROW, target_band: 6 }, error: null }),
    };
    let call = 0;
    fromApi.mockImplementation(() => (call++ === 0
      ? { select: () => ({ eq: () => ({ maybeSingle }) }) }
      : insertBuilder));

    const result = await saveMyPreferences({
      test_type: "general_training",
      target_band: 6,
      timezone: "UTC",
    });

    expect(result.ok).toBe(true);
    const inserted = insertBuilder.insert.mock.calls[0][0] as Record<
      string,
      unknown
    >;
    // user_id comes exclusively from the session identity.
    expect(inserted.user_id).toBe(USER_ID);
    expect(inserted.test_type).toBe("general_training");
    expect(inserted.target_band).toBe(6);
  });

  it("refuses invalid values before touching the database", async () => {
    const result = await saveMyPreferences({
      test_type: "academic",
      target_band: 7.25,
      timezone: "UTC",
    });
    expect(result.ok).toBe(false);
    expect(fromApi).not.toHaveBeenCalled();
  });

  it("refuses to act without a session", async () => {
    authApi.getSession.mockResolvedValue({
      data: { session: null },
      error: null,
    });
    const result = await saveMyPreferences({
      test_type: "academic",
      target_band: 7.5,
      timezone: "UTC",
    });
    expect(result.ok).toBe(false);
    expect(fromApi).not.toHaveBeenCalled();
  });

  it("maps save failures through describeDataError", async () => {
    const maybeSingle = vi
      .fn()
      .mockResolvedValueOnce({ data: ROW, error: null });
    fromApi.mockImplementation(() => ({
      update: () => ({
        eq: () => ({
          select: () => ({
            single: () =>
              Promise.resolve({
                data: null,
                error: { message: "TypeError: Failed to fetch" },
              }),
          }),
        }),
      }),
      select: () => ({ eq: () => ({ maybeSingle }) }),
    }));

    const result = await saveMyPreferences({
      test_type: "academic",
      target_band: 8,
      timezone: "UTC",
    });
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error).toContain(
      "Could not reach the database",
    );
  });
});
