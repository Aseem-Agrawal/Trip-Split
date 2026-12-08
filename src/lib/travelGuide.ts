import type { TravelMode } from "@/lib/trip-types";

export type StopGuideInput = {
  stopName: string;
  nextStopName: string;
  travelMode: TravelMode | null;
  days: number | null;
};

export type StopGuideData = {
  summary: string;
  placesToVisit: { name: string; why: string; bestTime: string }[];
  localFood: { dish: string; whereOrTip: string }[];
  nextLegAdvice: {
    recommendedMode: TravelMode;
    estimatedDuration: string;
    routeTip: string;
  };
};

export type StopSuggestion = {
  name: string;
  insertAfter: string;
  recommendedMode: TravelMode;
  stayDuration: string;
  reason: string;
  signatureFood: string;
  lat: number;
  lng: number;
};

export type SuggestStopsInput = {
  origin: string;
  destination: string;
  existingStops: string[];
  totalDays: number;
};

export type OfflineCityDetails = {
  coordinates: [number, number];
  highlight: string;
  localFood: string;
};

export type ConciergeCacheEntry<T> = {
  status: "loading" | "ready";
  fallback?: boolean;
  data?: T;
};

export type ConciergeCache = {
  guides: Record<string, ConciergeCacheEntry<StopGuideData>>;
  scouts: Record<string, ConciergeCacheEntry<{ suggestions: StopSuggestion[] }>>;
  mapCoordinates: Record<string, [number, number]>;
};

export function createEmptyConciergeCache(): ConciergeCache {
  return { guides: {}, scouts: {}, mapCoordinates: {} };
}

const stopNotes: Record<string, StopGuideData> = {
  ajmer: {
    summary: "Ajmer rewards an unhurried wander through old-city lanes, lakeside light, and Sufi history.",
    placesToVisit: [
      { name: "Ajmer Sharif Dargah", why: "A storied pilgrimage complex at the heart of the old city.", bestTime: "Morning" },
      { name: "Ana Sagar Lake", why: "A breezy waterfront pause with wide Aravalli views.", bestTime: "Sunset" },
      { name: "Adhai Din Ka Jhonpra", why: "An intricately carved monument with centuries of layered history.", bestTime: "Morning" },
    ],
    localFood: [
      { dish: "Sohan halwa", whereOrTip: "Pick up a small box from a long-running old-city sweet shop." },
      { dish: "Kadhi kachori", whereOrTip: "Best as a hot breakfast before the lanes get busy." },
      { dish: "Mawa kachori", whereOrTip: "A rich local sweet; share one after a walk around the market." },
    ],
    nextLegAdvice: { recommendedMode: "car", estimatedDuration: "~45m", routeTip: "Start early for the short, scenic hop toward Pushkar." },
  },
  jaipur: {
    summary: "Jaipur is a rose-coloured maze of royal courtyards, busy bazaars, and excellent snack stops.",
    placesToVisit: [
      { name: "Amber Fort", why: "Hilltop ramparts and mirrored halls make a memorable first stop.", bestTime: "Morning" },
      { name: "Hawa Mahal", why: "Its honeycomb facade is best admired from the street-side cafes.", bestTime: "Morning" },
      { name: "City Palace", why: "A compact walk through the city’s royal architecture and collections.", bestTime: "Afternoon" },
    ],
    localFood: [
      { dish: "Pyaaz kachori", whereOrTip: "Try one fresh from a busy local sweet shop." },
      { dish: "Dal baati churma", whereOrTip: "A hearty Rajasthani thali is easiest to share at lunch." },
      { dish: "Ghewar", whereOrTip: "Look for the seasonal honeycomb sweet in the old city." },
    ],
    nextLegAdvice: { recommendedMode: "car", estimatedDuration: "~2h 30m", routeTip: "Leave after breakfast to avoid the hottest stretch of the road." },
  },
  pushkar: {
    summary: "Pushkar moves to a gentler rhythm, with a sacred lake, whitewashed lanes, and desert-edge sunsets.",
    placesToVisit: [
      { name: "Pushkar Lake ghats", why: "A quiet circuit around the water reveals the town’s everyday rituals.", bestTime: "Sunset" },
      { name: "Brahma Temple", why: "One of the rare temples dedicated to Brahma, tucked into the old town.", bestTime: "Morning" },
      { name: "Savitri Temple", why: "The hilltop rewards the climb with a broad view over Pushkar.", bestTime: "Sunset" },
    ],
    localFood: [
      { dish: "Malpua", whereOrTip: "Try it warm from a sweet shop near the market." },
      { dish: "Rajasthani thali", whereOrTip: "Ask for a seasonal vegetable and fresh bajra roti." },
      { dish: "Masala chai", whereOrTip: "Take a slow tea break in a rooftop cafe overlooking the lanes." },
    ],
    nextLegAdvice: { recommendedMode: "bus", estimatedDuration: "~5h", routeTip: "Check the day’s road conditions before the longer westbound leg." },
  },
  udaipur: {
    summary: "Udaipur pairs lakefront evenings with marble courtyards and easy-going old-city strolls.",
    placesToVisit: [
      { name: "City Palace", why: "A layered palace complex with sweeping views across Lake Pichola.", bestTime: "Morning" },
      { name: "Lake Pichola", why: "The waterfront promenade turns golden in the late afternoon.", bestTime: "Sunset" },
      { name: "Saheliyon-ki-Bari", why: "A peaceful garden stop among fountains and shaded paths.", bestTime: "Morning" },
    ],
    localFood: [
      { dish: "Dal baati churma", whereOrTip: "Choose a traditional thali and leave room for churma." },
      { dish: "Mirchi vada", whereOrTip: "A crisp, spicy snack best eaten fresh." },
      { dish: "Mewari kachori", whereOrTip: "Pair a market-side kachori with a cup of chai." },
    ],
    nextLegAdvice: { recommendedMode: "walking", estimatedDuration: "~20m", routeTip: "Keep the old-city leg on foot; lanes are easier than parking." },
  },
};

