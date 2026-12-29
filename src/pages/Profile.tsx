import { usePageTitle } from "../hooks/usePageTitle";
import { PageHeader } from "../components/ui/PageHeader";
import { Badge } from "../components/ui/Badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/Card";
import { ProfileForm } from "../components/profile/ProfileForm";
import { avatarInitials } from "../components/layout/ProfileModal";
import { useAuth } from "../auth/AuthContext";

const roleBadgeVariant: Record<string, "accent" | "neutral"> = {
  owner: "accent",
  admin: "accent",
  student: "neutral",
};

const ROLE_LABELS: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  student: "Student",
};

function formatMemberSince(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * The dedicated profile page. Shows the real, database-backed account
 * (profile row + role from the allowlist) and edits ONLY the fields the
 * schema and RLS permit: full_name and avatar_url.
 */
export default function Profile() {
  usePageTitle("My profile");
  const { profile, role } = useAuth();

  if (!profile) {
    // Defensive: the auth gate guarantees a profile here.
    return null;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="My profile"
        description="Your real account information, stored privately for this platform."
      />

      <div className="grid gap-4 lg:grid-cols-5">
        {/* Identity summary — read-only facts from the database */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Account</CardTitle>
            <CardDescription>
              Exactly as the database sees you — nothing is invented here.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4">
              {profile.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt=""
                  className="h-16 w-16 shrink-0 rounded-full border border-border object-cover"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-border bg-panel-secondary text-lg font-semibold text-text-secondary"
                >
                  {avatarInitials(profile.full_name, profile.email)}
                </span>
              )}
              <div className="min-w-0">
                <p className="truncate text-base font-semibold text-text-primary">
                  {profile.full_name?.trim() || "Unnamed member"}
                </p>
                <p className="truncate text-sm text-text-secondary">
                  {profile.email}
                </p>
                {role ? (
                  <Badge
                    variant={roleBadgeVariant[role] ?? "neutral"}
                    className="mt-1.5"
                  >
                    {ROLE_LABELS[role] ?? role}
                  </Badge>
                ) : null}
              </div>
            </div>

            <dl className="mt-6 space-y-3 border-t border-border pt-4 text-sm">
              <div className="flex items-center justify-between gap-4">
                <dt className="shrink-0 text-text-secondary">Sign-in method</dt>
                <dd className="truncate text-right text-text-primary">
                  Google account
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="shrink-0 text-text-secondary">Member since</dt>
                <dd className="truncate text-right text-text-primary">
                  {profile.created_at
                    ? formatMemberSince(profile.created_at)
                    : "—"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="shrink-0 text-text-secondary">Role</dt>
                <dd className="max-w-[60%] truncate text-right text-text-primary">
                  Granted by the owner's private access list
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        {/* Editable fields (the only two the schema permits) */}
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Profile settings</CardTitle>
            <CardDescription>
              Your name and avatar — saved to Supabase and reloaded on every
              sign-in.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ProfileForm />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
