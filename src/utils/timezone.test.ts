import { describe, expect, it } from "vitest";
import {
  formatTodayIn,
  getSystemTimezone,
  getTimezoneOptions,
  greetingForTimezone,
  groupTimezones,
  hourInTimezone,
  isValidIanaTimezone,
} from "./timezone";

describe("isValidIanaTimezone", () => {
  it("accepts real IANA names", () => {
    expect(isValidIanaTimezone("UTC")).toBe(true);
    expect(isValidIanaTimezone("Asia/Kathmandu")).toBe(true);
    expect(isValidIanaTimezone("America/New_York")).toBe(true);
  });

  it("rejects invented or empty names", () => {
    expect(isValidIanaTimezone("Mars/Olympus")).toBe(false);
    expect(isValidIanaTimezone("")).toBe(false);
    expect(isValidIanaTimezone("   ")).toBe(false);
  });
});

describe("getSystemTimezone", () => {
  it("returns a valid timezone", () => {
    const zone = getSystemTimezone();
    expect(typeof zone).toBe("string");
    expect(zone.length).toBeGreaterThan(0);
  });
});

describe("getTimezoneOptions", () => {
  it("returns a non-empty, sorted list containing common zones", () => {
    const options = getTimezoneOptions();
    expect(options.length).toBeGreaterThan(20);
    expect(options).toContain("UTC");
    expect(options).toContain("Asia/Kathmandu");
    const sorted = [...options].sort((a, b) => a.localeCompare(b));
    expect(options).toEqual(sorted);
    for (const zone of options) {
      expect(isValidIanaTimezone(zone)).toBe(true);
    }
  });
});

describe("groupTimezones", () => {
  it("groups by region prefix and sorts regions", () => {
    const groups = groupTimezones([
      "Asia/Kathmandu",
      "Asia/Kolkata",
      "Europe/London",
      "UTC",
    ]);
    const regions = groups.map((group) => group.region);
    expect(regions).toEqual(["Asia", "Europe", "Other"]);
    const asia = groups.find((group) => group.region === "Asia");
    expect(asia?.zones).toEqual(["Asia/Kathmandu", "Asia/Kolkata"]);
  });
});

describe("formatTodayIn", () => {
  it("formats a fixed instant in a specific timezone", () => {
    // 2026-01-01T00:30:00Z is still Dec 31 in New York and Jan 1 in Kathmandu.
    const instant = new Date("2026-01-01T00:30:00Z");
    expect(formatTodayIn("UTC", instant)).toContain("1 January 2026");
    expect(formatTodayIn("America/New_York", instant)).toContain(
      "31 December 2025",
    );
    expect(formatTodayIn("Asia/Kathmandu", instant)).toContain(
      "1 January 2026",
    );
  });

  it("falls back to the device timezone for an invalid preference", () => {
    const now = new Date();
    const text = formatTodayIn("Mars/Olympus", now);
    expect(text).toContain(new Date().getFullYear().toString());
  });
});

describe("hourInTimezone", () => {
  it("computes the local hour for a fixed instant", () => {
    const instant = new Date("2026-01-01T00:30:00Z");
    expect(hourInTimezone("UTC", instant)).toBe(0);
    // Kathmandu is UTC+5:45 -> 06:15 local.
    expect(hourInTimezone("Asia/Kathmandu", instant)).toBe(6);
    // New York (UTC-5 in January) -> 19:30 the previous day.
    expect(hourInTimezone("America/New_York", instant)).toBe(19);
  });

  it("returns null for an invalid timezone", () => {
    expect(hourInTimezone("Mars/Olympus", new Date())).toBeNull();
  });
});

describe("greetingForTimezone", () => {
  it("greets by local time of day", () => {
    const morning = new Date("2026-01-01T02:00:00Z"); // 07:45 in Kathmandu
    expect(greetingForTimezone("Asia/Kathmandu", morning)).toBe(
      "Good morning",
    );

    const afternoon = new Date("2026-01-01T10:00:00Z"); // 15:45 in Kathmandu
    expect(greetingForTimezone("Asia/Kathmandu", afternoon)).toBe(
      "Good afternoon",
    );

    const evening = new Date("2026-01-01T13:30:00Z"); // 19:15 in Kathmandu
    expect(greetingForTimezone("Asia/Kathmandu", evening)).toBe(
      "Good evening",
    );

    const night = new Date("2026-01-01T19:00:00Z"); // 00:45 in Kathmandu
    expect(greetingForTimezone("Asia/Kathmandu", night)).toBe("Welcome back");
  });

  it("falls back to a neutral greeting for an invalid timezone", () => {
    expect(greetingForTimezone("Mars/Olympus", new Date())).toBe(
      "Welcome back",
    );
  });
});
