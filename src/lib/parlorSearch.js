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
const MIN_PRIMARY_PARLOR_RESULTS = 5;
const ENOUGH_PARLOR_RESULTS = 8;
const OVERPASS_HEAD_START_MS = 2500;

let geoapifyBlockedUntil = 0;
let overtureBlockedUntil = 0;

const ICE_CREAM_KEYWORDS = [
  "ice cream",
  "ice_cream",
  "ice_cream_dessert",
  "desserts",
  "desserts_and_ice_cream",
  "ice cream and dessert",
  "sweet cow",
  "ice_cream_and_desserts",
  "gelato",
  "gelateria",
  "frozen yogurt",
  "frozen_yogurt",
  "froyo",
  "soft serve",
  "soft_serve",
  "sorbet",
  "sherbet",
  "sundae",
  "custard",
  "frozen custard",
  "paleta",
  "paletas",
  "kulfi",
  "dondurma",
  "italian ice",
  "snow cone",
  "shaved ice",
  "rolled ice cream",
  "creamery",
  "parlor",
  "parlour",
  "scoop",
  "cone",
  "icecream",
];

const NON_SCOOP_BLOCK_REGEX =
  /\b(burger|burgers|chipotle|taco|tacos|burrito|burritos|quesadilla|mexican\s+restaurant|pizza|pizzeria|sushi|ramen|pho|bbq|barbecue|steak|steakhouse|wing|wings|sandwich|sandwiches|sub|subs|hoagie|deli|donut|donuts|doughnut|doughnuts|bagel|bagels|coffee|cafe|café|espresso|tea\s+house|brewery|brewpub|cocktail|bar\b|pub\b|tavern|winery|salad|poke|noodle|dumpling|thai\s+restaurant|indian\s+restaurant|chinese\s+restaurant|italian\s+restaurant|vegetarian\s+restaurant)\b/i;

const STREET_SUFFIX_REGEX =
  /\b(st|street|ave|avenue|blvd|boulevard|rd|road|dr|drive|ln|lane|way|pl|place|ct|court|pkwy|parkway|cir|circle|ter|terrace|pde|parade|cres|crescent|esp|esplanade|qy|quay|hwy|highway|walk|grove|rise|mews|sq|square|alley|arcade|bnd|bend|cl|close|cct|circuit|pk|park|tce|trce)\b/i;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

