import { describe, it, expect } from "vitest";
import { levenshteinDistance, levenshteinSimilarity } from "./levenshtein";

describe("levenshteinDistance", () => {
  it("returns 0 for identical strings", () => {
    expect(levenshteinDistance("crocin", "crocin")).toBe(0);
  });

  it("returns the other string's length when one side is empty", () => {
    expect(levenshteinDistance("", "abc")).toBe(3);
    expect(levenshteinDistance("abc", "")).toBe(3);
  });

  it("counts a single substitution as distance 1", () => {
    expect(levenshteinDistance("crocin", "crocim")).toBe(1);
  });

  it("counts a single insertion/deletion as distance 1", () => {
    expect(levenshteinDistance("crocin", "crocins")).toBe(1);
    expect(levenshteinDistance("crocins", "crocin")).toBe(1);
  });

  it("handles completely different strings", () => {
    // "kitten" -> "sitting" is the textbook distance-3 example.
    expect(levenshteinDistance("kitten", "sitting")).toBe(3);
  });
});

describe("levenshteinSimilarity", () => {
  it("returns 1 for identical strings", () => {
    expect(levenshteinSimilarity("paracetamol", "paracetamol")).toBe(1);
  });

  it("returns 1 for two empty strings (no meaningful difference)", () => {
    expect(levenshteinSimilarity("", "")).toBe(1);
  });

  it("returns a value strictly between 0 and 1 for a close misspelling", () => {
    const ratio = levenshteinSimilarity("augmentin", "augmentn");
    expect(ratio).toBeGreaterThan(0.8);
    expect(ratio).toBeLessThan(1);
  });

  it("returns a low ratio for unrelated strings", () => {
    const ratio = levenshteinSimilarity("aspirin", "zzzzzzzzzzzz");
    expect(ratio).toBeLessThan(0.2);
  });
});
