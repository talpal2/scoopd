import { isSameShopName } from "./brandMatching";
import { formatDistance, isInUS } from "./distanceUnits";
import { distanceMeters } from "./geoDistance";
import { getIceCreamLabel, isIceCreamShop } from "./iceCreamFilter";
import { getSimilarityScore } from "./makerMatching";
import { MAX_MAP_AREA_METERS } from "./mapArea";
import { createAreaCache, createTextCache } from "./placeCache";
import { findListedShops, searchListedShops } from "./shopDirectory";

export { distanceMeters };

const GEOAPIFY_API_KEY = (import.meta.env.VITE_GEOAPIFY_API_KEY || "").trim();
const OVERTURE_API_KEY = (import.meta.env.VITE_OVERTURE_API_KEY || "").trim();

const GEOAPIFY_PLACES_URL = "https://api.geoapify.com/v2/places";
const GEOAPIFY_GEOCODE_URL = "https://api.geoapify.com/v1/geocode/search";
const GEOAPIFY_REVERSE_URL = "https://api.geoapify.com/v1/geocode/reverse";
const OVERTURE_PLACES_URL = "https://api.overturemapsapi.com/places";
const OVERPASS_URLS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse";
const PHOTON_URL = "https://photon.komoot.io/api/";

const DEBUG_PARLOR_SEARCH = false;
const QUOTA_COOLDOWN_MS = 1000 * 60 * 30;
const DAY_MS = 1000 * 60 * 60 * 24;
const SEARCH_RADIUS_METERS = 3219; // 2 miles, the widest search around a place
const MIN_PRIMARY_PARLOR_RESULTS = 5;
// Overture's free plan is only 100 lookups a month (cut off at 200), shared by
// everyone, so it's asked only when the free maps find almost nothing.
const MIN_RESULTS_WITHOUT_OVERTURE = 3;
// Asked for by name: "food_and_drink" stopped at the closest 100 places to eat,
// before it got to every ice cream shop. Our own filter still checks what comes back.
const OVERTURE_CATEGORIES = [
  "ice_cream_shop",
  "gelato_shop",
  "frozen_yogurt_shop",
  "shaved_ice_shop",
  "dessert_shop",
].join(",");
const ENOUGH_PARLOR_RESULTS = 8;
const OVERPASS_HEAD_START_MS = 2500;
// Our own list is free to ask at every short pause in typing. Each map lookup uses
// one of the free daily credits, so that waits a little longer.
const MAP_TYPING_PAUSE_MS = 400;
// With this many of our listed shops matching this close, a name search skips the map
const ENOUGH_CLOSE_MATCHES = 3;
const CLOSE_MATCH_METERS = 25 * 1609.344;
// Outside the US, for someone adding a scoop from a US trip
const MAX_LISTED_ABROAD = 3;

let geoapifyBlockedUntil = 0;

const parlorCache = createAreaCache("parlors");
// "Search this area" on the map looks further, so it's kept apart from the 2-mile
// searches. Fewer are saved, because each can hold hundreds of shops.
const mapAreaCache = createAreaCache("map_areas", 8);
const overtureCache = createAreaCache("overture");
const geocodeCache = createTextCache("addresses");

// Overture's limit lasts until the end of the month, so a refusal is remembered
// on the device rather than only until the app is reopened.
const OVERTURE_BLOCK_KEY = "scoopd_overture_blocked_until";

function isOvertureBlocked() {
  try {
    return Date.now() < Number(localStorage.getItem(OVERTURE_BLOCK_KEY) || 0);
  } catch {
    return false;
  }
}

function blockOverture() {
  try {
    localStorage.setItem(OVERTURE_BLOCK_KEY, String(Date.now() + DAY_MS));
  } catch {
    // Storage is off: the next search simply asks again
  }
}

// Asked for in one lookup, which costs the same as asking for one of them
const GEOAPIFY_CATEGORIES = [
  "catering.ice_cream",
  "catering.cafe.ice_cream",
  "catering.cafe.frozen_yogurt",
  "commercial.food_and_drink.ice_cream",
].join(",");

const STREET_SUFFIX_REGEX =
  /\b(st|street|ave|avenue|blvd|boulevard|rd|road|dr|drive|ln|lane|way|pl|place|ct|court|pkwy|parkway|cir|circle|ter|terrace|pde|parade|cres|crescent|esp|esplanade|qy|quay|hwy|highway|walk|grove|rise|mews|sq|square|alley|arcade|bnd|bend|cl|close|cct|circuit|pk|park|tce|trce)\b/i;

const COUNTRY_NAMES = new Intl.DisplayNames(["en"], { type: "region" });

/** Some sources give "US" and others "United States"; always use the name. */
function toCountryName(country = "") {
  const value = String(country || "").trim();
  return /^[A-Z]{2}$/i.test(value)
    ? COUNTRY_NAMES.of(value.toUpperCase())
    : value;
}

/** Map data can list several numbers for one door ("949;951"); keep the first. */
function firstHouseNumber(value = "") {
  return String(value || "").split(";")[0].trim();
}

