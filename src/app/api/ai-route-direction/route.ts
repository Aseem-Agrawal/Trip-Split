import { GoogleGenAI } from "@google/genai";
import {
  coordinateByCity,
  genericDestinations,
  getDestinationFallback,
  getRoutePlanFallback,
  type DestinationSuggestion,
  type RouteDirectionPlan,
  type RouteDirectionStop,
} from "@/lib/routeDirection";
import type { TravelMode } from "@/lib/trip-types";

type RouteDirectionMode = "route_direction" | "suggest_destinations";
type ResponseData = RouteDirectionPlan | { suggestions: DestinationSuggestion[] };
type RouteResponse = { fallback: boolean; reason?: string; data: ResponseData } &
  (RouteDirectionPlan | { suggestions: DestinationSuggestion[] });

const travelModes = new Set<TravelMode>(["car", "bus", "train", "flight", "bike", "walking"]);

const responseCache = new Map<string, { expiresAt: number; response: RouteResponse }>();
const cacheDurationMs = 30 * 60 * 1000;
const cacheLimit = 200;
let aiCooldownUntil = 0;
const offlineAtlasReason = "API limit reached — using Offline Atlas";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalized(value: string) {
  return value.trim().toLocaleLowerCase("en");
}

function isTravelMode(value: unknown): value is TravelMode {
  return typeof value === "string" && travelModes.has(value as TravelMode);
}

function readDestinationSuggestions(value: unknown): DestinationSuggestion[] | null {
  if (!isRecord(value) || !Array.isArray(value.suggestions)) return null;
  const suggestions: DestinationSuggestion[] = [];
  for (const candidate of value.suggestions) {
    if (
      !isRecord(candidate) ||
      typeof candidate.destination !== "string" ||
      !candidate.destination.trim() ||
      typeof candidate.direction !== "string" ||
      !candidate.direction.trim() ||
      !isTravelMode(candidate.bestMode) ||
      typeof candidate.idealDays !== "string" ||
      !candidate.idealDays.trim() ||
      typeof candidate.distanceKm !== "number" ||
      !Number.isFinite(candidate.distanceKm) ||
      candidate.distanceKm <= 0 ||
      typeof candidate.highlight !== "string" ||
      !candidate.highlight.trim() ||
      typeof candidate.localFood !== "string" ||
      !candidate.localFood.trim()
    ) {
      return null;
    }
    suggestions.push({
      destination: candidate.destination.slice(0, 100),
      direction: candidate.direction.slice(0, 24),
      bestMode: candidate.bestMode,
      idealDays: candidate.idealDays.slice(0, 30),
      distanceKm: Math.round(candidate.distanceKm),
      highlight: candidate.highlight.slice(0, 240),
      localFood: candidate.localFood.slice(0, 100),
    });
  }
  return suggestions.length === 4 &&
    new Set(suggestions.map((suggestion) => normalized(suggestion.destination))).size === 4
    ? suggestions
    : null;
}

function readRoutePlan(value: unknown, origin: string, destination: string): RouteDirectionPlan | null {
  if (!isRecord(value) || !Array.isArray(value.stops) || value.stops.length < 2 || value.stops.length > 10) return null;
  const stops: RouteDirectionStop[] = [];
  for (const candidate of value.stops) {
    if (
      !isRecord(candidate) ||
      (candidate.role !== "origin" && candidate.role !== "intermediate" && candidate.role !== "destination") ||
      typeof candidate.name !== "string" ||
      !candidate.name.trim() ||
      typeof candidate.highlight !== "string" ||
      !candidate.highlight.trim() ||
      typeof candidate.localFood !== "string" ||
      !candidate.localFood.trim() ||
      typeof candidate.stayDuration !== "string" ||
      !candidate.stayDuration.trim() ||
      typeof candidate.lat !== "number" ||
      !Number.isFinite(candidate.lat) ||
      candidate.lat < -90 ||
      candidate.lat > 90 ||
      typeof candidate.lng !== "number" ||
      !Number.isFinite(candidate.lng) ||
      candidate.lng < -180 ||
      candidate.lng > 180 ||
      (candidate.travelModeToNext !== null && !isTravelMode(candidate.travelModeToNext))
    ) {
      return null;
    }
    stops.push({
      role: candidate.role,
      name: candidate.name,
      highlight: candidate.highlight,
      localFood: candidate.localFood,
      stayDuration: candidate.stayDuration,
      lat: candidate.lat,
      lng: candidate.lng,
      travelModeToNext: candidate.travelModeToNext,
    });
  }
  if (normalized(stops[0].name) !== normalized(origin) || normalized(stops.at(-1)!.name) !== normalized(destination)) return null;
  if (!isTravelMode(stops[0].travelModeToNext)) return null;
  if (stops.slice(1, -1).some((stop) => !isTravelMode(stop.travelModeToNext))) return null;

  return {
    stops: stops.map((item, index): RouteDirectionStop => {
      const name = item.name.slice(0, 100);
      const knownCoordinates = coordinateByCity[normalized(name)];
      const isFirst = index === 0;
      const isLast = index === stops.length - 1;
      return {
        role: isFirst ? "origin" : isLast ? "destination" : "intermediate",
        name,
        highlight: item.highlight.slice(0, 240),
        localFood: item.localFood.slice(0, 100),
        stayDuration: item.stayDuration.slice(0, 40),
        lat: knownCoordinates?.[0] ?? item.lat,
        lng: knownCoordinates?.[1] ?? item.lng,
        travelModeToNext: isLast ? null : item.travelModeToNext,
      };
    }),
  };
}

