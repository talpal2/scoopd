import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { LocateFixed, MapPin, Plus, Search } from "lucide-react";
import { supabase } from "../lib/supabase";
import { fetchAllByIds } from "../lib/fetchAll";
import { isSameMakerLocation } from "../lib/makerMatching";
import { RatingScoop } from "./FlavorDisplay";
import {
  geocodeLocationQuery,
  searchNearbyParlors,
} from "../lib/parlorSearch";

const DEFAULT_CENTER = { lat: 40.1106, lng: -88.2073, label: "Champaign–Urbana, IL" };
const RADIUS_OPTIONS = [
  { label: "1 mi", meters: 1609 },
  { label: "2 mi", meters: 3219 },
];

const PARLOR_CACHE_TTL_MS = 1000 * 60 * 5;
const MAX_DISPLAY_SPOTS = 30;

const SCOOP_TREAT_REGEX =
  /\b(ice\s*cream|gelato|gelateria|froyo|frozen\s*yogurt|frozen\s*custard|custard|sorbet|sherbet|sundae|soft\s*serve|creamery|parlor|parlour|italian\s*ice|snow\s*cone|shaved\s*ice|paleta|paletas|kulfi|dondurma|sweet\s*shop|dessert|bakery|pastry|confectionery|scoop)\b/i;

const NON_SCOOP_BLOCK_REGEX =
  /\b(burger|burgers|chipotle|taco|tacos|burrito|burritos|quesadilla|mexican\s+restaurant|pizza|pizzeria|sushi|ramen|pho|bbq|barbecue|steak|steakhouse|wing|wings|sandwich|sandwiches|sub|subs|hoagie|deli|bagel|bagels|brewery|brewpub|cocktail|bar\b|pub\b|tavern|winery|salad|poke|noodle|dumpling|thai\s+restaurant|indian\s+restaurant|chinese\s+restaurant|italian\s+restaurant|vegetarian\s+restaurant)\b/i;

function formatSpotBadgeLabel(spot) {
  const raw = String(spot?.sourceLabel || "").trim();
  if (!raw || /\b(overture|osm|openstreetmap|geoapify)\b/i.test(raw)) {
    return "Parlor";
  }
  return raw;
}

function isRelevantScoopSpot(spot) {
  if (!spot) return false;
  const name = String(spot.name || "").trim();
  const category = String(spot.category || "").trim();
  const combined = `${name} ${category}`.trim();

  if (!combined) return false;

  if (SCOOP_TREAT_REGEX.test(combined)) {
    return true;
  }

  if (NON_SCOOP_BLOCK_REGEX.test(combined)) {
    return false;
  }

  return true;
}