function createCombinedSignal(parentSignal, timeoutMs) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  const onAbort = () => {
    window.clearTimeout(timer);
    controller.abort();
  };

  if (parentSignal) {
    if (parentSignal.aborted) {
      window.clearTimeout(timer);
      controller.abort();
    } else {
      parentSignal.addEventListener("abort", onAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      window.clearTimeout(timer);
      if (parentSignal) {
        parentSignal.removeEventListener("abort", onAbort);
      }
    },
  };
}

function isQuotaOrRateLimitError(err, status) {
  const msg = String(err?.message || "").toLowerCase();
  return (
    status === 402 ||
    status === 429 ||
    err?.status === 402 ||
    err?.status === 429 ||
    msg.includes("402") ||
    msg.includes("429") ||
    msg.includes("quota") ||
    msg.includes("limit") ||
    msg.includes("credit") ||
    msg.includes("cap")
  );
}

/** The labels OpenStreetMap gives a place, like "hairdresser" or "ice_cream". */
function getOsmLabels(tags = {}) {
  // Every cuisine counts: Lana's in Oakland is "burger;ice_cream", and mappers
  // use a separate tag for places that just have a freezer (ice_cream=yes)
  const cuisines = String(tags.cuisine || "").split(";");
  return [
    tags.amenity,
    tags.shop,
    tags.craft,
    tags.office,
    tags.leisure,
    tags.tourism,
    tags.healthcare,
    ...cuisines,
  ].filter(Boolean);
}

function logSearchDiagnostics(payload) {
  if (!DEBUG_PARLOR_SEARCH) return;
  console.log("[Scoop'd Parlor Search]", payload);
}

function normalizeGeoapifyFeature(feature, originLat, originLng, index) {
  const p = feature?.properties || {};
  const coords = feature?.geometry?.coordinates || [];
  const spotLng = typeof p.lon === "number" ? p.lon : coords[0];
  const spotLat = typeof p.lat === "number" ? p.lat : coords[1];

  if (typeof spotLat !== "number" || typeof spotLng !== "number") {
    return null;
  }

  const name =
    String(p.name || p.address_line1 || "").trim() || "Ice Cream Shop";
  const categories = Array.isArray(p.categories) ? p.categories : [];
  const street =
    [p.housenumber, p.street].filter(Boolean).join(" ").trim() ||
    String(p.address_line1 || "").trim();
  const city = String(p.city || p.suburb || p.county || "").trim();
  const region = String(p.state || "").trim();
  const country = String(p.country || "").trim();
  const dist = distanceMeters(originLat, originLng, spotLat, spotLng);

  const openingHours =
    typeof p.opening_hours === "string"
      ? p.opening_hours
      : p.datasource?.raw?.opening_hours || "";

  if (!isIceCreamShop({ name, categories })) return null;

  return {
    id: p.place_id || `geoapify-${index}-${spotLat}-${spotLng}`,
    name,
    category: getIceCreamLabel({ name, categories }),
    sourceLabel: "Shop",
    lat: spotLat,
    lng: spotLng,
    street,
    city,
    region,
    country,
    address:
      String(p.formatted || "").trim() ||
      [street, city, region].filter(Boolean).join(", "),
    openingHours,
    distanceMeters: dist,
    distanceLabel: dist !== null ? formatDistance(dist) : "",
  };
}

async function queryGeoapifyPlaces({ lat, lng, radiusMeters, signal }) {
  if (!GEOAPIFY_API_KEY || Date.now() < geoapifyBlockedUntil) {
    return null;
  }

  const clampedRadius = Math.min(
    Math.max(Number(radiusMeters) || 3200, 100),
    25000
  );
  const params = new URLSearchParams({
    categories: GEOAPIFY_CATEGORIES,
    filter: `circle:${lng},${lat},${clampedRadius}`,
    bias: `proximity:${lng},${lat}`,
    limit: "50",
    apiKey: GEOAPIFY_API_KEY,
  });

  const { signal: reqSignal, cleanup } = createCombinedSignal(signal, 10000);

  try {
    const response = await fetch(
      `${GEOAPIFY_PLACES_URL}?${params.toString()}`,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
        signal: reqSignal,
      }
    );

    if (!response.ok) {
      const err = new Error(`Geoapify places failed (${response.status})`);
      err.status = response.status;
      if (isQuotaOrRateLimitError(err, response.status)) {
        geoapifyBlockedUntil = Date.now() + QUOTA_COOLDOWN_MS;
      }
      throw err;
    }

    const data = await response.json();
    const features = Array.isArray(data?.features) ? data.features : [];

    return features
      .map((feat, idx) => normalizeGeoapifyFeature(feat, lat, lng, idx))
      .filter(Boolean);
  } catch (err) {
    if (isQuotaOrRateLimitError(err)) {
      geoapifyBlockedUntil = Date.now() + QUOTA_COOLDOWN_MS;
    }
    throw err;
  } finally {
    cleanup();
  }
}

