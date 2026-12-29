import { describe, expect, it } from "vitest";
import {
  describeAuthError,
  describeOauthCallbackError,
} from "./authErrors";

/**
 * Stage 3 additions: precise diagnosis for the failures that happen right
 * AFTER Google sign-in succeeds. The historical "Unable to connect to the
 * server" class of problem maps to concrete, actionable explanations:
 *
 *   RPC/table missing        -> Stage 2 migration not applied
 *   permission denied        -> migration incomplete
 *   JWT expired              -> session expired, sign in again
 *   network failures         -> connection guidance
 */

describe("describeAuthError — Stage 3 post-login diagnosis", () => {
  it("explains a missing get_my_access function as an unapplied migration", () => {
    const result = describeAuthError(
      "Could not find the function public.get_my_access() in the schema cache",
    );
    expect(result).toContain("Stage 2 migration has not been applied");
    expect(result).toContain("supabase db push");
    expect(result).toContain("docs/STAGE-2-SUPABASE-SETUP.md");
  });

  it("explains a missing table as an unapplied migration", () => {
    const result = describeAuthError(
      'relation "public.allowed_users" does not exist',
    );
    expect(result).toContain("Stage 2 migration has not been applied");
  });

  it("explains permission denied as an incomplete migration", () => {
    const result = describeAuthError(
      "permission denied for function private.is_active_approved",
    );
    expect(result).toContain("permissions are missing");
    expect(result).toContain("supabase migration list");
  });

  it("maps an expired JWT to a re-auth message, not a bad-key message", () => {
    const result = describeAuthError("JWT expired and no refresh token");
    expect(result).toContain("session has expired");
    expect(result).not.toContain("rejected the configured key");
  });

  it("still maps an invalid key to the configuration message", () => {
    const result = describeAuthError("Invalid API key");
    expect(result).toContain("rejected the configured key");
  });

  it("keeps the network guidance for fetch failures", () => {
    const result = describeAuthError("TypeError: Failed to fetch");
    expect(result).toContain("Could not reach the authentication service");
  });

  it("keeps the not-approved message for signup-gate rejections", () => {
    const result = describeAuthError("Database error saving new user");
    expect(result).toContain("not approved");
  });

  it("passes unknown messages through trimmed (nothing silently hidden)", () => {
    expect(describeAuthError("  something unexpected  ")).toBe(
      "something unexpected",
    );
  });
});

describe("describeOauthCallbackError — unchanged Stage 2 behaviour", () => {
  it("explains suspended accounts", () => {
    const result = describeOauthCallbackError({
      error: "server_error",
      description: "Sign-up rejected: this account is suspended by the owner",
    });
    expect(result.toLowerCase()).toContain("suspended");
  });

  it("explains cancelled sign-ins as the access_denied branch", () => {
    const result = describeOauthCallbackError({
      error: "access_denied",
      description: "Suspended account",
    });
    expect(result).toContain("cancelled");
  });
});
