/**
 * Listening module constants — Stage 5.
 * Mirrors the CHECK constraints in the Stage 5 migration.
 */

import type { ListeningMode, ListeningReviewPolicy } from "../../types/listening";

/** Roles allowed to manage listening content (same as the Stage 4 CMS). */
export const CONTENT_MANAGER_ROLES = ["owner", "admin"] as const;

export const LISTENING_MODES: ListeningMode[] = ["practice", "exam"];

export const LISTENING_REVIEW_POLICIES: ListeningReviewPolicy[] = [
  "after_submission",
  "admin_only",
];

/** Storage bucket for listening audio (created by the migration). */
export const LISTENING_AUDIO_BUCKET = "listening-audio";

/** Upload constraints — mirror storage.buckets + the table CHECKs. */
export const AUDIO_MAX_BYTES = 52_428_800; // 50 MiB
export const AUDIO_MIME_TYPES = [
  { mime: "audio/mpeg", label: "MP3 audio (.mp3)" },
  { mime: "audio/mp3", label: "MP3 audio (audio/mp3)" },
  { mime: "audio/mp4", label: "M4A audio (.m4a)" },
  { mime: "audio/x-m4a", label: "M4A audio (audio/x-m4a)" },
] as const;

export function isSupportedAudioMime(mime: string): boolean {
  return AUDIO_MIME_TYPES.some((entry) => entry.mime === mime);
}

/** Maps a File to the canonical mime stored in listening_audio_assets. */
export function normalizeAudioMime(file: File): string | null {
  const mime = (file.type || "").toLowerCase();
  if (isSupportedAudioMime(mime)) {
    return mime === "audio/mp3" ? "audio/mpeg" : mime;
  }
  // Browsers sometimes leave the type empty; fall back to the extension.
  const name = file.name.toLowerCase();
  if (name.endsWith(".mp3")) return "audio/mpeg";
  if (name.endsWith(".m4a")) return "audio/mp4";
  return null;
}

export const AUDIO_FILE_EXTENSIONS = ".mp3, .m4a";

/** Attempt duration bounds (seconds) — mirrors the migration CHECKs. */
export const MIN_DURATION_SECONDS = 300;
export const MAX_DURATION_SECONDS = 7200;
export const DEFAULT_DURATION_SECONDS = 1800; // 30 minutes

export const MAX_PARTS = 4;
export const MAX_QUESTION_NUMBER = 100;

/** Default test config (UI defaults; the DB enforces the real rules). */
export const DEFAULT_TEST_CONFIG = {
  review_policy: "after_submission" as ListeningReviewPolicy,
  practice_replays_allowed: true,
  practice_replay_limit: 3,
  exam_replay_limit: 0,
  playback_speed_allowed: true,
  case_sensitive: false,
  punctuation_sensitive: false,
};

export const LISTENING_PAGE_SIZE = 20;
