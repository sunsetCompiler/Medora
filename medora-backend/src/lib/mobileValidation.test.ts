import { describe, it, expect } from "vitest";
import {
  isValidProfileName,
  isValidIndianMobile,
  normalizePhoneDigits,
  isValidDosage,
} from "../../../medora-mobile/lib/validation";

/**
 * Regression tests for medora-mobile/lib/validation.ts — the shared
 * input-validation helpers used by Sign Up, Profile, the Emergency
 * Profile, and the Add Medicine form. The mobile app has no test
 * runner of its own, so these live in the backend's vitest suite and
 * import the (dependency-free) module directly.
 */

describe("isValidProfileName", () => {
  it("accepts ordinary names", () => {
    expect(isValidProfileName("Ramesh Kumar")).toBe(true);
    expect(isValidProfileName("Jordan Smith")).toBe(true);
  });

  it("accepts legitimate special characters in names", () => {
    expect(isValidProfileName("Mary-Jane O'Brien")).toBe(true);
    expect(isValidProfileName("Dr. A. P. J.")).toBe(true);
    expect(isValidProfileName("José")).toBe(true);
    expect(isValidProfileName("Ĥarsha")).toBe(true);
  });

  it("rejects the tester's reported invalid input", () => {
    expect(isValidProfileName("5ĥ,&**")).toBe(false);
    expect(isValidProfileName("12345")).toBe(false);
  });

  it("rejects empty or punctuation-only names", () => {
    expect(isValidProfileName("")).toBe(false);
    expect(isValidProfileName("   ")).toBe(false);
    expect(isValidProfileName("!!!")).toBe(false);
  });
});

describe("isValidIndianMobile / normalizePhoneDigits", () => {
  it("accepts exactly 10 digits in any common format", () => {
    expect(isValidIndianMobile("9876543210")).toBe(true);
    expect(isValidIndianMobile("+91 98765 43210")).toBe(true);
    expect(isValidIndianMobile("98765-43210")).toBe(true);
  });

  it("rejects too few or too many digits", () => {
    expect(isValidIndianMobile("987654321")).toBe(false);
    expect(isValidIndianMobile("98765432100")).toBe(false);
    expect(isValidIndianMobile("")).toBe(false);
  });

  it("rejects non-numeric characters", () => {
    expect(isValidIndianMobile("98765abc10")).toBe(false);
    expect(isValidIndianMobile("98765*#210")).toBe(false);
  });

  it("normalizes to bare digits for storage", () => {
    expect(normalizePhoneDigits("+91 98765-43210")).toBe("9876543210");
    expect(normalizePhoneDigits("abc")).toBe("");
  });
});

describe("isValidDosage", () => {
  it("accepts valid numeric dosages", () => {
    expect(isValidDosage("500mg")).toBe(true);
    expect(isValidDosage("1 tablet")).toBe(true);
    expect(isValidDosage("2.5 ml")).toBe(true);
  });

  it("accepts text-only dosages", () => {
    expect(isValidDosage("as needed")).toBe(true);
  });

  it("rejects zero dosages", () => {
    expect(isValidDosage("0")).toBe(false);
    expect(isValidDosage("0mg")).toBe(false);
    expect(isValidDosage("0 tablet")).toBe(false);
  });

  it("rejects empty dosages", () => {
    expect(isValidDosage("")).toBe(false);
    expect(isValidDosage("   ")).toBe(false);
  });
});
