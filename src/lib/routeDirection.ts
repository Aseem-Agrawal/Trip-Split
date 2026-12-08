import { getOfflineCityDetails } from "@/lib/travelGuide";
import type { TravelMode } from "@/lib/trip-types";

export type RouteDirectionStop = {
  role: "origin" | "intermediate" | "destination";
  name: string;
  highlight: string;
  localFood: string;
  stayDuration: string;
  lat: number;
  lng: number;
  travelModeToNext: TravelMode | null;
};

export type RouteDirectionPlan = {
  stops: RouteDirectionStop[];
};

export type RouteDirectionTripFields = {
  origin: string;
  destination: string;
  origin_travel_mode: TravelMode | null;
  origin_lat: number | null;
  origin_lng: number | null;
  origin_notes: string | null;
  origin_duration_hours: number | null;
  destination_lat: number | null;
  destination_lng: number | null;
  destination_notes: string | null;
  destination_duration_hours: number | null;
};

export type DestinationSuggestion = {
  destination: string;
  direction: string;
  bestMode: TravelMode;
  idealDays: string;
  distanceKm: number;
  highlight: string;
  localFood: string;
};

export type RouteDirectionResponse<T> = {
  fallback: boolean;
  data: T;
};

export const coordinateByCity: Record<string, [number, number]> = {
  agra: [27.1767, 78.0081],
  ajmer: [26.4499, 74.6399],
  ahmedabad: [23.0225, 72.5714],
  amritsar: [31.634, 74.8723],
  bengaluru: [12.9716, 77.5946],
  bhopal: [23.2599, 77.4126],
  chennai: [13.0827, 80.2707],
  cochin: [9.9312, 76.2673],
  kochi: [9.9312, 76.2673],
  coimbatore: [11.0168, 76.9558],
  dehradun: [30.3165, 78.0322],
  delhi: [28.6139, 77.209],
  goa: [15.2993, 74.124],
  guwahati: [26.1445, 91.7362],
  hyderabad: [17.385, 78.4867],
  indore: [22.7196, 75.8577],
  jaipur: [26.9124, 75.7873],
  jaisalmer: [26.9157, 70.9083],
  jispa: [32.6257, 77.1821],
  jodhpur: [26.2389, 73.0243],
  keylong: [32.5717, 77.0323],
  kolkata: [22.5726, 88.3639],
  leh: [34.1526, 77.5771],
  lucknow: [26.8467, 80.9462],
  manali: [32.2432, 77.1892],
  mumbai: [19.076, 72.8777],
  mysuru: [12.2958, 76.6394],
  nagpur: [21.1458, 79.0882],
  nashik: [19.9975, 73.7898],
  patna: [25.5941, 85.1376],
  pondicherry: [11.9416, 79.8083],
  pune: [18.5204, 73.8567],
  pushkar: [26.4897, 74.5511],
  ratnagiri: [16.9902, 73.312],
  rishikesh: [30.0869, 78.2676],
  shimla: [31.1048, 77.1734],
  surat: [21.1702, 72.8311],
  udaipur: [24.5854, 73.7125],
  varanasi: [25.3176, 82.9739],
};

