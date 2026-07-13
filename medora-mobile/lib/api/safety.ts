import { apiClient, toApiError } from "./client";
import type { IngredientLabelResult } from "./types";

/**
 * Looks up official FDA label information for active ingredients.
 * Never invents interactions or severities — see medora-backend's
 * src/lib/safety/openFdaLookup.ts for the full explanation.
 */
export async function analyzeSafety(
  ingredients: string[]
): Promise<IngredientLabelResult[]> {
  if (!ingredients.length) return [];
  try {
    const { data } = await apiClient.post<{ results: IngredientLabelResult[] }>(
      "/api/safety/analyze",
      { ingredients }
    );
    return data.results;
  } catch (error) {
    throw toApiError(error);
  }
}
