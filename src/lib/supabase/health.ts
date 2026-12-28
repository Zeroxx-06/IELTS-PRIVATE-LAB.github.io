import { SUPABASE_KEY_VAR, validateEnv } from "../config/env";

/**
 * Real connectivity check against the configured Supabase project:
 * GET {supabaseUrl}/auth/v1/health with the publishable key in the
 * `apikey` request header. Never send a secret key.
 */

export type SupabaseHealthStatus =
  | "checking"
  | "connected"
  | "unreachable"
  | "error"
  | "unconfigured";

export interface SupabaseHealthState {
  status: SupabaseHealthStatus;
  /** Project host only (for example "abcdefgh.supabase.co") — never a key. */
  projectHost: string | null;
  /** ISO timestamp of the last completed check, or null while checking. */
  checkedAt: string | null;
  /** Human-readable, safe detail message (no keys, no URLs with keys). */
  detail: string | null;
}

const HEALTH_TIMEOUT_MS = 8000;

export async function checkSupabaseHealth(): Promise<SupabaseHealthState> {
  const validation = validateEnv();
  if (!validation.ok) {
    return {
      status: "unconfigured",
      projectHost: null,
      checkedAt: null,
      detail:
        "The Supabase environment variables are not configured yet. Add them to .env.local (names only are shown — see .env.example).",
    };
  }

  const env = import.meta.env;
  const supabaseUrl = (env.VITE_SUPABASE_URL ?? "").trim();
  const publishableKey = (env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "").trim();
  const projectHost = (() => {
    try {
      return new URL(supabaseUrl).hostname;
    } catch {
      return null;
    }
  })();

  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/health`, {
      method: "GET",
      headers: { apikey: publishableKey },
      signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
    });

    if (response.ok) {
      return {
        status: "connected",
        projectHost,
        checkedAt: new Date().toISOString(),
        detail: "Supabase is reachable and answered the health check.",
      };
    }

    return {
      status: "error",
      projectHost,
      checkedAt: new Date().toISOString(),
      detail: `Supabase answered the health check with an unexpected HTTP status (${response.status}). Verify the project URL and key in .env.local.`,
    };
  } catch (error) {
    // Raw error goes to the console only — never to the UI.
    console.error("[supabase-health] connectivity check failed", error);
    return {
      status: "unreachable",
      projectHost,
      checkedAt: new Date().toISOString(),
      detail:
        "Could not reach Supabase — check your internet connection, or whether the project is paused (free-tier projects pause after inactivity and can be restored from the Supabase dashboard).",
    };
  }
}

/** The variable name used when reporting an invalid key configuration. */
export { SUPABASE_KEY_VAR };
