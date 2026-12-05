const OVERTURE_API_KEY = import.meta.env.VITE_OVERTURE_API_KEY || "";
const OVERTURE_PLACES_URL = "https://api.overturemapsapi.com/places";
const OVERPASS_URLS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const PHOTON_URL = "https://photon.komoot.io/api/";

const ICE_CREAM_KEYWORDS = [
  "ice cream",
  "ice_cream",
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
  "kulfi",
  "rolled ice cream",
  "creamery",
  "parlor",
  "parlour",
  "dessert",
  "desserts",
  "sweet",
  "sweets",
  "scoop",
  "cone",
  "bakery",
  "pastry",
  "cafe",
  "café",
  "coffee",
  "waffle",
  "candy",
  "chocolate",
  "confectionery",
];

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

  return ICE_CREAM_KEYWORDS.some((kw) =>
    haystack.includes(kw.replaceAll("_", " "))
  );
}

function normalizeOvertureFeature(feature, originLat, originLng, index) {
  const coords =
    feature?.geometry?.coordinates ||
    (typeof feature?.longitude === "number" && typeof feature?.latitude === "number"
      ? [feature.longitude, feature.latitude]
      : null);
  const lng = typeof coords?.[0] === "number" ? coords[0] : null;
  const lat = typeof coords?.[1] === "number" ? coords[1] : null;

  const props = feature?.properties || feature || {};
  const taxonomy = props.taxonomy || {};
  const primaryCategory =
    taxonomy.primary ||
    props.basic_category ||
    props.category ||
    "Ice Cream & Dessert";
  const hierarchy = Array.isArray(taxonomy.hierarchy) ? taxonomy.hierarchy : [];
  const basicCategory = props.basic_category || props.category || "";

  const name =
    props.names?.primary ||
    props.names?.common?.[0]?.value ||
    props.name ||
    "Ice Cream Parlor";

  const addressObj = Array.isArray(props.addresses) ? props.addresses[0] : null;
  const street = addressObj?.freeform || addressObj?.street || props.address || "";
  const city = addressObj?.locality || addressObj?.city || "";
  const region = addressObj?.region || "";
  const country = addressObj?.country || "";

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
    id: feature?.id || props.id || `overture-${index}-${lat}-${lng}`,
    name,
    category: String(primaryCategory).replaceAll("_", " "),
    basicCategory,
    hierarchy,
    source: "overture",
    sourceLabel: "Overture",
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

async function queryOverturePlaces({ lat, lng, radiusMeters, query = "", signal }) {
  if (!OVERTURE_API_KEY) {
    return [];
  }

  const clampedRadius = Math.min(Math.max(Number(radiusMeters) || 3200, 100), 25000);
  const params = new URLSearchParams({
    lat: String(lat),
    lng: String(lng),
    radius: String(clampedRadius),
    taxonomy: "food_and_drink",
    format: "geojson",
    limit: "100",
  });

  if (query && query.trim().length >= 2) {
    params.set("name_prefix", query.trim());
  }

  const { signal: reqSignal, cleanup } = createCombinedSignal(signal, 12000);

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
      throw new Error(`Overture Places request failed (${response.status})`);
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

    if (query && query.trim()) {
      return normalized;
    }

    const matched = normalized.filter((item) => item._matchesParlor);
    return matched.length > 0 ? matched : normalized.slice(0, 20);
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
  const street = [tags["addr:housenumber"], tags["addr:street"]]
    .filter(Boolean)
    .join(" ");
  const city = tags["addr:city"] || tags["addr:suburb"] || "";
  const region = tags["addr:state"] || "";
  const country = tags["addr:country"] || "";

  const dist = distanceMeters(originLat, originLng, lat, lng);

  return {
    id: `osm-${el.type}-${el.id}`,
    name,
    category: amenity.replaceAll("_", " "),
    basicCategory: amenity,
    source: "osm",
    sourceLabel: "OSM",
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
  const overpassQuery = `
    [out:json][timeout:10];
    (
      node["amenity"="ice_cream"](around:${r},${lat},${lng});
      way["amenity"="ice_cream"](around:${r},${lat},${lng});
      node["shop"="ice_cream"](around:${r},${lat},${lng});
      way["shop"="ice_cream"](around:${r},${lat},${lng});
      node["shop"="pastry"](around:${r},${lat},${lng});
      way["shop"="pastry"](around:${r},${lat},${lng});
      node["shop"="confectionery"](around:${r},${lat},${lng});
      way["shop"="confectionery"](around:${r},${lat},${lng});
      node["name"~"(ice cream|gelato|gelateria|froyo|frozen yogurt|soft serve|sorbet|custard|creamery|parlor|parlour|scoop|dessert|bakery)",i](around:${r},${lat},${lng});
      way["name"~"(ice cream|gelato|gelateria|froyo|frozen yogurt|soft serve|sorbet|custard|creamery|parlor|parlour|scoop|dessert|bakery)",i](around:${r},${lat},${lng});
    );
    out center 50;
  `;

  let lastError = null;

  for (const endpoint of OVERPASS_URLS) {
    const { signal: reqSignal, cleanup } = createCombinedSignal(signal, 10000);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        },
        body: `data=${encodeURIComponent(overpassQuery)}`,
        signal: reqSignal,
      });

      const rawText = await response.text();
      if (!response.ok) {
        lastError = new Error(
          `Overpass fallback failed (${response.status}) at ${endpoint}`
        );
        continue;
      }

      const data = JSON.parse(rawText);
      const elements = Array.isArray(data?.elements) ? data.elements : [];

      return elements
        .map((el) => normalizeOverpassElement(el, lat, lng))
        .filter(Boolean);
    } catch (err) {
      if (err?.name === "AbortError" && signal?.aborted) {
        throw err;
      }
      lastError = err;
    } finally {
      cleanup();
    }
  }

  throw lastError || new Error("All Overpass fallback endpoints failed");
}

