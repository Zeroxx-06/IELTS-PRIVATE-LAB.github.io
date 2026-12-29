/**
 * Learning-preferences types — Stage 3.
 *
 * These mirror the REAL Stage 2 database schema
 * (supabase/migrations/20261228120000_private_auth_security.sql):
 *
 *   public.user_preferences
 *     user_id     uuid  PK -> auth.users(id)   (never client-editable)
 *     test_type   text  NOT NULL, CHECK in ('academic','general_training'),
 *                 default 'academic'
 *     target_band numeric(3,1) NOT NULL, CHECK 0..9 AND target_band*2 is an
 *                 integer (0.5 steps), default 7.5
 *     timezone    text  NOT NULL, default 'UTC'
 *
 * The client validates with exactly the same rules before any write; the
 * database CHECK constraints remain the authoritative enforcement.
 */

/** IELTS test variants stored in user_preferences.test_type. */
export type TestType = "academic" | "general_training";

/** The editable part of a user_preferences row (user_id is never editable). */
export interface PreferenceValues {
  test_type: TestType;
  target_band: number;
  timezone: string;
}

/** A full user_preferences row as stored in Supabase. */
export interface UserPreferencesRow extends PreferenceValues {
  user_id: string;
  updated_at: string;
}

/**
 * Values used before a row exists (the database would apply its column
 * defaults; the UI additionally suggests the browser timezone so the saved
 * values are always exactly what the user saw).
 */
export const DEFAULT_PREFERENCE_VALUES: PreferenceValues = {
  test_type: "academic",
  target_band: 7.5,
  timezone: "UTC",
};
