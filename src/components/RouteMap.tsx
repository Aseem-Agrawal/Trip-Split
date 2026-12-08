"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { renderToStaticMarkup } from "react-dom/server";
import { Play, Square } from "lucide-react";
import "leaflet/dist/leaflet.css";
import {
  CartoonCompassRose,
  ScrollBanner,
  TravelModeIcon,
} from "@/components/RetroIllustrations";
import { playMechanicalClick, playSplitFlapCascade, playStationChime, playTrainWhistle } from "@/lib/retroSfx";
import { coordinateByCity } from "@/lib/routeDirection";
import { getOfflineCityDetails } from "@/lib/travelGuide";
import type { TravelMode, TripMember, TripStop } from "@/lib/trip-types";

type RoutePoint = {
  id: string;
  name: string;
  coordinates: [number, number] | null;
  modeToNext: TravelMode | null;
  arrival: string | null;
  departure: string | null;
  notes: string | null;
  joinedMembers: string[];
  leftMembers: string[];
};

type LocatedPoint = RoutePoint & { coordinates: [number, number] | null };
type MappedPoint = RoutePoint & { coordinates: [number, number] };
type TravelStyle = { label: string; color: string };
type JourneyStatus = {
  legNumber: number;
  legCount: number;
  from: string;
  to: string;
  mode: TravelMode | null;
  routePoints: RoutePoint[];
};
type JourneyLeg = {
  from: LocatedPoint;
  to: LocatedPoint;
  mode: TravelMode | null;
  path: [number, number][];
};

const travelStyles: Record<TravelMode, TravelStyle> = {
  car: { label: "Car / Cab", color: "#F56438" },
  bus: { label: "Bus", color: "#FCAB20" },
  train: { label: "Train", color: "#59AC99" },
  flight: { label: "Flight", color: "#E7363C" },
  bike: { label: "Bike / Two-Wheeler", color: "#3E446E" },
  walking: { label: "Walking", color: "#F4EFE6" },
};
const travelModeOrder: TravelMode[] = ["car", "bus", "train", "flight", "bike", "walking"];
const noLocatedPoints: LocatedPoint[] = [];
const journeyModeLabels: Record<TravelMode, string> = {
  car: "ROAD",
  bus: "BUS",
  train: "RAIL",
  flight: "AIR",
  bike: "BIKE",
  walking: "WALK",
};

const geocodeCache = new Map<string, [number, number] | null>();
const noCoordinateOverrides: Record<string, [number, number]> = {};
let nominatimCooldownUntil = 0;

function lookupBuiltinCoordinates(cityName: string): [number, number] | null {
  const key = normalizedName(cityName);
  const direct = parseCoordinates(coordinateByCity[key]);
  if (direct) return direct;
  const offline = getOfflineCityDetails(cityName);
  // getOfflineCityDetails returns Jaipur [26.9124, 75.7873] as a generic fallback for unknown cities;
  // only trust it when the city name itself actually refers to Jaipur.
  if (key !== "jaipur" && offline.coordinates[0] === 26.9124 && offline.coordinates[1] === 75.7873) {
    return null;
  }
  return parseCoordinates(offline.coordinates);
}

function vehicleIcon(mode: TravelMode | null) {
  const iconMode = mode ?? "walking";
  return L.divIcon({
    className: "route-map-vehicle-icon-wrap",
    html: `<span class="route-map-vehicle-icon">${renderToStaticMarkup(
      <TravelModeIcon className={`moving-mode-${iconMode}`} mode={iconMode} />,
    )}</span>`,
    iconSize: [56, 42],
    iconAnchor: [28, 21],
  });
}

function normalizedName(name: string) {
  return name.trim().toLocaleLowerCase("en");
}

function isValidCoordinates(coords: unknown): coords is [number, number] {
  return Array.isArray(coords) &&
    coords.length === 2 &&
    typeof coords[0] === "number" &&
    typeof coords[1] === "number" &&
    Number.isFinite(coords[0]) &&
    Number.isFinite(coords[1]) &&
    Math.abs(coords[0]) <= 90 &&
    Math.abs(coords[1]) <= 180;
}