const destinationChoices: Record<string, DestinationSuggestion[]> = {
  delhi: [
    { destination: "Jaipur", direction: "SW", bestMode: "train", idealDays: "3D", distanceKm: 281, highlight: "Pink-city palaces and old-bazaar lanes.", localFood: "Pyaaz kachori" },
    { destination: "Agra", direction: "SE", bestMode: "train", idealDays: "2D", distanceKm: 233, highlight: "Mughal architecture and the Taj at first light.", localFood: "Petha" },
    { destination: "Rishikesh", direction: "NE", bestMode: "car", idealDays: "4D", distanceKm: 240, highlight: "Riverfront walks and Himalayan foothill air.", localFood: "Aloo ke gutke" },
    { destination: "Udaipur", direction: "SW", bestMode: "flight", idealDays: "4D", distanceKm: 663, highlight: "Lake palaces and Mewar old-town evenings.", localFood: "Dal baati churma" },
  ],
  mumbai: [
    { destination: "Goa", direction: "S", bestMode: "train", idealDays: "5D", distanceKm: 590, highlight: "Konkan coast, Portuguese lanes, and easy beach days.", localFood: "Goan fish curry" },
    { destination: "Pune", direction: "SE", bestMode: "car", idealDays: "2D", distanceKm: 149, highlight: "Hill forts and a lively old-city food scene.", localFood: "Misal pav" },
    { destination: "Nashik", direction: "NE", bestMode: "train", idealDays: "3D", distanceKm: 166, highlight: "Vineyard country and riverside heritage.", localFood: "Misal pav" },
    { destination: "Udaipur", direction: "NE", bestMode: "flight", idealDays: "4D", distanceKm: 625, highlight: "Lake palaces and Mewar old-town evenings.", localFood: "Dal baati churma" },
  ],
  bengaluru: [
    { destination: "Mysuru", direction: "SW", bestMode: "train", idealDays: "2D", distanceKm: 144, highlight: "A grand palace, shaded boulevards, and sandalwood heritage.", localFood: "Mysore masala dosa" },
    { destination: "Coorg", direction: "W", bestMode: "car", idealDays: "4D", distanceKm: 265, highlight: "Coffee estates and Western Ghats forest trails.", localFood: "Pandi curry" },
    { destination: "Chennai", direction: "E", bestMode: "train", idealDays: "3D", distanceKm: 346, highlight: "Coastal promenades, temples, and South Indian arts.", localFood: "Filter coffee" },
    { destination: "Goa", direction: "NW", bestMode: "flight", idealDays: "5D", distanceKm: 484, highlight: "Konkan coast, Portuguese lanes, and easy beach days.", localFood: "Goan fish curry" },
  ],
  jaipur: [
    { destination: "Udaipur", direction: "SW", bestMode: "train", idealDays: "4D", distanceKm: 393, highlight: "Lake palaces and Mewar old-town evenings.", localFood: "Dal baati churma" },
    { destination: "Jaisalmer", direction: "W", bestMode: "train", idealDays: "4D", distanceKm: 558, highlight: "A living desert fort and Thar dunes at sunset.", localFood: "Ker sangri" },
    { destination: "Agra", direction: "E", bestMode: "train", idealDays: "2D", distanceKm: 240, highlight: "Mughal architecture and the Taj at first light.", localFood: "Petha" },
    { destination: "Jodhpur", direction: "SW", bestMode: "train", idealDays: "3D", distanceKm: 335, highlight: "Blue lanes beneath the towering Mehrangarh Fort.", localFood: "Mirchi vada" },
  ],
};

export const genericDestinations: DestinationSuggestion[] = [
  { destination: "Jaipur", direction: "SW", bestMode: "train", idealDays: "3D", distanceKm: 281, highlight: "Pink-city palaces and old-bazaar lanes.", localFood: "Pyaaz kachori" },
  { destination: "Agra", direction: "SE", bestMode: "train", idealDays: "2D", distanceKm: 233, highlight: "Mughal architecture and the Taj at first light.", localFood: "Petha" },
  { destination: "Goa", direction: "S", bestMode: "flight", idealDays: "5D", distanceKm: 1510, highlight: "Konkan coast, Portuguese lanes, and easy beach days.", localFood: "Goan fish curry" },
  { destination: "Udaipur", direction: "SW", bestMode: "flight", idealDays: "4D", distanceKm: 663, highlight: "Lake palaces and Mewar old-town evenings.", localFood: "Dal baati churma" },
];

const knownRouteStops: Record<string, string[]> = {
  "delhi>udaipur": ["Jaipur"],
  "mumbai>goa": ["Ratnagiri"],
  "manali>leh": ["Keylong", "Jispa"],
};

function normalizedCity(value: string) {
  return value.trim().toLocaleLowerCase("en");
}

function distanceKm(from: [number, number], to: [number, number]) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const [lat1, lon1] = from.map(radians);
  const [lat2, lon2] = to.map(radians);
  const latitudeDelta = lat2 - lat1;
  const longitudeDelta = lon2 - lon1;
  const a = Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(longitudeDelta / 2) ** 2;
  return Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function compassDirection(from: [number, number], to: [number, number]) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latitude1 = radians(from[0]);
  const latitude2 = radians(to[0]);
  const longitudeDelta = radians(to[1] - from[1]);
  const bearing = (Math.atan2(
    Math.sin(longitudeDelta) * Math.cos(latitude2),
    Math.cos(latitude1) * Math.sin(latitude2) -
      Math.sin(latitude1) * Math.cos(latitude2) * Math.cos(longitudeDelta),
  ) * 180 / Math.PI + 360) % 360;
  return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(bearing / 45) % 8];
}