function normalizeOvertureFeature(feature, originLat, originLng, index) {
  const coords =
    feature?.geometry?.coordinates ||
    (typeof feature?.longitude === "number" &&
    typeof feature?.latitude === "number"
      ? [feature.longitude, feature.latitude]
      : null);
  const lng = typeof coords?.[0] === "number" ? coords[0] : null;
  const lat = typeof coords?.[1] === "number" ? coords[1] : null;

  const props = feature?.properties || feature || {};
  const taxonomy = props.taxonomy || props.categories || {};
  const primaryCategory =
    taxonomy.primary || props.basic_category || props.category || "";
  const alternates = taxonomy.alternates || taxonomy.alternate || [];
  // The other labels are looser guesses: a burger place can carry "ice cream
  // shop" as one. They only count for a place that mainly sells desserts.
  const categories =
    /dessert/i.test(primaryCategory) && Array.isArray(alternates)
      ? [primaryCategory, ...alternates]
      : [primaryCategory];

  const name =
    props.names?.primary ||
    props.names?.common?.[0]?.value ||
    props.name ||
    "Ice Cream Shop";

  const addressObj = Array.isArray(props.addresses) ? props.addresses[0] : null;
  const street =
    addressObj?.freeform || addressObj?.street || props.address || "";
  const city = addressObj?.locality || addressObj?.city || "";
  const region = addressObj?.region || "";
  const country = toCountryName(addressObj?.country);

  const hoursVal =
    props.ext_opening_hours || props.operating_hours || props.hours || "";
  const openingHours =
    typeof hoursVal === "string"
      ? hoursVal
      : hoursVal?.text || hoursVal?.raw || "";

  const dist =
    lat !== null && lng !== null
      ? distanceMeters(originLat, originLng, lat, lng)
      : null;

  if (!isIceCreamShop({ name, categories })) return null;

  return {
    id: feature?.id || props.id || `spot-${index}-${lat}-${lng}`,
    name,
    category: getIceCreamLabel({ name, categories }),
    sourceLabel: "Shop",
    lat,
    lng,
    street,
    city,
    region,
    country,
    address: [street, city, region].filter(Boolean).join(", "),
    openingHours,
    distanceMeters: dist,
    distanceLabel: dist !== null ? formatDistance(dist) : "",
  };
}

async function queryOverturePlaces({ lat, lng, radiusMeters, signal }) {
  if (!OVERTURE_API_KEY || isOvertureBlocked()) return [];

  const saved = overtureCache.get({ lat, lng });
  if (saved) return saved;

  const clampedRadius = Math.min(
    Math.max(Number(radiusMeters) || 3200, 100),
    25000
  );
  const params = new URLSearchParams({
    lat: String(lat),
    lng: String(lng),
    radius: String(clampedRadius),
    categories: OVERTURE_CATEGORIES,
    format: "geojson",
    limit: "100",
  });

  const { signal: reqSignal, cleanup } = createCombinedSignal(signal, 10000);

  try {
    const response = await fetch(`${OVERTURE_PLACES_URL}?${params.toString()}`, {
      method: "GET",
      headers: {
        Accept: "application/geo+json, application/json",
        "x-api-key": OVERTURE_API_KEY,
      },
      signal: reqSignal,
    });

    if (!response.ok) {
      const err = new Error(`Places request failed (${response.status})`);
      err.status = response.status;
      if (isQuotaOrRateLimitError(err, response.status)) {
        blockOverture();
      }
      throw err;
    }

    const data = await response.json();
    const rawItems = Array.isArray(data)
      ? data
      : Array.isArray(data?.features)
        ? data.features
        : Array.isArray(data?.results)
          ? data.results
          : [];

    const shops = rawItems
      .map((feat, idx) => normalizeOvertureFeature(feat, lat, lng, idx))
      .filter((item) => item && item.lat !== null && item.lng !== null);
    // Kept even when empty, so a town with no shops doesn't use up the lookups
    overtureCache.set({ lat, lng }, shops, DAY_MS * 30);
    return shops;
  } catch (err) {
    if (isQuotaOrRateLimitError(err)) {
      blockOverture();
    }
    throw err;
  } finally {
    cleanup();
  }
}

function normalizeOverpassElement(el, originLat, originLng) {
  const lat = typeof el.lat === "number" ? el.lat : el.center?.lat;
  const lng = typeof el.lon === "number" ? el.lon : el.center?.lon;
  if (typeof lat !== "number" || typeof lng !== "number") {
    return null;
  }

  const tags = el.tags || {};
  const name = tags.name || tags["name:en"] || "Ice Cream Spot";
  const categories = getOsmLabels(tags);
  const street = [
    firstHouseNumber(tags["addr:housenumber"]),
    tags["addr:street"],
  ]
    .filter(Boolean)
    .join(" ");
  const city = tags["addr:city"] || tags["addr:suburb"] || "";
  const region = tags["addr:state"] || "";
  const country = toCountryName(tags["addr:country"]);

  const dist = distanceMeters(originLat, originLng, lat, lng);

  if (!isIceCreamShop({ name, categories })) return null;

  return {
    id: `place-${el.type}-${el.id}`,
    name,
    category: getIceCreamLabel({ name, categories }),
    sourceLabel: "Shop",
    lat,
    lng,
    street,
    city,
    region,
    country,
    address: [street, city, region].filter(Boolean).join(", "),
    openingHours: tags.opening_hours || "",
    distanceMeters: dist,
    distanceLabel: dist !== null ? formatDistance(dist) : "",
  };
}

