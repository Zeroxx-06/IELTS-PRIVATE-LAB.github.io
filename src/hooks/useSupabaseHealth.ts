import { useCallback, useEffect, useState } from "react";
import { checkSupabaseHealth } from "../lib/supabase/health";
import type { SupabaseHealthState } from "../lib/supabase/health";

const INITIAL_STATE: SupabaseHealthState = {
  status: "checking",
  projectHost: null,
  checkedAt: null,
  detail: null,
};

export interface UseSupabaseHealthResult extends SupabaseHealthState {
  /** Runs a fresh connectivity check. */
  recheck: () => void;
  isChecking: boolean;
}

/**
 * Performs a real connectivity check against the configured Supabase
 * project (GET {supabaseUrl}/auth/v1/health with the publishable key in
 * the apikey header) and exposes its result: checking → connected |
 * unreachable | error | unconfigured.
 */
export function useSupabaseHealth(): UseSupabaseHealthResult {
  const [state, setState] = useState<SupabaseHealthState>(INITIAL_STATE);

  const runCheck = useCallback(() => {
    let cancelled = false;
    setState({ ...INITIAL_STATE });
    void checkSupabaseHealth().then((result) => {
      if (!cancelled) {
        setState(result);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => runCheck(), [runCheck]);

  return {
    ...state,
    recheck: () => {
      runCheck();
    },
    isChecking: state.status === "checking",
  };
}
