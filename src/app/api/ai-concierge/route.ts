import { GoogleGenAI } from "@google/genai";
import { normalizeTravelMode, parseModelJson } from "@/lib/aiResponse";
import {
  getRouteSuggestionsFallback,
  getStopGuideFallback,
  type StopGuideData,
  type StopGuideInput,
  type StopSuggestion,
  type SuggestStopsInput,
} from "@/lib/travelGuide";
import type { TravelMode } from "@/lib/trip-types";

type ConciergeMode = "stop_guide" | "suggest_stops";
type ConciergeData = StopGuideData | { suggestions: StopSuggestion[] };
type ConciergeResponse = { fallback: boolean; reason?: string; data: ConciergeData };
type CacheEntry = { expiresAt: number; response: ConciergeResponse };

const responseCache = new Map<string, CacheEntry>();
const cacheDurationMs = 30 * 60 * 1000;
const cacheLimit = 200;
const travelModes = new Set<TravelMode>(["car", "bus", "train", "flight", "bike", "walking"]);
let aiCooldownUntil = 0;
const offlineAtlasReason = "API limit reached — using Offline Atlas";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTravelMode(value: unknown): value is TravelMode {
  return typeof value === "string" && travelModes.has(value as TravelMode);
}

function readStopGuideInput(value: unknown): StopGuideInput | null {
  if (!isRecord(value) || typeof value.stopName !== "string" || !value.stopName.trim() || value.stopName.length > 100) {
    return null;
  }
  const nextStopName = value.nextStopName === undefined ? "" : value.nextStopName;
  const travelMode = value.travelMode === undefined ? null : value.travelMode;
  const days = value.days === undefined ? null : value.days;
  if (
    typeof nextStopName !== "string" ||
    nextStopName.length > 100 ||
    (travelMode !== null && !isTravelMode(travelMode)) ||
    (days !== null && (typeof days !== "number" || !Number.isFinite(days) || days < 0 || days > 60))
  ) {
    return null;
  }
  return {
    stopName: value.stopName.trim(),
    nextStopName: nextStopName.trim(),
    travelMode,
    days,
  };
}

function readSuggestStopsInput(value: unknown): SuggestStopsInput | null {
  if (
    !isRecord(value) ||
    typeof value.origin !== "string" ||
    !value.origin.trim() ||
    value.origin.length > 100 ||
    typeof value.destination !== "string" ||
    !value.destination.trim() ||
    value.destination.length > 100 ||
    !Array.isArray(value.existingStops) ||
    value.existingStops.length > 30 ||
    !value.existingStops.every((stop) => typeof stop === "string" && stop.length <= 100) ||
    typeof value.totalDays !== "number" ||
    !Number.isFinite(value.totalDays) ||
    value.totalDays < 1 ||
    value.totalDays > 365
  ) {
    return null;
  }
  return {
    origin: value.origin.trim(),
    destination: value.destination.trim(),
    existingStops: value.existingStops.map((stop) => stop.trim()).filter(Boolean),
    totalDays: value.totalDays,
  };
}

function readGuideData(value: unknown): StopGuideData | null {
  if (!isRecord(value) || typeof value.summary !== "string" || !isRecord(value.nextLegAdvice)) return null;
  const recommendedMode = normalizeTravelMode(value.nextLegAdvice.recommendedMode);
  if (
    !Array.isArray(value.placesToVisit) ||
    !Array.isArray(value.localFood) ||
    !recommendedMode ||
    typeof value.nextLegAdvice.estimatedDuration !== "string" ||
    typeof value.nextLegAdvice.routeTip !== "string"
  ) {
    return null;
  }
  const placesToVisit = value.placesToVisit.slice(0, 3).filter((place): place is Record<string, unknown> =>
    isRecord(place) &&
    typeof place.name === "string" &&
    typeof place.why === "string" &&
    typeof place.bestTime === "string",
  );
  const localFood = value.localFood.slice(0, 3).filter((food): food is Record<string, unknown> =>
    isRecord(food) &&
    typeof food.dish === "string" &&
    typeof food.whereOrTip === "string",
  );
  if (placesToVisit.length !== 3 || localFood.length !== 3) return null;
  return {
    summary: value.summary.slice(0, 400),
    placesToVisit: placesToVisit.map((place) => ({
      name: String(place.name).slice(0, 100),
      why: String(place.why).slice(0, 220),
      bestTime: String(place.bestTime).slice(0, 40),
    })),
    localFood: localFood.map((food) => ({
      dish: String(food.dish).slice(0, 100),
      whereOrTip: String(food.whereOrTip).slice(0, 220),
    })),
    nextLegAdvice: {
      recommendedMode,
      estimatedDuration: value.nextLegAdvice.estimatedDuration.slice(0, 50),
      routeTip: value.nextLegAdvice.routeTip.slice(0, 240),
    },
  };
}