async function queryOverpassFallback({ lat, lng, radiusMeters, signal }) {
  const r = Math.min(Math.max(Number(radiusMeters) || 3200, 200), 25000);
  const nameRegex =
    "ice ?cream|gelat|fro-?yo|frozen yog|soft serve|sorbet|custard|creamery|palet(a|eria)|helad|never.{1,2}a|kulfi|shaved? ice|sno-?w? ?cone|baskin|ben (&|and) jerry|cold stone|dairy queen|sweet cow|salt (&|and) straw";
  const overpassQuery = `
    [out:json][timeout:10];
    (
      nwr["amenity"="ice_cream"](around:${r},${lat},${lng});
      nwr["shop"="ice_cream"](around:${r},${lat},${lng});
      nwr["cuisine"~"ice_cream|frozen_yogurt|gelato"](around:${r},${lat},${lng});
      nwr["amenity"~"^(cafe|fast_food|restaurant)$"]["name"~"${nameRegex}",i](around:${r},${lat},${lng});
      nwr["shop"]["name"~"${nameRegex}",i](around:${r},${lat},${lng});
    );
    out center 100;
  `;

  // Ask every mirror at once and use the first good answer, so one stalled
  // server doesn't hold up the search. The slower requests are then cancelled.
  const race = new AbortController();
  const { signal: reqSignal, cleanup } = createCombinedSignal(signal, 10000);
  const stopRace = () => race.abort();
  reqSignal.addEventListener("abort", stopRace, { once: true });

  try {
    const data = await Promise.any(
      OVERPASS_URLS.map(async (endpoint) => {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          },
          body: `data=${encodeURIComponent(overpassQuery)}`,
          signal: race.signal,
        });
        if (!response.ok) {
          throw new Error(
            `Fallback request failed (${response.status}) at ${endpoint}`
          );
        }
        return response.json();
      })
    );
    const elements = Array.isArray(data?.elements) ? data.elements : [];

    return elements
      .map((el) => normalizeOverpassElement(el, lat, lng))
      .filter(Boolean);
  } catch (err) {
    if (signal?.aborted) {
      throw new DOMException("Search cancelled", "AbortError");
    }
    throw err;
  } finally {
    cleanup();
    race.abort();
  }
}

/** Shops around a point, or null if the service didn't answer. */
async function queryNominatimFallback({ lat, lng, radiusMeters, signal }) {
  const deltaDeg = Math.min(
    Math.max((Number(radiusMeters) || 3200) / 111000, 0.02),
    0.25
  );
  const left = (lng - deltaDeg).toFixed(5);
  const right = (lng + deltaDeg).toFixed(5);
  const top = (lat + deltaDeg).toFixed(5);
  const bottom = (lat - deltaDeg).toFixed(5);

  const params = new URLSearchParams({
    q: "ice cream",
    format: "jsonv2",
    addressdetails: "1",
    extratags: "1",
    limit: "20",
    viewbox: `${left},${top},${right},${bottom}`,
    bounded: "1",
  });

  const { signal: reqSignal, cleanup } = createCombinedSignal(signal, 8000);

  try {
    const response = await fetch(`${NOMINATIM_URL}?${params.toString()}`, {
      headers: {
        Accept: "application/json",
      },
      signal: reqSignal,
    });
    if (!response.ok) return null;

    const items = await response.json();
    if (!Array.isArray(items)) return null;

    return items
      .map((item, idx) => normalizeNominatimItem(item, lat, lng, idx))
      .filter(Boolean);
  } catch (err) {
    if (err?.name === "AbortError" && signal?.aborted) throw err;
    return null;
  } finally {
    cleanup();
  }
}

function normalizeNominatimItem(item, originLat, originLng, index) {
  const lat = Number(item.lat);
  const lng = Number(item.lon);
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null;

  const name =
    item.name ||
    (item.display_name ? item.display_name.split(",")[0].trim() : "") ||
    "Ice Cream Spot";
  const categories = [item.type, ...getOsmLabels(item.extratags || {})];
  if (!isIceCreamShop({ name, categories })) return null;

  const dist = distanceMeters(originLat, originLng, lat, lng);
  const addr = item.address || {};
  const street = [firstHouseNumber(addr.house_number), addr.road]
    .filter(Boolean)
    .join(" ");
  const city = addr.city || addr.town || addr.village || addr.suburb || "";
  const region = addr.state || "";

  return {
    id: item.place_id
      ? `place-nom-${item.place_id}-${index}`
      : `place-nom-${index}-${lat}`,
    name,
    category: getIceCreamLabel({ name, categories }),
    sourceLabel: "Shop",
    lat,
    lng,
    street,
    city,
    region,
    country: addr.country || "",
    address:
      [street, city, region].filter(Boolean).join(", ") ||
      item.display_name ||
      "",
    openingHours: "",
    distanceMeters: dist,
    distanceLabel: dist !== null ? formatDistance(dist) : "",
  };
}

const SAME_SHOP_METERS = 150;
const SAME_SHOP_NAME_SCORE = 0.72;

/**
 * One shop from two sources, even when they spell its name a little differently.
 * Each is { name, street, lat, lng }.
 */
