/**
 * Profile data access — Stage 3.
 *
 * Talks to public.profiles with the session's own identity ONLY:
 * - SELECT is granted on the whole row for the owner (RLS policy
 *   profiles_select_own requires id = auth.uid() AND active approval).
 * - UPDATE is granted on (full_name, avatar_url) only — the database makes
 *   it impossible to change id or email, and there is no role column
 *   (roles live exclusively in the sealed allowed_users table).
 *
 * This module never writes another user's row: the WHERE clause is always
 * the session user id, and RLS would refuse it anyway (defence in depth).
 */

import type { Profile } from "../../types/auth";
import { getSupabaseClient } from "../supabase/client";
import { describeDataError } from "./errors";

/** Fields the existing schema and RLS allow the user to change. */
export interface ProfilePatch {
  full_name: string;
  avatar_url: string | null;
}

export type UpdateProfileResult =
  | { ok: true; profile: Profile }
  | { ok: false; error: string };

/** Minimum and maximum lengths for the stored full name. */
const FULL_NAME_MIN = 1;
const FULL_NAME_MAX = 80;

/**
 * Client-side validation mirroring what the schema can sensibly store.
 * The database is the authoritative enforcement; this only gives the user
 * immediate feedback.
 */
export function validateProfilePatch(patch: ProfilePatch): string | null {
  const name = patch.full_name.trim();
  if (name.length < FULL_NAME_MIN) {
    return "Your name cannot be empty.";
  }
  if (name.length > FULL_NAME_MAX) {
    return `Your name must be ${FULL_NAME_MAX} characters or fewer.`;
  }
  if (patch.avatar_url !== null) {
    const url = patch.avatar_url.trim();
    if (url !== "" && !isValidHttpUrl(url)) {
      return "The avatar must be a valid http(s) image URL, or empty to remove it.";
    }
  }
  return null;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Updates the signed-in user's own profile row and returns the fresh row.
 * Resolves the user id from the server session (never from form input),
 * patches only the two permitted columns and selects the row back.
 */
export async function updateMyProfile(
  patch: ProfilePatch,
): Promise<UpdateProfileResult> {
  const validationProblem = validateProfilePatch(patch);
  if (validationProblem) {
    return { ok: false, error: validationProblem };
  }

  const client = getSupabaseClient();
  try {
    const { data: sessionData, error: sessionError } =
      await client.auth.getSession();
    if (sessionError) {
      return { ok: false, error: describeDataError(sessionError.message) };
    }
    const user = sessionData.session?.user;
    if (!user) {
      return {
        ok: false,
        error:
          "You are signed out. Sign in again to update your profile.",
      };
    }

    const { data, error } = await client
      .from("profiles")
      .update({
        full_name: patch.full_name.trim(),
        avatar_url: patch.avatar_url?.trim() === "" ? null : patch.avatar_url,
      })
      .eq("id", user.id)
      .select()
      .single();

    if (error) {
      return { ok: false, error: describeDataError(error.message) };
    }
    if (!data) {
      return {
        ok: false,
        error:
          "The profile could not be saved. Check your connection and try again.",
      };
    }
    return { ok: true, profile: data as Profile };
  } catch (caught) {
    const message =
      caught instanceof Error ? caught.message : "Unexpected network error.";
    return { ok: false, error: describeDataError(message) };
  }
}
