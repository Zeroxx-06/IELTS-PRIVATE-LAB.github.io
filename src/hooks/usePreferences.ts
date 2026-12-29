import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchMyPreferences,
  saveMyPreferences,
  type SavePreferencesResult,
} from "../lib/data/preferences";
import type { PreferenceValues, UserPreferencesRow } from "../types/preferences";

export type PreferencesStatus = "loading" | "error" | "ready";

export interface UsePreferencesResult {
  /** loading -> ready|error; "ready" covers both a stored row and no row. */
  status: PreferencesStatus;
  /** The stored row, or null when none exists yet. */
  row: UserPreferencesRow | null;
  errorMessage: string | null;
  /** Runs a fresh read from the database. */
  reload: () => void;
  /** Saves values (insert or update) and refreshes the local row on success. */
  save: (values: PreferenceValues) => Promise<SavePreferencesResult>;
  saving: boolean;
}

/**
 * Loads and saves the signed-in user's own learning preferences
 * (public.user_preferences, RLS-checked to the caller's own row).
 * A missing row is a normal state — defaults are suggested by the UI and
 * the first save inserts the row.
 */
export function usePreferences(): UsePreferencesResult {
  const [status, setStatus] = useState<PreferencesStatus>("loading");
  const [row, setRow] = useState<UserPreferencesRow | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    setErrorMessage(null);
    void fetchMyPreferences().then((result) => {
      if (cancelled || !mountedRef.current) {
        return;
      }
      if (result.kind === "ok") {
        setRow(result.row);
        setStatus("ready");
      } else if (result.kind === "missing") {
        setRow(null);
        setStatus("ready");
      } else {
        setRow(null);
        setErrorMessage(result.message);
        setStatus("error");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [reloadNonce]);

  const reload = useCallback(() => {
    setReloadNonce((nonce) => nonce + 1);
  }, []);

  const save = useCallback(
    async (values: PreferenceValues): Promise<SavePreferencesResult> => {
      setSaving(true);
      try {
        const result = await saveMyPreferences(values);
        if (result.ok && mountedRef.current) {
          setRow(result.row);
        }
        return result;
      } finally {
        if (mountedRef.current) {
          setSaving(false);
        }
      }
    },
    [],
  );

  return { status, row, errorMessage, reload, save, saving };
}
