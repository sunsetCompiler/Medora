import { describe, it, expect } from "vitest";
import { nowMinutesIn, todayKeyIn } from "./timezone";

describe("nowMinutesIn", () => {
  it("converts a UTC instant to the correct minutes-since-midnight in a western timezone", () => {
    // 2026-01-15T02:30:00Z is 2026-01-14T21:30:00 in America/New_York (UTC-5 in January).
    const date = new Date("2026-01-15T02:30:00Z");
    expect(nowMinutesIn(date, "America/New_York")).toBe(21 * 60 + 30);
  });

  it("converts a UTC instant to the correct minutes-since-midnight in an eastern timezone", () => {
    // 2026-01-15T02:30:00Z is 2026-01-15T08:00:00 in Asia/Kolkata (UTC+5:30).
    const date = new Date("2026-01-15T02:30:00Z");
    expect(nowMinutesIn(date, "Asia/Kolkata")).toBe(8 * 60);
  });

  it("accounts for daylight saving time (America/New_York, summer = UTC-4)", () => {
    // 2026-07-15T02:30:00Z is 2026-07-14T22:30:00 EDT (UTC-4), not the UTC-5 winter offset.
    const date = new Date("2026-07-15T02:30:00Z");
    expect(nowMinutesIn(date, "America/New_York")).toBe(22 * 60 + 30);
  });

  it("falls back to the server's local time when timeZone is undefined", () => {
    const date = new Date("2026-01-15T02:30:00Z");
    expect(nowMinutesIn(date, undefined)).toBe(date.getHours() * 60 + date.getMinutes());
  });

  it("falls back rather than throwing for an unrecognized zone string", () => {
    const date = new Date("2026-01-15T02:30:00Z");
    expect(nowMinutesIn(date, "Not/A_Real_Zone")).toBe(date.getHours() * 60 + date.getMinutes());
  });
});

describe("todayKeyIn", () => {
  it("returns the calendar date in the given timezone, which can differ from UTC's date near midnight", () => {
    // 2026-01-15T02:30:00Z is still 2026-01-14 in America/Los_Angeles (UTC-8).
    const date = new Date("2026-01-15T02:30:00Z");
    expect(todayKeyIn(date, "America/Los_Angeles")).toBe("2026-01-14");
    expect(todayKeyIn(date, "UTC")).toBe("2026-01-15");
  });

  it("falls back to the UTC date string when timeZone is undefined", () => {
    const date = new Date("2026-01-15T02:30:00Z");
    expect(todayKeyIn(date, undefined)).toBe("2026-01-15");
  });
});
