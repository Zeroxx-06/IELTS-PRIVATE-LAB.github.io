import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CircleUserRound,
  LogIn,
  LogOut,
  Settings as SettingsIcon,
  UserRound,
} from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import { DropdownMenu } from "../ui/DropdownMenu";
import { useToast } from "../ui/useToast";
import { ProfileModal, avatarInitials } from "./ProfileModal";

/**
 * The account menu in the top bar — the app's profile area.
 *
 * Signed in: Google avatar (or initials), with a real dropdown containing
 * My profile, Settings and Sign out. Signed out: an honest "Sign in with
 * Google" action instead of any fake account. Never shows a hardcoded user.
 */
export function ProfileMenu() {
  const { status, profile, role, signOut } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [profileOpen, setProfileOpen] = useState(false);

  const authorized = status === "authorized" && profile !== null;

  const handleSignOut = () => {
    void (async () => {
      const result = await signOut();
      if (!result.ok) {
        showToast({
          kind: "error",
          title: "Sign out failed",
          description: result.error ?? undefined,
        });
        return;
      }
      // Success: the auth gate navigates to /login automatically.
    })();
  };

  if (!authorized) {
    return (
      <DropdownMenu
        triggerLabel="Open account menu"
        trigger={<CircleUserRound className="h-5 w-5" aria-hidden="true" />}
        items={[
          {
            kind: "item",
            id: "sign-in",
            label: "Sign in with Google",
            icon: <LogIn className="h-4 w-4" aria-hidden="true" />,
            onSelect: () => navigate("/login"),
          },
          { kind: "divider" },
          {
            kind: "item",
            id: "settings",
            label: "Settings",
            icon: <SettingsIcon className="h-4 w-4" aria-hidden="true" />,
            onSelect: () => navigate("/settings"),
          },
        ]}
      />
    );
  }

  const trigger = profile.avatar_url ? (
    <img
      src={profile.avatar_url}
      alt=""
      className="h-7 w-7 rounded-full border border-border object-cover"
    />
  ) : (
    <span
      aria-hidden="true"
      className="flex h-7 w-7 items-center justify-center rounded-full border border-border bg-panel-secondary text-[10px] font-semibold text-text-secondary"
    >
      {avatarInitials(profile.full_name, profile.email)}
    </span>
  );

  return (
    <>
      <DropdownMenu
        triggerLabel="Open account menu"
        trigger={trigger}
        items={[
          {
            kind: "item",
            id: "my-profile",
            label: "My profile",
            icon: <UserRound className="h-4 w-4" aria-hidden="true" />,
            note: profile.email,
            onSelect: () => setProfileOpen(true),
          },
          {
            kind: "item",
            id: "settings",
            label: "Settings",
            icon: <SettingsIcon className="h-4 w-4" aria-hidden="true" />,
            onSelect: () => navigate("/settings"),
          },
          { kind: "divider" },
          {
            kind: "item",
            id: "sign-out",
            label: "Sign out",
            icon: <LogOut className="h-4 w-4" aria-hidden="true" />,
            note: role
              ? `${role.charAt(0).toUpperCase() + role.slice(1)} · private access`
              : undefined,
            onSelect: handleSignOut,
          },
        ]}
      />
      <ProfileModal open={profileOpen} onClose={() => setProfileOpen(false)} />
    </>
  );
}
