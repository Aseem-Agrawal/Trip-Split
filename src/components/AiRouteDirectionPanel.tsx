"use client";

import { useState } from "react";
import { ArrowRight, ArrowRightLeft, Sparkles } from "lucide-react";
import { TravelModeIcon } from "@/components/RetroIllustrations";
import { playMechanicalClick, playSplitFlapCascade, playStationChime, playTelegraphPing } from "@/lib/retroSfx";
import {
  getDestinationFallback,
  getRoutePlanFallback,
  type DestinationSuggestion,
  type RouteDirectionPlan,
} from "@/lib/routeDirection";
import type { TravelMode } from "@/lib/trip-types";

const travelModeLabels: Record<TravelMode, string> = {
  car: "CAR",
  bus: "BUS",
  train: "TRAIN",
  flight: "FLIGHT",
  bike: "BIKE",
  walking: "WALK",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTravelMode(value: unknown): value is TravelMode {
  return value === "car" || value === "bus" || value === "train" ||
    value === "flight" || value === "bike" || value === "walking";
}

function isRouteDirectionPlan(value: unknown): value is RouteDirectionPlan {
  if (!isRecord(value) || !Array.isArray(value.stops) || value.stops.length < 2) return false;
  const stops: unknown[] = value.stops;
  const first = stops[0];
  const last = stops.at(-1);
  return isRecord(first) &&
    first.role === "origin" &&
    isRecord(last) &&
    last.role === "destination" &&
    stops.every((stop, index) =>
      isRecord(stop) &&
      (stop.role === "origin" || stop.role === "intermediate" || stop.role === "destination") &&
      typeof stop.name === "string" &&
      typeof stop.highlight === "string" &&
      typeof stop.localFood === "string" &&
      typeof stop.stayDuration === "string" &&
      typeof stop.lat === "number" &&
      Number.isFinite(stop.lat) &&
      stop.lat >= -90 &&
      stop.lat <= 90 &&
      typeof stop.lng === "number" &&
      Number.isFinite(stop.lng) &&
      stop.lng >= -180 &&
      stop.lng <= 180 &&
      (index === stops.length - 1
        ? stop.travelModeToNext === null
        : isTravelMode(stop.travelModeToNext)),
    );
}

function isDestinationSuggestion(value: unknown): value is DestinationSuggestion {
  return isRecord(value) &&
    typeof value.destination === "string" &&
    typeof value.direction === "string" &&
    isTravelMode(value.bestMode) &&
    typeof value.idealDays === "string" &&
    typeof value.distanceKm === "number" &&
    Number.isFinite(value.distanceKm) &&
    typeof value.highlight === "string" &&
    typeof value.localFood === "string";
}

export default function AiRouteDirectionPanel({
  initialOrigin = "",
  initialDestination = "",
  existingStops = [],
  totalDays = 4,
  disabled = false,
  onApply,
  onPlanChange,
}: {
  initialOrigin?: string;
  initialDestination?: string;
  existingStops?: string[];
  totalDays?: number;
  disabled?: boolean;
  onApply?: (plan: RouteDirectionPlan) => void | Promise<void>;
  onPlanChange?: (plan: RouteDirectionPlan | null) => void;
}) {
  const [origin, setOrigin] = useState(initialOrigin);
  const [destination, setDestination] = useState(initialDestination);
  const [suggestions, setSuggestions] = useState<DestinationSuggestion[]>([]);
  const [plan, setPlan] = useState<RouteDirectionPlan | null>(null);
  const [fallback, setFallback] = useState(false);
  const [loading, setLoading] = useState<"destinations" | "route" | null>(null);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");

  function clearPlan() {
    setPlan(null);
    onPlanChange?.(null);
  }

  async function requestDestinations(forOrigin = origin) {
    if (!forOrigin.trim() || loading) return;
    playMechanicalClick();
    setLoading("destinations");
    setError("");
    setSuggestions([]);
    clearPlan();
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch("/api/ai-route-direction", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ mode: "suggest_destinations", origin: forOrigin.trim(), destination: "" }),
      });
      const result: unknown = await response.json();
      const data = isRecord(result) && isRecord(result.data) ? result.data : result;
      if (!response.ok || !isRecord(result) || !isRecord(data) ||
        !Array.isArray(data.suggestions) ||
        data.suggestions.length !== 4 ||
        !data.suggestions.every(isDestinationSuggestion)) {
        throw new Error(isRecord(result) && typeof result.error === "string"
          ? result.error
          : "Four valid destination ideas could not be loaded.");
      }
      setFallback(result.fallback === true);
      setSuggestions(data.suggestions);
      playTelegraphPing();
    } catch {
      setFallback(true);
      setSuggestions(getDestinationFallback(forOrigin));
      playTelegraphPing();
    } finally {
      window.clearTimeout(timeoutId);
      setLoading(null);
    }
  }

  async function requestRoute(forOrigin = origin, forDestination = destination) {
    if (!forOrigin.trim() || !forDestination.trim() || loading) return;
    playMechanicalClick();
    setLoading("route");
    setError("");
    setSuggestions([]);
    clearPlan();
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch("/api/ai-route-direction", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          mode: "route_direction",
          origin: forOrigin.trim(),
          destination: forDestination.trim(),
          existingStops,
          totalDays,
        }),
      });
      const result: unknown = await response.json();
      const data = isRecord(result) && "data" in result ? result.data : result;
      if (!response.ok || !isRecord(result) || !isRouteDirectionPlan(data)) {
        throw new Error(isRecord(result) && typeof result.error === "string"
          ? result.error
          : "The route direction response was incomplete.");
      }
      setPlan(data);
      onPlanChange?.(data);
      setFallback(result.fallback === true);
      playTelegraphPing();
    } catch {
      const offlinePlan = getRoutePlanFallback(forOrigin, forDestination);
      setFallback(true);
      setPlan(offlinePlan);
      onPlanChange?.(offlinePlan);
      playTelegraphPing();
    } finally {
      window.clearTimeout(timeoutId);
      setLoading(null);
    }
  }

  async function applyRoute() {
    if (!plan || !onApply || applying) return;
    setApplying(true);
    setError("");
    try {
      await onApply(plan);
      playStationChime();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The suggested route could not be applied.");
    } finally {
      setApplying(false);
    }
  }

  function chooseDestination(suggestion: DestinationSuggestion) {
    playTelegraphPing();
    setDestination(suggestion.destination);
    setSuggestions([]);
    clearPlan();
    setError("");
  }

  function flipDirection() {
    playSplitFlapCascade(4);
    const nextOrigin = destination;
    const nextDestination = origin;
    setOrigin(nextOrigin);
    setDestination(nextDestination);
    void requestRoute(nextOrigin, nextDestination);
  }

  return (
    <section aria-label="AI route and direction" className="ai-route-direction">
      <div className="ai-route-direction-fields">
        <label>
          Origin
          <input
            autoComplete="address-level2"
            maxLength={100}
            name="origin"
            onChange={(event) => {
              setOrigin(event.target.value);
              setSuggestions([]);
              clearPlan();
            }}
            placeholder="e.g. Delhi"
            required
            value={origin}
          />
        </label>
        <label>
          Destination
          <span className="ai-route-destination-input">
            <input
              autoComplete="address-level2"
              maxLength={100}
              name="destination"
              onChange={(event) => {
                setDestination(event.target.value);
                clearPlan();
              }}
              placeholder="e.g. Udaipur"
              required
              value={destination}
            />
            <button
              className="ai-destination-suggest-button"
              disabled={!origin.trim() || Boolean(destination.trim()) || Boolean(loading)}
              onClick={() => void requestDestinations()}
              type="button"
            >
              {loading === "destinations" ? "PLOTTING…" : "✦ SUGGEST DESTINATIONS"}
            </button>
          </span>
        </label>
      </div>

      {suggestions.length > 0 && (
        <div aria-label="Suggested destinations" className="ai-destination-suggestions">
          <div className="ai-route-direction-subhead">
            <span>DESTINATIONS FROM {origin.toLocaleUpperCase("en")}</span>
            <span className={`ai-source-stamp ${fallback ? "offline" : "live"}`}>
              {fallback ? "OFFLINE ATLAS" : "LIVE AI"}
            </span>
          </div>
          <div className="ai-destination-chips">
            {suggestions.map((suggestion) => (
              <button
                className="ai-destination-chip"
                key={`${suggestion.destination}-${suggestion.direction}`}
                onClick={() => chooseDestination(suggestion)}
                type="button"
              >
                <strong>{suggestion.destination.toLocaleUpperCase("en")}</strong>
                <span>· {suggestion.direction} · {travelModeLabels[suggestion.bestMode]} · {suggestion.idealDays}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="ai-route-direction-actions">
        <button
          className="ai-route-scout-button"
          disabled={!origin.trim() || !destination.trim() || Boolean(loading)}
          onClick={() => void requestRoute()}
          type="button"
        >
          <Sparkles aria-hidden="true" size={14} />
          {loading === "route" ? "PLOTTING ROUTE…" : "AI ROUTE & DIRECTION"}
        </button>
        {origin.trim() && destination.trim() && (
          <button className="ai-route-flip-button" disabled={Boolean(loading)} onClick={flipDirection} type="button">
            <ArrowRightLeft aria-hidden="true" size={14} /> Flip Direction
          </button>
        )}
      </div>

      {error && (
        <p className="ai-route-direction-error" role="alert">
          <span className="ai-source-stamp offline">OFFLINE ATLAS</span> {error}
        </p>
      )}

      {plan && (
        <div className="ai-route-direction-preview">
          <div className="ai-route-direction-subhead">
            <span>COMPLETE ROUTE // {origin.toLocaleUpperCase("en")} → {destination.toLocaleUpperCase("en")}</span>
            <span className={`ai-source-stamp ${fallback ? "offline" : "live"}`}>
              {fallback ? "OFFLINE ATLAS" : "LIVE AI"}
            </span>
          </div>
          <div className="ai-route-direction-stops">
            {plan.stops.map((stop, index) => (
              <article className={`ai-direction-stop-card ai-direction-stop-${stop.role}`} key={`${stop.role}-${stop.name}-${index}`}>
                <span className="ai-direction-stop-badge">
                  {stop.role === "origin" ? "START // ORIGIN" : stop.role === "destination" ? "END // DESTINATION" : `STOP ${String(index).padStart(2, "0")}`}
                </span>
                <h3>{stop.name}</h3>
                <p>{stop.highlight}</p>
                <small>LOCAL FOOD · {stop.localFood}</small>
                <small>STAY · {stop.stayDuration}</small>
                {stop.travelModeToNext && (
                  <span className="ai-direction-mode">
                    <TravelModeIcon className="ai-mode-icon" mode={stop.travelModeToNext} />
                    OUTBOUND · {travelModeLabels[stop.travelModeToNext]}
                  </span>
                )}
              </article>
            ))}
          </div>
          {onApply && (
            <button className="button button-primary ai-route-apply-button" disabled={applying || disabled} onClick={() => void applyRoute()} type="button">
              {applying ? "APPLYING ROUTE…" : "Apply Suggested Route"} <ArrowRight aria-hidden="true" size={15} />
            </button>
          )}
        </div>
      )}
    </section>
  );
}
