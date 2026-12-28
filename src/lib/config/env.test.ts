import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SUPABASE_KEY_VAR,
  SUPABASE_URL_VAR,
  getEnvProblemMessages,
  validateEnv,
} from "./env";

const VALID_URL = "https://abcdefgh.supabase.co";
// Distinctive fake values used ONLY as explanatory test fixtures — never
// real credentials. The distinctive token must never leak into messages.
const VALID_KEY = "sb_publishable_testfixture_notarealkey";
const SECRET_KEY_FIXTURE = "sb_secret_example";
const LEGACY_KEY_FIXTURE = "eyJlegacyexample";
const VALUE_TOKEN = "notarealkey";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("validateEnv", () => {
  it("reports missing variables by name", () => {
    vi.stubEnv(SUPABASE_URL_VAR, "");
    vi.stubEnv(SUPABASE_KEY_VAR, "");
    const result = validateEnv();
    expect(result.ok).toBe(false);
    expect(result.missing).toContain(SUPABASE_URL_VAR);
    expect(result.missing).toContain(SUPABASE_KEY_VAR);
  });

  it("accepts a valid HTTPS Supabase URL with a publishable key", () => {
    vi.stubEnv(SUPABASE_URL_VAR, VALID_URL);
    vi.stubEnv(SUPABASE_KEY_VAR, VALID_KEY);
    const result = validateEnv();
    expect(result.ok).toBe(true);
    expect(result.missing).toHaveLength(0);
    expect(result.invalid).toHaveLength(0);
  });

  it("rejects a URL that is not a valid HTTPS Supabase project URL", () => {
    vi.stubEnv(SUPABASE_URL_VAR, "https://example.com");
    vi.stubEnv(SUPABASE_KEY_VAR, VALID_KEY);
    const result = validateEnv();
    expect(result.ok).toBe(false);
    expect(result.invalid).toContain(SUPABASE_URL_VAR);
  });

  it("rejects a URL that is not HTTPS", () => {
    vi.stubEnv(SUPABASE_URL_VAR, "http://abcdefgh.supabase.co");
    vi.stubEnv(SUPABASE_KEY_VAR, VALID_KEY);
    expect(validateEnv().invalid).toContain(SUPABASE_URL_VAR);
  });

  it("rejects a PRIVATE secret key with a clear message", () => {
    vi.stubEnv(SUPABASE_URL_VAR, VALID_URL);
    vi.stubEnv(SUPABASE_KEY_VAR, SECRET_KEY_FIXTURE);
    const result = validateEnv();
    expect(result.ok).toBe(false);
    expect(result.invalid).toContain(SUPABASE_KEY_VAR);
    const messages = getEnvProblemMessages(result).join(" ");
    expect(messages).toContain("sb_secret_");
    expect(messages).toMatch(/never be used in the browser/i);
  });

  it("rejects a legacy JWT-style key with the publishable-key explanation", () => {
    vi.stubEnv(SUPABASE_URL_VAR, VALID_URL);
    vi.stubEnv(SUPABASE_KEY_VAR, LEGACY_KEY_FIXTURE);
    const result = validateEnv();
    expect(result.ok).toBe(false);
    expect(result.invalid).toContain(SUPABASE_KEY_VAR);
    const messages = getEnvProblemMessages(result).join(" ");
    expect(messages).toMatch(/legacy/i);
    expect(messages).toContain("sb_publishable_");
  });

  it("rejects a key that is not in the publishable format", () => {
    vi.stubEnv(SUPABASE_URL_VAR, VALID_URL);
    vi.stubEnv(SUPABASE_KEY_VAR, "definitely-not-a-key");
    expect(validateEnv().invalid).toContain(SUPABASE_KEY_VAR);
  });

  it("never exposes any environment value in a message", () => {
    vi.stubEnv(SUPABASE_URL_VAR, VALID_URL);
    vi.stubEnv(SUPABASE_KEY_VAR, SECRET_KEY_FIXTURE);
    const messages = getEnvProblemMessages(validateEnv()).join(" ");
    expect(messages).not.toContain(SECRET_KEY_FIXTURE);
    expect(messages).not.toContain(VALID_KEY);
    // The explanatory literal prefixes are allowed; values are not.
    expect(messages).not.toContain(VALUE_TOKEN);
  });
});
