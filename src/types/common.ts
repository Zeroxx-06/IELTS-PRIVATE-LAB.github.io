/** Shared constants and small types used across pages and components. */

/**
 * Shown wherever demonstration values are displayed instead of real,
 * saved student data. Nothing in this app may present fake statistics as
 * real saved records.
 */
export const DEMO_DATA_NOTE =
  "Demonstration values only — this is not real, saved student data.";

export interface PageMeta {
  title: string;
  description: string;
}
