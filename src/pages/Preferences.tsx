import { usePageTitle } from "../hooks/usePageTitle";
import { PageHeader } from "../components/ui/PageHeader";
import { PreferencesForm } from "../components/preferences/PreferencesForm";

/**
 * The dedicated learning-preferences page over public.user_preferences.
 * The form handles loading, validation (mirroring the database CHECK
 * constraints), saving, success feedback and error recovery.
 */
export default function Preferences() {
  usePageTitle("Learning preferences");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Learning preferences"
        description="Your IELTS test type, target band score and timezone — used across the whole app."
      />
      <div className="max-w-2xl">
        <PreferencesForm />
      </div>
    </div>
  );
}
