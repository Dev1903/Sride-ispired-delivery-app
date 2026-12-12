'use client';

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "@/shared/ui/Icon.jsx";

const photonEndpoint = "https://photon.komoot.io/api/";
const LocationPinMap = dynamic(() => import("./LocationPinMap.jsx"), {
  ssr: false,
  loading: () => <div className="location-pin-map-loading">Opening map…</div>,
});

function mapPhotonFeature(feature, query) {
  const properties = feature.properties || {};
  const city = properties.city || properties.locality || properties.district || properties.county || "";
  const area = [city, properties.state].filter(Boolean).join(", ") || query;
  const streetLine = [properties.housenumber, properties.street].filter(Boolean).join(" ");
  const label = [properties.name, streetLine, city, properties.state, properties.postcode, properties.country]
    .filter((part, index, parts) => part && parts.indexOf(part) === index)
    .join(", ") || query;
  return { label, area, coordinates: feature.geometry?.coordinates, source: "OpenStreetMap" };
}

function LocationAutocomplete({ name, defaultValue = "", placeholder, required = false, onSelect, currentLocation = null }) {
  const [query, setQuery] = useState(defaultValue);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [selection, setSelection] = useState(null);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [pinMapOpen, setPinMapOpen] = useState(false);
  const [pinMapExpanded, setPinMapExpanded] = useState(false);
  const [searchComplete, setSearchComplete] = useState(false);

  useEffect(() => {
    const text = query.trim();
    if (!hasInteracted || text.length < 3 || selection) return undefined;
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      const photonUrl = new URL(photonEndpoint);
      photonUrl.searchParams.set("q", text);
      photonUrl.searchParams.set("lang", "en");
      photonUrl.searchParams.set("limit", "6");
      try {
        const photonResponse = await fetch(photonUrl, { signal: controller.signal });
        const photonResult = await photonResponse.json();
        if (!photonResponse.ok) throw new Error("OpenStreetMap place search is unavailable.");
        const places = (photonResult.features || [])
          .map((feature) => mapPhotonFeature(feature, text))
          .filter((place) => place.coordinates?.length === 2);

        const seen = new Set();
        setSuggestions(places.filter((place) => {
          const key = `${place.label.toLocaleLowerCase()}|${place.coordinates.join(",")}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        }).slice(0, 7));
        setSearchComplete(true);
      } catch (error) {
        if (error.name !== "AbortError") {
          setSuggestions([]);
          setSearchComplete(true);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 350);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [query, selection, hasInteracted]);

  const chooseSuggestion = (suggestion) => {
    setQuery(suggestion.label);
    setSelection(suggestion);
    setSuggestions([]);
    setActiveIndex(-1);
    setLoading(false);
    setPinMapOpen(false);
    setPinMapExpanded(false);
    setSearchComplete(false);
    onSelect?.(suggestion);
  };

  const chooseMapPoint = (coordinates, { keepOpen = false } = {}) => {
    const coordinateLabel = `${coordinates[1].toFixed(6)}, ${coordinates[0].toFixed(6)}`;
    const location = {
      label: coordinateLabel,
      area: "Pinned map point",
      coordinates,
      source: "map-pin",
    };
    setQuery(location.label);
    setSelection(location);
    setSuggestions([]);
    setPinMapOpen(keepOpen);
    if (!keepOpen) setPinMapExpanded(false);
    setSearchComplete(false);
    onSelect?.(location);
  };

  const handleKeyDown = (event) => {
    if (!suggestions.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, suggestions.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      chooseSuggestion(suggestions[activeIndex]);
    } else if (event.key === "Escape") {
      setSuggestions([]);
    }
  };

  useEffect(() => {
    if (!pinMapExpanded) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setPinMapExpanded(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [pinMapExpanded]);

  return (
    <div className="location-autocomplete">
      <div className="location-input-wrap">
        <input
          name={name}
          value={query}
          placeholder={placeholder}
          required={required}
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={suggestions.length > 0}
          aria-controls={`${name}-suggestions`}
          onChange={(event) => {
            setHasInteracted(true);
            setQuery(event.target.value);
            setSelection((current) => current ? { ...current, label: event.target.value } : null);
            setSuggestions([]);
            setActiveIndex(-1);
            setSearchComplete(false);
            setLoading(event.target.value.trim().length >= 3);
          }}
          onKeyDown={handleKeyDown}
        />
        <input type="hidden" name={`${name}Selection`} value={selection ? JSON.stringify(selection) : ""} />
        {selection && (
          <div className="location-selection-tools">
            <small>Selected coordinates stay pinned while you add house or entrance details.</small>
            <button type="button" onClick={() => { setSelection(null); setSearchComplete(false); }}>Search another place</button>
          </div>
        )}
        {loading && <span className="location-search-status">Searching…</span>}
        {!loading && !selection && hasInteracted && query.trim().length >= 3 && searchComplete && suggestions.length === 0 && (
          <div className="location-search-empty">No exact match? Search for the nearest area (for example, Naihati), select it, then set the exact point on the map.</div>
        )}
        {suggestions.length > 0 && (
          <ul className="location-suggestions" id={`${name}-suggestions`} role="listbox">
            {suggestions.map((suggestion, index) => (
              <li key={`${suggestion.label}-${index}`} role="option" aria-selected={activeIndex === index}>
                <button
                  type="button"
                  className={activeIndex === index ? "active" : ""}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => chooseSuggestion(suggestion)}
                >
                  <span className="location-suggestion-pin"><Icon name="pin" size={14} /></span>
                  <span><b>{suggestion.label}</b><small>{suggestion.area}</small></span>
                </button>
              </li>
            ))}
            <li className="location-suggestion-attribution" aria-hidden="true">Search includes OpenStreetMap data</li>
          </ul>
        )}
      </div>
      <button
        className="location-pin-toggle"
        type="button"
        aria-expanded={pinMapOpen}
        onClick={() => {
          setSuggestions([]);
          setPinMapOpen((open) => {
            if (open) setPinMapExpanded(false);
            return !open;
          });
        }}
      >
        <Icon name="pin" size={13} /> {selection?.source === "map-pin" ? "Adjust exact map pin" : "Set exact point on map"}
      </button>
      {pinMapOpen && (
        <div className="location-pin-picker">
          <div className="location-pin-picker-heading">
            <p>Tap the exact house, gate, or pickup entrance on the map.</p>
            <button type="button" onClick={() => setPinMapExpanded(true)}>Expand map</button>
          </div>
          <LocationPinMap
            coordinates={selection?.coordinates || null}
            currentCoordinates={currentLocation}
            onChoose={chooseMapPoint}
          />
          {selection?.source === "map-pin" && <small>Exact point selected. Tap the map again to adjust it.</small>}
        </div>
      )}
      {pinMapExpanded && typeof document !== "undefined" && createPortal(
        <div className="location-pin-expanded-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setPinMapExpanded(false);
        }}>
          <section className="location-pin-expanded-dialog" role="dialog" aria-modal="true" aria-label="Choose exact location on map">
            <header className="location-pin-expanded-header">
              <div>
                <strong>Choose exact location</strong>
                <p>Tap the house, gate, or pickup entrance. Your pin stays selected when you close the map.</p>
              </div>
              <button type="button" onClick={() => setPinMapExpanded(false)}>Close map</button>
            </header>
            <LocationPinMap coordinates={selection?.coordinates || null} currentCoordinates={currentLocation} onChoose={chooseMapPoint} />
          </section>
        </div>,
        document.body,
      )}
    </div>
  );
}

export default LocationAutocomplete;
