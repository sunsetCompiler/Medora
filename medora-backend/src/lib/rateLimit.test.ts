import { describe, it, expect } from "vitest";
import { decideRateLimit } from "./rateLimit";

describe("decideRateLimit", () => {
  it("allows the first request ever (no prior state)", () => {
    const result = decideRateLimit(1000, undefined, 5, 60_000);
    expect(result.allowed).toBe(true);
    expect(result.nextState).toEqual({ windowStart: 1000, count: 1 });
  });

  it("allows and increments while under the limit", () => {
    const result = decideRateLimit(1500, { windowStart: 1000, count: 2 }, 5, 60_000);
    expect(result.allowed).toBe(true);
    expect(result.nextState).toEqual({ windowStart: 1000, count: 3 });
  });

  it("denies the request that would exceed the limit", () => {
    const result = decideRateLimit(1500, { windowStart: 1000, count: 5 }, 5, 60_000);
    expect(result.allowed).toBe(false);
    expect(result.nextState).toEqual({ windowStart: 1000, count: 5 });
  });

  it("denies exactly at the limit boundary (count == max)", () => {
    const result = decideRateLimit(1500, { windowStart: 1000, count: 5 }, 5, 60_000);
    expect(result.allowed).toBe(false);
  });

  it("allows one under the limit boundary (count == max - 1)", () => {
    const result = decideRateLimit(1500, { windowStart: 1000, count: 4 }, 5, 60_000);
    expect(result.allowed).toBe(true);
    expect(result.nextState.count).toBe(5);
  });

  it("resets the window once windowMs has elapsed", () => {
    const now = 1000 + 60_000 + 1;
    const result = decideRateLimit(now, { windowStart: 1000, count: 5 }, 5, 60_000);
    expect(result.allowed).toBe(true);
    expect(result.nextState).toEqual({ windowStart: now, count: 1 });
  });

  it("does not reset exactly at the window boundary (still same window)", () => {
    const now = 1000 + 60_000; // exactly windowMs later, not "after"
    const result = decideRateLimit(now, { windowStart: 1000, count: 5 }, 5, 60_000);
    expect(result.allowed).toBe(false);
  });

  it("computes a positive retryAfterSeconds when denied", () => {
    const result = decideRateLimit(1000 + 30_000, { windowStart: 1000, count: 5 }, 5, 60_000);
    expect(result.allowed).toBe(false);
    expect(result.retryAfterSeconds).toBeGreaterThan(0);
    expect(result.retryAfterSeconds).toBeLessThanOrEqual(30);
  });

  it("retryAfterSeconds is at least 1 even right at expiry", () => {
    const result = decideRateLimit(1000 + 60_000 - 100, { windowStart: 1000, count: 5 }, 5, 60_000);
    expect(result.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });
});