function offlineCityDetails(city: string): Pick<DestinationSuggestion, "highlight" | "localFood"> {
  for (const suggestions of Object.values(destinationChoices)) {
    const known = suggestions.find((suggestion) => normalizedCity(suggestion.destination) === normalizedCity(city));
    if (known) return { highlight: known.highlight, localFood: known.localFood };
  }
  const { highlight, localFood } = getOfflineCityDetails(city);
  return { highlight, localFood };
}

export function getDestinationFallback(origin: string): DestinationSuggestion[] {
  const originKey = normalizedCity(origin);
  const originCoordinates = coordinateByCity[originKey] ?? getOfflineCityDetails(origin).coordinates;
  const curated = destinationChoices[originKey];
  if (curated) {
    return curated.map((suggestion) => {
      const destinationCoordinates = coordinateByCity[normalizedCity(suggestion.destination)] ??
        getOfflineCityDetails(suggestion.destination).coordinates;
      return {
        ...suggestion,
        direction: destinationCoordinates
          ? compassDirection(originCoordinates, destinationCoordinates)
          : suggestion.direction,
      };
    });
  }

  return Object.entries(coordinateByCity)
    .filter(([city]) => city !== originKey)
    .map(([city, coordinates]) => ({ city, coordinates, distance: distanceKm(originCoordinates, coordinates) }))
    .sort((left, right) => left.distance - right.distance)
    .slice(0, 4)
    .map(({ city, coordinates, distance }) => {
      const details = offlineCityDetails(city);
      return {
        destination: city.replace(/\b\w/g, (letter) => letter.toLocaleUpperCase("en")),
        direction: compassDirection(originCoordinates, coordinates),
        bestMode: distance < 450 ? "train" : "flight",
        idealDays: distance < 250 ? "2D" : distance < 600 ? "3D" : "4D",
        distanceKm: distance,
        ...details,
      };
    });
}

function stopFallback(name: string, role: RouteDirectionStop["role"], travelModeToNext: TravelMode | null): RouteDirectionStop {
  const key = normalizedCity(name);
  const coordinates = coordinateByCity[key] ?? getOfflineCityDetails(name).coordinates;
  const city = name.trim();
  const details = offlineCityDetails(city);
  return {
    role,
    name: city,
    highlight: details.highlight,
    localFood: details.localFood,
    stayDuration: role === "origin" ? "1 day" : role === "destination" ? "2 days" : "1 day",
    lat: coordinates[0],
    lng: coordinates[1],
    travelModeToNext,
  };
}

export function getRoutePlanFallback(origin: string, destination: string): RouteDirectionPlan {
  const routeKey = `${normalizedCity(origin)}>${normalizedCity(destination)}`;
  const intermediateNames = knownRouteStops[routeKey] ?? [];
  const names = [origin, ...intermediateNames, destination];
  const modes: TravelMode[] = names.slice(0, -1).map((name, index) => {
    const from = coordinateByCity[normalizedCity(name)];
    const to = coordinateByCity[normalizedCity(names[index + 1])];
    if (!from || !to) return "car";
    const legDistance = distanceKm(from, to);
    return legDistance < 450 ? "train" : "flight";
  });
  if (routeKey === "manali>leh") modes.fill("car");
  return {
    stops: names.map((name, index) =>
      stopFallback(
        name,
        index === 0 ? "origin" : index === names.length - 1 ? "destination" : "intermediate",
        modes[index] ?? null,
      ),
    ),
  };
}

export function routeStopNotes(stop: Pick<RouteDirectionStop, "highlight" | "localFood">) {
  return `${stop.highlight} · Local food: ${stop.localFood}`;
}

export function stayDurationHours(value: string) {
  if (value.toLocaleLowerCase("en").includes("half day")) return 12;
  const duration = /(\d+(?:\.\d+)?)\s*(days?|d|nights?|n|hours?|hrs?|h)\b/i.exec(value);
  if (!duration) return null;
  const amount = Number(duration[1]);
  const unit = duration[2].toLowerCase();
  return unit.startsWith("d") || unit.startsWith("n") ? amount * 24 : amount;
}
