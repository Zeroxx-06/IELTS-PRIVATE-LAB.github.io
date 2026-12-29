import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { usePreferences } from "./usePreferences";
import type { UserPreferencesRow } from "../types/preferences";

const { fetchApi, saveApi } = vi.hoisted(() => ({
  fetchApi: vi.fn(),
  saveApi: vi.fn(),
}));

vi.mock("../lib/data/preferences", () => ({
  fetchMyPreferences: (...args: unknown[]) => fetchApi(...args),
  saveMyPreferences: (...args: unknown[]) => saveApi(...args),
}));

const ROW: UserPreferencesRow = {
  user_id: "a0000000-0000-0000-0000-000000000001",
  test_type: "academic",
  target_band: 7.5,
  timezone: "Asia/Kathmandu",
  updated_at: "2026-01-01T00:00:00Z",
};

beforeEach(() => {
  fetchApi.mockReset();
  saveApi.mockReset();
});

describe("usePreferences", () => {
  it("loads an existing row into ready state", async () => {
    fetchApi.mockResolvedValue({ kind: "ok", row: ROW });
    const { result } = renderHook(() => usePreferences());
    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.row).toEqual(ROW);
    expect(result.current.errorMessage).toBeNull();
  });

  it("treats a missing row as ready with null row (not an error)", async () => {
    fetchApi.mockResolvedValue({ kind: "missing" });
    const { result } = renderHook(() => usePreferences());
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.row).toBeNull();
    expect(result.current.errorMessage).toBeNull();
  });

  it("surfaces load errors with the safe message and recovers on reload", async () => {
    fetchApi
      .mockResolvedValueOnce({
        kind: "error",
        message: "Could not reach the database.",
      })
      .mockResolvedValueOnce({ kind: "ok", row: ROW });

    const { result } = renderHook(() => usePreferences());
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.errorMessage).toBe("Could not reach the database.");
    expect(result.current.row).toBeNull();

    act(() => {
      result.current.reload();
    });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.row).toEqual(ROW);
  });

  it("save() stores the returned row and exposes the saving flag", async () => {
    fetchApi.mockResolvedValue({ kind: "ok", row: ROW });
    saveApi.mockResolvedValue({
      ok: true,
      row: { ...ROW, target_band: 8, timezone: "UTC" },
    });

    const { result } = renderHook(() => usePreferences());
    await waitFor(() => expect(result.current.status).toBe("ready"));

    let saveResult: { ok: boolean; error?: string } | undefined;
    await act(async () => {
      saveResult = await result.current.save({
        test_type: "academic",
        target_band: 8,
        timezone: "UTC",
      });
    });

    expect(saveResult?.ok).toBe(true);
    expect(result.current.saving).toBe(false);
    expect(result.current.row?.target_band).toBe(8);
    expect(result.current.row?.timezone).toBe("UTC");
  });

  it("save() failures keep the previous row and clear the saving flag", async () => {
    fetchApi.mockResolvedValue({ kind: "ok", row: ROW });
    saveApi.mockResolvedValue({
      ok: false,
      error: "Could not reach the database.",
    });

    const { result } = renderHook(() => usePreferences());
    await waitFor(() => expect(result.current.status).toBe("ready"));

    let saveResult: { ok: boolean; error?: string } | undefined;
    await act(async () => {
      saveResult = await result.current.save({
        test_type: "academic",
        target_band: 9,
        timezone: "UTC",
      });
    });

    expect(saveResult?.ok).toBe(false);
    expect(saveResult?.error).toBe("Could not reach the database.");
    expect(result.current.saving).toBe(false);
    expect(result.current.row).toEqual(ROW);
  });
});
