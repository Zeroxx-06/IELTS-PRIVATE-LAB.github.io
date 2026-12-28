/*
 * avatarInitials is exported alongside the ProfileModal component because
 * the account menu shares it; both belong to the same profile feature.
 */
/* eslint-disable react-refresh/only-export-components */
import { CircleUserRound } from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import { Badge } from "../ui/Badge";
import { Modal } from "../ui/Modal";

const roleBadgeVariant: Record<string, "accent" | "neutral"> = {
  owner: "accent",
  admin: "accent",
  student: "neutral",
};

/** Initials for the avatar fallback (from the name, else the email). */
export function avatarInitials(
  fullName: string | null,
  email: string | null,
): string {
  const source = fullName?.trim() || email?.trim() || "";
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 0) {
    return "?";
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatMemberSince(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * "My profile" dialog: shows the signed-in member exactly as the database
 * sees them — Google avatar/name, the account email, the role granted by
 * the owner's private allowlist, and the membership start date. There is no
 * fake identity anywhere in this dialog.
 */
export function ProfileModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { profile, role, user } = useAuth();

  const displayName = profile?.full_name ?? user?.email ?? "Signed-in member";
  const email = profile?.email ?? user?.email ?? null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="My profile"
      description="Your account details, as stored privately for this platform."
    >
      <div className="flex items-center gap-4">
        {profile?.avatar_url ? (
          <img
            src={profile.avatar_url}
            alt=""
            className="h-14 w-14 rounded-full border border-border object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex h-14 w-14 items-center justify-center rounded-full border border-border bg-panel-secondary text-sm font-semibold text-text-secondary"
          >
            {avatarInitials(profile?.full_name ?? null, email)}
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-text-primary">
            {displayName}
          </p>
          <p className="truncate text-sm text-text-secondary">{email ?? "—"}</p>
          {role ? (
            <Badge variant={roleBadgeVariant[role] ?? "neutral"} className="mt-1.5">
              {role.charAt(0).toUpperCase() + role.slice(1)}
            </Badge>
          ) : null}
        </div>
      </div>

      <dl className="mt-6 space-y-3 border-t border-border pt-4 text-sm">
        <div className="flex items-center justify-between gap-4">
          <dt className="shrink-0 text-text-secondary">Role</dt>
          <dd className="truncate text-right text-text-primary">
            {role
              ? "Granted by the owner's private access list"
              : "Not granted"}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt className="shrink-0 text-text-secondary">Sign-in method</dt>
          <dd className="truncate text-right text-text-primary">
            Google account
          </dd>
        </div>
        {profile?.created_at ? (
          <div className="flex items-center justify-between gap-4">
            <dt className="shrink-0 text-text-secondary">Member since</dt>
            <dd className="truncate text-right text-text-primary">
              {formatMemberSince(profile.created_at)}
            </dd>
          </div>
        ) : null}
      </dl>

      <p className="mt-6 flex items-start gap-2 text-xs leading-5 text-text-muted">
        <CircleUserRound className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          Names and roles live in the owner-controlled access list — they
          cannot be edited from the app.
        </span>
      </p>
    </Modal>
  );
}
