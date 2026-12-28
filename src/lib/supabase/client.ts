import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "../config/env";

/**
 * Supabase connection layer.
 * Stage 1: client initialization from validated environment variables.
 * Stage 2: authentication-ready client options (PKCE OAuth flow, session
 * persistence, auto-refresh, OAuth return handling).
 *
 * The only key ever used in the browser is the current-format publishable
 * key from VITE_SUPABASE_PUBLISHABLE_KEY. Never a secret key.
 */

let client: SupabaseClient | null = null;

/**
 * Returns the shared Supabase client, creating it on first use.
 * Throws a descriptive error (variable names only — never values) when the
 * environment configuration is missing or invalid; in normal operation the
 * SetupRequiredPage intercepts a failed configuration first, so this error
 * is a safety net rather than a user-facing path.
 */
export function getSupabaseClient(): SupabaseClient {
  if (client) {
    return client;
  }
  const { supabaseUrl, publishableKey } = getSupabaseConfig();
  client = createClient(supabaseUrl, publishableKey, {
    auth: {
      // Session survives page reloads (Google OAuth round-trips included).
      persistSession: true,
      // Refresh tokens automatically before they expire.
      autoRefreshToken: true,
      // Detect the OAuth return (?code=… / error params) on any route.
      detectSessionInUrl: true,
      // Authorization-code flow with PKCE: no tokens travel in the URL.
      flowType: "pkce",
    },
  });
  return client;
}

/** Test-only helper: drops the cached client so a new one can be created. */
export function resetSupabaseClientForTests(): void {
  client = null;
}
