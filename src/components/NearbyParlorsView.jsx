import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MAP_CREDITS } from "../constants/mapCredits";
import { ChevronRight, LocateFixed, MapPin, Plus, Search, X, ZoomIn } from "lucide-react";
import { findNearbyShops } from "../lib/nearbyShops";
import { geocodeLocationQuery } from "../lib/parlorSearch";
import { getDistanceUnits } from "../lib/distanceUnits";
import { getMapArea, keepInMapArea, measureShopsFrom } from "../lib/mapArea";
import { getCoordsWithoutAsking, rememberMyLocation } from "../lib/myLocation";
import { getMapAppFor } from "../lib/shopMaps";
import { useShopFinder } from "../lib/useShopFinder";
import ShopMapLinks from "./ShopMapLinks";
import ShopResults from "./ShopResults";
import MapAppPicker from "./MapAppPicker";
import { ReportShopLink } from "./ReportModal";
import { ShopBookmark } from "./WantToScoopBookmark";

const DEFAULT_CENTER = { lat: 40.1106, lng: -88.2073, label: "Champaign–Urbana, IL" };
const RADIUS_OPTIONS = getDistanceUnits().radiusOptions;

const MAX_DISPLAY_SPOTS = 30;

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

/** What a finished search found, on the part of the map that was showing or in a circle. */
function describeResults(count, isMapArea) {
  if (isMapArea && count === 0) {
    return "No ice cream shops found here. Move the map or zoom out, then search again.";
  }
  if (isMapArea && count > MAX_DISPLAY_SPOTS) {
    return `Showing the ${MAX_DISPLAY_SPOTS} closest to the middle. Move the map to see others.`;
  }
  return count > 0
    ? `Found ${count} spot${count === 1 ? "" : "s"}`
    : `No matching ice cream shops found in this radius. Try switching between ${RADIUS_OPTIONS[0].label} and ${RADIUS_OPTIONS[1].label}.`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** What a map pin says when tapped, with its own links to the person's map app. */
function createPopup(lines, spot, onAskForApp) {
  const popup = document.createElement("div");
  popup.innerHTML = lines;
  const links = document.createElement("div");
  links.style.cssText = "display:flex;gap:16px;padding-top:8px;font-weight:700";
  for (const [kind, label] of [["directions", "Directions"], ["page", "See on Maps"]]) {
    const link = document.createElement("a");
    link.textContent = label;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.href = "#";
    link.style.color = "#be185d";
    link.addEventListener("click", (event) => {
      // Looked up on tap, so changing the map app doesn't redraw the map
      const app = getMapAppFor(kind);
      if (app) {
        link.href = app[kind](spot);
      } else {
        event.preventDefault();
        onAskForApp({ shop: spot, kind });
      }
    });
    links.append(link);
  }
  popup.append(links);
  return popup;
}

export default function NearbyParlorsView({
  userId,
  onSelectParlor,
  onOpenShop,
  initialCenter = null,
  refreshKey = 0,
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersLayerRef = useRef(null);
  const searchControllerRef = useRef(null);
  const autoCenteredOnMountRef = useRef(false);
  // The shop the person tapped, as opposed to the first one, which starts selected
  const tappedSpotIdRef = useRef(null);

  // Counts the places picked, so a slow answer from the phone can't undo a newer one
  const placesPickedRef = useRef(0);

  // `fromMap` is set for the middle of the map, after "Search this area". `area` is the
  // part of the map that was showing, until someone taps one of the radius buttons.
  const [center, setCenter] = useState(initialCenter || DEFAULT_CENTER);
  // What the map shows now (see getMapArea), once the person has moved it
  const [movedTo, setMovedTo] = useState(null);
  // Where the person is, if that's known without asking. Only for searches on the map.
  const [myCoords, setMyCoords] = useState(null);
  // Waits for the phone's location, so no lookup is spent on the default city
  const [readyToSearch, setReadyToSearch] = useState(Boolean(initialCenter));
  const [radiusMeters, setRadiusMeters] = useState(RADIUS_OPTIONS[1].meters);
  const [searchQuery, setSearchQuery] = useState("");
  const [locationInput, setLocationInput] = useState("");
  const [locationSuggestions, setLocationSuggestions] = useState([]);
  const pickPlace = useCallback((place) => {
    placesPickedRef.current += 1;
    setCenter(place);
    setReadyToSearch(true);
    setLocationSuggestions([]);
  }, []);

  const [spots, setSpots] = useState([]);
  const [selectedSpotId, setSelectedSpotId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  // What a map pin should open ({ shop, kind }), while asking which map app to use
  const [pickingAppFor, setPickingAppFor] = useState(null);

  // Any shop by name, however far away, on top of the ones narrowed down below
  const finderRef = useRef(null);
  const [finderUsed, setFinderUsed] = useState(false);
  const [finderOpen, setFinderOpen] = useState(false);
  const { results: foundShops, loading: findingShops } = useShopFinder({
    userId,
    query: searchQuery,
    active: finderUsed,
    // Without a place picked, the search goes by where the person was last
    near: center === DEFAULT_CENTER ? null : center,
  });

  useEffect(() => {
    const closeFinder = (event) => {
      if (!finderRef.current?.contains(event.target)) setFinderOpen(false);
    };
    document.addEventListener("pointerdown", closeFinder);
    return () => document.removeEventListener("pointerdown", closeFinder);
  }, []);

  const visibleSpots = useMemo(() => {
    // Typing only narrows what's already loaded, so it never needs a lookup
    const shown = spots
      .filter((spot) => matchesSearch(spot, searchQuery))
      .slice(0, MAX_DISPLAY_SPOTS);
    return center.fromMap && myCoords ? measureShopsFrom(shown, myCoords) : shown;
  }, [spots, searchQuery, center, myCoords]);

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
      // Pins are only on one copy of the world
      worldCopyJump: true,
    });

    // The map also moves by itself, to a new place or to fit a pin's pop-up. Only
    // the person drags it, zooms it, or uses the arrow keys.
    let movedByPerson = false;
    map.on("dragstart zoomstart", () => {
      movedByPerson = true;
    });
    map.on("keydown", ({ originalEvent }) => {
      if (originalEvent.key.startsWith("Arrow")) movedByPerson = true;
    });
    map.on("moveend", () => {
      if (!movedByPerson) return;
      movedByPerson = false;
      const bounds = map.getBounds();
      setMovedTo(
        getMapArea({
          north: bounds.getNorth(),
          south: bounds.getSouth(),
          east: bounds.getEast(),
          west: bounds.getWest(),
        })
      );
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

  // Apart from drawing the pins, so tapping a shop doesn't move the map back
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || typeof center?.lat !== "number" || typeof center?.lng !== "number") return;
    setMovedTo(null);
    // The map stays where the person put it
    if (center.area) return;
    map.setView([center.lat, center.lng], map.getZoom() || 13, { animate: true });
  }, [center]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const markersLayer = markersLayerRef.current;
    if (!map || !markersLayer) return;

    markersLayer.clearLayers();

    if (!center.area && typeof center?.lat === "number" && typeof center?.lng === "number") {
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

      marker.bindPopup(createPopup(popupLines, spot, setPickingAppFor));
      marker.on("click", () => {
        tappedSpotIdRef.current = spot.id;
        setSelectedSpotId(spot.id);
      });

      marker.addTo(markersLayer);

      // Only opens once the pin is on the map
      if (isSelected && tappedSpotIdRef.current === spot.id) {
        marker.openPopup();
      }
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
      setStatusMessage("Looking for shops nearby...");

      const { area, fromMap } = targetCenter;
      const keepShowing = (shops) => (area ? keepInMapArea(shops, area) : shops);

      try {
        const nextResults = keepShowing(
          await findNearbyShops({
            lat: targetCenter.lat,
            lng: targetCenter.lng,
            radiusMeters: area ? area.radiusMeters : targetRadius,
            isMapArea: Boolean(fromMap),
            forceRefresh,
            onFirstShops: (firstSpots) => {
              if (searchControllerRef.current === controller) {
                setSpots(keepShowing(firstSpots));
              }
            },
            signal: controller.signal,
          })
        );
        if (searchControllerRef.current !== controller) return;

        setSpots(nextResults);
        setSelectedSpotId((prev) =>
          nextResults.some((item) => item.id === prev)
            ? prev
            : nextResults[0]?.id ?? null
        );
        setStatusMessage(describeResults(nextResults.length, Boolean(area)));
      } catch (err) {
        if (searchControllerRef.current !== controller) return;
        if (err?.name === "AbortError") {
          setErrorMessage("The search timed out. Try searching again.");
        } else {
          setErrorMessage(err?.message || "Could not load nearby shops.");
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

      placesPickedRef.current += 1;
      const pickNumber = placesPickedRef.current;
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
          if (placesPickedRef.current !== pickNumber) return;
          pickPlace({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            label: "Current Location",
          });
        },
        (err) => {
          if (placesPickedRef.current !== pickNumber) return;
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
    [pickPlace]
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

      if (safeMatches.length > 0) {
        const first = safeMatches[0];
        pickPlace({
          lat: first.lat,
          lng: first.lng,
          label: first.label,
        });
        setLocationSuggestions(safeMatches);
      } else {
        setLocationSuggestions([]);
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

  const handleSearchMap = () => {
    if (movedTo.zoomSteps > 0) {
      const map = mapInstanceRef.current;
      map.setZoom(map.getZoom() + movedTo.zoomSteps);
      return;
    }
    // Or its pop-up would open again and move the map to fit
    tappedSpotIdRef.current = null;
    setLocationInput("");
    setErrorMessage("");
    pickPlace({
      lat: movedTo.lat,
      lng: movedTo.lng,
      label: "Map area",
      fromMap: true,
      area: movedTo,
    });
    setMyCoords(null);
    getCoordsWithoutAsking().then(setMyCoords);
  };

  const handlePickRadius = (meters) => {
    setRadiusMeters(meters);
    // Goes back to a circle around the middle of the area that was searched
    if (center.area) setCenter({ ...center, area: null, label: "the middle of the map" });
  };

  // Where the tapped row was on the screen, to keep it there while the rows change size
  const tappedRowRef = useRef(null);

  // The first tap selects a shop, here and on the map. A tap on the selected one opens
  // its page.
  const handleTapSpot = (spot, row) => {
    if (spot.id === selectedSpotId) {
      onOpenShop({ ...spot, id: spot.makerId || null, address: spot.street });
      return;
    }
    tappedRowRef.current = { row, top: row.getBoundingClientRect().top };
    tappedSpotIdRef.current = spot.id;
    setSelectedSpotId(spot.id);
  };

  // The row selected before gets shorter, which would move the tapped one up and put
  // something else under the finger for the second tap
  useLayoutEffect(() => {
    const tapped = tappedRowRef.current;
    tappedRowRef.current = null;
    if (tapped) window.scrollBy(0, tapped.row.getBoundingClientRect().top - tapped.top);
  }, [selectedSpotId]);

  const handleOpenFoundShop = (shop) => {
    setFinderOpen(false);
    // Or the shops nearby would stay narrowed down to a shop that may be far away
    setSearchQuery("");
    onOpenShop({ ...shop, address: shop.address || shop.street });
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
            placeholder={center.fromMap ? "Map area" : "City or address"}
            aria-label="Location lookup"
            className={`field rounded-full bg-white pl-11 pr-16 shadow-xs ${
              center.fromMap ? "placeholder:text-ink focus:placeholder:text-muted" : ""
            }`}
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
              onClick={() => pickPlace({ lat: sug.lat, lng: sug.lng, label: sug.label })}
              className="rounded-2xl bg-white px-3.5 py-2 text-left text-sm text-ink shadow-xs transition hover:bg-blush"
            >
              {sug.label}
            </button>
          ))}
        </div>
      )}

      <div ref={finderRef} className="relative z-10 flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
          <input
            type="text"
            enterKeyHint="search"
            autoComplete="off"
            value={searchQuery}
            onFocus={() => {
              setFinderUsed(true);
              setFinderOpen(true);
            }}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setFinderOpen(true);
            }}
            onKeyDown={(e) => {
              // Puts the phone's keyboard away, so more of the results show
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            placeholder="Find any shop"
            aria-label="Find any shop by name"
            className="field rounded-full bg-white pl-11 pr-10 shadow-xs"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearchQuery("")}
              className="absolute right-1 top-1/2 -translate-y-1/2 rounded-full p-2.5 text-muted hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="flex h-11 shrink-0 items-center rounded-full bg-white p-1 shadow-xs">
          {RADIUS_OPTIONS.map((opt) => {
            const active = !center.area && radiusMeters === opt.meters;
            return (
              <button
                key={opt.meters}
                type="button"
                aria-pressed={active}
                onClick={() => handlePickRadius(opt.meters)}
                className={`h-9 rounded-full px-3 text-sm transition ${
                  active ? "bg-pink-600 font-semibold text-white" : "text-muted hover:text-ink"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        {finderOpen && searchQuery.trim() && (
          <div className="absolute inset-x-0 top-full mt-2 max-h-80 overflow-y-auto overscroll-contain rounded-[20px] bg-white shadow-xl ring-1 ring-black/5">
            <ShopResults
              results={foundShops}
              loading={findingShops}
              onPick={handleOpenFoundShop}
            />
          </div>
        )}
      </div>

      {errorMessage && <div className="notice-error">{errorMessage}</div>}

      <div className="relative z-0 overflow-hidden rounded-3xl bg-white shadow-xs">
        <div ref={mapContainerRef} className="h-72 w-full scroll-mt-20" />
        {movedTo && (
          // Above the map's own buttons and pop-ups, which go up to 1000
          <button
            type="button"
            onClick={handleSearchMap}
            className="screen-in absolute left-1/2 top-3 z-[1001] inline-flex h-11 -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-white px-4 text-sm font-bold text-pink-700 shadow-lg ring-1 ring-black/5 transition hover:bg-blush"
          >
            {movedTo.zoomSteps > 0 ? (
              <ZoomIn className="h-4 w-4" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            {movedTo.zoomSteps > 0 ? "Zoom in to search" : "Search this area"}
          </button>
        )}
      </div>

      <div className="flex items-start justify-between gap-3 px-1 text-[13px] text-muted">
        <p className="min-w-0">
          {!center.area && "Near "}
          <span className="font-semibold text-ink">{center.label}</span>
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
          {center.fromMap && visibleSpots.length > 0 && (
            <span className="block">
              Distances are from {myCoords ? "you" : "the middle of the map"}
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
              : center.area
                ? "No spots to show here. Try another part of the map."
                : `No spots to show right now. Try ${RADIUS_OPTIONS[1].label}, or search another area.`}
        </div>
      ) : (
        <ul className="divide-y divide-line [overflow-anchor:none] overflow-hidden rounded-3xl bg-white shadow-xs">
          {visibleSpots.map((spot) => {
            const isSelected = spot.id === selectedSpotId;
            const scooperText = getScooperText(spot);

            return (
              <li
                key={spot.id}
                // Anywhere but the buttons, which keep their taps to themselves
                onClick={(e) => handleTapSpot(spot, e.currentTarget)}
                className={`cursor-pointer px-4 py-3.5 transition ${
                  isSelected ? "bg-blush" : "hover:bg-cream"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold leading-snug text-ink">
                      {/* The row in a form that keyboards and screen readers can use */}
                      <button type="button" className="text-left">
                        {spot.name}
                      </button>
                    </h3>
                    <p className="text-[13px] text-muted first-letter:uppercase">
                      {spot.category || "Ice cream"}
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
                    <div className="flex items-center gap-1.5">
                      <ShopBookmark
                        small
                        // A shop has a saved entry once someone has logged there
                        shop={{ ...spot, id: spot.scooperCount > 0 ? spot.id : null, address: spot.street }}
                        distanceLabel={spot.distanceLabel}
                      />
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
                </div>

                {scooperText && (
                  <p className="mt-2 text-[13px] font-semibold text-berry">{scooperText}</p>
                )}
                {isSelected && (
                  // Only as wide as the buttons, so the space beside them opens the page too
                  <div className="mt-2.5 w-fit space-y-1">
                    <ShopMapLinks shop={spot} />
                    {/* Says what a second tap does. The row handles the tap itself. */}
                    <button type="button" className="btn-text py-2">
                      See the shop&apos;s page
                      <ChevronRight className="h-4 w-4" />
                    </button>
                    {/* Its form opens inside the row, so taps there mustn't reach it */}
                    <div className="w-fit" onClick={(e) => e.stopPropagation()}>
                      <ReportShopLink shop={spot} />
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {pickingAppFor && (
        <MapAppPicker {...pickingAppFor} onClose={() => setPickingAppFor(null)} />
      )}
    </section>
  );
}