function getCached(key: string) {
  const entry = responseCache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) responseCache.delete(key);
    return null;
  }
  return entry.response;
}

function setCached(key: string, response: RouteResponse) {
  if (responseCache.size >= cacheLimit) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey !== undefined) responseCache.delete(oldestKey);
  }
  responseCache.set(key, { response, expiresAt: Date.now() + cacheDurationMs });
}

function makeRouteResponse(fallback: boolean, data: ResponseData): RouteResponse {
  return "suggestions" in data
    ? { fallback, data, suggestions: data.suggestions }
    : { fallback, data, stops: data.stops };
}

function modelPrompt(
  mode: RouteDirectionMode,
  origin: string,
  destination?: string,
  totalDays?: number,
  existingStops: string[] = [],
) {
  if (mode === "suggest_destinations") {
    return `Suggest exactly four realistic, reachable trip destinations from ${JSON.stringify(origin)}. Return only {"suggestions":[{"destination":"city","direction":"SW","bestMode":"train","idealDays":"3D","distanceKm":280,"highlight":"one concise highlight","localFood":"one local dish"}]}. Use accurate approximate city-to-city distances in kilometres and a concise compass direction.`;
  }
  return `Plan a realistic route from ${JSON.stringify(origin)} to ${JSON.stringify(destination)} for about ${totalDays ?? 4} days. Existing itinerary stops: ${JSON.stringify(existingStops)}. Reuse existing stops when they fit and do not duplicate them. Return only {"stops":[{"role":"origin|intermediate|destination","name":"city","highlight":"one concise memorable highlight","localFood":"one local dish","stayDuration":"e.g. 1 day","lat":0,"lng":0,"travelModeToNext":"car|bus|train|flight|bike|walking|null"}]}. The first item MUST be role origin with name exactly ${JSON.stringify(origin)} and a non-null outbound travelModeToNext. The last item MUST be role destination with name exactly ${JSON.stringify(destination)} and travelModeToNext null. Include zero to four useful intermediate stops. Use accurate city-center latitude/longitude coordinates.`;
}

function shouldOpenAiCircuit(error: unknown) {
  const status = isRecord(error) && typeof error.status === "number"
    ? error.status
    : isRecord(error) && isRecord(error.cause) && typeof error.cause.status === "number"
      ? error.cause.status
      : null;
  if (status === 401 || status === 403 || status === 429) return true;
  const message = error instanceof Error ? error.message.toLocaleLowerCase("en") : String(error).toLocaleLowerCase("en");
  return message.includes("429") ||
    message.includes("quota") ||
    message.includes("rate limit") ||
    message.includes("resource_exhausted") ||
    message.includes("exceeded the 8-second timeout");
}