function buildCacheKey(lat, lng, radiusMeters, query) {
  return [
    Number(lat).toFixed(3),
    Number(lng).toFixed(3),
    radiusMeters,
    (query || "").trim().toLowerCase(),
  ].join("|");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export default function NearbyParlorsView({
  onSelectParlor,
  onSelectUser,
  followingIds = [],
  initialCenter = null,
  refreshKey = 0,
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersLayerRef = useRef(null);
  const cacheRef = useRef(new Map());
  const autoCenteredOnMountRef = useRef(false);

  const [center, setCenter] = useState(initialCenter || DEFAULT_CENTER);
  const [radiusMeters, setRadiusMeters] = useState(3219);
  const [searchQuery, setSearchQuery] = useState("");
  const [locationInput, setLocationInput] = useState("");
  const [locationSuggestions, setLocationSuggestions] = useState([]);

  const [spots, setSpots] = useState([]);
  const [selectedSpotId, setSelectedSpotId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const [friendCheckIns, setFriendCheckIns] = useState([]);

  useEffect(() => {
    const cleanFollowing = Array.from(new Set((followingIds || []).filter(Boolean)));
    if (cleanFollowing.length === 0) {
      setFriendCheckIns([]);
      return;
    }

    let active = true;
    fetchAllByIds(cleanFollowing, (ids) =>
      supabase
        .from("check_ins")
        .select(`
          id,
          user_id,
          rating,
          created_at,
          profiles (id, username, display_name),
          flavors (
            name,
            makers (id, parent_maker_id, name, address, city, country, lat, lng)
          )
        `)
        .in("user_id", ids)
        .order("created_at", { ascending: false })
        .order("id")
    ).then(({ data, error }) => {
      if (!active || error) return;
      // Newest first, because the first scoop seen per friend is their latest flavor
      setFriendCheckIns(
        data.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      );
    });

    return () => {
      active = false;
    };
  }, [followingIds]);

  const friendVisitBuckets = useMemo(() => {
    const grouped = new Map();

    for (const row of friendCheckIns) {
      const maker = row?.flavors?.makers;
      if (!maker?.id || !maker?.name) continue;

      const groupKey = maker.parent_maker_id || maker.id;

      if (!grouped.has(groupKey)) {
        grouped.set(groupKey, {
          maker,
          parentMakerId: maker.parent_maker_id || null,
          makerName: maker.name.trim(),
          byUser: new Map(),
          totalScoops: 0,
        });
      }

      const bucket = grouped.get(groupKey);
      bucket.totalScoops += 1;

      const uid = row.user_id;
      const numericRating = Number(row.rating);
      const existingFriend = bucket.byUser.get(uid);

      if (!existingFriend) {
        bucket.byUser.set(uid, {
          userId: uid,
          username: row.profiles?.username || "scooper",
          displayName: row.profiles?.display_name || row.profiles?.username || "Scooper",
          scoopCount: 1,
          topRating: Number.isFinite(numericRating) ? numericRating : null,
          latestFlavor: row.flavors?.name || "",
        });
      } else {
        existingFriend.scoopCount += 1;
        if (
          Number.isFinite(numericRating) &&
          (existingFriend.topRating === null || numericRating > existingFriend.topRating)
        ) {
          existingFriend.topRating = numericRating;
        }
      }
    }

    return Array.from(grouped.values()).map((bucket) => ({
      maker: bucket.maker,
      parentMakerId: bucket.parentMakerId,
      makerName: bucket.makerName,
      totalScoops: bucket.totalScoops,
      friends: Array.from(bucket.byUser.values()),
    }));
  }, [friendCheckIns]);

  const getFriendsForSpot = useCallback(
    (spot) => {
      if (!spot?.name) return null;

      const candidate = {
        name: spot.name,
        address: spot.street || spot.address || "",
        city: spot.city || "",
        country: spot.country || "",
        lat: spot.lat,
        lng: spot.lng,
      };

      return (
        friendVisitBuckets.find((bucket) =>
          isSameMakerLocation(candidate, bucket.maker)
        ) || null
      );
    },
    [friendVisitBuckets]
  );

  const visibleSpots = useMemo(() => {
    const safeSpots = Array.isArray(spots) ? spots : [];
    const filtered = safeSpots.filter(isRelevantScoopSpot);
    return filtered.slice(0, MAX_DISPLAY_SPOTS);
  }, [spots]);

  useEffect(() => {
    setSelectedSpotId((prev) =>
      visibleSpots.some((item) => item.id === prev) ? prev : visibleSpots[0]?.id ?? null
    );
  }, [visibleSpots]);

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [center.lat, center.lng],
      zoom: 13,
      zoomControl: true,
    });

    const cartoApiKey = (import.meta.env.VITE_CARTO_API_KEY || "").trim();
    const cartoTileUrl = cartoApiKey
      ? `https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(cartoApiKey)}`
      : "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png";

    L.tileLayer(cartoTileUrl, {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
      subdomains: "abcd",
      maxZoom: 19,
    }).addTo(map);

    const markersLayer = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    markersLayerRef.current = markersLayer;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const markersLayer = markersLayerRef.current;
    if (!map || !markersLayer) return;

    markersLayer.clearLayers();

    if (typeof center?.lat === "number" && typeof center?.lng === "number") {
      map.setView([center.lat, center.lng], map.getZoom() || 13, { animate: true });

      L.circleMarker([center.lat, center.lng], {
        radius: 7,
        color: "#1d4ed8",
        weight: 2,
        fillColor: "#3b82f6",
        fillOpacity: 0.85,
      })
        .bindPopup(`<strong>Search Center</strong><br/>${escapeHtml(center.label || "Selected Location")}`)
        .addTo(markersLayer);
    }

    visibleSpots.forEach((spot) => {
      if (typeof spot.lat !== "number" || typeof spot.lng !== "number") return;

      const isSelected = spot.id === selectedSpotId;
      const friendVisit = getFriendsForSpot(spot);
      const hasFriendVisit = Boolean(friendVisit && friendVisit.friends.length > 0);

      const marker = L.circleMarker([spot.lat, spot.lng], {
        radius: isSelected ? 10 : hasFriendVisit ? 9 : 8,
        color: isSelected ? "#9d174d" : hasFriendVisit ? "#db2777" : "#be185d",
        weight: isSelected || hasFriendVisit ? 3 : 2,
        fillColor: isSelected ? "#f472b6" : "#ec4899",
        fillOpacity: 0.9,
      });

      const friendSummary = hasFriendVisit
        ? `${friendVisit.friends.length} ${
            friendVisit.friends.length === 1 ? "friend" : "friends"
          } scooped here (${friendVisit.friends.map((f) => `@${f.username}`).join(", ")})`
        : "";

      const popupLines = [
        `<strong>${escapeHtml(spot.name)}</strong>`,
        spot.category ? `<div>${escapeHtml(spot.category)}</div>` : "",
        friendSummary
          ? `<div style="margin-top:3px;font-weight:700;color:#be185d">${escapeHtml(friendSummary)}</div>`
          : "",
        spot.distanceLabel ? `<div>${escapeHtml(spot.distanceLabel)} away</div>` : "",
        spot.address ? `<div>${escapeHtml(spot.address)}</div>` : "",
      ]
        .filter(Boolean)
        .join("");

      marker.bindPopup(popupLines);
      marker.on("click", () => {
        setSelectedSpotId(spot.id);
      });

      if (isSelected) {
        marker.openPopup();
      }

      marker.addTo(markersLayer);
    });
  }, [center, visibleSpots, selectedSpotId, getFriendsForSpot]);

  const runParlorSearch = useCallback(
    async ({ targetCenter, targetRadius, targetQuery, forceRefresh = false }) => {
      if (
        typeof targetCenter?.lat !== "number" ||
        typeof targetCenter?.lng !== "number"
      ) {
        return;
      }

      const cacheKey = buildCacheKey(
        targetCenter.lat,
        targetCenter.lng,
        targetRadius,
        targetQuery
      );

      const cached = cacheRef.current.get(cacheKey);
      if (
        !forceRefresh &&
        cached &&
        Date.now() - cached.timestamp < PARLOR_CACHE_TTL_MS
      ) {
        const safeCachedResults = Array.isArray(cached.results)
          ? cached.results.filter(isRelevantScoopSpot)
          : [];
        if (safeCachedResults.length > 0) {
          setSpots(safeCachedResults);
          setSelectedSpotId(safeCachedResults[0]?.id ?? null);
          setErrorMessage("");
          setStatusMessage("Showing cached results");
          return;
        }
        cacheRef.current.delete(cacheKey);
      }

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 15000);

      setLoading(true);
      setErrorMessage("");
      setStatusMessage("Searching nearby parlors...");

      try {
        const payload = await searchNearbyParlors({
          lat: targetCenter.lat,
          lng: targetCenter.lng,
          radiusMeters: targetRadius,
          query: targetQuery,
          signal: controller.signal,
        });

        const rawResults = Array.isArray(payload?.results) ? payload.results : [];
        const nextResults = rawResults.filter(isRelevantScoopSpot);

        if (nextResults.length > 0) {
          cacheRef.current.set(cacheKey, {
            timestamp: Date.now(),
            results: nextResults,
          });
        }

        setSpots(nextResults);
        setSelectedSpotId((prev) =>
          nextResults.some((item) => item.id === prev)
            ? prev
            : nextResults[0]?.id ?? null
        );
        setStatusMessage(
          nextResults.length > 0
            ? `Found ${nextResults.length} spot${nextResults.length === 1 ? "" : "s"}`
            : "No matching ice cream parlors found in this radius. Try switching between 1 mi and 2 mi."
        );
      } catch (err) {
        if (err?.name === "AbortError") {
          setErrorMessage("Parlor search timed out. Try searching again.");
        } else {
          setErrorMessage(err?.message || "Could not load nearby parlors.");
        }
        setSpots([]);
        setStatusMessage("");
      } finally {
        window.clearTimeout(timeoutId);
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!refreshKey) return;
    runParlorSearch({
      targetCenter: center,
      targetRadius: radiusMeters,
      targetQuery: searchQuery,
      forceRefresh: true,
    });
  }, [refreshKey, center, radiusMeters, searchQuery, runParlorSearch]);

  const handleUseCurrentLocation = useCallback(
    ({ silentOnError = false } = {}) => {
      if (!navigator.geolocation) {
        if (!silentOnError) {
          setErrorMessage("Geolocation is not supported by this browser.");
        }
        return;
      }

      setStatusMessage("Centering on your current location...");
      if (!silentOnError) {
        setErrorMessage("");
      }

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setCenter({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            label: "Current Location",
          });
          setLocationSuggestions([]);
        },
        (err) => {
          if (!silentOnError) {
            setErrorMessage(
              err?.message || "Location permission was denied. Enter a city or address instead."
            );
          }
          setStatusMessage("");
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    },
    []
  );

  useEffect(() => {
    if (initialCenter || autoCenteredOnMountRef.current) return;
    autoCenteredOnMountRef.current = true;
    handleUseCurrentLocation({ silentOnError: true });
  }, [initialCenter, handleUseCurrentLocation]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      runParlorSearch({
        targetCenter: center,
        targetRadius: radiusMeters,
        targetQuery: searchQuery,
      });
    }, 200);

    return () => window.clearTimeout(timer);
  }, [center, radiusMeters, searchQuery, runParlorSearch]);

  const handleLocationLookup = async (e) => {
    e.preventDefault();
    const trimmed = locationInput.trim();
    if (!trimmed) return;

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);

    setGeocoding(true);
    setErrorMessage("");

    try {
      const matches = await geocodeLocationQuery(trimmed, controller.signal);
      const safeMatches = Array.isArray(matches) ? matches : [];
      setLocationSuggestions(safeMatches);

      if (safeMatches.length > 0) {
        const first = safeMatches[0];
        setCenter({
          lat: first.lat,
          lng: first.lng,
          label: first.label,
        });
      } else {
        setErrorMessage(`No location match found for "${trimmed}".`);
      }
    } catch (err) {
      if (err?.name === "AbortError") {
        setErrorMessage("Location lookup timed out.");
      } else {
        setErrorMessage(err?.message || "Failed to look up location.");
      }
    } finally {
      window.clearTimeout(timeoutId);
      setGeocoding(false);
    }
  };

  // From the list, bring the map back into view so the picked spot can be seen
  const handlePickFromList = (spotId) => {
    setSelectedSpotId(spotId);
    mapContainerRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  return (
    <section className="relative z-0 space-y-3">
      <div className="flex gap-2">
        <form onSubmit={handleLocationLookup} className="relative min-w-0 flex-1">
          <MapPin className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
          <input
            type="text"
            enterKeyHint="search"
            value={locationInput}
            onChange={(e) => setLocationInput(e.target.value)}
            placeholder="City or address"
            aria-label="Location lookup"
            className="field rounded-full bg-white pl-11 pr-16 shadow-xs"
          />
          <button
            type="submit"
            disabled={geocoding || !locationInput.trim()}
            className="absolute right-1.5 top-1/2 h-8 -translate-y-1/2 rounded-full bg-pink-600 px-3.5 text-sm font-bold text-white transition hover:bg-pink-700 disabled:bg-cream disabled:text-muted"
          >
            {geocoding ? "..." : "Go"}
          </button>
        </form>
        <button
          type="button"
          aria-label="Use my location"
          title="Use my location"
          onClick={() => handleUseCurrentLocation({ silentOnError: false })}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-ink shadow-xs transition hover:bg-blush"
        >
          <LocateFixed className="h-[18px] w-[18px]" />
        </button>
      </div>

      {locationSuggestions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {locationSuggestions.slice(0, 5).map((sug, idx) => (
            <button
              key={`${sug.id}-${idx}-${Number(sug.lat || 0).toFixed(4)}-${Number(sug.lng || 0).toFixed(4)}`}
              type="button"
              onClick={() => {
                setCenter({
                  lat: sug.lat,
                  lng: sug.lng,
                  label: sug.label,
                });
                setLocationSuggestions([]);
              }}
              className="rounded-2xl bg-white px-3.5 py-2 text-left text-sm text-ink shadow-xs transition hover:bg-blush"
            >
              {sug.label}
            </button>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Name, gelato, froyo"
            aria-label="Filter parlors"
            className="field rounded-full bg-white pl-11 shadow-xs"
          />
        </div>
        <div className="flex h-11 shrink-0 items-center rounded-full bg-white p-1 shadow-xs">
          {RADIUS_OPTIONS.map((opt) => {
            const active = radiusMeters === opt.meters;
            return (
              <button
                key={opt.meters}
                type="button"
                aria-pressed={active}
                onClick={() => setRadiusMeters(opt.meters)}
                className={`h-9 rounded-full px-3 text-sm transition ${
                  active ? "bg-pink-600 font-semibold text-white" : "text-muted hover:text-ink"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {errorMessage && <div className="notice-error">{errorMessage}</div>}

      <div className="relative z-0 overflow-hidden rounded-3xl bg-white shadow-xs">
        <div ref={mapContainerRef} className="h-72 w-full scroll-mt-20" />
      </div>

      <div className="flex items-start justify-between gap-3 px-1 text-[13px] text-muted">
        <p className="min-w-0">
          Near <span className="font-semibold text-ink">{center.label}</span>
          {!errorMessage && statusMessage && (
            <span> · {loading ? "Searching..." : statusMessage}</span>
          )}
        </p>
        <button
          type="button"
          onClick={() =>
            runParlorSearch({
              targetCenter: center,
              targetRadius: radiusMeters,
              targetQuery: searchQuery,
              forceRefresh: true,
            })
          }
          className="btn-text shrink-0 text-[13px]"
        >
          Search again
        </button>
      </div>

      {visibleSpots.length === 0 ? (
        <div className="rounded-3xl bg-white px-6 py-10 text-center text-sm text-muted shadow-xs">
          {loading
            ? "Loading nearby ice cream spots..."
            : "No spots to show right now. Try 2 mi, or search another area."}
        </div>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-3xl bg-white shadow-xs">
          {visibleSpots.map((spot) => {
            const isSelected = spot.id === selectedSpotId;
            const friendVisit = getFriendsForSpot(spot);
            const badge = formatSpotBadgeLabel(spot);

            return (
              <li
                key={spot.id}
                onClick={() => handlePickFromList(spot.id)}
                className={`cursor-pointer px-4 py-3.5 transition ${
                  isSelected ? "bg-blush" : "hover:bg-cream"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold leading-snug text-ink">{spot.name}</h3>
                    <p className="text-[13px] text-muted first-letter:uppercase">
                      {spot.category || "Ice Cream Parlor"}
                      {badge !== "Parlor" ? ` · ${badge}` : ""}
                    </p>
                    {spot.address && (
                      <p className="mt-0.5 text-[13px] text-muted">{spot.address}</p>
                    )}
                    {spot.openingHours && (
                      <p className="mt-0.5 text-[13px] text-muted">
                        Hours:{" "}
                        {typeof spot.openingHours === "string" ? spot.openingHours : "Available"}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-2">
                    {spot.distanceLabel && (
                      <span className="text-[13px] tabular-nums text-muted">
                        {spot.distanceLabel}
                      </span>
                    )}
                    {typeof onSelectParlor === "function" && (
                      <button
                        type="button"
                        aria-label={`Log a scoop at ${spot.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectParlor(spot);
                        }}
                        className="inline-flex h-8 items-center gap-1 rounded-full bg-pink-100 pl-2.5 pr-3 text-[13px] font-bold text-pink-800 transition hover:bg-pink-200"
                      >
                        <Plus className="h-4 w-4" />
                        Log
                      </button>
                    )}
                  </div>
                </div>

                {friendVisit && friendVisit.friends.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                    <span className="text-muted">
                      {friendVisit.friends.length}{" "}
                      {friendVisit.friends.length === 1 ? "friend" : "friends"} scooped here
                    </span>
                    {friendVisit.friends.map((friend) => (
                      <button
                        key={friend.userId}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (typeof onSelectUser === "function") {
                            onSelectUser(friend.userId);
                          }
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-ink hover:text-berry"
                      >
                        @{friend.username}
                        {friend.topRating !== null && (
                          <>
                            <RatingScoop rating={friend.topRating} className="ml-0.5 h-3.5 w-3.5" />
                            <span className="tabular-nums">{friend.topRating.toFixed(1)}</span>
                          </>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
