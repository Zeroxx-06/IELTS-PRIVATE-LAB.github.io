/**
 * Learning-preferences data access — Stage 3.
 *
 * Talks to public.user_preferences with the session's own identity ONLY:
 * - SELECT (whole row), INSERT (user_id, test_type, target_band, timezone)
 *   and UPDATE (test_type, target_band, timezone) are granted to
 *   authenticated; RLS requires user_id = auth.uid() AND active approval.
 * - user_id can never be updated (not in the UPDATE grant), so ownership
 *   cannot be moved.
 *
 * A missing row is a normal state for accounts created before the
 * preferences UI existed: the migration's constructive trigger creates
 * default rows for NEW accounts only. Saving a missing row INSERTs it.
 */

import type {
  PreferenceValues,
  TestType,
  UserPreferencesRow,
} from "../../types/preferences";
import { isValidTargetBand, isValidTestType } from "../../utils/preferences";
import { isValidIanaTimezone } from "../../utils/timezone";
import { getSupabaseClient } from "../supabase/client";
import { describeDataError } from "./errors";

export type FetchPreferencesResult =
  | { kind: "ok"; row: UserPreferencesRow }
  | { kind: "missing" }
  | { kind: "error"; message: string };

export type SavePreferencesResult =
  | { ok: true; row: UserPreferencesRow }
  | { ok: false; error: string };

/** Columns the client may read/write (never user_id on update). */
const PREFERENCE_COLUMNS = "user_id, test_type, target_band, timezone, updated_at";

/**
 * Validates values against the same rules as the database CHECK
 * constraints. Returns a field-keyed error map (empty when valid).
 */
export function validatePreferenceValues(
  values: PreferenceValues,
): Partial<Record<keyof PreferenceValues, string>> {
  const errors: Partial<Record<keyof PreferenceValues, string>> = {};
  if (!isValidTestType(values.test_type)) {
    errors.test_type = "Choose Academic or General Training.";
  }
  if (!isValidTargetBand(values.target_band)) {
    errors.target_band =
      "Choose a target band between 0.0 and 9.0 in 0.5 steps.";
  }
  if (!isValidIanaTimezone(values.timezone)) {
    errors.timezone = "Choose a valid timezone from the list.";
  }
  return errors;
}

async function getOwnUserId(): Promise<
  { ok: true; userId: string } | { ok: false; error: string }
> {
  const client = getSupabaseClient();
  const { data: sessionData, error: sessionError } =
    await client.auth.getSession();
  if (sessionError) {
    return { ok: false, error: describeDataError(sessionError.message) };
  }
  const user = sessionData.session?.user;
  if (!user) {
    return {
      ok: false,
      error: "You are signed out. Sign in again to manage your preferences.",
    };
  }
  return { ok: true, userId: user.id };
}

/** Loads the caller's own preferences row; "missing" is a normal state. */
export async function fetchMyPreferences(): Promise<FetchPreferencesResult> {
  const identity = await getOwnUserId();
  if (!identity.ok) {
    return { kind: "error", message: identity.error };
  }

  const client = getSupabaseClient();
  try {
    const { data, error } = await client
      .from("user_preferences")
      .select(PREFERENCE_COLUMNS)
      .eq("user_id", identity.userId)
      .maybeSingle();

    if (error) {
      return { kind: "error", message: describeDataError(error.message) };
    }
    if (!data) {
      return { kind: "missing" };
    }
    return { kind: "ok", row: data as UserPreferencesRow };
  } catch (caught) {
    const message =
      caught instanceof Error ? caught.message : "Unexpected network error.";
    return { kind: "error", message: describeDataError(message) };
  }
}

/**
 * Saves the caller's own preferences: INSERT when no row exists yet,
 * UPDATE of only the three permitted columns otherwise. user_id comes
 * exclusively from the server session — never from form input.
 */
export async function saveMyPreferences(
  values: PreferenceValues,
): Promise<SavePreferencesResult> {
  const errors = validatePreferenceValues(values);
  if (Object.keys(errors).length > 0) {
    return {
      ok: false,
      error: "Please fix the highlighted fields before saving.",
    };
  }

  const identity = await getOwnUserId();
  if (!identity.ok) {
    return { ok: false, error: identity.error };
  }

  const client = getSupabaseClient();
  try {
    const { data: existing } = await client
      .from("user_preferences")
      .select(PREFERENCE_COLUMNS)
      .eq("user_id", identity.userId)
      .maybeSingle();

    if (existing) {
      const { data, error } = await client
        .from("user_preferences")
        .update({
          test_type: values.test_type,
          target_band: values.target_band,
          timezone: values.timezone,
        })
        .eq("user_id", identity.userId)
        .select(PREFERENCE_COLUMNS)
        .single();
      if (error) {
        return { ok: false, error: describeDataError(error.message) };
      }
      return { ok: true, row: data as UserPreferencesRow };
    }

    const { data, error } = await client
      .from("user_preferences")
      .insert({
        user_id: identity.userId,
        test_type: values.test_type as TestType,
        target_band: values.target_band,
        timezone: values.timezone,
      })
      .select(PREFERENCE_COLUMNS)
      .single();
    if (error) {
      return { ok: false, error: describeDataError(error.message) };
    }
    return { ok: true, row: data as UserPreferencesRow };
  } catch (caught) {
    const message =
      caught instanceof Error ? caught.message : "Unexpected network error.";
    return { ok: false, error: describeDataError(message) };
  }
}