async function generateData(
  mode: RouteDirectionMode,
  origin: string,
  destination?: string,
  totalDays?: number,
  existingStops: string[] = [],
): Promise<ResponseData> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("Gemini key is not configured.");
  const ai = new GoogleGenAI({ apiKey });
  const prompt = modelPrompt(mode, origin, destination, totalDays, existingStops);
  let lastError: unknown;
  for (const model of ["gemini-3.5-flash-lite", "gemini-3.8-flash"]) {
    try {
      const result = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          systemInstruction: "You are a practical travel planner. Use concise, geographically plausible suggestions and return only the requested JSON.",
          maxOutputTokens: 1800,
        },
      });
      const parsed: unknown = JSON.parse(result.text ?? "");
      const data = mode === "suggest_destinations"
        ? readDestinationSuggestions(parsed)
        : readRoutePlan(parsed, origin, destination!);
      if (!data) throw new Error(`Gemini returned an incomplete ${mode} response using ${model}.`);
      return mode === "suggest_destinations"
        ? { suggestions: data as DestinationSuggestion[] }
        : data as RouteDirectionPlan;
    } catch (error) {
      if (shouldOpenAiCircuit(error)) throw error;
      lastError = error;
    }
  }
  throw lastError ?? new Error("No Gemini model returned a usable response.");
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timeout = setTimeout(() => reject(new Error("AI request exceeded the 8-second timeout.")), timeoutMs);
      }),
    ]);
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}

function getOfflineData(
  mode: RouteDirectionMode,
  origin: string,
  destination?: string,
): ResponseData {
  return mode === "suggest_destinations"
    ? { suggestions: getDestinationFallback(origin) }
    : getRoutePlanFallback(origin, destination!);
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
  if (!isRecord(body) || (body.mode !== undefined && body.mode !== "route_direction" && body.mode !== "suggest_destinations")) {
    return Response.json({ error: "Choose a supported route direction action." }, { status: 400 });
  }
  const mode: RouteDirectionMode = body.mode === "suggest_destinations" ? "suggest_destinations" : "route_direction";
  if (typeof body.origin !== "string" || !body.origin.trim() || body.origin.length > 100) {
    return Response.json({ error: "Enter a valid trip origin." }, { status: 400 });
  }
  const origin = body.origin.trim();
  if (mode === "suggest_destinations" && (body.destination !== undefined && body.destination !== "")) {
    return Response.json({ error: "Destination suggestions are only available before a destination is chosen." }, { status: 400 });
  }
  if (mode === "route_direction" && (typeof body.destination !== "string" || !body.destination.trim() || body.destination.length > 100)) {
    return Response.json({ error: "Enter a destination to plan the route." }, { status: 400 });
  }
  const destination = mode === "route_direction" ? (body.destination as string).trim() : undefined;
  const totalDays = typeof body.totalDays === "number" && Number.isFinite(body.totalDays)
    ? Math.max(1, Math.min(60, Math.round(body.totalDays)))
    : 4;
  const existingStops = Array.isArray(body.existingStops) &&
    body.existingStops.length <= 30 &&
    body.existingStops.every((stop) => typeof stop === "string" && stop.length <= 100)
    ? body.existingStops.map((stop: string) => stop.trim()).filter(Boolean)
    : [];
  const key = JSON.stringify([
    mode,
    normalized(origin),
    destination ? normalized(destination) : "",
    totalDays,
    existingStops.map(normalized),
  ]);
  const cached = getCached(key);
  if (cached) return Response.json(cached);

  if (!process.env.GEMINI_API_KEY || Date.now() < aiCooldownUntil) {
    const data = getOfflineData(mode, origin, destination);
    const response = makeRouteResponse(true, data);
    response.reason = process.env.GEMINI_API_KEY ? offlineAtlasReason : "AI key unavailable — using Offline Atlas";
    setCached(key, response);
    return Response.json(response);
  }

  try {
    const data = await withTimeout(
      generateData(mode, origin, destination, totalDays, existingStops),
      8_000,
    );
    const response = makeRouteResponse(false, data);
    setCached(key, response);
    return Response.json(response);
  } catch (error) {
    aiCooldownUntil = Date.now() + (shouldOpenAiCircuit(error) ? 120_000 : 60_000);
    console.warn("AI route direction used its offline guide after a Gemini error.", error);
    try {
      const data = getOfflineData(mode, origin, destination);
      const response = makeRouteResponse(true, data);
      response.reason = offlineAtlasReason;
      setCached(key, response);
      return Response.json(response);
    } catch (fallbackError) {
      console.error("Could not build the offline route guide.", fallbackError);
      const data = mode === "suggest_destinations"
        ? { suggestions: genericDestinations }
        : getRoutePlanFallback("Delhi", "Jaipur");
      const response = makeRouteResponse(true, data);
      response.reason = offlineAtlasReason;
      return Response.json(response);
    }
  }
}
