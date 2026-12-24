import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MAP_CREDITS } from "../constants/mapCredits";
import { LocateFixed, MapPin, Plus, Search } from "lucide-react";
import { findNearbyShops } from "../lib/nearbyShops";
import { geocodeLocationQuery } from "../lib/parlorSearch";
import { getDistanceUnits } from "../lib/distanceUnits";
import { rememberMyLocation } from "../lib/myLocation";

const DEFAULT_CENTER = { lat: 40.1106, lng: -88.2073, label: "Champaign–Urbana, IL" };
const RADIUS_OPTIONS = getDistanceUnits().radiusOptions;

const MAX_DISPLAY_SPOTS = 30;

function formatSpotBadgeLabel(spot) {
  const raw = String(spot?.sourceLabel || "").trim();
  if (!raw || /\b(overture|osm|openstreetmap|geoapify)\b/i.test(raw)) {
    return "Parlor";
  }
  return raw;
}

function matchesSearch(spot, query) {
  return [spot.name, spot.category, spot.address, spot.city]
    .join(" ")
    .toLowerCase()
    .includes(query.trim().toLowerCase());
}

function getScooperText(spot) {
  const count = spot.scooperCount || 0;
  if (count === 0) return "";
  return `${count} ${count === 1 ? "person" : "people"} scoop'd here`;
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
  initialCenter = null,
  refreshKey = 0,
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersLayerRef = useRef(null);
  const searchControllerRef = useRef(null);
  const autoCenteredOnMountRef = useRef(false);

  const [center, setCenter] = useState(initialCenter || DEFAULT_CENTER);
  // Waits for the phone's location, so no lookup is spent on the default city
  const [readyToSearch, setReadyToSearch] = useState(Boolean(initialCenter));
  const [radiusMeters, setRadiusMeters] = useState(RADIUS_OPTIONS[1].meters);
  const [searchQuery, setSearchQuery] = useState("");
  const [locationInput, setLocationInput] = useState("");
  const [locationSuggestions, setLocationSuggestions] = useState([]);

  const [spots, setSpots] = useState([]);
  const [selectedSpotId, setSelectedSpotId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const visibleSpots = useMemo(() => {
    // Typing only narrows what's already loaded, so it never needs a lookup
    return spots
      .filter((spot) => matchesSearch(spot, searchQuery))
      .slice(0, MAX_DISPLAY_SPOTS);
  }, [spots, searchQuery]);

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

    map.attributionControl.setPrefix(false);
    L.tileLayer(cartoTileUrl, {
      attribution: MAP_CREDITS,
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
      const scooperText = getScooperText(spot);

      const marker = L.circleMarker([spot.lat, spot.lng], {
        radius: isSelected ? 10 : scooperText ? 9 : 8,
        color: isSelected ? "#9d174d" : scooperText ? "#db2777" : "#be185d",
        weight: isSelected || scooperText ? 3 : 2,
        fillColor: isSelected ? "#f472b6" : "#ec4899",
        fillOpacity: 0.9,
      });

      const popupLines = [
        `<strong>${escapeHtml(spot.name)}</strong>`,
        spot.category ? `<div>${escapeHtml(spot.category)}</div>` : "",
        scooperText
          ? `<div style="margin-top:3px;font-weight:700;color:#be185d">${escapeHtml(scooperText)}</div>`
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
  }, [center, visibleSpots, selectedSpotId]);

  const runParlorSearch = useCallback(
    async ({ targetCenter, targetRadius, forceRefresh = false }) => {
      if (
        typeof targetCenter?.lat !== "number" ||
        typeof targetCenter?.lng !== "number"
      ) {
        return;
      }

      // A newer search replaces one that's still running
      searchControllerRef.current?.abort();
      const controller = new AbortController();
      searchControllerRef.current = controller;
      const timeoutId = window.setTimeout(() => controller.abort(), 15000);

      setLoading(true);
      setErrorMessage("");
      setStatusMessage("Searching nearby parlors...");

      try {
        const nextResults = await findNearbyShops({
          lat: targetCenter.lat,
          lng: targetCenter.lng,
          radiusMeters: targetRadius,
          forceRefresh,
          signal: controller.signal,
        });
        if (searchControllerRef.current !== controller) return;

        setSpots(nextResults);
        setSelectedSpotId((prev) =>
          nextResults.some((item) => item.id === prev)
            ? prev
            : nextResults[0]?.id ?? null
        );
        setStatusMessage(
          nextResults.length > 0
            ? `Found ${nextResults.length} spot${nextResults.length === 1 ? "" : "s"}`
            : `No matching ice cream parlors found in this radius. Try switching between ${RADIUS_OPTIONS[0].label} and ${RADIUS_OPTIONS[1].label}.`
        );
      } catch (err) {
        if (searchControllerRef.current !== controller) return;
        if (err?.name === "AbortError") {
          setErrorMessage("Parlor search timed out. Try searching again.");
        } else {
          setErrorMessage(err?.message || "Could not load nearby parlors.");
        }
        setSpots([]);
        setStatusMessage("");
      } finally {
        window.clearTimeout(timeoutId);
        if (searchControllerRef.current === controller) setLoading(false);
      }
    },
    []
  );

  useEffect(() => () => searchControllerRef.current?.abort(), []);

  const handleUseCurrentLocation = useCallback(
    ({ silentOnError = false } = {}) => {
      if (!navigator.geolocation) {
        setReadyToSearch(true);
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
          rememberMyLocation({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          });
          setCenter({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            label: "Current Location",
          });
          setReadyToSearch(true);
          setLocationSuggestions([]);
        },
        (err) => {
          if (!silentOnError) {
            setErrorMessage(
              err?.message || "Location permission was denied. Enter a city or address instead."
            );
          }
          setStatusMessage("");
          setReadyToSearch(true);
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

  // Also runs on pull-to-refresh, which reuses saved shops when it can
  useEffect(() => {
    if (!readyToSearch) return;
    const timer = window.setTimeout(() => {
      runParlorSearch({ targetCenter: center, targetRadius: radiusMeters });
    }, 200);

    return () => window.clearTimeout(timer);
  }, [center, radiusMeters, refreshKey, readyToSearch, runParlorSearch]);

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
        setReadyToSearch(true);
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
                setReadyToSearch(true);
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
            <span>
              {" · "}
              {loading
                ? "Searching..."
                : searchQuery.trim()
                  ? `${visibleSpots.length} of ${spots.length} match “${searchQuery.trim()}”`
                  : statusMessage}
            </span>
          )}
        </p>
        <button
          type="button"
          onClick={() =>
            runParlorSearch({
              targetCenter: center,
              targetRadius: radiusMeters,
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
            : spots.length > 0
              ? "None of the shops here match that. Clear the box to see them all."
              : `No spots to show right now. Try ${RADIUS_OPTIONS[1].label}, or search another area.`}
        </div>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-3xl bg-white shadow-xs">
          {visibleSpots.map((spot) => {
            const isSelected = spot.id === selectedSpotId;
            const scooperText = getScooperText(spot);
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

                {scooperText && (
                  <p className="mt-2 text-[13px] font-semibold text-berry">{scooperText}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
