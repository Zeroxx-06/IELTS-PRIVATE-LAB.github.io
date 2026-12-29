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

  // Stage 4 question bank: its tables/functions missing is a distinct,
  // actionable case that the generic Stage 2 wording below would mislabel.
  if (
    message.includes("qb_") &&
    (message.includes("does not exist") ||
      message.includes("could not find the function"))
  ) {
    return (
      "The question bank tables or functions are missing from the database. " +
      "The Stage 4 migration has not been applied yet — run `supabase db push` " +
      "(see docs/STAGE-4-QUESTION-BANK.md, \"Manual Supabase setup\"), then try again."
    );
  }
  if (message.includes("only owner or admin accounts may read question bank")) {
    return (
      "Your account does not have the owner or admin role, so the question " +
      "bank statistics are not available. Roles come from the private access " +
      "list — ask the platform owner if you need content access."
    );
  }
  if (message.includes("qb_questions_module_type_check")) {
    return (
      "This question type is not available for the selected module. Choose a " +
      "combination the database supports and save again."
    );
  }
  if (message.includes("qb_questions_content_shape_check")) {
    return (
      "The question structure is not valid for this question type. Fill in " +
      "every required field of the selected type and save again."
    );
  }
  if (message.includes("qb_passages_content_shape_check")) {
    return (
      "The passage structure is not valid. Give every paragraph a text and " +
      "save again."
    );
  }
  if (message.includes("does not take an answer key")) {
    return (
      "Writing and speaking content has no answer key, so one cannot be " +
      "stored for it."
    );
  }
  if (message.includes("cannot be published without its answer key")) {
    return (
      "This question has no answer key yet, so it cannot be published. Open " +
      "the editor, complete the answer key, and publish again."
    );
  }
  if (message.includes("answer key does not match")) {
    return (
      "The answer key does not match the structure required for this " +
      "question type. Check the key and save again."
    );
  }
  if (message.includes("the question for this answer key does not exist")) {
    return (
      "The question this answer key belongs to could not be found. Save the " +
      "question first, then add its answer key."
    );
  }

  // Stage 5 listening module -------------------------------------------------
  if (
    message.includes("listening_") &&
    (message.includes("does not exist") ||
      message.includes("could not find the function"))
  ) {
    return (
      "The listening tables or functions are missing from the database. The " +
      "Stage 5 migration has not been applied yet — run `supabase db push` " +
      "(see docs/STAGE-5-SUPABASE-SETUP.md), then try again."
    );
  }
  if (message.includes("this listening test is not available")) {
    return (
      "This listening test is not published (or no longer exists). Ask the " +
      "owner to publish it, then try again."
    );
  }
  if (message.includes("attempt was already")) {
    return (
      "This attempt is already finished, so it cannot be submitted again. " +
      "Open the results page to see your score."
    );
  }
  if (message.includes("attempt not found, or it does not belong to you")) {
    return (
      "This attempt could not be found under your account. You can only " +
      "open your own attempts."
    );
  }
  if (message.includes("answer structure is not valid")) {
    return (
      "An answer could not be saved because its structure does not match " +
      "the question type. Reload the exam and try again."
    );
  }
  if (message.includes("only owner or admin accounts may")) {
    return (
      "Only owner or admin accounts can manage listening content. Your role " +
      "comes from the platform's private access list."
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
