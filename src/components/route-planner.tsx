"use client";

import { useMemo, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import { ArrowDown, ArrowUp, MapPin, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { formatDate, Modal } from "@/components/ui";
import AiRouteDirectionPanel from "@/components/AiRouteDirectionPanel";
import { TravelModeIcon } from "@/components/RetroIllustrations";
import { playMechanicalClick, playTelegraphPing, playTypewriterClack } from "@/lib/retroSfx";
import {
  routeStopNotes,
  stayDurationHours,
  type RouteDirectionPlan,
  type RouteDirectionTripFields,
} from "@/lib/routeDirection";
import {
  getRouteSuggestionsFallback,
  getStopGuideFallback,
  type ConciergeCache,
  type ConciergeCacheEntry,
  type StopGuideData,
  type StopGuideInput,
  type StopSuggestion,
} from "@/lib/travelGuide";
import { isPostgrestMissingColumn, stripUndefined, withoutStopCoordinates } from "@/lib/supabasePayload";
import type { TravelMode, TripMember, TripStop } from "@/lib/trip-types";
import type { SupabaseClient } from "@supabase/supabase-js";

const RouteMap = dynamic(() => import("@/components/RouteMap"), {
  ssr: false,
  loading: () => <div className="route-map-loading">Loading route map…</div>,
});

const travelModes: { value: TravelMode; label: string }[] = [
  { value: "car", label: "Car / Cab" },
  { value: "bus", label: "Bus" },
  { value: "train", label: "Train" },
  { value: "flight", label: "Flight" },
  { value: "bike", label: "Bike / Two-Wheeler" },
  { value: "walking", label: "Walking" },
];

type StopDraft = {
  name: string;
  arrival: string;
  departure: string;
  duration: string;
  notes: string;
};

const blankDraft: StopDraft = {
  name: "",
  arrival: "",
  departure: "",
  duration: "",
  notes: "",
};

function toLocalDateTimeInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
}

function pointOrders(stops: TripStop[]) {
  const first = stops[0]?.order_index;
  const last = stops.at(-1)?.order_index;
  return [
    first === undefined ? -1 : first - 1,
    ...stops.map((stop) => stop.order_index),
    last === undefined ? 1 : last + 1,
  ];
}

function tripDays(startDate: string, endDate: string) {
  const start = Date.parse(startDate);
  const end = Date.parse(endDate);
  return Number.isFinite(start) && Number.isFinite(end)
    ? Math.max(1, Math.floor((end - start) / 86_400_000) + 1)
    : 1;
}

function durationHours(value: string) {
  const normalized = value.trim().toLocaleLowerCase("en");
  if (normalized.includes("half day")) return 12;
  const match = /(\d+(?:\.\d+)?)\s*(days?|d|hours?|hrs?|h)\b/.exec(normalized);
  if (!match) return null;
  const amount = Number(match[1]);
  return match[2].startsWith("d") ? amount * 24 : amount;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTravelMode(value: unknown): value is TravelMode {
  return value === "car" || value === "bus" || value === "train" ||
    value === "flight" || value === "bike" || value === "walking";
}

function isStopGuideData(value: unknown): value is StopGuideData {
  return isRecord(value) &&
    typeof value.summary === "string" &&
    Array.isArray(value.placesToVisit) &&
    value.placesToVisit.every((place) =>
      isRecord(place) &&
      typeof place.name === "string" &&
      typeof place.why === "string" &&
      typeof place.bestTime === "string",
    ) &&
    Array.isArray(value.localFood) &&
    value.localFood.every((food) =>
      isRecord(food) &&
      typeof food.dish === "string" &&
      typeof food.whereOrTip === "string",
    ) &&
    isRecord(value.nextLegAdvice) &&
    isTravelMode(value.nextLegAdvice.recommendedMode) &&
    typeof value.nextLegAdvice.estimatedDuration === "string" &&
    typeof value.nextLegAdvice.routeTip === "string";
}

function isStopSuggestion(value: unknown): value is StopSuggestion {
  return isRecord(value) &&
    typeof value.name === "string" &&
    typeof value.insertAfter === "string" &&
    isTravelMode(value.recommendedMode) &&
    typeof value.stayDuration === "string" &&
    typeof value.reason === "string" &&
    typeof value.signatureFood === "string" &&
    typeof value.lat === "number" &&
    Number.isFinite(value.lat) &&
    value.lat >= -90 &&
    value.lat <= 90 &&
    typeof value.lng === "number" &&
    Number.isFinite(value.lng) &&
    value.lng >= -180 &&
    value.lng <= 180;
}

export default function RoutePlanner({
  client,
  tripId,
  tripName,
  origin,
  destination,
  originTravelMode,
  stops,
  members,
  isClosed,
  onRefresh,
  onError,
  onDemoStopsChange,
  onDemoOriginTravelModeChange,
  tripStartDate,
  tripEndDate,
  conciergeCache,
  onConciergeCacheUpdate,
  routeTripFields,
  onDemoTripRouteChange,
}: {
  client: SupabaseClient | null;
  tripId: string;
  tripName: string;
  origin: string;
  destination: string;
  originTravelMode: TravelMode | null;
  stops: TripStop[];
  members: TripMember[];
  isClosed: boolean;
  onRefresh: () => Promise<void>;
  onError: (message: string) => void;
  onDemoStopsChange?: (stops: TripStop[]) => void;
  onDemoOriginTravelModeChange?: (mode: TravelMode | null) => void;
  tripStartDate: string;
  tripEndDate: string;
  conciergeCache: ConciergeCache;
  onConciergeCacheUpdate: (update: (current: ConciergeCache) => ConciergeCache) => void;
  routeTripFields: RouteDirectionTripFields;
  onDemoTripRouteChange?: (fields: RouteDirectionTripFields) => void;
}) {
  const orderedStops = useMemo(
    () => [...stops].sort((left, right) => left.order_index - right.order_index),
    [stops],
  );
  const [draft, setDraft] = useState<StopDraft>(blankDraft);
  const [editingStop, setEditingStop] = useState<TripStop | null>(null);
  const [insertOrder, setInsertOrder] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [openGuideStopId, setOpenGuideStopId] = useState<string | null>(null);
  const [scoutOpen, setScoutOpen] = useState(false);
  const [addingSuggestion, setAddingSuggestion] = useState("");

  const scoutKey = useMemo(() => JSON.stringify([
    origin.trim().toLocaleLowerCase("en"),
    destination.trim().toLocaleLowerCase("en"),
    orderedStops.map((stop) => stop.name.trim().toLocaleLowerCase("en")),
    tripDays(tripStartDate, tripEndDate),
  ]), [destination, orderedStops, origin, tripEndDate, tripStartDate]);
  const scoutEntry = conciergeCache.scouts[scoutKey];
  const orderedRouteNames = [origin, ...orderedStops.map((stop) => stop.name)];
  const routeCoordinates = useMemo<Record<string, [number, number]>>(() => ({
    ...conciergeCache.mapCoordinates,
    ...(routeTripFields.origin_lat !== null && routeTripFields.origin_lng !== null
      ? { origin: [routeTripFields.origin_lat, routeTripFields.origin_lng] }
      : {}),
    ...(routeTripFields.destination_lat !== null && routeTripFields.destination_lng !== null
      ? { destination: [routeTripFields.destination_lat, routeTripFields.destination_lng] }
      : {}),
    ...Object.fromEntries(orderedStops.flatMap((stop) =>
      stop.lat !== null && stop.lat !== undefined && stop.lng !== null && stop.lng !== undefined
        ? [[stop.id, [stop.lat, stop.lng] as [number, number]]]
        : [],
    )),
  }), [
    conciergeCache.mapCoordinates,
    orderedStops,
    routeTripFields.destination_lat,
    routeTripFields.destination_lng,
    routeTripFields.origin_lat,
    routeTripFields.origin_lng,
  ]);

  function updateGuideCache(stopId: string, entry: ConciergeCacheEntry<StopGuideData>) {
    onConciergeCacheUpdate((current) => ({
      ...current,
      guides: { ...current.guides, [stopId]: entry },
    }));
  }

  function updateScoutCache(entry: ConciergeCacheEntry<{ suggestions: StopSuggestion[] }>) {
    onConciergeCacheUpdate((current) => ({
      ...current,
      scouts: { ...current.scouts, [scoutKey]: entry },
    }));
  }

  async function loadStopGuide(input: StopGuideInput, stopId: string) {
    updateGuideCache(stopId, { status: "loading" });
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch("/api/ai-concierge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ mode: "stop_guide", ...input }),
      });
      if (!response.ok) throw new Error(`Concierge request returned ${response.status}.`);
      const result: unknown = await response.json();
      if (!isRecord(result) || !isStopGuideData(result.data)) throw new Error("Concierge response was incomplete.");
      updateGuideCache(stopId, {
        status: "ready",
        fallback: result.fallback === true,
        data: result.data,
      });
      playTelegraphPing();
    } catch (error) {
      console.warn("Using the local field guide after the concierge request failed.", error);
      updateGuideCache(stopId, { status: "ready", fallback: true, data: getStopGuideFallback(input) });
      playTelegraphPing();
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  async function loadRouteSuggestions() {
    updateScoutCache({ status: "loading" });
    const input = {
      origin,
      destination,
      existingStops: orderedRouteNames,
      totalDays: tripDays(tripStartDate, tripEndDate),
    };
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch("/api/ai-concierge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ mode: "suggest_stops", ...input }),
      });
      if (!response.ok) throw new Error(`Route scout request returned ${response.status}.`);
      const result: unknown = await response.json();
      if (
        !isRecord(result) ||
        !isRecord(result.data) ||
        !Array.isArray(result.data.suggestions) ||
        !result.data.suggestions.every(isStopSuggestion)
      ) {
        throw new Error("Route scout response was incomplete.");
      }
      updateScoutCache({
        status: "ready",
        fallback: result.fallback === true,
        data: result.data as { suggestions: StopSuggestion[] },
      });
      playTelegraphPing();
    } catch (error) {
      console.warn("Using offline route suggestions after the route scout request failed.", error);
      updateScoutCache({
        status: "ready",
        fallback: true,
        data: { suggestions: getRouteSuggestionsFallback(input) },
      });
      playTelegraphPing();
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  function toggleFieldGuide(input: StopGuideInput, stopId: string) {
    playMechanicalClick();
    if (openGuideStopId === stopId) {
      setOpenGuideStopId(null);
      return;
    }
    setOpenGuideStopId(stopId);
    const cachedGuide = conciergeCache.guides[stopId];
    if (!cachedGuide || (cachedGuide.status === "ready" && cachedGuide.fallback)) {
      void loadStopGuide(input, stopId);
    }
  }

  function toggleRouteScout() {
    playMechanicalClick();
    const opening = !scoutOpen;
    setScoutOpen(opening);
    if (opening && (!scoutEntry || (scoutEntry.status === "ready" && scoutEntry.fallback))) {
      void loadRouteSuggestions();
    }
  }

  function openAddStop(orderIndex: number) {
    if (isClosed) return;
    setEditingStop(null);
    setInsertOrder(orderIndex);
    setDraft(blankDraft);
  }

  function openEditStop(stop: TripStop) {
    if (isClosed) return;
    setEditingStop(stop);
    setInsertOrder(null);
    setDraft({
      name: stop.name,
      arrival: toLocalDateTimeInput(stop.arrival_time),
      departure: toLocalDateTimeInput(stop.departure_time),
      duration: stop.duration_hours?.toString() ?? "",
      notes: stop.notes ?? "",
    });
  }

  function closeEditor() {
    setEditingStop(null);
    setInsertOrder(null);
    setDraft(blankDraft);
  }

  async function normalizeOrder() {
    if (!client && onDemoStopsChange) {
      const normalized = orderedStops.map((stop, index) => ({ ...stop, order_index: (index + 1) * 10 }));
      onDemoStopsChange(normalized);
      return normalized;
    }
    if (!client) {
      onError("Route storage is unavailable.");
      return null;
    }
    for (const [index, stop] of orderedStops.entries()) {
      const { error } = await client
        .from("stops")
        .update(stripUndefined({ order_index: (index + 1) * 10 }))
        .eq("id", stop.id)
        .eq("trip_id", tripId);
      if (error) {
        onError(error.message);
        return null;
      }
    }
    return orderedStops.map((stop, index) => ({ ...stop, order_index: (index + 1) * 10 }));
  }

  async function midpointForLeg(legIndex: number) {
    let currentStops = orderedStops;
    let orders = pointOrders(currentStops);
    let before = orders[legIndex];
    let after = orders[legIndex + 1];
    let midpoint = before + (after - before) / 2;

    if (!Number.isFinite(midpoint) || midpoint <= before || midpoint >= after) {
      const normalized = await normalizeOrder();
      if (!normalized) return null;
      currentStops = normalized;
      orders = pointOrders(currentStops);
      before = orders[legIndex];
      after = orders[legIndex + 1];
      midpoint = before + (after - before) / 2;
    }

    if (!Number.isFinite(midpoint) || midpoint <= before || midpoint >= after) {
      onError("Could not find a position between these stops. Move a stop and try again.");
      return null;
    }
    return midpoint;
  }

  async function insertBetween(legIndex: number) {
    if (isClosed) return;
    const midpoint = await midpointForLeg(legIndex);
    if (midpoint === null) return;
    openAddStop(midpoint);
  }

  async function addSuggestedStop(suggestion: StopSuggestion) {
    if (isClosed || addingSuggestion) return;
    setAddingSuggestion(suggestion.name);
    onError("");
    try {
      const afterIndex = orderedRouteNames.findIndex(
        (name) => name.trim().toLocaleLowerCase("en") === suggestion.insertAfter.trim().toLocaleLowerCase("en"),
      );
      const legIndex = afterIndex < 0 ? orderedRouteNames.length - 1 : afterIndex;
      const orderIndex = await midpointForLeg(legIndex);
      if (orderIndex === null) return;

      const notes = `${suggestion.reason} Signature food: ${suggestion.signatureFood}`;
      const payload = {
        trip_id: tripId,
        name: suggestion.name,
        order_index: orderIndex,
        arrival_time: null,
        departure_time: null,
        duration_hours: durationHours(suggestion.stayDuration),
        notes,
        lat: suggestion.lat,
        lng: suggestion.lng,
        travel_mode_to_next: null,
      };
      let stopId: string;
      if (client) {
        let result = await client
          .from("stops")
          .insert(stripUndefined(payload))
          .select("id")
          .single();
        if (result.error && isPostgrestMissingColumn(result.error)) {
          result = await client
            .from("stops")
            .insert(stripUndefined(withoutStopCoordinates(payload)))
            .select("id")
            .single();
        }
        if (result.error) {
          onError(result.error.message);
          return;
        }
        stopId = result.data.id;
      } else if (onDemoStopsChange) {
        stopId = `demo-stop-${globalThis.crypto?.randomUUID?.() ?? Date.now()}`;
        const newStop: TripStop = { ...payload, id: stopId };
        onDemoStopsChange([...stops, newStop]);
      } else {
        onError("Route storage is unavailable.");
        return;
      }

      onConciergeCacheUpdate((current) => ({
        ...current,
        mapCoordinates: {
          ...current.mapCoordinates,
          [stopId]: [suggestion.lat, suggestion.lng],
        },
      }));
      playTypewriterClack();
      await onRefresh();
    } finally {
      setAddingSuggestion("");
    }
  }

  async function applyRoutePlan(plan: RouteDirectionPlan) {
    if (isClosed) throw new Error("Reopen the trip before applying an AI route.");
    const first = plan.stops[0];
    const last = plan.stops.at(-1);
    if (!first || !last || first.role !== "origin" || last.role !== "destination") {
      throw new Error("The AI route is missing its start or destination.");
    }

    const fields: RouteDirectionTripFields = {
      origin: first.name,
      destination: last.name,
      origin_travel_mode: first.travelModeToNext,
      origin_lat: first.lat,
      origin_lng: first.lng,
      origin_notes: routeStopNotes(first),
      origin_duration_hours: stayDurationHours(first.stayDuration),
      destination_lat: last.lat,
      destination_lng: last.lng,
      destination_notes: routeStopNotes(last),
      destination_duration_hours: stayDurationHours(last.stayDuration),
    };
    const plannedStops = plan.stops.slice(1, -1);
    const usedStopIds = new Set<string>();
    const nextStops: TripStop[] = [];

    try {
      if (client) {
        const { error: tripError } = await client
          .rpc("set_trip_route_endpoints", {
            p_trip_id: tripId,
            p_origin: fields.origin,
            p_destination: fields.destination,
            p_origin_travel_mode: fields.origin_travel_mode,
            p_origin_lat: fields.origin_lat,
            p_origin_lng: fields.origin_lng,
            p_origin_notes: fields.origin_notes,
            p_origin_duration_hours: fields.origin_duration_hours,
            p_destination_lat: fields.destination_lat,
            p_destination_lng: fields.destination_lng,
            p_destination_notes: fields.destination_notes,
            p_destination_duration_hours: fields.destination_duration_hours,
          });
        if (tripError) throw new Error(tripError.message);
      } else if (!onDemoStopsChange || !onDemoTripRouteChange) {
        throw new Error("Route storage is unavailable.");
      }

      for (const [index, planned] of plannedStops.entries()) {
        const matchingStop = orderedStops.find((stop) =>
          !usedStopIds.has(stop.id) &&
          stop.name.trim().toLocaleLowerCase("en") === planned.name.trim().toLocaleLowerCase("en"),
        );
        const stopFields = {
          name: planned.name,
          order_index: (index + 1) * 10,
          duration_hours: stayDurationHours(planned.stayDuration),
          notes: routeStopNotes(planned),
          lat: planned.lat,
          lng: planned.lng,
          travel_mode_to_next: planned.travelModeToNext,
        };

        if (matchingStop) {
          usedStopIds.add(matchingStop.id);
          if (client) {
            let { error: stopError } = await client
              .from("stops")
              .update(stripUndefined(stopFields))
              .eq("trip_id", tripId)
              .eq("id", matchingStop.id);
            if (stopError && isPostgrestMissingColumn(stopError)) {
              ({ error: stopError } = await client
                .from("stops")
                .update(stripUndefined(withoutStopCoordinates(stopFields)))
                .eq("trip_id", tripId)
                .eq("id", matchingStop.id));
            }
            if (stopError) throw new Error(stopError.message);
          }
          nextStops.push({ ...matchingStop, ...stopFields });
        } else if (client) {
          let result = await client
            .from("stops")
            .insert(stripUndefined({ ...stopFields, trip_id: tripId, arrival_time: null, departure_time: null }))
            .select("*")
            .single();
          if (result.error && isPostgrestMissingColumn(result.error)) {
            result = await client
              .from("stops")
              .insert(stripUndefined(withoutStopCoordinates({ ...stopFields, trip_id: tripId, arrival_time: null, departure_time: null })))
              .select("*")
              .single();
          }
          if (result.error) throw new Error(result.error.message);
          usedStopIds.add(result.data.id);
          nextStops.push(result.data as TripStop);
        } else {
          const id = `demo-stop-${globalThis.crypto?.randomUUID?.() ?? Date.now()}`;
          usedStopIds.add(id);
          nextStops.push({ ...stopFields, id, trip_id: tripId, arrival_time: null, departure_time: null } as TripStop);
        }
      }

      const preservedStops = orderedStops.filter((stop) => !usedStopIds.has(stop.id));
      for (const [index, stop] of preservedStops.entries()) {
        const orderIndex = (nextStops.length + index + 1) * 10;
        if (client && stop.order_index !== orderIndex) {
          const { error: stopError } = await client
            .from("stops")
            .update(stripUndefined({ order_index: orderIndex }))
            .eq("trip_id", tripId)
            .eq("id", stop.id);
          if (stopError) throw new Error(stopError.message);
        }
        nextStops.push({ ...stop, order_index: orderIndex });
      }

      onConciergeCacheUpdate((current) => {
        const guides = { ...current.guides };
        delete guides.origin;
        delete guides.destination;
        for (const stopId of usedStopIds) delete guides[stopId];
        return {
          ...current,
          guides,
          mapCoordinates: {
            ...current.mapCoordinates,
            origin: [first.lat, first.lng],
            destination: [last.lat, last.lng],
            ...Object.fromEntries(nextStops.flatMap((stop) =>
              stop.lat !== null && stop.lat !== undefined && stop.lng !== null && stop.lng !== undefined
                ? [[stop.id, [stop.lat, stop.lng] as [number, number]]]
                : [],
            )),
          },
        };
      });
      onDemoTripRouteChange?.(fields);
      onDemoOriginTravelModeChange?.(fields.origin_travel_mode);
      if (!client) onDemoStopsChange?.(nextStops);
      playTypewriterClack();
      await onRefresh();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "The AI route could not be applied.";
      onError(message);
      throw new Error(message);
    }
  }

  async function saveStop(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isClosed) return;
    setSaving(true);
    onError("");
    const payload = {
      name: draft.name.trim(),
      arrival_time: draft.arrival ? new Date(draft.arrival).toISOString() : null,
      departure_time: draft.departure ? new Date(draft.departure).toISOString() : null,
      duration_hours: draft.duration ? Number(draft.duration) : null,
      notes: draft.notes.trim() || null,
    };

    let saveError: string | null = null;
    try {
      if (client) {
        const result = editingStop
          ? await client
            .from("stops")
            .update(stripUndefined(payload))
            .eq("id", editingStop.id)
            .eq("trip_id", tripId)
            .select("id")
            .single()
          : await client
            .from("stops")
            .insert(stripUndefined({ ...payload, trip_id: tripId, order_index: insertOrder ?? 0 }))
            .select("id")
            .single();
        saveError = result.error?.message ?? null;
      } else if (onDemoStopsChange) {
        const savedStop: TripStop = {
          id: editingStop?.id ?? `demo-stop-${globalThis.crypto?.randomUUID?.() ?? Date.now()}`,
          trip_id: tripId,
          ...payload,
          order_index: editingStop?.order_index ?? insertOrder ?? 0,
          travel_mode_to_next: editingStop?.travel_mode_to_next ?? null,
        };
        onDemoStopsChange(editingStop
          ? stops.map((stop) => stop.id === editingStop.id ? savedStop : stop)
          : [...stops, savedStop]);
      } else {
        saveError = "Route storage is unavailable.";
      }
    } catch (caught) {
      saveError = caught instanceof Error ? caught.message : "Could not save stop right now.";
    } finally {
      setSaving(false);
    }
    if (saveError) {
      onError(saveError);
      return;
    }
    playTypewriterClack();
    closeEditor();
    await onRefresh();
  }

  async function deleteStop(stop: TripStop) {
    if (isClosed) return;
    if (!window.confirm(`Delete ${stop.name} from this route?`)) return;
    onError("");
    if (client) {
      const { error } = await client.from("stops").delete().eq("id", stop.id).eq("trip_id", tripId);
      if (error) {
        onError(error.message);
        return;
      }
    } else if (onDemoStopsChange) {
      onDemoStopsChange(stops.filter((item) => item.id !== stop.id));
    } else {
      onError("Route storage is unavailable.");
      return;
    }
    await onRefresh();
  }

  async function moveStop(stopIndex: number, direction: -1 | 1) {
    if (isClosed) return;
    const otherIndex = stopIndex + direction;
    if (otherIndex < 0 || otherIndex >= orderedStops.length) return;
    const stop = orderedStops[stopIndex];
    const other = orderedStops[otherIndex];
    onError("");
    if (!client && onDemoStopsChange) {
      onDemoStopsChange(orderedStops.map((item, index) => {
        if (index === stopIndex) return { ...item, order_index: other.order_index };
        if (index === otherIndex) return { ...item, order_index: stop.order_index };
        return item;
      }));
      return;
    }
    if (!client) {
      onError("Route storage is unavailable.");
      return;
    }
    const results = await Promise.all([
      client.from("stops").update(stripUndefined({ order_index: other.order_index })).eq("id", stop.id).eq("trip_id", tripId),
      client.from("stops").update(stripUndefined({ order_index: stop.order_index })).eq("id", other.id).eq("trip_id", tripId),
    ]);
    const error = results.find((result) => result.error)?.error;
    if (error) {
      onError(error.message);
      await onRefresh();
      return;
    }
    await onRefresh();
  }

  async function changeTravelMode(legIndex: number, value: string) {
    if (isClosed) return;
    playMechanicalClick();
    onError("");
    const mode = (value || null) as TravelMode | null;
    if (!client && onDemoStopsChange) {
      if (legIndex === 0) {
        onDemoOriginTravelModeChange?.(mode);
      } else {
        const sourceStop = orderedStops[legIndex - 1];
        onDemoStopsChange(stops.map((stop) => stop.id === sourceStop.id
          ? { ...stop, travel_mode_to_next: mode }
          : stop));
      }
      return;
    }
    if (!client) {
      onError("Route storage is unavailable.");
      return;
    }
    if (legIndex === 0) {
      const { error } = await client.rpc("set_trip_origin_travel_mode", {
        p_trip_id: tripId,
        p_travel_mode: mode,
      });
      if (error) {
        onError(error.message);
        return;
      }
    } else {
      const sourceStop = orderedStops[legIndex - 1];
      const { error } = await client
        .from("stops")
        .update(stripUndefined({ travel_mode_to_next: mode }))
        .eq("id", sourceStop.id)
        .eq("trip_id", tripId);
      if (error) {
        onError(error.message);
        return;
      }
    }
    await onRefresh();
  }

  const itinerary = [
    { id: "origin", name: origin, kind: "endpoint" as const },
    ...orderedStops.map((stop) => ({ id: stop.id, name: stop.name, kind: "stop" as const, stop })),
    { id: "destination", name: destination, kind: "endpoint" as const },
  ];

  function renderFieldGuide(input: StopGuideInput, pointId: string, pointName: string, nextPointName: string | null) {
    const entry = conciergeCache.guides[pointId];
    const isOpen = openGuideStopId === pointId;
    return (
      <>
        <button
          aria-expanded={isOpen}
          className="ai-field-guide-toggle"
          onClick={() => toggleFieldGuide(input, pointId)}
          type="button"
        >
          ✦ {isOpen ? "CLOSE FIELD GUIDE" : "FIELD GUIDE"}
        </button>
        {isOpen && (
          <section aria-busy={entry?.status === "loading"} aria-label={`${pointName} AI field guide`} className="ai-field-guide">
            <div className="ai-field-guide-heading">
              <span className="ai-kicker">FIELD NOTES // {pointName.toLocaleUpperCase("en")}</span>
              {entry?.status === "ready" && (
                <span className={`ai-source-stamp ${entry.fallback ? "offline" : "live"}`}>
                  {entry.fallback ? "OFFLINE ATLAS" : "LIVE AI"}
                </span>
              )}
            </div>
            {entry?.status === "loading" && <p className="ai-loading-note">Opening the field notebook…</p>}
            {entry?.status === "ready" && entry.data && (
              <>
                <p className="ai-guide-summary">{entry.data.summary}</p>
                <div className="ai-guide-columns">
                  <div>
                    <h4>PLACES TO VISIT</h4>
                    <ol>
                      {entry.data.placesToVisit.slice(0, 3).map((place) => (
                        <li key={place.name}><strong>{place.name}</strong><span>{place.why}</span><small>{place.bestTime}</small></li>
                      ))}
                    </ol>
                  </div>
                  <div>
                    <h4>LOCAL FOOD PICKS</h4>
                    <ul>
                      {entry.data.localFood.slice(0, 3).map((food) => (
                        <li key={food.dish}><strong>{food.dish}</strong><span>{food.whereOrTip}</span></li>
                      ))}
                    </ul>
                  </div>
                </div>
                {nextPointName && (
                  <div className="ai-next-leg">
                    <span>NEXT LEG · {nextPointName.toLocaleUpperCase("en")}</span>
                    <div>
                      <TravelModeIcon className="ai-mode-icon" mode={entry.data.nextLegAdvice.recommendedMode} />
                      <strong>{travelModes.find((mode) => mode.value === entry.data?.nextLegAdvice.recommendedMode)?.label}</strong>
                      <b>{entry.data.nextLegAdvice.estimatedDuration}</b>
                    </div>
                    <small>{entry.data.nextLegAdvice.routeTip}</small>
                  </div>
                )}
              </>
            )}
          </section>
        )}
      </>
    );
  }

  return (
    <div className="route-planner">
      <div className="section-heading">
        <div><span className="eyebrow">THE JOURNEY</span><h2>Your route</h2></div>
        <div className="route-planner-actions">
          <button
            aria-expanded={scoutOpen}
            className="ai-route-scout-button"
            onClick={toggleRouteScout}
            type="button"
          >
            <Sparkles aria-hidden="true" size={14} /> {scoutOpen ? "CLOSE ROUTE SCOUT" : "AI ROUTE SCOUT"}
          </button>
          <button className="button button-secondary route-add-button" disabled={isClosed} onClick={() => void insertBetween(itinerary.length - 2)}>
            <Plus size={15} /> Add Stop
          </button>
        </div>
      </div>
      <AiRouteDirectionPanel
        key={`${origin}:${destination}`}
        disabled={isClosed}
        existingStops={orderedStops.map((stop) => stop.name)}
        initialDestination={destination}
        initialOrigin={origin}
        onApply={applyRoutePlan}
        totalDays={tripDays(tripStartDate, tripEndDate)}
      />
      {scoutOpen && (
        <section aria-busy={scoutEntry?.status === "loading"} aria-label="AI route scout suggestions" className="ai-scout-drawer">
          <div className="ai-scout-drawer-heading">
            <div>
              <span className="ai-kicker">✦ ROUTE SCOUT // {origin.toLocaleUpperCase("en")} → {destination.toLocaleUpperCase("en")}</span>
              <h3>Worthwhile detours</h3>
            </div>
            {scoutEntry?.status === "ready" && (
              <span className={`ai-source-stamp ${scoutEntry.fallback ? "offline" : "live"}`}>
                {scoutEntry.fallback ? "OFFLINE ATLAS" : "LIVE AI"}
              </span>
            )}
          </div>
          {scoutEntry?.status === "loading" && <p className="ai-loading-note">Plotting sensible stops along your route…</p>}
          {scoutEntry?.status === "ready" && scoutEntry.data?.suggestions.length ? (
            <div className="ai-suggestion-grid">
              {scoutEntry.data.suggestions.map((suggestion, index) => (
                <article className="ai-suggestion-card" key={`${suggestion.name}-${suggestion.lat}-${suggestion.lng}`}>
                  <div className="ai-suggestion-card-top">
                    <span>POSTCARD // {String(index + 1).padStart(2, "0")}</span>
                    <span>{suggestion.stayDuration}</span>
                  </div>
                  <h4>{suggestion.name}</h4>
                  <p>{suggestion.reason}</p>
                  <div className="ai-suggestion-details">
                    <span><TravelModeIcon className="ai-mode-icon" mode={suggestion.recommendedMode} />{travelModes.find((mode) => mode.value === suggestion.recommendedMode)?.label}</span>
                    <span>TRY · {suggestion.signatureFood}</span>
                    <small>INSERT AFTER · {suggestion.insertAfter}</small>
                  </div>
                  <button
                    className="ai-add-suggestion"
                    disabled={isClosed || Boolean(addingSuggestion)}
                    onClick={() => void addSuggestedStop(suggestion)}
                    type="button"
                  >
                    <Plus aria-hidden="true" size={14} />
                    {addingSuggestion === suggestion.name ? "ADDING…" : "ADD TO ROUTE"}
                  </button>
                </article>
              ))}
            </div>
          ) : scoutEntry?.status === "ready" ? (
            <p className="ai-loading-note">The offline atlas has no curated detours for this route yet. Stop guides and route editing are still available.</p>
          ) : null}
        </section>
      )}
      <RouteMap
        coordinateOverrides={routeCoordinates}
        destination={destination}
        members={members}
        origin={origin}
        originTravelMode={originTravelMode}
        stops={orderedStops}
        tripName={tripName}
      />
      <div className="route-itinerary">
        {itinerary.map((point, index) => {
          const travelMode = index === 0
            ? originTravelMode
            : orderedStops[index - 1]?.travel_mode_to_next ?? null;
          const nextPoint = itinerary[index + 1];
          const pointDurationHours = point.kind === "stop"
            ? point.stop.duration_hours
            : point.id === "origin"
              ? routeTripFields.origin_duration_hours
              : routeTripFields.destination_duration_hours;
          const guideInput: StopGuideInput = {
            stopName: point.name,
            nextStopName: nextPoint?.name ?? "",
            travelMode: point.id === "destination"
              ? null
              : point.kind === "stop"
                ? point.stop.travel_mode_to_next
                : originTravelMode,
            days: pointDurationHours === null ? null : pointDurationHours / 24,
          };
          return (
          <div className="route-point-group" key={point.id}>
            <article className={`route-point ${point.kind === "endpoint" ? "route-endpoint" : ""}`}>
              <span className={`route-point-marker ${point.id === "destination" ? "destination" : ""}`}>
                <MapPin size={15} />
              </span>
              <div className="route-point-body">
                <span className="route-point-label">{point.id === "origin" ? "STARTING POINT" : point.id === "destination" ? "DESTINATION" : `STOP ${String(index + 1).padStart(2, "0")}`}</span>
                <h3>{point.name}</h3>
                {point.kind === "endpoint" && (
                  <>
                    {(point.id === "origin" ? routeTripFields.origin_notes : routeTripFields.destination_notes) && (
                      <p>{point.id === "origin" ? routeTripFields.origin_notes : routeTripFields.destination_notes}</p>
                    )}
                    {pointDurationHours !== null && <div className="route-stop-meta"><span>{pointDurationHours}h stay</span></div>}
                    {renderFieldGuide(guideInput, point.id, point.name, nextPoint?.name ?? null)}
                  </>
                )}
                {point.kind === "stop" && (
                  <>
                    {point.stop.notes && <p>{point.stop.notes}</p>}
                    {members.some((member) => member.joined_stop_id === point.stop.id || member.left_stop_id === point.stop.id) && (
                      <div aria-label={`Member entry and exit at ${point.name}`} className="route-member-boundaries">
                        {members.filter((member) => member.joined_stop_id === point.stop.id).map((member) => (
                          <span className="route-boundary-stamp route-boundary-entry" key={`joined-${member.id}`}>
                            + {member.display_name.toUpperCase()} JOINED HERE
                          </span>
                        ))}
                        {members.filter((member) => member.left_stop_id === point.stop.id).map((member) => (
                          <span className="route-boundary-stamp route-boundary-exit" key={`left-${member.id}`}>
                            − {member.display_name.toUpperCase()} LEFT HERE
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="route-stop-meta">
                      {point.stop.arrival_time && <span>Arrive {formatDate(point.stop.arrival_time, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>}
                      {point.stop.departure_time && <span>Leave {formatDate(point.stop.departure_time, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>}
                      {point.stop.duration_hours !== null && <span>{point.stop.duration_hours}h stay</span>}
                    </div>
                    {renderFieldGuide(guideInput, point.stop.id, point.name, nextPoint?.name ?? null)}
                    <div className="route-stop-actions">
                      <button aria-label={`Move ${point.name} up`} className="icon-button" disabled={isClosed || index === 1} onClick={() => void moveStop(index - 1, -1)}><ArrowUp size={14} /></button>
                      <button aria-label={`Move ${point.name} down`} className="icon-button" disabled={isClosed || index === orderedStops.length} onClick={() => void moveStop(index - 1, 1)}><ArrowDown size={14} /></button>
                      <button className="route-text-action" disabled={isClosed} onClick={() => openEditStop(point.stop)}><Pencil size={13} /> Edit</button>
                      <button className="route-text-action destructive" disabled={isClosed} onClick={() => void deleteStop(point.stop)}><Trash2 size={13} /> Delete</button>
                    </div>
                  </>
                )}
              </div>
            </article>
            {index < itinerary.length - 1 && (
              <div className="route-leg">
                <span aria-hidden="true" className="route-leg-line" />
                <div className="route-leg-controls">
                  <label className="travel-mode-select">
                    <span className="travel-mode-caption">
                      {travelMode && <TravelModeIcon className="travel-mode-icon" mode={travelMode} />}
                      <span>Travel</span>
                    </span>
                    <select
                      aria-label={`Travel from ${point.name} to ${itinerary[index + 1].name}`}
                      disabled={isClosed}
                      onChange={(event) => void changeTravelMode(index, event.target.value)}
                      value={index === 0 ? originTravelMode ?? "" : orderedStops[index - 1]?.travel_mode_to_next ?? ""}
                    >
                      <option value="">Choose mode</option>
                      {travelModes.map((mode) => <option key={mode.value} value={mode.value}>{mode.label}</option>)}
                    </select>
                  </label>
                  <button className="insert-stop-button" disabled={isClosed} onClick={() => void insertBetween(index)}><Plus size={13} /> Insert Stop Here</button>
                </div>
              </div>
            )}
          </div>
          );
        })}
      </div>

      {!isClosed && (editingStop || insertOrder !== null) && (
        <Modal
          description={editingStop ? "Update the details everyone sees on this route." : "Add a place to the shared itinerary."}
          onClose={closeEditor}
          title={editingStop ? "Edit stop" : "Add a stop"}
        >
          <form className="stack-form modal-form" onSubmit={(event) => void saveStop(event)}>
            <label>Stop name<input autoFocus maxLength={100} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="e.g. Jodhpur" required value={draft.name} /></label>
            <div className="form-two-col">
              <label>Arrival date &amp; time<input onChange={(event) => setDraft({ ...draft, arrival: event.target.value })} type="datetime-local" value={draft.arrival} /></label>
              <label>Departure date &amp; time<input onChange={(event) => setDraft({ ...draft, departure: event.target.value })} type="datetime-local" value={draft.departure} /></label>
            </div>
            <label>Duration in hours<input min="0" onChange={(event) => setDraft({ ...draft, duration: event.target.value })} placeholder="e.g. 24" step="0.5" type="number" value={draft.duration} /></label>
            <label>Notes<textarea maxLength={1000} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} placeholder="Anything the group should know?" rows={3} value={draft.notes} /></label>
            <button className="button button-primary button-wide" disabled={saving} type="submit">{saving ? "Saving…" : editingStop ? "Save changes" : "Add stop"}</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
