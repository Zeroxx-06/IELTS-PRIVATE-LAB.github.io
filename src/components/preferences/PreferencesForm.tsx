import { useEffect, useMemo, useState } from "react";
import { Info } from "lucide-react";
import { usePreferences } from "../../hooks/usePreferences";
import type { PreferenceValues, TestType } from "../../types/preferences";
import { DEFAULT_PREFERENCE_VALUES } from "../../types/preferences";
import {
  formatBand,
  isValidTargetBand,
  isValidTestType,
  TARGET_BAND_OPTIONS,
  TEST_TYPE_OPTIONS,
} from "../../utils/preferences";
import {
  getTimezoneOptions,
  getSystemTimezone,
  groupTimezones,
} from "../../utils/timezone";
import { Button } from "../ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/Card";
import { ErrorState } from "../ui/ErrorState";
import { Select } from "../ui/Select";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/useToast";

/**
 * Learning preferences editor over the real public.user_preferences row.
 * Client validation mirrors the database CHECK constraints exactly; the
 * database remains the authoritative enforcement. Values persist in
 * Supabase — there is no local-only persistence.
 */

// The IANA timezone catalogue never depends on component state — compute
// and group it once at module level.
const TIMEZONE_GROUPS = groupTimezones(getTimezoneOptions());

export function PreferencesForm() {
  const { status, row, errorMessage, reload, save, saving } = usePreferences();
  const { showToast } = useToast();

  // Suggested starting values when no row exists yet: the database
  // defaults plus the browser's real timezone (so what you see is exactly
  // what will be saved).
  const suggested = useMemo<PreferenceValues>(() => {
    const system = getSystemTimezone();
    return {
      test_type: DEFAULT_PREFERENCE_VALUES.test_type,
      target_band: DEFAULT_PREFERENCE_VALUES.target_band,
      timezone: system || DEFAULT_PREFERENCE_VALUES.timezone,
    };
  }, []);

  const [values, setValues] = useState<PreferenceValues | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof PreferenceValues, string>>
  >({});
  const [saveError, setSaveError] = useState<string | null>(null);

  // Whenever the authoritative row changes (load, reload, save), resync.
  useEffect(() => {
    if (status === "ready") {
      setValues(
        row
          ? {
              test_type: isValidTestType(row.test_type) ? row.test_type : "academic",
              target_band: isValidTargetBand(row.target_band) ? row.target_band : 7.5,
              timezone: row.timezone,
            }
          : suggested,
      );
      setFieldErrors({});
      setSaveError(null);
    }
  }, [status, row, suggested]);

  if (status === "loading" || (status === "ready" && values === null)) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Learning preferences</CardTitle>
          <CardDescription>Loading your saved settings…</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (status === "error") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Learning preferences</CardTitle>
        </CardHeader>
        <CardContent>
          <ErrorState
            description={
              errorMessage ??
              "Your preferences could not be loaded. Check your connection and try again."
            }
            onRetry={reload}
          />
        </CardContent>
      </Card>
    );
  }

  if (values === null) {
    return null;
  }

  const savedRow = row;
  const dirty =
    !savedRow ||
    values.test_type !== savedRow.test_type ||
    values.target_band !== savedRow.target_band ||
    values.timezone !== savedRow.timezone;

  const setField = <K extends keyof PreferenceValues>(
    field: K,
    value: PreferenceValues[K],
  ) => {
    setValues((current) => (current ? { ...current, [field]: value } : current));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    setSaveError(null);
  };

  const validate = (): boolean => {
    const errors: Partial<Record<keyof PreferenceValues, string>> = {};
    if (!isValidTestType(values.test_type)) {
      errors.test_type = "Choose Academic or General Training.";
    }
    if (!isValidTargetBand(values.target_band)) {
      errors.target_band =
        "Choose a target band between 0.0 and 9.0 in 0.5 steps.";
    }
    if (values.timezone.trim() === "") {
      errors.timezone = "Choose a timezone from the list.";
    }
    setFieldErrors(errors);
    return Object.keys(errors).every(
      (key) => errors[key as keyof PreferenceValues] === undefined,
    );
  };

  const handleSave = async () => {
    setSaveError(null);
    if (!validate()) {
      return;
    }
    const result = await save(values);
    if (!result.ok) {
      setSaveError(result.error);
      return;
    }
    showToast({
      kind: "success",
      title: "Preferences saved",
      description:
        "Your test type, target band and timezone are stored in Supabase and survive a refresh.",
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Learning preferences</CardTitle>
        <CardDescription>
          {savedRow
            ? "Saved in your private account — changes persist after a refresh."
            : "No preferences are saved yet — the values below will be saved on your first change."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Select
          label="IELTS test type"
          value={values.test_type}
          onChange={(event) =>
            setField("test_type", event.target.value as TestType)
          }
          error={fieldErrors.test_type}
          helperText="Academic or General Training — matches the CHECK constraint in the database."
        >
          {TEST_TYPE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>

        <Select
          label="Target band score"
          value={values.target_band.toString()}
          onChange={(event) => setField("target_band", Number(event.target.value))}
          error={fieldErrors.target_band}
          helperText="Every valid IELTS band from 0.0 to 9.0 in 0.5 steps."
        >
          {TARGET_BAND_OPTIONS.map((band) => (
            <option key={band} value={band}>
              {formatBand(band)}
            </option>
          ))}
        </Select>

        <Select
          label="Timezone"
          value={values.timezone}
          onChange={(event) => setField("timezone", event.target.value)}
          error={fieldErrors.timezone}
          helperText="Used for every date and time shown in this app (IANA name)."
        >
          {TIMEZONE_GROUPS.map((group) => (
            <optgroup key={group.region} label={group.region}>
              {group.zones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>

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
            type="button"
            variant="accent"
            loading={saving}
            disabled={!dirty}
            onClick={() => void handleSave()}
          >
            Save preferences
          </Button>
          {!dirty && !saving ? (
            <p className="text-xs text-text-muted">All changes are saved.</p>
          ) : null}
        </div>

        <p className="flex items-start gap-2 text-xs leading-5 text-text-muted">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            These settings are stored in the private{" "}
            <code className="text-text-secondary">user_preferences</code>{" "}
            table for your account only — no one else can read or change
            them.
          </span>
        </p>
      </CardContent>
    </Card>
  );
}