export function distanceMeters(lat1, lng1, lat2, lng2) {
  if (
    typeof lat1 !== "number" ||
    typeof lng1 !== "number" ||
    typeof lat2 !== "number" ||
    typeof lng2 !== "number"
  ) {
    return null;
  }
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistance(meters) {
  if (typeof meters !== "number" || Number.isNaN(meters)) return "";
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  const miles = meters / 1609.344;
  return `${miles.toFixed(1)} mi`;
}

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

function looksLikeIceCreamSpot({
  name = "",
  primaryCategory = "",
  hierarchy = [],
  basicCategory = "",
}) {
  const haystack = [
    name,
    primaryCategory,
    basicCategory,
    ...(Array.isArray(hierarchy) ? hierarchy : []),
  ]
    .join(" ")
    .replaceAll("_", " ")
    .toLowerCase();

  if (!haystack.trim()) return false;

  if (NON_SCOOP_BLOCK_REGEX.test(haystack)) {
    return false;
  }

  return (
    ICE_CREAM_KEYWORDS.some((kw) =>
      haystack.includes(kw.replaceAll("_", " "))
    ) || /\b(dessert|bakery|pastry|confectionery|sweet)\b/i.test(haystack)
  );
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
    String(p.name || p.address_line1 || "").trim() || "Ice Cream Parlor";
  const categories = Array.isArray(p.categories) ? p.categories : [];
  const primaryCategory =
    String(categories[0] || "catering.ice_cream")
      .split(".")
      .pop()
      .replaceAll("_", " ") || "Ice Cream Parlor";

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

  if (NON_SCOOP_BLOCK_REGEX.test(`${name} ${primaryCategory}`)) {
    return null;
  }

  return {
    id: p.place_id || `geoapify-${index}-${spotLat}-${spotLng}`,
    name,
    category: primaryCategory,
    basicCategory: "ice_cream",
    hierarchy: categories,
    sourceLabel: "Parlor",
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
    _matchesParlor: true,
  };
}

async function queryGeoapifyPlaces({ lat, lng, radiusMeters, signal }) {
  if (!GEOAPIFY_API_KEY || Date.now() < geoapifyBlockedUntil) {
    return [];
  }

  const clampedRadius = Math.min(
    Math.max(Number(radiusMeters) || 3200, 100),
    25000
  );
  const params = new URLSearchParams({
    categories: "catering.ice_cream",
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
    taxonomy.primary ||
    props.basic_category ||
    props.category ||
    "Ice Cream & Dessert";
  const hierarchy = Array.isArray(taxonomy.hierarchy)
    ? taxonomy.hierarchy
    : Array.isArray(taxonomy.alternate)
      ? taxonomy.alternate
      : [];
  const basicCategory = props.basic_category || props.category || "";

  const name =
    props.names?.primary ||
    props.names?.common?.[0]?.value ||
    props.name ||
    "Ice Cream Parlor";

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

  return {
    id: feature?.id || props.id || `spot-${index}-${lat}-${lng}`,
    name,
    category: String(primaryCategory).replaceAll("_", " "),
    basicCategory,
    hierarchy,
    sourceLabel: "Parlor",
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
    _matchesParlor: looksLikeIceCreamSpot({
      name,
      primaryCategory,
      hierarchy,
      basicCategory,
    }),
  };
}

async function queryOverturePlaces({ lat, lng, radiusMeters, signal }) {
  if (!OVERTURE_API_KEY || Date.now() < overtureBlockedUntil) {
    return { rawNormalized: [], matched: [] };
  }

  const clampedRadius = Math.min(
    Math.max(Number(radiusMeters) || 3200, 100),
    25000
  );
  const params = new URLSearchParams({
    lat: String(lat),
    lng: String(lng),
    radius: String(clampedRadius),
    taxonomy: "food_and_drink",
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
        overtureBlockedUntil = Date.now() + QUOTA_COOLDOWN_MS;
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

    const normalized = rawItems
      .map((feat, idx) => normalizeOvertureFeature(feat, lat, lng, idx))
      .filter((item) => item.lat !== null && item.lng !== null);

    return {
      rawNormalized: normalized,
      matched: normalized.filter((item) => item._matchesParlor),
    };
  } catch (err) {
    if (isQuotaOrRateLimitError(err)) {
      overtureBlockedUntil = Date.now() + QUOTA_COOLDOWN_MS;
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
  const amenity = tags.amenity || tags.shop || "ice_cream";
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

  if (NON_SCOOP_BLOCK_REGEX.test(`${name} ${amenity}`)) {
    return null;
  }

  return {
    id: `place-${el.type}-${el.id}`,
    name,
    category: amenity.replaceAll("_", " "),
    basicCategory: amenity,
    sourceLabel: "Parlor",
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
    _matchesParlor: true,
  };
}

async function queryOverpassFallback({ lat, lng, radiusMeters, signal }) {
  const r = Math.min(Math.max(Number(radiusMeters) || 3200, 200), 25000);
  const overpassQuery = `
    [out:json][timeout:10];
    (
      node["amenity"="ice_cream"](around:${r},${lat},${lng});
      way["amenity"="ice_cream"](around:${r},${lat},${lng});
      node["shop"="ice_cream"](around:${r},${lat},${lng});
      way["shop"="ice_cream"](around:${r},${lat},${lng});
      node["name"~"(ice cream|gelato|gelateria|froyo|frozen yogurt|soft serve|sorbet|custard|creamery|parlor|parlour|scoop|paleta|kulfi|sweet cow)",i](around:${r},${lat},${lng});
      way["name"~"(ice cream|gelato|gelateria|froyo|frozen yogurt|soft serve|sorbet|custard|creamery|parlor|parlour|scoop|paleta|kulfi|sweet cow)",i](around:${r},${lat},${lng});
    );
    out center 50;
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

async function queryNominatimFallback({
  lat,
  lng,
  radiusMeters,
  query = "",
  signal,
}) {
  const deltaDeg = Math.min(
    Math.max((Number(radiusMeters) || 3200) / 111000, 0.02),
    0.25
  );
  const left = (lng - deltaDeg).toFixed(5);
  const right = (lng + deltaDeg).toFixed(5);
  const top = (lat + deltaDeg).toFixed(5);
  const bottom = (lat - deltaDeg).toFixed(5);

  const terms =
    query && query.trim()
      ? [`${query.trim()} ice cream`, "Sweet Cow ice cream"]
      : ["ice cream", "Sweet Cow ice cream"];

  const allItems = [];

  for (const searchTerm of terms) {
    const params = new URLSearchParams({
      q: searchTerm,
      format: "jsonv2",
      addressdetails: "1",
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

      if (!response.ok) continue;

      const items = await response.json();
      if (!Array.isArray(items)) continue;

      for (let idx = 0; idx < items.length; idx += 1) {
        const item = items[idx];
        const spotLat = Number(item.lat);
        const spotLng = Number(item.lon);
        if (Number.isNaN(spotLat) || Number.isNaN(spotLng)) continue;

        const dist = distanceMeters(lat, lng, spotLat, spotLng);
        const addr = item.address || {};
        const name =
          item.name ||
          (item.display_name ? item.display_name.split(",")[0].trim() : "") ||
          "Ice Cream Spot";
        const street = [firstHouseNumber(addr.house_number), addr.road]
          .filter(Boolean)
          .join(" ");
        const city =
          addr.city || addr.town || addr.village || addr.suburb || "";
        const region = addr.state || "";

        if (NON_SCOOP_BLOCK_REGEX.test(`${name} ${item.type || ""}`)) {
          continue;
        }

        allItems.push({
          id: item.place_id
            ? `place-nom-${item.place_id}-${idx}`
            : `place-nom-${idx}-${spotLat}`,
          name,
          category: (item.type || item.category || "Ice Cream").replaceAll(
            "_",
            " "
          ),
          basicCategory: item.type || "ice_cream",
          sourceLabel: "Parlor",
          lat: spotLat,
          lng: spotLng,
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
          _matchesParlor: true,
        });
      }
    } catch (err) {
      if (err?.name === "AbortError" && signal?.aborted) throw err;
    } finally {
      cleanup();
    }
  }

  return allItems;
}

function mergeAndSortResults(primaryList, fallbackList) {
  const seen = new Set();
  const combined = [];

  for (const item of [...primaryList, ...fallbackList]) {
    const key = `${item.name.toLowerCase().trim()}|${(item.lat || 0).toFixed(4)}|${(item.lng || 0).toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push(item);
  }

  return combined.sort((a, b) => {
    const da =
      typeof a.distanceMeters === "number"
        ? a.distanceMeters
        : Number.POSITIVE_INFINITY;
    const db =
      typeof b.distanceMeters === "number"
        ? b.distanceMeters
        : Number.POSITIVE_INFINITY;
    return da - db;
  });
}

export async function searchNearbyParlors({
  lat,
  lng,
  radiusMeters = 3200,
  query = "",
  signal,
}) {
  if (typeof lat !== "number" || typeof lng !== "number") {
    return { results: [] };
  }

  let primaryResults = [];
  let overtureRawNormalized = [];
  let primarySucceeded = false;

  // 1. Primary: Geoapify Places
  try {
    const geoapifyItems = await queryGeoapifyPlaces({
      lat,
      lng,
      radiusMeters,
      signal,
    });
    if (geoapifyItems.length > 0) {
      primaryResults = mergeAndSortResults(primaryResults, geoapifyItems);
      primarySucceeded = true;
    }
  } catch (err) {
    if (err?.name === "AbortError" && signal?.aborted) throw err;
  }

  // 2. Secondary (if configured & not cooled down): Overture Places
  try {
    const overturePayload = await queryOverturePlaces({
      lat,
      lng,
      radiusMeters,
      signal,
    });
    overtureRawNormalized = overturePayload.rawNormalized;
    if (overturePayload.matched.length > 0) {
      primaryResults = mergeAndSortResults(
        primaryResults,
        overturePayload.matched
      );
      primarySucceeded = true;
    }
  } catch (err) {
    if (err?.name === "AbortError" && signal?.aborted) throw err;
  }

  // 3. Last resort (OSM): Overpass & Nominatim only when primary sources yield too few spots
  let overpassResults = [];
  let nominatimResults = [];

  if (primaryResults.length < MIN_PRIMARY_PARLOR_RESULTS) {
    // Overpass can take its full 10 seconds to answer. Give it a short head
    // start, then ask Nominatim too, and only keep waiting if we need more.
    const overpass = new AbortController();
    const stopOverpass = () => overpass.abort();
    signal?.addEventListener("abort", stopOverpass, { once: true });
    if (signal?.aborted) stopOverpass();

    try {
      const overpassSearch = queryOverpassFallback({
        lat,
        lng,
        radiusMeters,
        signal: overpass.signal,
      })
        .catch(() => [])
        .then((items) => {
          overpassResults = items;
        });
      await Promise.race([
        overpassSearch,
        new Promise((resolve) => {
          setTimeout(resolve, OVERPASS_HEAD_START_MS);
        }),
      ]);

      const countResults = () =>
        primaryResults.length + overpassResults.length + nominatimResults.length;

      if (!signal?.aborted && countResults() < ENOUGH_PARLOR_RESULTS) {
        nominatimResults = await queryNominatimFallback({
          lat,
          lng,
          radiusMeters,
          query,
          signal,
        });
      }
      if (countResults() < ENOUGH_PARLOR_RESULTS) await overpassSearch;
    } finally {
      signal?.removeEventListener("abort", stopOverpass);
      stopOverpass();
    }

    if (signal?.aborted) {
      throw new DOMException("Search cancelled", "AbortError");
    }
  }

  const fallbackCombined = mergeAndSortResults(overpassResults, nominatimResults);
  const normalizedQuery = query.trim().toLowerCase();

  const merged = mergeAndSortResults(primaryResults, fallbackCombined).filter(
    (item) => {
      if (!normalizedQuery) return true;
      const hierarchyText = Array.isArray(item.hierarchy)
        ? item.hierarchy.join(" ")
        : "";
      return [item.name, item.category, hierarchyText, item.address, item.city]
        .join(" ")
        .toLowerCase()
        .includes(normalizedQuery);
    }
  );

  logSearchDiagnostics({
    lat,
    lng,
    radiusMeters,
    query,
    primarySucceeded,
    primaryCount: primaryResults.length,
    overtureRawCount: overtureRawNormalized.length,
    overpassCount: overpassResults.length,
    nominatimCount: nominatimResults.length,
    mergedCount: merged.length,
  });

  return { results: merged };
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
    label,
    streetAddress,
    city,
    state,
    country,
    lat,
    lng,
  };
}

async function queryGeoapifyGeocode(trimmed, signal) {
  if (!GEOAPIFY_API_KEY || Date.now() < geoapifyBlockedUntil) {
    return null;
  }

  const params = new URLSearchParams({
    text: trimmed,
    limit: "6",
    format: "json",
    apiKey: GEOAPIFY_API_KEY,
  });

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

async function queryPhotonGeocode(trimmed, signal) {
  const params = new URLSearchParams({
    q: trimmed,
    limit: "6",
  });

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

async function queryNominatimGeocode(trimmed, signal) {
  const params = new URLSearchParams({
    q: trimmed,
    format: "jsonv2",
    addressdetails: "1",
    limit: "6",
  });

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

export async function geocodeLocationQuery(text, signal) {
  const trimmed = (text || "").trim();
  if (!trimmed) return null;

  // 1. Primary: Geoapify Geocoding
  const geoapifyItems = await queryGeoapifyGeocode(trimmed, signal);
  if (Array.isArray(geoapifyItems) && geoapifyItems.length > 0) {
    return geoapifyItems.slice(0, 8);
  }

  // 2. Last resort (OSM): Photon + Nominatim
  const photonItems = await queryPhotonGeocode(trimmed, signal);
  const nominatimItems = await queryNominatimGeocode(trimmed, signal);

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

export async function suggestParlorLocations({
  query = "",
  lat = null,
  lng = null,
  radiusMeters = 3200,
  signal,
}) {
  const trimmed = String(query || "").trim();

  const geoResults = trimmed ? await geocodeLocationQuery(trimmed, signal) : [];
  const safeGeo = Array.isArray(geoResults) ? geoResults : [];

  const hasExplicitCoords =
    typeof lat === "number" &&
    Number.isFinite(lat) &&
    typeof lng === "number" &&
    Number.isFinite(lng);

  let nearbySpots = [];
  if (hasExplicitCoords) {
    try {
      const payload = await searchNearbyParlors({
        lat,
        lng,
        radiusMeters,
        query: trimmed,
        signal,
      });
      nearbySpots = Array.isArray(payload?.results) ? payload.results : [];
    } catch (err) {
      if (err?.name === "AbortError" && signal?.aborted) throw err;
      nearbySpots = [];
    }
  }

  const normalizedSpots = nearbySpots.map((spot, idx) => {
    const spotName = String(spot.name || "").trim();
    const streetAddress = String(spot.street || "").trim();
    const city = String(spot.city || "").trim();
    const country = String(spot.country || "").trim();
    const label = [spotName, streetAddress, city, country]
      .filter(Boolean)
      .join(", ");

    return {
      id: spot.id ? `${spot.id}-${idx}` : `nearby-sug-${idx}`,
      name: spotName || streetAddress || city || trimmed,
      placeName: spotName,
      label,
      streetAddress,
      city,
      country,
      lat: spot.lat,
      lng: spot.lng,
      isSuggestedParlor: true,
    };
  });

  const seen = new Set();
  const combined = [];

  for (const item of [...safeGeo, ...normalizedSpots]) {
    const titleKey = String(item.placeName || item.name || "")
      .trim()
      .toLowerCase();
    const streetKey = String(item.streetAddress || "").trim().toLowerCase();
    const coordKey =
      typeof item.lat === "number" && typeof item.lng === "number"
        ? `${item.lat.toFixed(4)},${item.lng.toFixed(4)}`
        : "";
    const dedupeKey = `${titleKey}|${streetKey}|${coordKey}`;
    if (!dedupeKey.replace(/\|/g, "") || seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    combined.push(item);
  }

  return combined.slice(0, 8);
}