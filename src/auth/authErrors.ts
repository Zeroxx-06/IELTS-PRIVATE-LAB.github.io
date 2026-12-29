/**
 * Safe, human-readable explanations for authentication failures.
 *
 * Rules enforced here:
 * - No tokens, no session contents, no raw provider URLs are ever included
 *   or logged. Messages explain what happened and what the user can do.
 * - Messages never claim that something succeeded — only what failed.
 */

/**
 * Maps a low-level Supabase/PostgREST error message to a user-facing
 * explanation. Unknown messages pass through trimmed (they contain no
 * credentials), so nothing is silently hidden.
 *
 * Note on sign-up rejection: with the native "Before User Created" auth
 * hook, an unapproved email is refused BEFORE an account exists; the OAuth
 * callback then carries an error whose description contains the hook's
 * message ("... not approved ..."). This legacy branch stays as a safety
 * net for database-side signup failures.
 */
export function describeAuthError(rawMessage: string): string {
  const message = rawMessage.toLowerCase();

  if (message.includes("database error saving new user")) {
    return (
      "Sign-in was rejected: this Google account is not approved for " +
      "IELTS LAB Private Edition. The owner can add your email to the " +
      "private access list, after which you can try again."
    );
  }
  if (
    message.includes("invalid api key") ||
    message.includes("invalid key")
  ) {
    return (
      "The Supabase project rejected the configured key. Verify " +
      "VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local " +
      "(the key must start with sb_publishable_), then restart the dev server."
    );
  }
  if (
    message.includes("jwt expired") ||
    message.includes("token expired") ||
    message.includes("session expired") ||
    message.includes("invalid claim")
  ) {
    return (
      "Your session has expired. Sign in again to continue — your data is " +
      "safe and nothing was lost."
    );
  }
  if (
    message.includes("could not find the function") ||
    (message.includes("relation") && message.includes("does not exist"))
  ) {
    return (
      "The database is missing this application's tables or functions. The " +
      "Stage 2 migration has not been applied to the Supabase project yet — " +
      "run `supabase db push` (see docs/STAGE-2-SUPABASE-SETUP.md, Step 2), " +
      "then try again."
    );
  }
  if (message.includes("permission denied")) {
    return (
      "The database refused this request because required permissions are " +
      "missing. The Stage 2 migration is probably incomplete — compare " +
      "`supabase migration list` with the files in supabase/migrations and " +
      "re-run `supabase db push` if anything is pending."
    );
  }
  if (message.includes("provider") && message.includes("not enabled")) {
    return (
      "Google sign-in is not enabled on the Supabase project yet. The owner " +
      "must enable the Google provider in Supabase Authentication settings " +
      "(see docs/STAGE-2-SUPABASE-SETUP.md, Step 5)."
    );
  }
  if (
    message.includes("fetch") ||
    message.includes("network") ||
    message.includes("timeout") ||
    message.includes("timed out")
  ) {
    return (
      "Could not reach the authentication service. Check your internet " +
      "connection and try again."
    );
  }
  if (message.includes("refresh token") || message.includes("session")) {
    return (
      "Your session could not be restored or refreshed. Sign in again to " +
      "continue."
    );
  }
  return rawMessage.trim();
}

/** A parsed OAuth callback error (from the URL the provider redirects to). */
export interface OauthCallbackError {
  error: string;
  description: string | null;
}

/**
 * Reads OAuth error parameters out of the post-redirect URL. Supabase may
 * deliver them in the query string or in the URL fragment depending on the
 * flow, so both are checked.
 */
export function readOauthCallbackError(
  search: string,
  hash: string,
): OauthCallbackError | null {
  const fromQuery = new URLSearchParams(search);
  let error = fromQuery.get("error");
  let description = fromQuery.get("error_description");

  if (!error && hash.includes("error=")) {
    const fromHash = new URLSearchParams(hash.replace(/^#/, ""));
    error = fromHash.get("error");
    description = fromHash.get("error_description");
  }

  if (!error) {
    return null;
  }
  return { error, description };
}

/**
 * Turns an OAuth callback error into a user-facing explanation.
 * The most important case: the Before User Created auth hook refuses an
 * unapproved email at sign-up, so Supabase redirects back with an error
 * whose description contains the hook's rejection message.
 */
export function describeOauthCallbackError(
  callbackError: OauthCallbackError,
): string {
  const error = callbackError.error.toLowerCase();
  const description = (callbackError.description ?? "").toLowerCase();

  if (error === "access_denied") {
    return (
      "Google sign-in was cancelled, so nothing was signed in. You can try " +
      "again, or use a different Google account."
    );
  }
  if (description.includes("suspended")) {
    return (
      "Sign-in was rejected: this account is currently suspended by the " +
      "owner of this private platform."
    );
  }
  if (
    description.includes("database error saving new user") ||
    description.includes("not approved") ||
    error === "server_error"
  ) {
    return (
      "Sign-in was rejected: this Google account is not approved for this " +
      "private platform. Ask the owner to add your email to the private " +
      "access list, then try again."
    );
  }
  if (
    error.includes("client") ||
    description.includes("redirect") ||
    description.includes("origin") ||
    error === "unauthorized_client" ||
    error === "invalid_client"
  ) {
    return (
      "Google sign-in is not configured correctly yet: the app origin or " +
      "redirect URI is not registered. The owner must check the Google " +
      "Cloud and Supabase settings (see docs/STAGE-2-SUPABASE-SETUP.md)."
    );
  }
  return (
    callbackError.description ??
    "Google sign-in failed. Try again, or contact the owner if it keeps failing."
  );
}

/** Shown when the Supabase client could not be created at all. */
export const SUPABASE_CONFIG_ERROR_MESSAGE =
  "Authentication is not configured yet. The app needs VITE_SUPABASE_URL " +
  "and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local (values are never " +
  "displayed). See docs/STAGE-2-SUPABASE-SETUP.md, Step 1.";
