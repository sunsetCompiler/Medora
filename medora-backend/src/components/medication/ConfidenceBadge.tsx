export type ConfidenceTier = "high" | "medium" | "low";

export function confidenceTier(confidence: number): ConfidenceTier {
  if (confidence >= 80) return "high";
  if (confidence >= 50) return "medium";
  return "low";
}

const TIER_STYLES: Record<ConfidenceTier, string> = {
  high: "bg-green-100 text-green-700",
  medium: "bg-amber-100 text-amber-700",
  low: "bg-red-100 text-red-700",
};

export default function ConfidenceBadge({
  confidence,
}: {
  confidence: number;
}) {
  const tier = confidenceTier(confidence);

  return (
    <span
      className={`rounded-full px-3 py-1 text-sm font-medium ${TIER_STYLES[tier]}`}
    >
      {confidence}% match
    </span>
  );
}
