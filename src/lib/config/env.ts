/**
 * Environment configuration and validation for the Supabase connection.
 *
 * SECURITY RULES (Stage 1, non-negotiable):
 * - The browser uses ONLY the current-format publishable key
 *   (`sb_publishable_...`) provided through VITE_SUPABASE_PUBLISHABLE_KEY.
 * - A private secret key (`sb_secret_...`) and legacy JWT-style keys
 *   (`eyJ...`) are rejected by validation and must never enter frontend
 *   code or any VITE_ variable. The literal prefixes in this file are
 *   explanatory validation checks only — no credential value is ever
 *   stored, logged, or displayed here.
 * - No environment VALUE is ever logged, displayed, or stored. Error
 *   messages refer to variables by NAME only.
 *
 * There is no legacy anon-key environment variable in this project:
 * do not define, read, or use any legacy anon-key environment variable.
 */

export interface EnvConfig {
  supabaseUrl: string;
  publishableKey: string;
}

export interface EnvValidationResult {
  ok: boolean;
  missing: string[];
  invalid: string[];
}

/** Variable names — used in messages and on SetupRequiredPage. Names only, never values. */
export const SUPABASE_URL_VAR = "VITE_SUPABASE_URL";
export const SUPABASE_KEY_VAR = "VITE_SUPABASE_PUBLISHABLE_KEY";

function readRawEnv(): { supabaseUrl?: string; publishableKey?: string } {
  // Read lazily (at call time) so validation can be re-run after the
  // environment changes (for example after adding .env.local and restarting).
  return {
    supabaseUrl: import.meta.env.VITE_SUPABASE_URL,
    publishableKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  };
}

function isValidSupabaseUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.endsWith(".supabase.co");
  } catch {
    return false;
  }
}

/**
 * Validates the Supabase environment configuration.
 * Values are never included in the result — only variable names.
 */
export function validateEnv(): EnvValidationResult {
  const { supabaseUrl, publishableKey } = readRawEnv();
  const missing: string[] = [];
  const invalid: string[] = [];

  const url = supabaseUrl?.trim() ?? "";
  const key = publishableKey?.trim() ?? "";

  if (url === "") {
    missing.push(SUPABASE_URL_VAR);
  } else if (!isValidSupabaseUrl(url)) {
    invalid.push(SUPABASE_URL_VAR);
  }

  if (key === "") {
    missing.push(SUPABASE_KEY_VAR);
  } else if (key.startsWith("sb_secret_")) {
    // A PRIVATE secret key must never be used in the browser or in any VITE_ variable.
    invalid.push(SUPABASE_KEY_VAR);
  } else if (key.startsWith("eyJ")) {
    // Legacy JWT-style anon key — this project uses the current publishable key format.
    invalid.push(SUPABASE_KEY_VAR);
  } else if (!key.startsWith("sb_publishable_")) {
    invalid.push(SUPABASE_KEY_VAR);
  }

  return {
    ok: missing.length === 0 && invalid.length === 0,
    missing,
    invalid,
  };
}

/**
 * Human-readable explanations for a failed validation.
 * Every message refers to variables by NAME only — no environment value
 * is ever included, logged, or displayed.
 */
export function getEnvProblemMessages(result: EnvValidationResult): string[] {
  const messages: string[] = [];

  if (result.missing.includes(SUPABASE_URL_VAR)) {
    messages.push(
      `${SUPABASE_URL_VAR} is not set. Add it to .env.local — see .env.example and docs/SETUP.md.`,
    );
  } else if (result.invalid.includes(SUPABASE_URL_VAR)) {
    messages.push(
      `${SUPABASE_URL_VAR} must be a valid HTTPS URL whose host ends with .supabase.co (for example https://abcdefgh.supabase.co).`,
    );
  }

  if (result.missing.includes(SUPABASE_KEY_VAR)) {
    messages.push(
      `${SUPABASE_KEY_VAR} is not set. Add it to .env.local — see .env.example and docs/SETUP.md.`,
    );
  } else if (result.invalid.includes(SUPABASE_KEY_VAR)) {
    const key = readRawEnv().publishableKey?.trim() ?? "";
    if (key.startsWith("sb_secret_")) {
      messages.push(
        `${SUPABASE_KEY_VAR} contains a PRIVATE secret key (it starts with sb_secret_). Secret keys must never be used in the browser or in any VITE_ variable. Use the publishable key instead (it starts with sb_publishable_), and rotate the secret key in the Supabase dashboard if it was ever exposed.`,
      );
    } else if (key.startsWith("eyJ")) {
      messages.push(
        `${SUPABASE_KEY_VAR} contains a legacy JWT-style anon key (it starts with eyJ). This project uses the CURRENT publishable key format instead: copy the key that starts with sb_publishable_ from Supabase, Project Settings, API Keys.`,
      );
    } else {
      messages.push(
        `${SUPABASE_KEY_VAR} must start with sb_publishable_ (the current Supabase publishable-key format).`,
      );
    }
  }

  return messages;
}

/**
 * Returns the validated configuration or throws a descriptive error.
 * The UI never reaches this error in normal operation because
 * SetupRequiredPage intercepts a failed validation first.
 */
export function getSupabaseConfig(): EnvConfig {
  const result = validateEnv();
  if (!result.ok) {
    const problem =
      getEnvProblemMessages(result)[0] ??
      "The Supabase environment configuration is invalid.";
    throw new Error(problem);
  }
  const { supabaseUrl, publishableKey } = readRawEnv();
  return {
    supabaseUrl: (supabaseUrl as string).trim(),
    publishableKey: (publishableKey as string).trim(),
  };
}
