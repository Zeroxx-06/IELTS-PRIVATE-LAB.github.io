/**
 * Timezone helpers — Stage 3.
 *
 * The user_preferences.timezone column stores an IANA timezone name
 * (for example "UTC" or "Asia/Kathmandu"). All personal date displays use
 * the stored preference so the dashboard always agrees with what the user
 * chose, independent of the device clock.
 */

/** The timezone of the browser (IANA name) or "UTC" when unavailable. */
export function getSystemTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** True when the string is a timezone the runtime can actually use. */
export function isValidIanaTimezone(timezone: string): boolean {
  if (typeof timezone !== "string" || timezone.trim() === "") {
    return false;
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Curated fallback list used only when the runtime does not implement
 * Intl.supportedValuesOf("timeZone") (older browsers). The full IANA list
 * is preferred; these cover the most common regions.
 */
const FALLBACK_TIMEZONES: readonly string[] = [
  "UTC",
  "Asia/Kathmandu",
  "Asia/Kolkata",
  "Asia/Dhaka",
  "Asia/Karachi",
  "Asia/Tokyo",
  "Asia/Shanghai",
  "Asia/Singapore",
  "Asia/Dubai",
  "Asia/Riyadh",
  "Asia/Jerusalem",
  "Europe/London",
  "Europe/Dublin",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Madrid",
  "Europe/Istanbul",
  "Europe/Moscow",
  "Australia/Sydney",
  "Australia/Melbourne",
  "Pacific/Auckland",
  "America/New_York",
  "America/Toronto",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Mexico_City",
  "America/Sao_Paulo",
  "America/Bogota",
  "Africa/Cairo",
  "Africa/Lagos",
  "Africa/Nairobi",
  "Africa/Johannesburg",
];

/**
 * Legacy IANA spellings -> modern canonical names. Some runtimes still
 * list the old names; the canonical form is stored so the database value
 * stays consistent over time.
 */
const CANONICAL_TIMEZONE_ALIASES: Readonly<Record<string, string>> = {
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Asia/Thimbu": "Asia/Thimphu",
  "Asia/Ulan_Bator": "Asia/Ulaanbaatar",
  "Atlantic/Faeroe": "Atlantic/Faroe",
};

function canonicalize(zone: string): string {
  return CANONICAL_TIMEZONE_ALIASES[zone] ?? zone;
}

/**
 * All timezone options for the preferences select, sorted alphabetically.
 * Uses the runtime's full IANA list when available, otherwise the curated
 * fallback list.
 */
export function getTimezoneOptions(): string[] {
  let zones: string[] | null = null;
  if (
    typeof Intl !== "undefined" &&
    "supportedValuesOf" in Intl &&
    typeof Intl.supportedValuesOf === "function"
  ) {
    try {
      const supported = Intl.supportedValuesOf("timeZone");
      if (Array.isArray(supported) && supported.length > 0) {
        zones = [...supported];
      }
    } catch {
      zones = null;
    }
  }
  if (zones === null) {
    zones = [...FALLBACK_TIMEZONES];
  }
  // "UTC" is the database default of user_preferences.timezone and must
  // always be selectable, even when the runtime IANA list omits it.
  if (!zones.includes("UTC")) {
    zones.push("UTC");
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of zones) {
    const zone = canonicalize(raw);
    if (!seen.has(zone)) {
      seen.add(zone);
      result.push(zone);
    }
  }
  return result.sort((a, b) => a.localeCompare(b));
}

/** Groups timezone names by region (the part before the slash). */
export function groupTimezones(
  timezones: readonly string[],
): Array<{ region: string; zones: string[] }> {
  const groups = new Map<string, string[]>();
  for (const zone of timezones) {
    const region = zone.includes("/") ? zone.split("/")[0] : "Other";
    const list = groups.get(region);
    if (list) {
      list.push(zone);
    } else {
      groups.set(region, [zone]);
    }
  }
  return [...groups.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([region, zones]) => ({ region, zones }));
}

/**
 * Today's date formatted for the given IANA timezone, for example
 * "Sunday, 28 December 2026". Falls back to the device timezone when the
 * stored preference cannot be resolved.
 */
export function formatTodayIn(timezone: string, now: Date = new Date()): string {
  const zone = isValidIanaTimezone(timezone) ? timezone : undefined;
  try {
    return now.toLocaleDateString("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      ...(zone ? { timeZone: zone } : {}),
    });
  } catch {
    return now.toLocaleDateString("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  }
}

/**
 * The current hour (0-23) in the given IANA timezone, or null when the
 * timezone cannot be resolved. Used for the time-of-day greeting.
 */
export function hourInTimezone(timezone: string, now: Date = new Date()): number | null {
  if (!isValidIanaTimezone(timezone)) {
    return null;
  }
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      hour12: false,
      timeZone: timezone,
    });
    const hour = Number.parseInt(formatter.format(now), 10);
    return Number.isNaN(hour) ? null : hour % 24;
  } catch {
    return null;
  }
}

/**
 * Time-of-day greeting for the given timezone: morning 5-11,
 * afternoon 12-16, evening 17-21, night otherwise (neutral "Hello").
 */
export function greetingForTimezone(
  timezone: string,
  now: Date = new Date(),
): string {
  const hour = hourInTimezone(timezone, now);
  if (hour === null) {
    return "Welcome back";
  }
  if (hour >= 5 && hour < 12) {
    return "Good morning";
  }
  if (hour >= 12 && hour < 17) {
    return "Good afternoon";
  }
  if (hour >= 17 && hour < 22) {
    return "Good evening";
  }
  return "Welcome back";
}