function isRepeat(a, b) {
  if (distanceMeters(a.lat, a.lng, b.lat, b.lng) > SAME_SHOP_METERS) return false;
  if (isSameShopName(a.name, b.name)) return true;
  // "Sweet Scoops" and "Sweet Treats" can be neighbors, so a similar name also
  // needs the same house number
  const [numberA, numberB] = [a, b].map(({ street }) => parseInt(street, 10));
  return (
    numberA === numberB &&
    getSimilarityScore(a.name, b.name) >= SAME_SHOP_NAME_SCORE
  );
}

/** Joins lists from different maps, keeping the first copy of each shop. */
function mergeAndSortResults(...lists) {
  const combined = [];

  for (const item of lists.flat()) {
    const repeat = combined.find((other) => isRepeat(other, item));
    if (!repeat) combined.push({ ...item });
    // Our own list has no opening hours, but the maps often do
    else repeat.openingHours ||= item.openingHours;
  }

  return combined.sort((a, b) => a.distanceMeters - b.distanceMeters);
}

/** Saved shops, measured from where the person is now. */
function measureFrom(shops, { lat, lng }, radiusMeters) {
  return shops
    .map((shop) => {
      const meters = distanceMeters(lat, lng, shop.lat, shop.lng);
      return {
        ...shop,
        distanceMeters: meters,
        distanceLabel: formatDistance(meters),
      };
    })
    .filter((shop) => shop.distanceMeters <= radiusMeters)
    .sort((a, b) => a.distanceMeters - b.distanceMeters);
}

/**
 * Ice cream shops within `radiusMeters` (up to 2 miles), nearest first. Always
 * looks up the full 2 miles and remembers it, so changing the radius or coming
 * back later doesn't need another lookup. `forceRefresh` looks again.
 * `skipOverture` is for searches nobody asked for, to save its few lookups.
 * `isMapArea` is for "Search this area" on the map: it looks up 5 miles instead and
 * never asks Overture, or people exploring empty places would use up its lookups.
 * `onListed` gets the shops from our own US list right away, while the maps are
 * still being asked. It isn't called when there are none.
 */
export async function searchNearbyParlors({
  lat,
  lng,
  radiusMeters = SEARCH_RADIUS_METERS,
  forceRefresh = false,
  skipOverture = false,
  isMapArea = false,
  onListed,
  signal,
}) {
  if (typeof lat !== "number" || typeof lng !== "number") {
    return { results: [] };
  }

  const cache = isMapArea ? mapAreaCache : parlorCache;
  const saved = forceRefresh ? null : cache.get({ lat, lng });
  if (saved) {
    return { results: measureFrom(saved, { lat, lng }, radiusMeters) };
  }

  const lookupMeters = isMapArea ? MAX_MAP_AREA_METERS : SEARCH_RADIUS_METERS;
  const search = { lat, lng, radiusMeters: lookupMeters, signal };

  // 1. Our own list of US shops, and Geoapify with 3,000 free credits a day
  const [listedShops, geoapifyShops] = await Promise.all([
    findListedShops(search).then((listed) => {
      const inRadius = measureFrom(listed || [], { lat, lng }, radiusMeters);
      if (inRadius.length > 0) onListed?.(inRadius);
      return listed;
    }),
    queryGeoapifyPlaces(search).catch(() => null),
  ]);
  if (signal?.aborted) {
    throw new DOMException("Search cancelled", "AbortError");
  }
  let shops = mergeAndSortResults(listedShops || [], geoapifyShops || []);

  // 2. The free OpenStreetMap services, when those find too few
  let osm = { shops: [], answered: false };
  if (shops.length < MIN_PRIMARY_PARLOR_RESULTS) {
    osm = await queryOpenStreetMap(search, shops.length);
    shops = mergeAndSortResults(shops, osm.shops);
  }

  // 3. Overture, only when there's still almost nothing. Our own list comes from
  // it, so there's no point where that list has shops.
  let overtureShops = [];
  const needsOverture =
    !isMapArea &&
    shops.length < MIN_RESULTS_WITHOUT_OVERTURE && !listedShops?.length;
  if (needsOverture && !skipOverture) {
    try {
      overtureShops = await queryOverturePlaces(search);
      shops = mergeAndSortResults(shops, overtureShops);
    } catch (err) {
      if (err?.name === "AbortError" && signal?.aborted) throw err;
    }
  }

  // A search where a service was down is kept only briefly
  const isComplete =
    listedShops !== null &&
    geoapifyShops !== null &&
    (listedShops.length + geoapifyShops.length >= MIN_PRIMARY_PARLOR_RESULTS ||
      osm.answered);
  // Not kept when Overture was skipped, so a search the person asks for can use it
  const skippedOverture = needsOverture && skipOverture;
  if (!skippedOverture && (isComplete || shops.length > 0)) {
    cache.set({ lat, lng }, shops, isComplete ? DAY_MS : 1000 * 60 * 10);
  }

  logSearchDiagnostics({
    lat,
    lng,
    radiusMeters,
    listedCount: listedShops?.length ?? "no answer",
    geoapifyCount: geoapifyShops?.length ?? "no answer",
    osmCount: osm.shops.length,
    overtureCount: overtureShops.length,
    mergedCount: shops.length,
  });

  return { results: measureFrom(shops, { lat, lng }, radiusMeters) };
}

