/** Shared constants and small types used across pages and components. */

/**
 * Shown wherever demonstration values are displayed instead of real
 * student data. Nothing in Stage 1 may present fake statistics as real
 * saved records.
 */
export const DEMO_DATA_NOTE =
  "Demonstration values only — real student records and statistics arrive in Stage 3.";

export interface PageMeta {
  title: string;
  description: string;
}
