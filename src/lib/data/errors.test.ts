import { describe, expect, it } from "vitest";
import { describeDataError } from "./errors";

/**
 * The Stage 3 data layer must translate raw PostgREST messages into safe,
 * actionable explanations — never raw database errors, never secrets.
 */
describe("describeDataError", () => {
  it("explains a missing table/function as an unapplied migration", () => {
    const result = describeDataError(
      "Could not find the function public.get_my_access() in the schema cache",
    );
    expect(result).toContain("Stage 2 migration has not been applied");
  });

  it("explains missing relations the same way", () => {
    const result = describeDataError(
      'relation "public.user_preferences" does not exist',
    );
    expect(result).toContain("Stage 2 migration has not been applied");
  });

  it("explains permission denied as an incomplete migration", () => {
    const result = describeDataError(
      "permission denied for table user_preferences",
    );
    expect(result).toContain("permissions are missing");
  });

  it("maps expired sessions to a re-auth message", () => {
    const result = describeDataError("JWT expired and no refresh token");
    expect(result).toContain("session has expired");
  });

  it("maps duplicate keys to a reload hint", () => {
    const result = describeDataError(
      'duplicate key value violates unique constraint "user_preferences_pkey"',
    );
    expect(result).toContain("already exists");
  });

  it("maps the target-band CHECK violation to a band message", () => {
    const result = describeDataError(
      'new row for relation "user_preferences" violates check constraint "user_preferences_target_band_range_check"',
    );
    expect(result).toContain("0.0 and 9.0");
  });

  it("maps the test-type CHECK violation to a test-type message", () => {
    const result = describeDataError(
      'new row for relation "user_preferences" violates check constraint "user_preferences_test_type_check"',
    );
    expect(result).toContain("Academic or General Training");
  });

  it("maps network failures to a connection message", () => {
    expect(describeDataError("TypeError: Failed to fetch")).toContain(
      "Could not reach the database",
    );
    expect(describeDataError("network request failed")).toContain(
      "Could not reach the database",
    );
  });

  it("maps RLS refusals to a security explanation", () => {
    const result = describeDataError(
      "new row violates row-level security policy",
    );
    expect(result).toContain("security reasons");
  });

  it("passes unknown messages through trimmed", () => {
    expect(describeDataError("  odd future message  ")).toBe(
      "odd future message",
    );
  });
});
