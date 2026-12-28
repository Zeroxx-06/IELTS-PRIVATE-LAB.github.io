import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { useSupabaseHealth } from "./useSupabaseHealth";

beforeEach(() => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://abcdefgh.supabase.co");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_testfixture");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("useSupabaseHealth", () => {
  it("returns connected on a successful health check", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useSupabaseHealth());

    await waitFor(() => expect(result.current.status).toBe("connected"));
    expect(fetchMock).toHaveBeenCalledWith(
      "https://abcdefgh.supabase.co/auth/v1/health",
      expect.objectContaining({
        method: "GET",
        headers: { apikey: "sb_publishable_testfixture" },
      }),
    );
    expect(result.current.projectHost).toBe("abcdefgh.supabase.co");
  });

  it("returns unreachable when the network request fails", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useSupabaseHealth());

    await waitFor(() => expect(result.current.status).toBe("unreachable"));
    expect(result.current.detail).toMatch(/could not reach supabase/i);
  });

  it("returns error on a non-OK HTTP response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 401 }),
    );
    const { result } = renderHook(() => useSupabaseHealth());
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.detail).toMatch(/401/);
  });

  it("returns unconfigured and performs no network call when env is missing", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useSupabaseHealth());

    await waitFor(() => expect(result.current.status).toBe("unconfigured"));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
