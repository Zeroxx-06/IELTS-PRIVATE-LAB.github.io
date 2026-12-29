import { describe, expect, it } from "vitest";
import {
  formatBand,
  isValidTargetBand,
  isValidTestType,
  parseBand,
  TARGET_BAND_OPTIONS,
  TEST_TYPE_LABELS,
  TEST_TYPE_OPTIONS,
} from "./preferences";

describe("isValidTargetBand", () => {
  it("accepts every band the database CHECK constraint accepts", () => {
    expect(isValidTargetBand(0)).toBe(true);
    expect(isValidTargetBand(7.5)).toBe(true);
    expect(isValidTargetBand(9)).toBe(true);
    expect(isValidTargetBand(4)).toBe(true);
  });

  it("rejects values outside 0-9", () => {
    expect(isValidTargetBand(-0.5)).toBe(false);
    expect(isValidTargetBand(9.5)).toBe(false);
    expect(isValidTargetBand(10)).toBe(false);
  });

  it("rejects values that are not 0.5 steps", () => {
    expect(isValidTargetBand(7.25)).toBe(false);
    expect(isValidTargetBand(6.3)).toBe(false);
    expect(isValidTargetBand(8.75)).toBe(false);
  });

  it("rejects non-numeric input", () => {
    expect(isValidTargetBand("7.5")).toBe(false);
    expect(isValidTargetBand(null)).toBe(false);
    expect(isValidTargetBand(undefined)).toBe(false);
    expect(isValidTargetBand(Number.NaN)).toBe(false);
    expect(isValidTargetBand(Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe("isValidTestType", () => {
  it("accepts exactly the two database values", () => {
    expect(isValidTestType("academic")).toBe(true);
    expect(isValidTestType("general_training")).toBe(true);
  });

  it("rejects anything else, including lookalikes", () => {
    expect(isValidTestType("Academic")).toBe(false);
    expect(isValidTestType("general")).toBe(false);
    expect(isValidTestType("")).toBe(false);
    expect(isValidTestType(null)).toBe(false);
    expect(isValidTestType(1)).toBe(false);
  });
});

describe("TARGET_BAND_OPTIONS", () => {
  it("covers 0.0 to 9.0 in 0.5 steps (19 values)", () => {
    expect(TARGET_BAND_OPTIONS).toHaveLength(19);
    expect(TARGET_BAND_OPTIONS[0]).toBe(0);
    expect(TARGET_BAND_OPTIONS[9]).toBe(4.5);
    expect(TARGET_BAND_OPTIONS[18]).toBe(9);
    for (const band of TARGET_BAND_OPTIONS) {
      expect(isValidTargetBand(band)).toBe(true);
    }
  });
});

describe("TEST_TYPE_OPTIONS and labels", () => {
  it("match the database values with human-readable labels", () => {
    expect(TEST_TYPE_OPTIONS).toEqual([
      { value: "academic", label: "Academic" },
      { value: "general_training", label: "General Training" },
    ]);
    expect(TEST_TYPE_LABELS.general_training).toBe("General Training");
  });
});

describe("formatBand and parseBand", () => {
  it("render one decimal place like IELTS reports", () => {
    expect(formatBand(7.5)).toBe("7.5");
    expect(formatBand(9)).toBe("9.0");
    expect(formatBand(0)).toBe("0.0");
  });

  it("parse valid band text and reject invalid text", () => {
    expect(parseBand("7.5")).toBe(7.5);
    expect(parseBand("9")).toBe(9);
    expect(parseBand("7.25")).toBeNull();
    expect(parseBand("12")).toBeNull();
    expect(parseBand("abc")).toBeNull();
  });
});
