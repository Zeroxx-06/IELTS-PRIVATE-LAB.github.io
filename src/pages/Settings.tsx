import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ExternalLink,
  GraduationCap,
  Globe,
  LogOut,
  Moon,
  ShieldCheck,
  SlidersHorizontal,
  Target,
  UserRound,
} from "lucide-react";
import { usePageTitle } from "../hooks/usePageTitle";
import { useAuth } from "../auth/AuthContext";
import { usePreferences } from "../hooks/usePreferences";
import { PageHeader } from "../components/ui/PageHeader";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/Card";
import { ConfirmationDialog } from "../components/ui/ConfirmationDialog";
import { Tabs } from "../components/ui/Tabs";
import { useToast } from "../components/ui/useToast";
import { ProfileForm } from "../components/profile/ProfileForm";
import { PreferencesForm } from "../components/preferences/PreferencesForm";
import { TEST_TYPE_LABELS } from "../utils/preferences";
import { formatBand } from "../utils/preferences";
import type { UserRole } from "../types/auth";

type SettingsTab = "profile" | "preferences" | "account";

const ROLE_LABELS: Record<UserRole, string> = {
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
 * Settings — one place for profile, learning preferences and account
 * information, with a real Supabase sign-out. Sign out terminates the
 * server session, clears all protected in-memory state and then the auth
 * gate navigates to the login page (never a redirect-only fake).
 */
export default function Settings() {
  usePageTitle("Settings");
  const { profile, role, user, signOut } = useAuth();
  const { row: preferencesRow } = usePreferences();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<SettingsTab>("profile");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    setSigningOut(true);
    const result = await signOut();
    if (!result.ok) {
      setSigningOut(false);
      setConfirmOpen(false);
      showToast({
        kind: "error",
        title: "Sign out failed",
        description:
          result.error ??
          "You are still signed in — check your connection and try again.",
      });
      return;
    }
    // On success the auth state machine switches to "unauthenticated"
    // and ProtectedRoute navigates to /login automatically.
    setSigningOut(false);
    setConfirmOpen(false);
  };

  if (!profile) {
    // Defensive: the auth gate guarantees a profile here.
    return null;
  }

  const tabs = [
    { id: "profile" as const, label: "Profile" },
    { id: "preferences" as const, label: "Preferences" },
    { id: "account" as const, label: "Account" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Your profile, learning preferences and account information in one place."
      />

      <Tabs
        tabs={tabs}
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as SettingsTab)}
        ariaLabel="Settings sections"
      />

      {activeTab === "profile" ? (
        <div
          role="tabpanel"
          id="panel-profile"
          aria-labelledby="tab-profile"
          className="max-w-2xl space-y-4"
        >
          <Card>
            <CardHeader>
              <CardTitle>Profile settings</CardTitle>
              <CardDescription>
                Only the fields your database row permits you to change.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ProfileForm />
            </CardContent>
          </Card>
          <p className="text-xs text-text-muted">
            Need the bigger picture?{" "}
            <Link
              to="/profile"
              className="font-medium text-accent underline-offset-4 hover:underline"
            >
              Open the full profile page
            </Link>{" "}
            for your account summary.
          </p>
        </div>
      ) : null}

      {activeTab === "preferences" ? (
        <div
          role="tabpanel"
          id="panel-preferences"
          aria-labelledby="tab-preferences"
          className="max-w-2xl"
        >
          <PreferencesForm />
        </div>
      ) : null}

      {activeTab === "account" ? (
        <div
          role="tabpanel"
          id="panel-account"
          aria-labelledby="tab-account"
          className="grid gap-4 lg:grid-cols-3"
        >
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Account information</CardTitle>
              <CardDescription>
                Facts about your private membership — read-only by design.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="space-y-3 text-sm">
                <div className="flex items-center justify-between gap-4">
                  <dt className="shrink-0 text-text-secondary">Email</dt>
                  <dd className="truncate text-right text-text-primary">
                    {profile.email}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="shrink-0 text-text-secondary">Sign-in method</dt>
                  <dd className="truncate text-right text-text-primary">
                    Google account (Supabase Auth)
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="shrink-0 text-text-secondary">Role</dt>
                  <dd className="truncate text-right text-text-primary">
                    {role ? ROLE_LABELS[role] : "—"}
                    {role ? (
                      <span className="ml-2 text-xs text-text-muted">
                        granted by the owner's allowlist
                      </span>
                    ) : null}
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
                  <dt className="shrink-0 text-text-secondary">User ID</dt>
                  <dd className="max-w-[60%] truncate text-right font-mono text-xs text-text-secondary">
                    {user?.id ?? profile.id}
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>

          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-accent" aria-hidden="true" />
                  Security
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {role === "owner" || role === "admin" ? (
                  <p className="text-text-secondary">
                    Administration tools (user management, test creation,
                    audit logs) arrive in Stage 10 — nothing is built yet, so
                    there is no admin area to open.
                  </p>
                ) : (
                  <p className="text-text-secondary">
                    Your access is decided by the database allowlist on every
                    sign-in. There is nothing to configure here.
                  </p>
                )}
                <div className="border-t border-border pt-3">
                  <Button
                    variant="danger"
                    fullWidth
                    leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => setConfirmOpen(true)}
                  >
                    Sign out
                  </Button>
                  <p className="mt-2 text-xs text-text-muted">
                    Ends your Supabase session on this device and clears all
                    app state.
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Moon className="h-4 w-4 text-accent" aria-hidden="true" />
                  Appearance
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-text-secondary">
                <p>
                  Dark theme — the only theme the design system currently
                  ships. A light theme can be added later because every
                  colour is a design token.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}

      {/* Current preferences summary is always visible at the bottom */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-accent" aria-hidden="true" />
            Learning preferences summary
          </CardTitle>
          <CardDescription>
            A quick look at what is currently saved.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          {preferencesRow?.test_type ? (
            <Badge variant="neutral" className="gap-1.5 py-1">
              <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
              {TEST_TYPE_LABELS[preferencesRow.test_type] ??
                preferencesRow.test_type}
            </Badge>
          ) : (
            <Badge variant="warning">No test type set</Badge>
          )}
          {typeof preferencesRow?.target_band === "number" ? (
            <Badge variant="accent" className="gap-1.5 py-1">
              <Target className="h-3.5 w-3.5" aria-hidden="true" />
              Target {formatBand(preferencesRow.target_band)}
            </Badge>
          ) : (
            <Badge variant="warning">No target band set</Badge>
          )}
          {preferencesRow?.timezone ? (
            <Badge variant="neutral" className="gap-1.5 py-1">
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              {preferencesRow.timezone}
            </Badge>
          ) : (
            <Badge variant="warning">No timezone set</Badge>
          )}
          <Link
            to="/preferences"
            className="inline-flex items-center gap-1 text-xs font-medium text-accent underline-offset-4 hover:underline"
          >
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
            Edit preferences
          </Link>
          <span className="inline-flex items-center gap-1 text-xs text-text-muted">
            <UserRound className="h-3 w-3" aria-hidden="true" />
            <Link
              to="/profile"
              className="font-medium text-accent underline-offset-4 hover:underline"
            >
              Edit profile
            </Link>
          </span>
        </CardContent>
      </Card>

      <ConfirmationDialog
        open={confirmOpen}
        title="Sign out of IELTS LAB?"
        message="Your session will be ended and all app state cleared. You can sign in again with your approved Google account at any time."
        confirmLabel="Sign out"
        loading={signingOut}
        danger
        onConfirm={() => void handleSignOut()}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
