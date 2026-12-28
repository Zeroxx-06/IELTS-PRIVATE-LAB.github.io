/**
 * Returns today's date in a long human-readable format,
 * for example "Sunday, 28 December 2026".
 *
 * The date is always computed at call time from the system clock — it is
 * never hardcoded, so the welcome section always shows the real date.
 */
export function formatToday(now: Date = new Date()): string {
  return now.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