/** Overpass and Nominatim together. `answered` is false if neither replied. */
async function queryOpenStreetMap(search, foundCount) {
  const { signal } = search;
  let overpassShops = null;
  let nominatimShops = null;

  // Overpass can take its full 10 seconds to answer. Give it a short head
  // start, then ask Nominatim too, and only keep waiting if we need more.
  const overpass = new AbortController();
  const stopOverpass = () => overpass.abort();
  signal?.addEventListener("abort", stopOverpass, { once: true });
  if (signal?.aborted) stopOverpass();

  try {
    const overpassSearch = queryOverpassFallback({
      ...search,
      signal: overpass.signal,
    })
      .catch(() => null)
      .then((items) => {
        overpassShops = items;
      });
    await Promise.race([
      overpassSearch,
      new Promise((resolve) => {
        setTimeout(resolve, OVERPASS_HEAD_START_MS);
      }),
    ]);

    const hasEnough = () =>
      foundCount + (overpassShops?.length || 0) + (nominatimShops?.length || 0) >=
      ENOUGH_PARLOR_RESULTS;

    if (!signal?.aborted && !hasEnough()) {
      nominatimShops = await queryNominatimFallback(search);
    }
    if (!hasEnough()) await overpassSearch;
  } finally {
    signal?.removeEventListener("abort", stopOverpass);
    stopOverpass();
  }

  if (signal?.aborted) {
    throw new DOMException("Search cancelled", "AbortError");
  }

  return {
    shops: [...(overpassShops || []), ...(nominatimShops || [])],
    answered: overpassShops !== null || nominatimShops !== null,
  };
}

function isStreetLikeText(value = "") {
  const s = String(value || "").trim();
  if (!s) return false;
  return (
    /^\d+[\w\-]*\s*\/\s*\d*[\w\-]*(\s+\S+)?/.test(s) ||
    /^\d+[\w\-\/]*\s+\S+/.test(s) ||
    /\//.test(s) ||
    STREET_SUFFIX_REGEX.test(s)
  );
}

function buildPhotonFeatureResult(feature, index, fallbackQuery) {
  const [lng, lat] = feature?.geometry?.coordinates || [];
  if (typeof lat !== "number" || typeof lng !== "number") return null;

  const p = feature?.properties || {};
  const rawName = String(p.name || "").trim();
  const houseNumber = firstHouseNumber(p.housenumber || p.house_number);
  const road = String(p.street || p.road || p.pedestrian || "").trim();

  const streetAddress =
    houseNumber && road
      ? `${houseNumber} ${road}`
      : road || houseNumber || (isStreetLikeText(rawName) ? rawName : "");

  const city = String(
    p.city || p.locality || p.district || p.suburb || ""
  ).trim();
  const state = String(p.state || p.county || "").trim();
  const country = String(p.country || "").trim();

  const hasExplicitPlaceName =
    Boolean(rawName) &&
    rawName.toLowerCase() !== streetAddress.toLowerCase() &&
    rawName.toLowerCase() !== road.toLowerCase() &&
    rawName.toLowerCase() !== city.toLowerCase() &&
    !isStreetLikeText(rawName);

  const placeName = hasExplicitPlaceName ? rawName : "";

  const label =
    [
      placeName,
      streetAddress && streetAddress !== placeName ? streetAddress : "",
      city,
      state,
      country,
    ]
      .filter(Boolean)
      .join(", ") || fallbackQuery;

  return {
    id: p.osm_id ? `loc-photon-${p.osm_id}-${index}` : `loc-photon-${index}`,
    name: placeName || streetAddress || city || fallbackQuery,
    placeName,
    categories: getOsmLabels({ ...p.extra, [p.osm_key]: p.osm_value }),
    label,
    streetAddress,
    city,
    state,
    country,
    lat,
    lng,
  };
}

