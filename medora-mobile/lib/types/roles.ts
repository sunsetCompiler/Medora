/**
 * Canonical account-role and relationship vocabulary for Medora's
 * three-role architecture. Every place in the app that needs to know
 * "what kind of account is this" or "what kind of relationship is
 * this" imports from here — no ad-hoc role/relationship strings
 * elsewhere.
 */

export type UserRole = "patient" | "family_member" | "caregiver";

/** Distinguishes a family relationship (personal, unpaid) from a professional caregiving relationship — drives default permissions and which dashboard a linked user gets. */
export type RelationshipType = "family_member" | "caregiver";

/** Optional human-readable family relationship, used both for display and for the chatbot's deterministic "my father/mother/..." resolution (see lib/assistant/resolvePatientReference.ts). */
export const FAMILY_RELATIONSHIP_LABELS = [
  "Father",
  "Mother",
  "Son",
  "Daughter",
  "Brother",
  "Sister",
  "Husband",
  "Wife",
  "Spouse",
  "Grandfather",
  "Grandmother",
  "Other",
] as const;

export type FamilyRelationshipLabel = (typeof FAMILY_RELATIONSHIP_LABELS)[number];

export const ROLE_COPY: Record<UserRole, { title: string; subtitle: string }> = {
  patient: {
    title: "I am managing my own health",
    subtitle: "Track your medicines, schedule, and appointments.",
  },
  family_member: {
    title: "I am supporting a family member",
    subtitle: "Keep an eye on a parent, spouse, or relative's care.",
  },
  caregiver: {
    title: "I am a professional caregiver",
    subtitle: "Manage medication and care for the people you support.",
  },
};

/** Legacy accounts created before roles existed have no `role` field at all — Medora was previously patient-only, so treating "no role" as "patient" is the only safe, non-destructive fallback (never locks an existing user out, never silently reinterprets their data as something else). */
export function resolveUserRole(role: UserRole | null | undefined): UserRole {
  return role ?? "patient";
}

export function isPatientRole(role: UserRole | null | undefined): boolean {
  return resolveUserRole(role) === "patient";
}

export function relationshipTypeToRole(type: RelationshipType): UserRole {
  return type;
}
