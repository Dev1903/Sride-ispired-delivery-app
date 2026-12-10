import { useEffect, useState } from "react";
import { Fragment } from "react";
import {
  CircleMarker,
  MapContainer,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";
import Icon from "@/shared/ui/Icon.jsx";
import { getDrivingRoute } from "@/routing/mapboxRouting.js";

const colors = ["#6956dc", "#dc956c", "#72aa91"];
const defaultCenter = [23.15, 87.85];

function toLatLngs(geometry) {
  return (
    geometry?.coordinates?.map(([longitude, latitude]) => [
      latitude,
      longitude,
    ]) || []
  );
}

function MapBounds({ bounds, expanded }) {
  const map = useMap();
  useEffect(() => {
    const timer = window.setTimeout(() => {
      map.invalidateSize();
      if (bounds.length > 1) map.fitBounds(bounds, { padding: [26, 26], maxZoom: 10 });
      else if (bounds.length === 1) map.setView(bounds[0], 12);
    }, 80);
    return () => window.clearTimeout(timer);
  }, [map, bounds, expanded]);
  return null;
}

function RouteMap({ requests, journey, currentLocation, locationStatus, onRequestLocation, viaRequests = [], mapboxToken }) {
  const [expanded, setExpanded] = useState(false);
  const [viaRoute, setViaRoute] = useState(null);
  const [viaRouteError, setViaRouteError] = useState("");
  const viaPoints = viaRequests.length && journey.startCoordinates && journey.destinationCoordinates
    ? [journey.startCoordinates, ...viaRequests.flatMap((delivery) => [delivery.pickupCoordinates, delivery.deliveryCoordinates]), journey.destinationCoordinates]
    : [];
  const hasCompleteViaPoints = viaPoints.length >= 4 && viaPoints.every((point) => point?.length === 2 && point.every((value) => Number.isFinite(Number(value))));
  const routeGeometry = viaRoute?.geometry || journey.geometry;
  const route = toLatLngs(routeGeometry);
  const gpsPoint = currentLocation ? [currentLocation[1], currentLocation[0]] : null;
  const detours = requests
    .map((request, index) => ({
      request,
      color: colors[index % colors.length],
      points: toLatLngs(request.detourGeometry),
    }))
    .filter(({ points }) => points.length);
  const markerRequests = [...requests, ...viaRequests.filter((delivery) => !requests.some((request) => request.id === delivery.id))];
  const bounds = route.length ? (gpsPoint ? [...route, gpsPoint] : route) : gpsPoint ? [gpsPoint] : [defaultCenter];
  const center = gpsPoint || bounds[Math.floor(bounds.length / 2)] || defaultCenter;

  useEffect(() => {
    let cancelled = false;
    if (!viaRequests.length || !hasCompleteViaPoints || !mapboxToken) {
      setViaRoute(null);
      setViaRouteError("");
      return undefined;
    }
    getDrivingRoute(viaPoints, mapboxToken).then((result) => {
      if (!cancelled) { setViaRoute(result); setViaRouteError(""); }
    }).catch((error) => {
      if (!cancelled) { setViaRoute(null); setViaRouteError(error.message || "Could not update the route through delivery stops."); }
    });
    return () => { cancelled = true; };
  }, [hasCompleteViaPoints, mapboxToken, viaPoints.map((point) => point?.join(",")).join(";")]);

  const googleDirectionsUrl = hasCompleteViaPoints
    ? `https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", origin: `${viaPoints[0][1]},${viaPoints[0][0]}`, destination: `${viaPoints.at(-1)[1]},${viaPoints.at(-1)[0]}`, waypoints: viaPoints.slice(1, -1).map(([lng, lat]) => `${lat},${lng}`).join("|"), travelmode: "driving" }).toString()}`
    : "";

  useEffect(() => {
    if (!expanded) return undefined;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event) => { if (event.key === "Escape") setExpanded(false); };
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.body.style.overflow = originalOverflow;
    };
  }, [expanded]);

  return (
    <aside className={`map-card ${expanded ? "map-card-expanded" : ""}`}>
      <div className="map-heading">
        <div>
          <b>{viaRoute ? "Journey with delivery stops" : journey.geometry ? "Your trip on the road" : "Your current location"}</b>
          <small>
            {journey.geometry
              ? `${viaRoute ? "Via delivery stops · " : "Driving route · "}${viaRoute ? (viaRoute.distance / 1000).toFixed(0) : journey.distanceKm?.toFixed(0) || "—"} km`
              : gpsPoint ? "GPS position · location stays on this device" : "Waiting for browser location permission"}
          </small>
        </div>
        {googleDirectionsUrl && <a className="map-directions-link" href={googleDirectionsUrl} target="_blank" rel="noreferrer">Google Maps <Icon name="external" size={10} /></a>}
        <button className="map-expand" type="button" title={expanded ? "Close expanded map" : "Expand map"} aria-label={expanded ? "Close expanded map" : "Expand map"} onClick={() => setExpanded((value) => !value)}>
          <Icon name={expanded ? "close" : "external"} size={12} />
        </button>
      </div>
      <div className="map-visual">
        <MapContainer
          center={center}
          zoom={7}
          scrollWheelZoom
          className="leaflet-map"
          aria-label="Interactive road route map"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapBounds bounds={bounds} expanded={expanded} />
          {gpsPoint && (
            <CircleMarker
              center={gpsPoint}
              radius={9}
              pathOptions={{ color: "#fff", weight: 3, fillColor: "#2584ff", fillOpacity: 1 }}
            >
              <Popup>Your current GPS location</Popup>
            </CircleMarker>
          )}
          {route.length > 1 && (
            <Polyline
              positions={route}
              pathOptions={{ color: "#6956dc", weight: 5, opacity: 0.9 }}
            />
          )}
          {journey.startCoordinates && <CircleMarker
            center={[journey.startCoordinates[1], journey.startCoordinates[0]]}
            radius={7}
            pathOptions={{
              color: "#fff",
              weight: 3,
              fillColor: "#6956dc",
              fillOpacity: 1,
            }}
          >
            <Popup>Journey start: {journey.from}</Popup>
          </CircleMarker>}
          {journey.destinationCoordinates && (
            <CircleMarker
              center={[
                journey.destinationCoordinates[1],
                journey.destinationCoordinates[0],
              ]}
              radius={7}
              pathOptions={{
                color: "#fff",
                weight: 3,
                fillColor: "#dd825d",
                fillOpacity: 1,
              }}
            >
              <Popup>Destination: {journey.to}</Popup>
            </CircleMarker>
          )}
          {detours.map(({ request, color, points }, index) => (
            <Fragment key={request.id}>
              {points.length > 1 && <Polyline
                positions={points}
                pathOptions={{
                  color,
                  weight: 3,
                  opacity: 0.75,
                  dashArray: "6 7",
                }}
              />}
              {request.pickupCoordinates && <CircleMarker
                center={[
                  request.pickupCoordinates[1],
                  request.pickupCoordinates[0],
                ]}
                radius={7}
                pathOptions={{
                  color: "#fff",
                  weight: 2,
                  fillColor: color,
                  fillOpacity: 1,
                }}
              >
                <Popup>
                  {index + 1}. {request.item} · pickup
                </Popup>
              </CircleMarker>}
              {request.deliveryCoordinates && <CircleMarker
                center={[
                  request.deliveryCoordinates[1],
                  request.deliveryCoordinates[0],
                ]}
                radius={6}
                pathOptions={{
                  color,
                  weight: 2,
                  fillColor: "#fff",
                  fillOpacity: 1,
                }}
              >
                <Popup>{request.item} · delivery</Popup>
              </CircleMarker>}
            </Fragment>
          ))}
          {markerRequests.filter((request) => !request.detourGeometry?.coordinates?.length && request.pickupCoordinates && request.deliveryCoordinates).map((request, index) => (
            <Fragment key={`stops-${request.id}`}>
              <CircleMarker center={[request.pickupCoordinates[1], request.pickupCoordinates[0]]} radius={8} pathOptions={{ color: "#fff", weight: 2, fillColor: "#dc956c", fillOpacity: 1 }}><Popup>{request.item} · pickup</Popup></CircleMarker>
              <CircleMarker center={[request.deliveryCoordinates[1], request.deliveryCoordinates[0]]} radius={8} pathOptions={{ color: "#fff", weight: 2, fillColor: colors[index % colors.length], fillOpacity: 1 }}><Popup>{request.item} · delivery</Popup></CircleMarker>
            </Fragment>
          ))}
        </MapContainer>
        {!journey.geometry && !gpsPoint && (
          <div className="map-overlay">
            <span>
              <Icon name="route" size={17} />
            </span>
            <b>{locationStatus === "loading" ? "Finding your location…" : locationStatus === "unsupported" ? "Location is not available in this browser" : "Your GPS location is not available"}</b>
            <small>{locationStatus === "denied" ? "Allow location access in your browser, then try again." : "Allow browser location access to mark your current position."}</small>
            {onRequestLocation && !["loading", "unsupported"].includes(locationStatus) && <button className="locate-button" onClick={onRequestLocation}>Use my location</button>}
          </div>
        )}
      </div>
      <div className="map-legend">
        {journey.geometry && <span>
          <i className="legend-route" /> {viaRoute ? "Route via delivery stops" : "Your road route"}
        </span>}
        {gpsPoint && <span>
          <i className="legend-current-location" /> Your location
        </span>}
        {detours.length > 0 && <span>
          <i className="legend-pickup" /> Delivery detours
        </span>}
        <span>
          <i className="legend-road" /> OpenStreetMap
        </span>
      </div>
      <div className="map-note">
        <span>
          <Icon name="spark" size={15} />
        </span>
        <div>
          <b>{journey.geometry ? "Matched against driving routes." : gpsPoint ? "Your current position is marked." : "Set your location on the map."}</b>
          <small>
            {viaRouteError || (viaRoute ? `${viaRequests.map((delivery) => `${delivery.from} to ${delivery.to}`).join(" · ")} · ${((viaRoute.distance || 0) / 1000).toFixed(1)} km road route.` : journey.geometry ? "We compare extra road distance and time for each pickup and drop-off." : "Plan a journey to see route matches and detours.")}
          </small>
        </div>
      </div>
    </aside>
  );
}

export default RouteMap;
