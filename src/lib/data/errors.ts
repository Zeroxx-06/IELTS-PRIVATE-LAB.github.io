/**
 * Safe, human-readable explanations for database (PostgREST) failures in
 * the Stage 3 data layer (profile and preferences reads/writes).
 *
 * Rules (same as src/auth/authErrors.ts):
 * - Messages explain what happened and what the user can do.
 * - No tokens, no raw URLs with keys, no credentials — PostgREST error
 *   messages contain none, and unknown messages pass through trimmed so
 *   nothing is silently hidden.
 */

export function describeDataError(rawMessage: string): string {
  const message = rawMessage.toLowerCase();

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
  if (message.includes("jwt expired") || message.includes("token expired")) {
    return (
      "Your session has expired. Sign in again and try saving once more."
    );
  }
  if (message.includes("duplicate key")) {
    return (
      "A record for your account already exists. Reload the page and try " +
      "again — your data was not duplicated."
    );
  }
  if (message.includes("user_preferences_target_band")) {
    return (
      "The target band is not a valid IELTS band. Choose a value between " +
      "0.0 and 9.0 in 0.5 steps and save again."
    );
  }
  if (message.includes("user_preferences_test_type")) {
    return (
      "The test type is not valid. Choose Academic or General Training and " +
      "save again."
    );
  }
  if (
    message.includes("failed to fetch") ||
    message.includes("fetch") ||
    message.includes("network") ||
    message.includes("timeout") ||
    message.includes("timed out")
  ) {
    return (
      "Could not reach the database. Check your internet connection and " +
      "try again."
    );
  }
  if (message.includes("row-level security") || message.includes("rls")) {
    return (
      "The database blocked this change for security reasons. Sign in " +
      "again — if it keeps failing, the access list may need to be checked " +
      "by the owner."
    );
  }
  return rawMessage.trim();
}