async function queryGeoapifyGeocode(trimmed, signal, near) {
  if (!GEOAPIFY_API_KEY || Date.now() < geoapifyBlockedUntil) {
    return null;
  }

  const params = new URLSearchParams({
    text: trimmed,
    limit: "6",
    format: "json",
    apiKey: GEOAPIFY_API_KEY,
  });
  if (near) params.set("bias", `proximity:${near.lng},${near.lat}`);

  const { signal: reqSignal, cleanup } = createCombinedSignal(signal, 8000);

  try {
    const response = await fetch(
      `${GEOAPIFY_GEOCODE_URL}?${params.toString()}`,
      {
        signal: reqSignal,
      }
    );

    if (!response.ok) {
      const err = new Error(`Geoapify geocode failed (${response.status})`);
      err.status = response.status;
      if (isQuotaOrRateLimitError(err, response.status)) {
        geoapifyBlockedUntil = Date.now() + QUOTA_COOLDOWN_MS;
      }
      throw err;
    }

    const data = await response.json();
    const rows = Array.isArray(data?.results) ? data.results : [];

    return rows
      .map((item, idx) => {
        const lat = Number(item?.lat);
        const lng = Number(item?.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

        const houseNumber = firstHouseNumber(item?.housenumber);
        const road = String(item?.street || "").trim();
        const streetAddress =
          houseNumber && road ? `${houseNumber} ${road}` : road || houseNumber || "";
        const city = String(
          item?.city || item?.suburb || item?.county || ""
        ).trim();
        const state = String(item?.state || "").trim();
        const country = String(item?.country || "").trim();
        const rawName = String(item?.name || "").trim();
        const placeName = rawName && !isStreetLikeText(rawName) ? rawName : "";

        const label =
          String(item?.formatted || "").trim() ||
          [placeName, streetAddress, city, state, country]
            .filter(Boolean)
            .join(", ") ||
          trimmed;

        return {
          id: item?.place_id ? `loc-geo-${item.place_id}-${idx}` : `loc-geo-${idx}`,
          name: placeName || streetAddress || city || trimmed,
          placeName,
          categories: item?.category ? [item.category] : [],
          label,
          streetAddress,
          city,
          state,
          country,
          lat,
          lng,
        };
      })
      .filter(Boolean);
  } catch (err) {
    if (err?.name === "AbortError" && signal?.aborted) throw err;
    if (isQuotaOrRateLimitError(err)) {
      geoapifyBlockedUntil = Date.now() + QUOTA_COOLDOWN_MS;
    }
    return null;
  } finally {
    cleanup();
  }
}

async function queryPhotonGeocode(trimmed, signal, near) {
  const params = new URLSearchParams({
    q: trimmed,
    limit: "6",
  });
  if (near) {
    params.set("lat", String(near.lat));
    params.set("lon", String(near.lng));
  }

  const { signal: reqSignal, cleanup } = createCombinedSignal(signal, 6000);
  try {
    const response = await fetch(`${PHOTON_URL}?${params.toString()}`, {
      signal: reqSignal,
    });
    if (!response.ok) {
      return [];
    }

    const data = await response.json();
    const features = Array.isArray(data?.features) ? data.features : [];
    return features
      .map((f, index) => buildPhotonFeatureResult(f, index, trimmed))
      .filter(Boolean);
  } catch (err) {
    if (err?.name === "AbortError" && signal?.aborted) throw err;
    return [];
  } finally {
    cleanup();
  }
}

async function queryNominatimGeocode(trimmed, signal, near) {
  const params = new URLSearchParams({
    q: trimmed,
    format: "jsonv2",
    addressdetails: "1",
    limit: "6",
  });
  if (near) {
    // Prefers this area (about 15 miles around) without excluding others
    const { lat, lng } = near;
    params.set(
      "viewbox",
      [lng - 0.25, lat + 0.25, lng + 0.25, lat - 0.25].join(",")
    );
  }

  const { signal: reqSignal, cleanup } = createCombinedSignal(signal, 6000);
  try {
    const response = await fetch(`${NOMINATIM_URL}?${params.toString()}`, {
      headers: { Accept: "application/json" },
      signal: reqSignal,
    });
    if (!response.ok) return [];

    const rows = await response.json();
    if (!Array.isArray(rows)) return [];

    return rows
      .map((item, idx) => {
        const lat = Number.parseFloat(item?.lat);
        const lng = Number.parseFloat(item?.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

        const addr = item?.address || {};
        const houseNumber = firstHouseNumber(addr.house_number);
        const road = String(addr.road || addr.pedestrian || "").trim();
        const streetAddress =
          houseNumber && road
            ? `${houseNumber} ${road}`
            : road || houseNumber || "";

        const city = String(
          addr.city || addr.town || addr.village || addr.suburb || ""
        ).trim();
        const state = String(addr.state || "").trim();
        const country = String(addr.country || "").trim();

        const rawItemName = String(item?.name || "").trim();
        const firstPart = String(item?.display_name || "")
          .split(",")[0]
          .trim();
        const candidateName = rawItemName || firstPart;
        const hasExplicitPlaceName =
          Boolean(candidateName) &&
          candidateName.toLowerCase() !== streetAddress.toLowerCase() &&
          candidateName.toLowerCase() !== road.toLowerCase() &&
          candidateName.toLowerCase() !== city.toLowerCase() &&
          !isStreetLikeText(candidateName);

        const placeName = hasExplicitPlaceName ? candidateName : "";
        const label =
          [
            placeName,
            streetAddress && streetAddress !== placeName ? streetAddress : "",
            city,
            state,
            country,
          ]
            .filter(Boolean)
            .join(", ") || String(item?.display_name || trimmed);

        return {
          id: item?.place_id
            ? `loc-nom-${item.place_id}-${idx}`
            : `loc-nom-${idx}`,
          name: placeName || streetAddress || city || trimmed,
          placeName,
          categories: getOsmLabels({ [item?.category]: item?.type }),
          label,
          streetAddress,
          city,
          state,
          country,
          lat,
          lng,
        };
      })
      .filter(Boolean);
  } catch (err) {
    if (err?.name === "AbortError" && signal?.aborted) throw err;
    return [];
  } finally {
    cleanup();
  }
}

async function fetchReverseJson(url, signal) {
  const { signal: reqSignal, cleanup } = createCombinedSignal(signal, 6000);
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: reqSignal,
    });
    return response.ok ? await response.json() : null;
  } catch (err) {
    if (err?.name === "AbortError" && signal?.aborted) throw err;
    return null;
  } finally {
    cleanup();
  }
}