function readSuggestionData(value: unknown): { suggestions: StopSuggestion[] } | null {
  if (!isRecord(value) || !Array.isArray(value.suggestions)) return null;
  const suggestions = value.suggestions.slice(0, 3)
    .map((item) => {
      if (!isRecord(item)) return null;
      const recommendedMode = normalizeTravelMode(item.recommendedMode);
      if (
        typeof item.name !== "string" ||
        typeof item.insertAfter !== "string" ||
        !recommendedMode ||
        typeof item.stayDuration !== "string" ||
        typeof item.reason !== "string" ||
        typeof item.signatureFood !== "string" ||
        typeof item.lat !== "number" ||
        !Number.isFinite(item.lat) ||
        item.lat < -90 ||
        item.lat > 90 ||
        typeof item.lng !== "number" ||
        !Number.isFinite(item.lng) ||
        item.lng < -180 ||
        item.lng > 180
      ) {
        return null;
      }
      return {
        name: String(item.name).slice(0, 100),
        insertAfter: String(item.insertAfter).slice(0, 100),
        recommendedMode,
        stayDuration: String(item.stayDuration).slice(0, 50),
        reason: String(item.reason).slice(0, 240),
        signatureFood: String(item.signatureFood).slice(0, 100),
        lat: item.lat,
        lng: item.lng,
      };
    })
    .filter((item): item is StopSuggestion => item !== null);
  if (suggestions.length < 2) return null;
  return { suggestions };
}

function getCached(key: string) {
  const cached = responseCache.get(key);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    responseCache.delete(key);
    return null;
  }
  return cached.response;
}

function cacheResponse(key: string, response: ConciergeResponse) {
  if (responseCache.size >= cacheLimit) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey !== undefined) responseCache.delete(oldestKey);
  }
  responseCache.set(key, { response, expiresAt: Date.now() + cacheDurationMs });
}

function cacheKey(mode: ConciergeMode, input: StopGuideInput | SuggestStopsInput) {
  const signature = "stopName" in input
    ? {
      mode: "stop_guide",
      stopName: input.stopName.toLocaleLowerCase("en"),
      nextStopName: input.nextStopName.toLocaleLowerCase("en"),
      travelMode: input.travelMode,
      days: input.days,
    }
    : {
      mode: "suggest_stops",
      origin: input.origin.toLocaleLowerCase("en"),
      destination: input.destination.toLocaleLowerCase("en"),
      existingStops: input.existingStops.map((stop) => stop.toLocaleLowerCase("en")),
      totalDays: input.totalDays,
    };
  return JSON.stringify([mode, signature]);
}

function fallbackResponse(mode: ConciergeMode, input: StopGuideInput | SuggestStopsInput): ConciergeResponse {
  return "stopName" in input
    ? { fallback: true, data: getStopGuideFallback(input) }
    : { fallback: true, data: { suggestions: getRouteSuggestionsFallback(input) } };
}

