/**
 * Tiny class-name joiner (no external dependency needed).
 * Filters out false/null/undefined entries and joins the rest with spaces.
 */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}
