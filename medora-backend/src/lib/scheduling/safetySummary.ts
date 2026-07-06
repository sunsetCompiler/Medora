import type { InteractionFinding } from "./types";

export function buildSafetySummary(
  medicineCount: number,
  interactions: InteractionFinding[],
  foundWarningsCount = 0
): string {
  if (medicineCount === 0) return "";

  const resolvedCount = interactions.filter(
    (i) => i.classification === "timing-resolvable"
  ).length;
  const monitoringCount = interactions.filter(
    (i) => i.classification === "monitoring-required"
  ).length;
  const unresolvedCount = interactions.filter(
    (i) => i.classification === "unresolved"
  ).length;

  const parts: string[] = [
    `We detected ${medicineCount} medicine${medicineCount === 1 ? "" : "s"}.`,
  ];

  if (interactions.length === 0) {
    parts.push("No timing conflicts or shared ingredients were found.");
  } else {
    if (resolvedCount > 0) {
      parts.push(
        `${resolvedCount} timing conflict${
          resolvedCount === 1 ? " was" : "s were"
        } automatically resolved by adjusting when a dose is taken.`
      );
    }
    if (monitoringCount > 0) {
      parts.push(
        `${monitoringCount} item${
          monitoringCount === 1 ? " needs" : "s need"
        } your attention — scheduling alone can't resolve ${
          monitoringCount === 1 ? "it" : "them"
        }.`
      );
    }
    if (unresolvedCount > 0) {
      parts.push(
        `${unresolvedCount} finding${
          unresolvedCount === 1 ? " was" : "s were"
        } flagged from official label text and should be reviewed manually.`
      );
    }
  }

  if (foundWarningsCount > 0) {
    parts.push(
      `${foundWarningsCount} ingredient${
        foundWarningsCount === 1 ? "" : "s"
      } have official FDA label information available below.`
    );
  }

  parts.push(
    "This is not a substitute for professional medical advice — please confirm your schedule with your doctor or pharmacist."
  );

  return parts.join(" ");
}