function shouldOpenAiCircuit(error: unknown) {
  const details = isRecord(error) ? error : {};
  const status = details.status ?? details.statusCode;
  const message = error instanceof Error ? error.message : String(error);
  return status === 401 ||
    status === 403 ||
    status === 429 ||
    /RESOURCE_EXHAUSTED|QUOTA|RATE.?LIMIT/i.test(message);
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timeout = setTimeout(() => reject(new Error("AI request exceeded the 15-second timeout.")), timeoutMs);
      }),
    ]);
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}

function modelPrompt(mode: ConciergeMode, input: StopGuideInput | SuggestStopsInput) {
  if ("stopName" in input) {
    return `Create a concise stop field guide for this itinerary detail: ${JSON.stringify(input)}. Return exactly an object with summary (one sentence), placesToVisit (three objects with name, why, bestTime), localFood (three objects with dish, whereOrTip), and nextLegAdvice (recommendedMode from car|bus|train|flight|bike|walking, estimatedDuration, routeTip). Keep travel facts conservative and do not invent opening hours.`;
  }
  return `Suggest two or three realistic intermediate travel stop candidates between the origin and destination. Use existing route names to select insertAfter. Do not repeat an existing stop. Return exactly {"suggestions":[{"name":"...","insertAfter":"...","recommendedMode":"car|bus|train|flight|bike|walking","stayDuration":"...","reason":"...","signatureFood":"...","lat":0,"lng":0}]}. Itinerary: ${JSON.stringify(input)}.`;
}

async function generateData(
  ai: GoogleGenAI,
  mode: ConciergeMode,
  input: StopGuideInput | SuggestStopsInput,
): Promise<StopGuideData | { suggestions: StopSuggestion[] }> {
  const prompt = modelPrompt(mode, input);
  const systemInstruction = "You are a practical travel concierge. Return only valid JSON matching the requested shape. Keep suggestions concise and geographically plausible.";
  let lastError: unknown;
  for (const model of ["gemini-3.5-flash-lite"]) {
    try {
      const result = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          systemInstruction,
          maxOutputTokens: 1400,
        },
      });
      const parsed: unknown = parseModelJson(result.text);
      const data = mode === "stop_guide" ? readGuideData(parsed) : readSuggestionData(parsed);
      if (!data) throw new Error(`Gemini returned invalid ${mode} JSON using ${model}.`);
      return data;
    } catch (error) {
      if (shouldOpenAiCircuit(error)) throw error;
      lastError = error;
    }
  }
  throw lastError ?? new Error("No Gemini model returned a usable response.");
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > 16_384) {
    return Response.json({ error: "Request is too large." }, { status: 413 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Send a valid JSON request." }, { status: 400 });
  }
  if (!isRecord(body) || (body.mode !== "stop_guide" && body.mode !== "suggest_stops")) {
    return Response.json({ error: "Choose a supported concierge action." }, { status: 400 });
  }

  const mode = body.mode;
  const input = mode === "stop_guide" ? readStopGuideInput(body) : readSuggestStopsInput(body);
  if (!input) return Response.json({ error: "The itinerary details are incomplete or invalid." }, { status: 400 });

  const key = cacheKey(mode, input);
  const cached = getCached(key);
  if (cached) return Response.json(cached);

  const offline = fallbackResponse(mode, input);
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    offline.reason = "AI key unavailable — using Offline Atlas";
    return Response.json(offline);
  }
  if (Date.now() < aiCooldownUntil) {
    offline.reason = offlineAtlasReason;
    return Response.json(offline);
  }

  try {
    const data = await withTimeout(
      generateData(new GoogleGenAI({ apiKey }), mode, input),
      15_000,
    );
    const response: ConciergeResponse = { fallback: false, data };
    cacheResponse(key, response);
    return Response.json(response);
  } catch (error) {
    if (shouldOpenAiCircuit(error)) aiCooldownUntil = Date.now() + 60_000;
    console.warn("AI Expedition Concierge used its offline guide after a Gemini error.", error);
    offline.reason = offlineAtlasReason;
    return Response.json(offline);
  }
}