/** Closest known street address to a map point, or null if none is found. */
export async function reverseGeocodeAddress({ lat, lng, signal }) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  if (GEOAPIFY_API_KEY && Date.now() >= geoapifyBlockedUntil) {
    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lng),
      format: "json",
      apiKey: GEOAPIFY_API_KEY,
    });
    const data = await fetchReverseJson(
      `${GEOAPIFY_REVERSE_URL}?${params.toString()}`,
      signal
    );
    const row = data?.results?.[0];
    if (row?.street) {
      return {
        street: [firstHouseNumber(row.housenumber), row.street].filter(Boolean).join(" "),
        city: row.city || row.suburb || row.county || "",
        country: row.country || "",
      };
    }
  }

  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lng),
    format: "jsonv2",
    addressdetails: "1",
  });
  const data = await fetchReverseJson(
    `${NOMINATIM_REVERSE_URL}?${params.toString()}`,
    signal
  );
  const addr = data?.address;
  const road = addr?.road || addr?.pedestrian;
  if (!road) return null;
  return {
    street: [firstHouseNumber(addr.house_number), road].filter(Boolean).join(" "),
    city: addr.city || addr.town || addr.village || addr.suburb || "",
    country: addr.country || "",
  };
}

/**
 * `near` ({ lat, lng }) puts places around that point first. Set `asYouType` for
 * suggestions while typing, which Nominatim's rules don't allow, so it's skipped.
 */
export async function geocodeLocationQuery(
  text,
  signal,
  near = null,
  { asYouType = false } = {}
) {
  const trimmed = (text || "").trim();
  if (!trimmed) return null;

  // `near` is rounded to about 6 miles, which is plenty for ordering results
  const cacheKey = [
    trimmed.toLowerCase(),
    near ? `${near.lat.toFixed(1)},${near.lng.toFixed(1)}` : "",
    asYouType ? "typing" : "",
  ].join("|");
  const saved = geocodeCache.get(cacheKey);
  if (saved) return saved;

  const places = await lookUpLocation(trimmed, signal, near, asYouType);
  if (places.length > 0) geocodeCache.set(cacheKey, places, DAY_MS * 7);
  return places;
}

async function lookUpLocation(trimmed, signal, near, asYouType) {
  // 1. Primary: Geoapify Geocoding
  const geoapifyItems = await queryGeoapifyGeocode(trimmed, signal, near);
  if (Array.isArray(geoapifyItems) && geoapifyItems.length > 0) {
    return geoapifyItems.slice(0, 8);
  }

  // 2. Last resort (OSM): Photon + Nominatim
  const photonItems = await queryPhotonGeocode(trimmed, signal, near);
  const nominatimItems = asYouType
    ? []
    : await queryNominatimGeocode(trimmed, signal, near);

  const seen = new Set();
  const merged = [];
  for (const item of [...photonItems, ...nominatimItems]) {
    const key = `${item.name.toLowerCase()}|${(item.streetAddress || "").toLowerCase()}|${(item.lat || 0).toFixed(4)}|${(item.lng || 0).toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }

  return merged.slice(0, 8);
}

/**
 * Shops matching a typed name: our US list first, then the map's. The map isn't
 * asked when enough listed shops match close by. `onListed` gets the listed shops
 * right away when the map is still to be asked. Our list is US only, so elsewhere
 * the map's shops come first and a few listed ones after them.
 */
export async function searchPlacesByName(
  text,
  { signal, near = null, asYouType = false, onListed } = {}
) {
  const listed = await searchListedShops(text, near, signal);
  const closeMatches = listed.filter(
    (place) =>
      near &&
      place.isExact &&
      distanceMeters(near.lat, near.lng, place.lat, place.lng) <=
        CLOSE_MATCH_METERS
  );
  const mapFirst = !isInUS();
  if (!mapFirst && closeMatches.length >= ENOUGH_CLOSE_MATCHES) return listed;

  if (!mapFirst && listed.length > 0) onListed?.(listed);
  if (asYouType) {
    await new Promise((resolve) => {
      setTimeout(resolve, MAP_TYPING_PAUSE_MS);
    });
    if (signal?.aborted) {
      throw new DOMException("Search cancelled", "AbortError");
    }
  }
  let onMap;
  try {
    onMap =
      (await geocodeLocationQuery(text, signal, near, { asYouType })) || [];
  } catch (error) {
    // Better the US shops than nothing
    if (!mapFirst || signal?.aborted || listed.length === 0) throw error;
    onMap = [];
  }
  const isListed = (place) =>
    listed.some((shop) =>
      isRepeat(
        { ...shop, street: shop.streetAddress },
        { ...place, name: place.placeName, street: place.streetAddress }
      )
    );
  const onlyOnMap = onMap.filter((place) => !isListed(place));
  if (!mapFirst || onlyOnMap.length === 0) return [...listed, ...onlyOnMap];
  const exact = listed.filter((shop) => shop.isExact);
  return [...onlyOnMap, ...exact.slice(0, MAX_LISTED_ABROAD)];
}
