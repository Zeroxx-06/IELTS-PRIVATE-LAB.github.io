/**
 * Pure validation and display helpers for learning preferences — Stage 3.
 *
 * The rules here mirror the database CHECK constraints exactly
 * (see src/types/preferences.ts). The database remains the authoritative
 * enforcement; these helpers only give the user immediate feedback.
 */

import type { TestType } from "../types/preferences";

/** Every IELTS band the database accepts: 0.0 to 9.0 in 0.5 steps. */
export const TARGET_BAND_OPTIONS: number[] = Array.from(
  { length: 19 },
  (_, index) => index * 0.5,
);

/** Display label for a stored test_type value. */
export const TEST_TYPE_LABELS: Record<TestType, string> = {
  academic: "Academic",
  general_training: "General Training",
};

/** Select options for the IELTS test type. */
export const TEST_TYPE_OPTIONS: Array<{ value: TestType; label: string }> = [
  { value: "academic", label: TEST_TYPE_LABELS.academic },
  { value: "general_training", label: TEST_TYPE_LABELS.general_training },
];

/**
 * True when the value is a number the database CHECK constraints accept:
 * 0 <= target_band <= 9 and target_band * 2 is an integer (0.5 steps).
 */
export function isValidTargetBand(value: unknown): value is number {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return false;
  }
  if (value < 0 || value > 9) {
    return false;
  }
  return Number.isInteger(value * 2);
}

/** True when the value is one of the test types the database accepts. */
export function isValidTestType(value: unknown): value is TestType {
  return value === "academic" || value === "general_training";
}

/** Formats a band the way IELTS reports it, for example 7.5 or 9.0. */
export function formatBand(band: number): string {
  return band.toFixed(1);
}

/** "7.5" -> 7.5; returns null when the text is not a valid band. */
export function parseBand(text: string): number | null {
  const parsed = Number(text);
  if (!isValidTargetBand(parsed)) {
    return null;
  }
  return parsed;
}
