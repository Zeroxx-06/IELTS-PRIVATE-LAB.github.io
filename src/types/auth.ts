/**
 * Authentication and authorization types — Stage 2.
 *
 * The authoritative role always comes from the database allowlist
 * (public.allowed_users) via the get_my_access() RPC. Nothing in here is
 * ever trusted from user-editable metadata or from arbitrary frontend input.
 */

/** Roles stored ONLY in the protected allowlist table. */
export type UserRole = "owner" | "admin" | "student";

/** Allowlist statuses: invited = first approved sign-in pending. */
export type AllowedUserStatus = "invited" | "active" | "suspended";

/**
 * Authentication state machine of the whole application:
 *
 *   loading          — the initial session lookup is still running
 *   unauthenticated  — confirmed: no signed-in session
 *   checking-access  — session exists; the database allowlist check runs
 *   authorized       — session exists AND the allowlist approves it (active)
 *   denied           — session exists but access is refused (see denialReason)
 *   error            — configuration or connectivity failure (see errorMessage)
 */
export type AuthStatus =
  | "loading"
  | "unauthenticated"
  | "checking-access"
  | "authorized"
  | "denied"
  | "error";

/** Why an authenticated session was denied access. */
export type DenialReason =
  /** The email is not on the owner's private allowlist. */
  | "not-approved"
  /** The allowlist entry has status 'suspended'. */
  | "suspended"
  /** No profile row could be loaded for this account. */
  | "missing-profile"
  /** Anything else — treat as denied (fail closed). */
  | "unknown";

/** Row of public.profiles. Created by the constructive auth.users trigger;
 * for accounts that predate it, get_my_access() self-heals the row
 * idempotently. Clients have no INSERT privilege. */
export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

/** Result row of the get_my_access() database function. */
export interface AccessCheckRow {
  approved: boolean;
  role: UserRole | null;
  status: AllowedUserStatus | null;
}

/** Uniform result of auth actions that can fail (sign-in, sign-out). */
export interface AuthActionResult {
  ok: boolean;
  /** Human-readable, safe explanation — never a token or raw URL. */
  error: string | null;
}
