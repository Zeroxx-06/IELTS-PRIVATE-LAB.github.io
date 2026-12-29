import { useEffect, useState } from "react";
import { CircleUserRound, Info } from "lucide-react";
import { updateMyProfile } from "../../lib/data/profile";
import { useAuth } from "../../auth/AuthContext";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { useToast } from "../ui/useToast";

/**
 * Edit form for the ONLY profile fields the schema and RLS permit:
 * full_name and avatar_url (public.profiles column grants). The email and
 * the role are deliberately absent — email belongs to the authenticated
 * Google account, the role lives in the sealed allowed_users table, and
 * no UI path exists that could change either.
 */
export function ProfileForm() {
  const { profile, refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(profile?.full_name ?? "");
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url ?? "");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);

  // Re-sync the fields whenever the authoritative profile object changes
  // (for example after refreshProfile() has reloaded it).
  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name ?? "");
      setAvatarUrl(profile.avatar_url ?? "");
    }
  }, [profile]);

  if (!profile) {
    return null;
  }

  const dirty =
    fullName !== (profile.full_name ?? "") ||
    avatarUrl !== (profile.avatar_url ?? "");

  const handleSave = async () => {
    setSaving(true);
    setSaveError(null);
    setFieldError(null);

    const result = await updateMyProfile({
      full_name: fullName,
      avatar_url: avatarUrl.trim() === "" ? null : avatarUrl.trim(),
    });

    if (!result.ok) {
      setSaveError(result.error);
      setFieldError(
        result.error.toLowerCase().includes("http")
          ? result.error
          : null,
      );
      setSaving(false);
      return;
    }

    // Sync the shared auth state with the fresh database row.
    await refreshProfile();
    setSaving(false);
    showToast({
      kind: "success",
      title: "Profile saved",
      description: "Your changes are stored in your private profile.",
    });
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void handleSave();
      }}
    >
      <Input
        label="Full name"
        value={fullName}
        onChange={(event) => setFullName(event.target.value)}
        error={fieldError ?? undefined}
        helperText="Shown as your personal greeting on the dashboard."
        maxLength={80}
        autoComplete="name"
        required
      />
      <Input
        label="Avatar image URL"
        type="url"
        value={avatarUrl}
        onChange={(event) => setAvatarUrl(event.target.value)}
        placeholder="https://…"
        helperText="Optional. A Google avatar is filled in automatically; you can replace or clear it."
      />

      {saveError ? (
        <div
          role="alert"
          className="rounded-md border border-error/30 bg-error/10 px-3.5 py-2.5 text-xs leading-5 text-text-primary"
        >
          {saveError}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          variant="accent"
          loading={saving}
          disabled={!dirty}
        >
          Save changes
        </Button>
        {!dirty && !saving ? (
          <p className="text-xs text-text-muted">No changes to save.</p>
        ) : null}
      </div>

      <p className="flex items-start gap-2 text-xs leading-5 text-text-muted">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          Only your name and avatar are editable — the database allows it for
          your own row and for nothing else. Your email comes from your
          Google account and your role is granted by the owner's private
          access list, so neither can be edited here or anywhere in the app.
        </span>
      </p>

      <p className="flex items-start gap-2 text-xs leading-5 text-text-muted">
        <CircleUserRound className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          Changes are saved to Supabase and survive a refresh — there is no
          local-only storage in this app.
        </span>
      </p>
    </form>
  );
}