const rajasthanStops: StopSuggestion[] = [
  { name: "Jaipur", insertAfter: "Delhi", recommendedMode: "train", stayDuration: "1 day", reason: "A classic first Rajasthan stop with forts, bazaars, and easy onward connections.", signatureFood: "Pyaaz kachori", lat: 26.9124, lng: 75.7873 },
  { name: "Ajmer", insertAfter: "Jaipur", recommendedMode: "car", stayDuration: "Half day", reason: "A compact heritage stop with a lakefront break before the Pushkar turnoff.", signatureFood: "Sohan halwa", lat: 26.4499, lng: 74.6399 },
  { name: "Pushkar", insertAfter: "Ajmer", recommendedMode: "car", stayDuration: "1 day", reason: "A relaxed lakeside town that fits naturally between Ajmer and Udaipur.", signatureFood: "Malpua", lat: 26.4897, lng: 74.5511 },
  { name: "Chittorgarh", insertAfter: "Pushkar", recommendedMode: "car", stayDuration: "1 day", reason: "The hilltop fort makes a worthwhile history stop on the southbound route.", signatureFood: "Mawa bati", lat: 24.8887, lng: 74.6269 },
  { name: "Nathdwara", insertAfter: "Chittorgarh", recommendedMode: "car", stayDuration: "Half day", reason: "A small detour adds temple-town atmosphere and a scenic approach to Udaipur.", signatureFood: "Khaman", lat: 24.9381, lng: 73.8239 },
];

const konkanStops: StopSuggestion[] = [
  { name: "Ratnagiri", insertAfter: "Mumbai", recommendedMode: "train", stayDuration: "1 day", reason: "A coastal pause with laterite forts, beaches, and Konkan rail views.", signatureFood: "Alphonso mango (in season)", lat: 16.9902, lng: 73.312 },
  { name: "Ganpatipule", insertAfter: "Ratnagiri", recommendedMode: "car", stayDuration: "Half day", reason: "A beach-and-temple stop breaks the long coastal drive south.", signatureFood: "Kokum sherbet", lat: 17.1448, lng: 73.2666 },
  { name: "Sawantwadi", insertAfter: "Ganpatipule", recommendedMode: "car", stayDuration: "Half day", reason: "A quiet craft-town stop sits conveniently before the Goa border.", signatureFood: "Malvani fish curry", lat: 15.9044, lng: 73.8213 },
];