async function queryNominatimFallback({ lat, lng, radiusMeters, query = "", signal }) {
  const deltaDeg = Math.min(
    Math.max((Number(radiusMeters) || 3200) / 111000, 0.02),
    0.25
  );
  const left = (lng - deltaDeg).toFixed(5);
  const right = (lng + deltaDeg).toFixed(5);
  const top = (lat + deltaDeg).toFixed(5);
  const bottom = (lat - deltaDeg).toFixed(5);

  const searchTerm =
    query && query.trim() ? `${query.trim()} ice cream` : "ice cream";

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

    if (!response.ok) {
      return [];
    }

    const items = await response.json();
    if (!Array.isArray(items)) return [];

    return items
      .map((item, idx) => {
        const spotLat = Number(item.lat);
        const spotLng = Number(item.lon);
        if (Number.isNaN(spotLat) || Number.isNaN(spotLng)) return null;

        const dist = distanceMeters(lat, lng, spotLat, spotLng);
        const addr = item.address || {};
        const name =
          item.name ||
          (item.display_name ? item.display_name.split(",")[0].trim() : "") ||
          "Ice Cream Spot";
        const street = [addr.house_number, addr.road].filter(Boolean).join(" ");
        const city = addr.city || addr.town || addr.village || addr.suburb || "";
        const region = addr.state || "";

        return {
          id: item.place_id ? `nom-${item.place_id}` : `nom-${idx}-${spotLat}`,
          name,
          category: (item.type || item.category || "Ice Cream").replaceAll("_", " "),
          basicCategory: item.type || "ice_cream",
          source: "osm",
          sourceLabel: "OSM",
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
    return { results: [], sourceUsed: "none" };
  }

  let overtureResults = [];
  let overtureSucceeded = false;

  try {
    overtureResults = await queryOverturePlaces({
      lat,
      lng,
      radiusMeters,
      query,
      signal,
    });
    overtureSucceeded = true;
  } catch (err) {
    if (err?.name === "AbortError" && signal?.aborted) throw err;
  }

  let osmResults = [];
  if (!overtureSucceeded || overtureResults.length < 3) {
    try {
      osmResults = await queryOverpassFallback({
        lat,
        lng,
        radiusMeters,
        signal,
      });
    } catch (err) {
      if (err?.name === "AbortError" && signal?.aborted) throw err;
    }

    if (overtureResults.length + osmResults.length < 3) {
      const nominatimResults = await queryNominatimFallback({
        lat,
        lng,
        radiusMeters,
        query,
        signal,
      });
      osmResults = mergeAndSortResults(osmResults, nominatimResults);
    }
  }

  const normalizedQuery = query.trim().toLowerCase();
  const merged = mergeAndSortResults(overtureResults, osmResults).filter((item) => {
    if (!normalizedQuery) return true;
    const hierarchyText = Array.isArray(item.hierarchy)
      ? item.hierarchy.join(" ")
      : "";
    return [item.name, item.category, hierarchyText, item.address]
      .join(" ")
      .toLowerCase()
      .includes(normalizedQuery);
  });

  const sourceUsed =
    overtureResults.length > 0 && osmResults.length > 0
      ? "overture+osm"
      : overtureResults.length > 0
        ? "overture"
        : osmResults.length > 0
          ? "osm"
          : "none";

  return { results: merged, sourceUsed };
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
  const houseNumber = String(p.housenumber || p.house_number || "").trim();
  const road = String(p.street || p.road || p.pedestrian || "").trim();

  const streetAddress =
    houseNumber && road
      ? `${houseNumber} ${road}`
      : road ||
        houseNumber ||
        (isStreetLikeText(rawName) ? rawName : "");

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
    id: p.osm_id ? `photon-${p.osm_id}` : `photon-${index}`,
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
        const houseNumber = String(addr.house_number || "").trim();
        const road = String(addr.road || addr.pedestrian || "").trim();
        const streetAddress =
          houseNumber && road ? `${houseNumber} ${road}` : road || houseNumber || "";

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
          id: item?.place_id ? `nom-geo-${item.place_id}` : `nom-geo-${idx}`,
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

export async function geocodeLocationQuery(text, signal) {
  const trimmed = (text || "").trim();
  if (!trimmed) return null;

  const params = new URLSearchParams({
    q: trimmed,
    limit: "6",
  });

  const response = await fetch(`${PHOTON_URL}?${params.toString()}`, {
    signal,
  });
  if (!response.ok) {
    throw new Error(`Geocoding request failed (${response.status})`);
  }

  const data = await response.json();
  const features = Array.isArray(data?.features) ? data.features : [];

  const photonItems = features
    .map((f, index) => buildPhotonFeatureResult(f, index, trimmed))
    .filter(Boolean);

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

  // Always search globally first so queries like "Duck Island Auckland"
  // or "2/143 Hurstmere Road" are never locked to the user's current GPS.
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
      id: spot.id || `nearby-sug-${idx}`,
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