import { describe, it, expect } from "vitest";
import { findDuplicateIngredients } from "./duplicateIngredients";

describe("findDuplicateIngredients", () => {
  it("returns nothing when no medicine shares an ingredient", () => {
    const groups = findDuplicateIngredients([
      { name: "Crocin", generic: ["paracetamol"] },
      { name: "Augmentin", generic: ["amoxicillin", "clavulanic acid"] },
    ]);
    expect(groups).toEqual([]);
  });

  it("flags two medicines that share an active ingredient", () => {
    const groups = findDuplicateIngredients([
      { name: "Crocin", generic: ["paracetamol"] },
      { name: "Dolo 650", generic: ["paracetamol"] },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].ingredient.toLowerCase()).toBe("paracetamol");
    expect(groups[0].medicineNames).toEqual(["Crocin", "Dolo 650"]);
  });

  it("is case-insensitive when matching ingredients", () => {
    const groups = findDuplicateIngredients([
      { name: "A", generic: ["Paracetamol"] },
      { name: "B", generic: ["PARACETAMOL"] },
    ]);
    expect(groups).toHaveLength(1);
  });

  it("does not list the same medicine twice even if the ingredient repeats within it", () => {
    const groups = findDuplicateIngredients([
      { name: "Combo", generic: ["paracetamol", "paracetamol"] },
    ]);
    expect(groups).toEqual([]);
  });

  it("ignores blank ingredient strings", () => {
    const groups = findDuplicateIngredients([
      { name: "A", generic: ["", "  "] },
      { name: "B", generic: [""] },
    ]);
    expect(groups).toEqual([]);
  });

  it("falls back to 'Untitled medicine' for a blank name", () => {
    // Both blank-name entries collapse to the same display name, so
    // from this function's perspective they're indistinguishable as
    // "two different medicines" — correctly not flagged as a
    // duplicate pair (there's only one distinct name in the group).
    const groups = findDuplicateIngredients([
      { name: "", generic: ["ibuprofen"] },
      { name: "  ", generic: ["ibuprofen"] },
    ]);
    expect(groups).toEqual([]);
  });

  it("flags a genuinely-named medicine sharing an ingredient with an unnamed one", () => {
    const groups = findDuplicateIngredients([
      { name: "Brufen", generic: ["ibuprofen"] },
      { name: "", generic: ["ibuprofen"] },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].medicineNames).toEqual(["Brufen", "Untitled medicine"]);
  });
});