const himalayanStops: StopSuggestion[] = [
  { name: "Keylong", insertAfter: "Manali", recommendedMode: "car", stayDuration: "1 day", reason: "A useful acclimatization night before the higher mountain passes.", signatureFood: "Thukpa", lat: 32.5717, lng: 77.0323 },
  { name: "Jispa", insertAfter: "Keylong", recommendedMode: "car", stayDuration: "1 day", reason: "A calm riverside camp makes the high-altitude drive more manageable.", signatureFood: "Momos", lat: 32.6257, lng: 77.1821 },
  { name: "Sarchu", insertAfter: "Jispa", recommendedMode: "car", stayDuration: "1 night", reason: "A classic high-pass overnight, only when road and altitude conditions allow.", signatureFood: "Hot noodle soup", lat: 32.9069, lng: 77.5511 },
];

function normalize(value: string) {
  return value.trim().toLocaleLowerCase("en");
}

const offlineCityDetails: Record<string, OfflineCityDetails> = {
  agra: { coordinates: [27.1767, 78.0081], highlight: "Mughal architecture and the Taj Mahal at first light.", localFood: "Petha" },
  ajmer: { coordinates: [26.4499, 74.6399], highlight: "Sufi heritage, Ana Sagar Lake, and old-city lanes.", localFood: "Sohan halwa" },
  bengaluru: { coordinates: [12.9716, 77.5946], highlight: "Garden avenues, creative neighbourhoods, and a lively cafe scene.", localFood: "Masala dosa" },
  chennai: { coordinates: [13.0827, 80.2707], highlight: "Temple architecture, Marina Beach, and a deep arts tradition.", localFood: "Filter coffee and idli" },
  cochin: { coordinates: [9.9312, 76.2673], highlight: "Harbour history, spice-market lanes, and the backwater edge.", localFood: "Appam with stew" },
  delhi: { coordinates: [28.6139, 77.209], highlight: "Trace Mughal lanes, market courtyards, and layered old quarters.", localFood: "Paranthe wali gali parathas" },
  goa: { coordinates: [15.2993, 74.124], highlight: "Konkan coast, Portuguese lanes, and easy beach days.", localFood: "Goan fish curry" },
  hyderabad: { coordinates: [17.385, 78.4867], highlight: "Charminar bazaars, Deccan history, and lively food streets.", localFood: "Hyderabadi biryani" },
  jaipur: { coordinates: [26.9124, 75.7873], highlight: "Pink-city palaces, hilltop forts, and old-bazaar lanes.", localFood: "Pyaaz kachori" },
  kolkata: { coordinates: [22.5726, 88.3639], highlight: "Colonial-era boulevards, riverside ferries, and a generous arts scene.", localFood: "Kathi roll" },
  kochi: { coordinates: [9.9312, 76.2673], highlight: "Harbour history, spice-market lanes, and the backwater edge.", localFood: "Appam with stew" },
  leh: { coordinates: [34.1526, 77.5771], highlight: "High-altitude monasteries, mountain passes, and clear Himalayan skies.", localFood: "Skyu, a slow-cooked Ladakhi stew" },
  manali: { coordinates: [32.2432, 77.1892], highlight: "Pine-lined mountain walks, Beas river air, and high-pass scenery.", localFood: "Sidu with local chutney" },
  mumbai: { coordinates: [19.076, 72.8777], highlight: "Sea-facing promenades, Art Deco streets, and lively night markets.", localFood: "Vada pav" },
  patna: { coordinates: [25.5941, 85.1376], highlight: "A historic Ganges riverfront and gateways to ancient Bihar.", localFood: "Litti chokha" },
  pune: { coordinates: [18.5204, 73.8567], highlight: "Hill forts, Peshwa-era landmarks, and a lively old-city food scene.", localFood: "Misal pav" },
  pushkar: { coordinates: [26.4897, 74.5511], highlight: "A sacred lake, whitewashed lanes, and desert-edge sunsets.", localFood: "Malpua" },
  rishikesh: { coordinates: [30.0869, 78.2676], highlight: "Riverfront walks and Himalayan foothill air.", localFood: "Aloo ke gutke" },
  shimla: { coordinates: [31.1048, 77.1734], highlight: "Ridge-top walks, colonial-era facades, and cedar-scented hills.", localFood: "Chana madra" },
  udaipur: { coordinates: [24.5854, 73.7125], highlight: "Lake palaces, Mewar old-town evenings, and marble courtyards.", localFood: "Dal baati churma" },
  varanasi: { coordinates: [25.3176, 82.9739], highlight: "Ganges ghats, silk workshops, and a maze of old-city alleys.", localFood: "Kachori sabzi" },
};

