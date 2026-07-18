import type { CaregiverAssignment } from "@/lib/firebase/firestore";

/**
 * Deterministic keyword -> family-relationship-label resolution, used
 * so the chatbot never has to have an LLM *guess* who "my father" or
 * "my mother" refers to (Part 20 of the three-role spec). Matched
 * against each linked patient's stored `relationshipLabel` (set when
 * the family member's relationship to the patient was recorded — see
 * FAMILY_RELATIONSHIP_LABELS in lib/types/roles.ts).
 */
const RELATION_KEYWORDS: Record<string, string[]> = {
  Father: ["father", "dad", "papa"],
  Mother: ["mother", "mom", "mum", "mummy"],
  Husband: ["husband"],
  Wife: ["wife"],
  Spouse: ["spouse", "partner"],
  Son: ["son"],
  Daughter: ["daughter"],
  Brother: ["brother"],
  Sister: ["sister"],
  Grandfather: ["grandfather", "grandpa"],
  Grandmother: ["grandmother", "grandma"],
};

function matchedLabelsInText(text: string): Set<string> {
  const lower = text.toLowerCase();
  const labels = new Set<string>();
  for (const [label, keywords] of Object.entries(RELATION_KEYWORDS)) {
    if (keywords.some((keyword) => new RegExp(`\\b${keyword}\\b`).test(lower))) {
      labels.add(label);
    }
  }
  return labels;
}

/**
 * Returns every linked patient whose relationshipLabel matches a
 * relational word found in the message — zero if the message doesn't
 * mention a relation Medora recognizes (in which case the caller
 * should NOT assume any particular patient), one if it's unambiguous,
 * more than one if the same relation word could refer to multiple
 * linked patients (e.g. two people labeled "Brother") — the caller
 * must ask for clarification rather than pick one.
 */
export function resolvePatientsFromText(
  text: string,
  assignments: CaregiverAssignment[]
): CaregiverAssignment[] {
  const labels = matchedLabelsInText(text);
  if (labels.size === 0) return [];
  return assignments.filter((a) => labels.has(a.relationshipLabel));
}
