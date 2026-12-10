import { useEffect, useState } from "react";
import Icon from "@/shared/ui/Icon.jsx";

const endpoint = "https://api.mapbox.com/search/geocode/v6/forward";

function mapFeature(feature, query) {
  const properties = feature.properties || {};
  const context = properties.context || {};
  const parts = query.split(",").map((part) => part.trim()).filter(Boolean);
  return {
    label: properties.full_address || properties.place_formatted || properties.name || query,
    area: context.place?.name || context.locality?.name || context.district?.name || context.region?.name || parts.at(-1) || query,
    coordinates: feature.geometry.coordinates,
  };
}

function LocationAutocomplete({ name, defaultValue = "", placeholder, token, required = false, onSelect }) {
  const [query, setQuery] = useState(defaultValue);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [selection, setSelection] = useState(null);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  useEffect(() => {
    const text = query.trim();
    if (!hasInteracted || !token || text.length < 3 || selection) return undefined;
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      const url = new URL(endpoint);
      url.searchParams.set("q", text);
      url.searchParams.set("country", "in");
      url.searchParams.set("limit", "5");
      url.searchParams.set("language", "en");
      url.searchParams.set("autocomplete", "true");
      url.searchParams.set("access_token", token);
      try {
        const response = await fetch(url, { signal: controller.signal });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Could not search locations.");
        setSuggestions((result.features || []).map((feature) => mapFeature(feature, text)));
      } catch (error) {
        if (error.name !== "AbortError") setSuggestions([]);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 350);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [query, token, selection, hasInteracted]);

  const chooseSuggestion = (suggestion) => {
    setQuery(suggestion.label);
    setSelection(suggestion);
    setSuggestions([]);
    setActiveIndex(-1);
    setLoading(false);
    onSelect?.(suggestion);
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

  return (
    <div className="location-autocomplete">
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
          setSelection(null);
          setSuggestions([]);
          setActiveIndex(-1);
          setLoading(event.target.value.trim().length >= 3 && Boolean(token));
        }}
        onKeyDown={handleKeyDown}
      />
      <input type="hidden" name={`${name}Selection`} value={selection ? JSON.stringify(selection) : ""} />
      {loading && <span className="location-search-status">Searching…</span>}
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
        </ul>
      )}
    </div>
  );
}

export default LocationAutocomplete;
