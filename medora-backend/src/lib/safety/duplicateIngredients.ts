export interface DuplicateGroup {
  ingredient: string;
  medicineNames: string[];
}

/**
 * Groups medicines that share the same active ingredient. Pure
 * function, no I/O — safe to import from both client components and
 * server routes, so this logic only exists once.
 */
export function findDuplicateIngredients(
  medicines: Array<{ name: string; generic: string[] }>
): DuplicateGroup[] {
  const byIngredient = new Map<string, { display: string; names: string[] }>();

  for (const med of medicines) {
    const displayName = med.name.trim() || "Untitled medicine";

    for (const ingredient of med.generic) {
      const trimmed = ingredient.trim();
      if (!trimmed) continue;

      const key = trimmed.toLowerCase();
      const entry = byIngredient.get(key) ?? { display: trimmed, names: [] };

      if (!entry.names.includes(displayName)) entry.names.push(displayName);
      byIngredient.set(key, entry);
    }
  }

  const groups: DuplicateGroup[] = [];
  for (const { display, names } of byIngredient.values()) {
    if (names.length > 1) {
      groups.push({ ingredient: display, medicineNames: names });
    }
  }

  return groups;
}
