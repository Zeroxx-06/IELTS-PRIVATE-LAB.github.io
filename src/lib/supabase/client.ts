import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "../config/env";

/**
 * Supabase connection layer — Stage 1 scope ONLY:
 * client initialization from validated environment variables.
 *
 * There are deliberately NO tables, NO SQL migrations, NO auth providers,
 * NO storage buckets and NO Row Level Security policies here — those are
 * built in Stage 2 (Database & Security).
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
      // Stage 1 has no authentication wired yet; keep default session
      // persistence so Stage 2 can enable Google sign-in without changes.
      persistSession: true,
      autoRefreshToken: true,
    },
  });
  return client;
}

/** Test-only helper: drops the cached client so a new one can be created. */
export function resetSupabaseClientForTests(): void {
  client = null;
}
