import type { TravelMode } from "@/lib/trip-types";

const travelModeAliases: Record<string, TravelMode> = {
  car: "car",
  "car / cab": "car",
  "car/cab": "car",
  cab: "car",
  taxi: "car",
  drive: "car",
  bus: "bus",
  coach: "bus",
  train: "train",
  rail: "train",
  railway: "train",
  flight: "flight",
  fly: "flight",
  plane: "flight",
  air: "flight",
  bike: "bike",
  "bike / two-wheeler": "bike",
  "two-wheeler": "bike",
  scooter: "bike",
  motorbike: "bike",
  motorcycle: "bike",
  walking: "walking",
  walk: "walking",
  foot: "walking",
};

/** Parse raw Gemini JSON text, stripping optional Markdown code fences. */
export function parseModelJson(rawText: string | undefined): unknown {
  const trimmed = (rawText ?? "").trim();
  const unwrapped = trimmed.startsWith("```")
    ? trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")
    : trimmed;
  return JSON.parse(unwrapped);
}

/** Normalize Gemini travel mode strings into supported TripSplit TravelMode values. */
export function normalizeTravelMode(value: unknown): TravelMode | null {
  if (typeof value !== "string") return null;
  const key = value.trim().toLocaleLowerCase("en");
  return travelModeAliases[key] ?? null;
}
