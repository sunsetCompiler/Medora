import { describe, it, expect, afterEach } from "vitest";
import { isDeveloperEmail, isDeveloperSwitchableRole, DEVELOPER_SWITCHABLE_ROLES } from "./developerAccounts";

describe("isDeveloperEmail", () => {
  const originalEnv = process.env.DEVELOPER_EMAILS;
  afterEach(() => {
    if (originalEnv === undefined) delete process.env.DEVELOPER_EMAILS;
    else process.env.DEVELOPER_EMAILS = originalEnv;
  });

  it("recognizes the shipped default whitelist member", () => {
    expect(isDeveloperEmail("akshaj.panjnani@gmail.com")).toBe(true);
  });

  it("is case-insensitive", () => {
    expect(isDeveloperEmail("Akshaj.Panjnani@GMAIL.com")).toBe(true);
  });

  it("tolerates surrounding whitespace", () => {
    expect(isDeveloperEmail("  akshaj.panjnani@gmail.com  ")).toBe(true);
  });

  it("rejects any non-whitelisted email", () => {
    expect(isDeveloperEmail("someone.else@gmail.com")).toBe(false);
  });

  it("rejects null, undefined, and empty string", () => {
    expect(isDeveloperEmail(null)).toBe(false);
    expect(isDeveloperEmail(undefined)).toBe(false);
    expect(isDeveloperEmail("")).toBe(false);
  });

  it("recognizes additional emails supplied via DEVELOPER_EMAILS without losing the default", () => {
    process.env.DEVELOPER_EMAILS = "extra@example.com, Another@Example.com";
    expect(isDeveloperEmail("extra@example.com")).toBe(true);
    expect(isDeveloperEmail("another@example.com")).toBe(true);
    expect(isDeveloperEmail("akshaj.panjnani@gmail.com")).toBe(true);
    expect(isDeveloperEmail("not-listed@example.com")).toBe(false);
  });
});

describe("isDeveloperSwitchableRole", () => {
  it("accepts exactly the three real account roles", () => {
    expect(DEVELOPER_SWITCHABLE_ROLES).toEqual(["patient", "family_member", "caregiver"]);
    for (const role of DEVELOPER_SWITCHABLE_ROLES) {
      expect(isDeveloperSwitchableRole(role)).toBe(true);
    }
  });

  it("rejects anything else, including near-misses and non-strings", () => {
    expect(isDeveloperSwitchableRole("admin")).toBe(false);
    expect(isDeveloperSwitchableRole("Patient")).toBe(false);
    expect(isDeveloperSwitchableRole("family")).toBe(false);
    expect(isDeveloperSwitchableRole(undefined)).toBe(false);
    expect(isDeveloperSwitchableRole(null)).toBe(false);
    expect(isDeveloperSwitchableRole(123)).toBe(false);
    expect(isDeveloperSwitchableRole({})).toBe(false);
  });
});