function parseCoordinates(coords: unknown): [number, number] | null {
  if (!Array.isArray(coords) || coords.length !== 2) return null;
  if (coords.some((value) =>
    (typeof value !== "number" && typeof value !== "string") ||
    (typeof value === "string" && value.trim() === ""),
  )) return null;
  const parsed: [number, number] = [Number(coords[0]), Number(coords[1])];
  return isValidCoordinates(parsed) ? parsed : null;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

function popupContent(point: LocatedPoint) {
  const content = document.createElement("div");
  content.className = "route-map-popup";
  const title = document.createElement("strong");
  title.textContent = point.name;
  content.append(title);
  for (const [label, value] of [
    ["Arrive", point.arrival],
    ["Depart", point.departure],
    ["Notes", point.notes],
    ["Next leg", point.modeToNext ? travelStyles[point.modeToNext].label : null],
  ] as const) {
    if (!value) continue;
    const detail = document.createElement("p");
    const detailLabel = document.createElement("span");
    detailLabel.textContent = `${label}: `;
    detail.append(detailLabel, document.createTextNode(value));
    content.append(detail);
  }
  for (const name of point.joinedMembers) {
    const detail = document.createElement("p");
    detail.className = "route-map-member-callout route-map-member-joined";
    detail.textContent = `+ ${name} JOINED HERE`;
    content.append(detail);
  }
  for (const name of point.leftMembers) {
    const detail = document.createElement("p");
    detail.className = "route-map-member-callout route-map-member-left";
    detail.textContent = `− ${name} LEFT HERE`;
    content.append(detail);
  }
  return content;
}

function formatMapDate(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

function formatCoordinates(coordinates: [number, number]) {
  const [latitude, longitude] = coordinates;
  const latDirection = latitude < 0 ? "S" : "N";
  const lngDirection = longitude < 0 ? "W" : "E";
  return `${Math.abs(latitude).toFixed(4)}°${latDirection} ${Math.abs(longitude).toFixed(4)}°${lngDirection}`;
}

function flightArc(start: [number, number], end: [number, number]) {
  const deltaLatitude = end[0] - start[0];
  const deltaLongitude = end[1] - start[1];
  const controlLatitude = (start[0] + end[0]) / 2 + deltaLongitude * 0.12;
  const controlLongitude = (start[1] + end[1]) / 2 - deltaLatitude * 0.12;

  return Array.from({ length: 17 }, (_, index): [number, number] => {
    const progress = index / 16;
    const inverse = 1 - progress;
    return [
      inverse * inverse * start[0] + 2 * inverse * progress * controlLatitude + progress * progress * end[0],
      inverse * inverse * start[1] + 2 * inverse * progress * controlLongitude + progress * progress * end[1],
    ];
  });
}

function interpolatePath(path: [number, number][], progress: number): [number, number] {
  const segmentCount = path.length - 1;
  const position = progress * segmentCount;
  const segmentIndex = Math.min(Math.floor(position), segmentCount - 1);
  const segmentProgress = position - segmentIndex;
  const start = path[segmentIndex];
  const end = path[segmentIndex + 1];
  return [
    start[0] + (end[0] - start[0]) * segmentProgress,
    start[1] + (end[1] - start[1]) * segmentProgress,
  ];
}

function statusForLeg(leg: JourneyLeg, index: number, count: number, routePoints: RoutePoint[]): JourneyStatus {
  return {
    legNumber: index + 1,
    legCount: count,
    from: leg.from.name,
    to: leg.to.name,
    mode: leg.mode,
    routePoints,
  };
}

export default function RouteMap({
  tripName,
  origin,
  destination,
  originTravelMode,
  stops,
  members,
  coordinateOverrides = noCoordinateOverrides,
}: {
  tripName?: string;
  origin: string;
  destination: string;
  originTravelMode: TravelMode | null;
  stops: TripStop[];
  members: TripMember[];
  coordinateOverrides?: Record<string, [number, number]>;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const markerRefs = useRef(new Map<string, L.Marker>());
  const animationFrameRef = useRef<number | null>(null);
  const playbackMarkerRef = useRef<L.Marker | null>(null);
  const highlightTimersRef = useRef(new Map<string, number>());
  const [mapReady, setMapReady] = useState(false);
  const [locatedPoints, setLocatedPoints] = useState<LocatedPoint[]>([]);
  const [locatedRouteKey, setLocatedRouteKey] = useState("");
  const [centerCoordinates, setCenterCoordinates] = useState<[number, number] | null>(null);
  const [lookupMessage, setLookupMessage] = useState("");
  const [playback, setPlayback] = useState<JourneyStatus | null>(null);

  const [tileOffline, setTileOffline] = useState(false);

  const routePoints = useMemo<RoutePoint[]>(() => [
    { id: "origin", name: origin, coordinates: null, modeToNext: originTravelMode, arrival: null, departure: null, notes: null, joinedMembers: [], leftMembers: [] },
    ...[...stops]
      .sort((left, right) => left.order_index - right.order_index)
      .map((stop) => ({
        id: stop.id,
        name: stop.name,
        coordinates: parseCoordinates([stop.lat, stop.lng]) ?? lookupBuiltinCoordinates(stop.name),
        modeToNext: stop.travel_mode_to_next,
        arrival: formatMapDate(stop.arrival_time),
        departure: formatMapDate(stop.departure_time),
        notes: stop.notes,
        joinedMembers: members.filter((member) => member.joined_stop_id === stop.id).map((member) => member.display_name.toUpperCase()),
        leftMembers: members.filter((member) => member.left_stop_id === stop.id).map((member) => member.display_name.toUpperCase()),
      })),
    { id: "destination", name: destination, coordinates: null, modeToNext: null, arrival: null, departure: null, notes: null, joinedMembers: [], leftMembers: [] },
  ], [destination, members, origin, originTravelMode, stops]);
  const routeKey = useMemo(
    () => JSON.stringify([routePoints, coordinateOverrides]),
    [coordinateOverrides, routePoints],
  );
  const currentLocatedPoints = locatedRouteKey === routeKey ? locatedPoints : noLocatedPoints;
  const mappedPoints = useMemo(
    () => currentLocatedPoints.filter((point): point is MappedPoint => isValidCoordinates(point.coordinates)),
    [currentLocatedPoints],
  );

  const clearJourneyResources = useCallback(() => {
    if (animationFrameRef.current !== null && typeof window !== "undefined") {
      window.cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    playbackMarkerRef.current?.remove();
    playbackMarkerRef.current = null;
    for (const [stopId, timer] of highlightTimersRef.current) {
      window.clearTimeout(timer);
      markerRefs.current.get(stopId)?.getElement()?.classList.remove("route-map-stop-pulse");
    }
    highlightTimersRef.current.clear();
  }, []);

  const stopJourney = useCallback(() => {
    clearJourneyResources();
    setPlayback(null);
  }, [clearJourneyResources]);

  const finishJourney = useCallback(() => {
    if (animationFrameRef.current !== null) {
      window.cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    playbackMarkerRef.current?.remove();
    playbackMarkerRef.current = null;
    setPlayback(null);
  }, []);

  const highlightStop = useCallback((stopId: string) => {
    const element = markerRefs.current.get(stopId)?.getElement();
    if (!element) return;
    const priorTimer = highlightTimersRef.current.get(stopId);
    if (priorTimer !== undefined) window.clearTimeout(priorTimer);
    element.classList.remove("route-map-stop-pulse");
    void element.offsetWidth;
    element.classList.add("route-map-stop-pulse");
    const timer = window.setTimeout(() => {
      element.classList.remove("route-map-stop-pulse");
      highlightTimersRef.current.delete(stopId);
    }, 900);
    highlightTimersRef.current.set(stopId, timer);
  }, []);

  const playJourney = useCallback(() => {
    if (mappedPoints.length < 2 || !mapRef.current) return;
    stopJourney();
    const legs = mappedPoints.slice(0, -1).map((from, index) => {
      const to = mappedPoints[index + 1];
      const mode = from.modeToNext;
      return {
        from,
        to,
        mode,
        path: mode === "flight"
          ? flightArc(from.coordinates, to.coordinates)
          : [from.coordinates, to.coordinates],
      };
    });
    const firstLeg = legs[0];
    if (!firstLeg) return;

    playTrainWhistle();
    const marker = L.marker(firstLeg.from.coordinates, {
      icon: vehicleIcon(firstLeg.mode),
      interactive: false,
      keyboard: false,
      zIndexOffset: 1000,
    }).addTo(mapRef.current);
    playbackMarkerRef.current = marker;
    setPlayback(statusForLeg(firstLeg, 0, legs.length, routePoints));

    let legIndex = 0;
    let legStartedAt: number | null = null;
    const animate = (timestamp: number) => {
      const leg = legs[legIndex];
      if (!leg) {
        stopJourney();
        return;
      }
      if (legStartedAt === null) legStartedAt = timestamp;
      const progress = Math.min((timestamp - legStartedAt) / 1800, 1);
      marker.setLatLng(interpolatePath(leg.path, progress));

      if (progress === 1) {
        highlightStop(leg.to.id);
        legIndex += 1;
        if (legIndex >= legs.length) {
          playStationChime();
          finishJourney();
          return;
        }
        playSplitFlapCascade(3);
        const nextLeg = legs[legIndex];
        legStartedAt = timestamp;
        marker.setIcon(vehicleIcon(nextLeg.mode));
        setPlayback(statusForLeg(nextLeg, legIndex, legs.length, routePoints));
      }
      animationFrameRef.current = window.requestAnimationFrame(animate);
    };
    animationFrameRef.current = window.requestAnimationFrame(animate);
  }, [finishJourney, highlightStop, mappedPoints, routePoints, stopJourney]);

  const visiblePlayback = playback?.routePoints === routePoints
    ? playback
    : null;

  useEffect(() => {
    if (!containerRef.current) return;
    const map = L.map(containerRef.current, { zoomAnimation: false, zoomControl: true }).setView([22.5, 78.5], 4);
    const updateCenterCoordinates = () => {
      const center = map.getCenter();
      setCenterCoordinates([center.lat, center.lng]);
    };
    map.on("moveend", updateCenterCoordinates);
    const tileLayer = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    });
    let consecutiveTileErrors = 0;
    tileLayer.on("tileload", () => {
      consecutiveTileErrors = 0;
      setTileOffline(false);
    });
    tileLayer.on("tileerror", () => {
      consecutiveTileErrors += 1;
      if (consecutiveTileErrors >= 3) setTileOffline(true);
    });
    tileLayer.addTo(map);
    updateCenterCoordinates();
    mapRef.current = map;
    layerRef.current = L.layerGroup().addTo(map);
    setMapReady(true);

    return () => {
      clearJourneyResources();
      map.off("moveend", updateCenterCoordinates);
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, [clearJourneyResources]);

  useEffect(() => () => {
    clearJourneyResources();
  }, [clearJourneyResources, routePoints]);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    async function locatePoints() {
      const located: LocatedPoint[] = [];
      let failedLookups = 0;
      let requestCount = 0;

      for (const point of routePoints) {
        const key = normalizedName(point.name);
        let coordinates: [number, number] | null =
          parseCoordinates(coordinateOverrides[point.id]) ??
          parseCoordinates(point.coordinates) ??
          lookupBuiltinCoordinates(point.name) ??
          parseCoordinates(geocodeCache.get(key));
        if (!coordinates && !geocodeCache.has(key) && Date.now() >= nominatimCooldownUntil) {
          if (requestCount > 0) await new Promise((resolve) => window.setTimeout(resolve, 1100));
          requestCount += 1;
          const timeoutController = new AbortController();
          const onParentAbort = () => timeoutController.abort();
          controller.signal.addEventListener("abort", onParentAbort, { once: true });
          const timeoutId = window.setTimeout(() => timeoutController.abort(), 4000);
          try {
            const response = await fetch(
              `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(point.name)}`,
              { headers: { Accept: "application/json" }, signal: timeoutController.signal },
            );
            if (!response.ok) {
              if (response.status === 429 || response.status >= 500) {
                nominatimCooldownUntil = Date.now() + 60_000;
              }
              throw new Error(`Location lookup returned ${response.status}`);
            }
            const result = (await response.json()) as { lat?: string; lon?: string }[];
            const latitude = Number(result[0]?.lat);
            const longitude = Number(result[0]?.lon);
            coordinates = parseCoordinates([latitude, longitude]);
            geocodeCache.set(key, coordinates);
          } catch {
            if (controller.signal.aborted) return;
            nominatimCooldownUntil = Date.now() + 60_000;
            coordinates = null;
          } finally {
            window.clearTimeout(timeoutId);
            controller.signal.removeEventListener("abort", onParentAbort);
          }
        }
        if (!coordinates) failedLookups += 1;
        located.push({ ...point, coordinates });
      }

      if (cancelled) return;
      setLocatedPoints(located);
      setLocatedRouteKey(routeKey);
      if (failedLookups > 0) {
        setLookupMessage(`${failedLookups} location${failedLookups === 1 ? "" : "s"} could not be found. The route list is still available.`);
      } else {
        setLookupMessage("");
      }
    }

    void locatePoints();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [coordinateOverrides, routeKey, routePoints]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!mapReady || !map || !layer) return;
    layer.clearLayers();
    markerRefs.current.clear();

    for (const [index, point] of mappedPoints.entries()) {
      const isDestination = point.id === "destination";
      const icon = L.divIcon({
        className: "route-map-marker-wrap",
        html: isDestination
          ? `<span class="route-map-final-marker"><svg aria-hidden="true" viewBox="0 0 42 48"><path d="M12 43V7" fill="none" stroke="#090A0F" stroke-linecap="round" stroke-width="3"/><path d="M14 8 34 12 27 20 14 18Z" fill="#E7363C" stroke="#090A0F" stroke-linejoin="round" stroke-width="2.2"/><path d="m27 10 1.5 3.2 3.5.5-2.5 2.4.6 3.4-3.1-1.6-3.1 1.6.6-3.4-2.5-2.4 3.5-.5Z" fill="#FCAB20" stroke="#090A0F" stroke-linejoin="round" stroke-width="1.4"/><circle cx="12" cy="39" r="7" fill="#FCAB20" stroke="#090A0F" stroke-width="2.2"/><text x="12" y="42" fill="#14151B" font-family="var(--font-space-mono), monospace" font-size="8" font-weight="700" text-anchor="middle">${index + 1}</text></svg></span>`
          : `<span class="route-map-marker"><span>${index + 1}</span></span>`,
        iconSize: isDestination ? [42, 48] : [34, 34],
        iconAnchor: isDestination ? [21, 46] : [17, 17],
      });
      const marker = L.marker(point.coordinates, { icon })
        .bindPopup(popupContent(point), { className: "route-map-leaflet-popup" })
        .addTo(layer);
      markerRefs.current.set(point.id, marker);

      const next = mappedPoints[index + 1];
      if (next) {
        const style = point.modeToNext ? travelStyles[point.modeToNext] : null;
        const coordinates = point.modeToNext === "flight"
          ? flightArc(point.coordinates, next.coordinates)
          : [point.coordinates, next.coordinates];
        L.polyline(coordinates, {
          color: style?.color ?? "#3E446E",
          dashArray: "10, 8",
          opacity: 0.88,
          weight: 4,
        })
          .bindTooltip(`${style ? `${escapeHtml(style.label)} · ` : ""}${escapeHtml(point.name)} → ${escapeHtml(next.name)}`)
          .addTo(layer);
      }
    }

    if (mappedPoints.length > 1) {
      map.fitBounds(L.latLngBounds(mappedPoints.map((point) => point.coordinates)), { padding: [30, 30], maxZoom: 9 });
    } else if (mappedPoints.length === 1) {
      map.setView(mappedPoints[0].coordinates, 8);
    }
  }, [mapReady, mappedPoints]);

  return (
    <section aria-label="Interactive route map" className="route-map-card">
      <div className="route-map-heading">
        <div><span className="eyebrow">SEE THE JOURNEY</span><h3>Route map</h3></div>
        <span className="route-map-count">{mappedPoints.length}/{routePoints.length} mapped</span>
      </div>
      <div className="route-map-frame">
        <div aria-hidden="true" className="route-map-banner">
          <ScrollBanner
            className="route-map-scroll-banner"
            subtitle="MULTI-STOP JOURNEY"
            title={tripName || "Expedition Atlas"}
          />
        </div>
        <div aria-label={`Map showing the route from ${origin} to ${destination}`} className="route-map-canvas" ref={containerRef} />
        {locatedRouteKey === routeKey && mappedPoints.length === 0 && (
          <div className="route-map-empty-overlay" role="status">
            <strong>OFFLINE ATLAS</strong>
            <span>No mapped stops yet. The itinerary is still available below.</span>
          </div>
        )}
        {centerCoordinates && <div aria-live="polite" className="route-map-coordinate-plate">
          <span>LAT / LNG</span>
          <strong>{formatCoordinates(centerCoordinates)}</strong>
        </div>}
        <div aria-hidden="true" className="route-map-vignette">
          <span className="map-crosshair crosshair-top-left" />
          <span className="map-crosshair crosshair-top-right" />
          <span className="map-crosshair crosshair-bottom-left" />
          <span className="map-crosshair crosshair-bottom-right" />
        </div>
        <CartoonCompassRose className="route-map-compass" />
        <div aria-hidden="true" className="route-map-scale">
          <div className="scale-bar"><span /><span /></div>
          <div className="scale-labels"><span>0</span><span>100</span><span>250 KM</span></div>
          <small>ATLAS PROJECTION // OSM</small>
        </div>
        {visiblePlayback && (
          <div aria-live="polite" className="route-map-playback-ticker" role="status">
            LEG {String(visiblePlayback.legNumber).padStart(2, "0")}/{String(visiblePlayback.legCount).padStart(2, "0")}
            {" · "}{visiblePlayback.from.toLocaleUpperCase("en")} → {visiblePlayback.to.toLocaleUpperCase("en")}
            {" · "}{visiblePlayback.mode ? journeyModeLabels[visiblePlayback.mode] : "WALK"}
          </div>
        )}
      </div>
      {(lookupMessage || tileOffline) && (
        <p className="route-map-message" role="status">
          <span className="route-map-offline-badge">OFFLINE ATLAS</span>{" "}
          {lookupMessage || "Map tiles unavailable — plotting route pins on Offline Atlas."}
        </p>
      )}
      <div className="route-map-legend">
        <strong>EXPEDITION MAP // MULTI-STOP ROUTE</strong>
        <div className="route-map-playback-controls">
          <button
            className="route-map-playback-button"
            disabled={!visiblePlayback && mappedPoints.length < 2}
            onClick={() => {
              if (visiblePlayback) {
                playMechanicalClick();
                stopJourney();
              } else {
                playJourney();
              }
            }}
            type="button"
          >
            {visiblePlayback ? <Square aria-hidden="true" size={13} /> : <Play aria-hidden="true" size={13} />}
            {visiblePlayback ? "STOP" : "PLAY JOURNEY"}
          </button>
          <span>{mappedPoints.length < 2 ? "MAP 2+ STOPS TO ENABLE" : "1.8 SEC / LEG"}</span>
        </div>
        <div className="route-map-legend-modes">
          {travelModeOrder.map((mode) => (
            <span key={mode}><TravelModeIcon className={`route-map-mode-icon mode-${mode}`} mode={mode} />{travelStyles[mode].label}</span>
          ))}
        </div>
      </div>
    </section>
  );
}