export function getOfflineCityDetails(name: string): OfflineCityDetails {
  const key = normalize(name);
  return offlineCityDetails[key] ?? {
    coordinates: [20.5937, 78.9629],
    highlight: `A relaxed stop to explore ${name.trim() || "the city"}'s local landmarks and neighbourhoods.`,
    localFood: "Regional thali",
  };
}

export function getStopGuideFallback(input: StopGuideInput): StopGuideData {
  const known = stopNotes[normalize(input.stopName)];
  if (known) {
    return {
      ...known,
      nextLegAdvice: {
        ...known.nextLegAdvice,
        recommendedMode: input.travelMode ?? known.nextLegAdvice.recommendedMode,
        routeTip: input.nextStopName
          ? `Allow time for the leg toward ${input.nextStopName}; ${known.nextLegAdvice.routeTip.toLocaleLowerCase("en")}`
          : known.nextLegAdvice.routeTip,
      },
    };
  }
  const destination = input.nextStopName || "the next stop";
  const city = getOfflineCityDetails(input.stopName);
  return {
    summary: `${city.highlight} Leave room for an unplanned detour.`,
    placesToVisit: [
      { name: `Historic centre of ${input.stopName}`, why: "Start with the main square and nearby heritage lanes.", bestTime: "Morning" },
      { name: `Local market in ${input.stopName}`, why: "A short market walk is an easy way to sample the everyday rhythm.", bestTime: "Morning" },
      { name: `Viewpoint near ${input.stopName}`, why: "Save a scenic lookout for the softer evening light.", bestTime: "Sunset" },
    ],
    localFood: [
      { dish: city.localFood, whereOrTip: "Ask a local for a well-loved place serving this city specialty." },
      { dish: "Street-side snack", whereOrTip: "Choose a freshly cooked specialty from a well-trafficked stall." },
      { dish: "Chai and a sweet", whereOrTip: "A relaxed tea stop makes a good afternoon reset." },
    ],
    nextLegAdvice: {
      recommendedMode: input.travelMode ?? "car",
      estimatedDuration: input.days && input.days > 1 ? "~2–4h" : "~1–3h",
      routeTip: `Check local conditions before setting out toward ${destination}.`,
    },
  };
}

export function getRouteSuggestionsFallback(input: SuggestStopsInput): StopSuggestion[] {
  const route = `${normalize(input.origin)}>${normalize(input.destination)}`;
  const curated = route === "delhi>udaipur"
    ? rajasthanStops
    : route === "mumbai>goa"
      ? konkanStops
      : route === "manali>leh"
        ? himalayanStops
        : null;
  const existing = new Set([input.origin, ...input.existingStops].map(normalize));
  if (curated) {
    return curated.filter((stop) => !existing.has(normalize(stop.name))).slice(0, 3);
  }

  const origin = getOfflineCityDetails(input.origin).coordinates;
  const destination = getOfflineCityDetails(input.destination).coordinates;
  const midpoint: [number, number] = [
    (origin[0] + destination[0]) / 2,
    (origin[1] + destination[1]) / 2,
  ];
  const candidates = Object.entries(offlineCityDetails)
    .filter(([name]) => !existing.has(name) && name !== normalize(input.destination))
    .map(([name, details]) => ({
      name,
      details,
      distance: Math.hypot(details.coordinates[0] - midpoint[0], details.coordinates[1] - midpoint[1]),
    }))
    .sort((left, right) => left.distance - right.distance)
    .slice(0, 3);
  return candidates.map(({ name, details }) => ({
    name: name === "cochin" ? "Kochi" : name.replace(/\b\w/g, (letter) => letter.toLocaleUpperCase("en")),
    insertAfter: input.origin,
    recommendedMode: "car",
    stayDuration: "Half day",
    reason: details.highlight,
    signatureFood: details.localFood,
    lat: details.coordinates[0],
    lng: details.coordinates[1],
  }));
}
