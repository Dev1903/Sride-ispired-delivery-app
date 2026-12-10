import { useEffect, useMemo, useState } from "react";
import RouteMap from "@/features/maps/RouteMap.jsx";
import Icon from "@/shared/ui/Icon.jsx";
import { getDrivingRoute } from "@/routing/mapboxRouting.js";

function googleDirectionsUrl(points) {
  if (points.length < 2) return "";
  const [origin, ...rest] = points;
  const destination = rest.pop();
  const params = new URLSearchParams({
    api: "1",
    origin: `${origin[1]},${origin[0]}`,
    destination: `${destination[1]},${destination[0]}`,
    travelmode: "driving",
  });
  if (rest.length) params.set("waypoints", rest.map(([lng, lat]) => `${lat},${lng}`).join("|"));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export default function TravellerDeliveryRoute({ delivery, journey, currentLocation, mapboxToken }) {
  const [route, setRoute] = useState(null);
  const [error, setError] = useState("");
  const points = useMemo(() => {
    const start = ["Picked up", "In transit"].includes(delivery.status) && currentLocation
      ? currentLocation
      : journey.startCoordinates;
    if (!start || !delivery.pickupCoordinates || !delivery.deliveryCoordinates || !journey.destinationCoordinates) return [];
    return [start, delivery.pickupCoordinates, delivery.deliveryCoordinates, journey.destinationCoordinates];
  }, [currentLocation, delivery.deliveryCoordinates, delivery.pickupCoordinates, delivery.status, journey.destinationCoordinates, journey.startCoordinates]);

  useEffect(() => {
    let cancelled = false;
    setRoute(null);
    setError("");
    if (points.length < 2 || !mapboxToken) {
      setError(!mapboxToken ? "Mapbox routing is not configured." : "The saved pickup, drop-off, or journey locations are incomplete.");
      return undefined;
    }
    getDrivingRoute(points, mapboxToken).then((result) => {
      if (!cancelled) setRoute(result);
    }).catch((reason) => {
      if (!cancelled) setError(reason.message || "Could not calculate the delivery route.");
    });
    return () => { cancelled = true; };
  }, [mapboxToken, points]);

  const directionsUrl = googleDirectionsUrl(points);
  const routeJourney = route ? {
    ...journey,
    geometry: route.geometry,
    startCoordinates: points[0],
    destinationCoordinates: journey.destinationCoordinates,
    distanceKm: route.distance / 1000,
  } : { ...journey, geometry: null };

  return <div className="traveller-delivery-route">
    <div className="traveller-delivery-route-heading"><div><b>Pickup <Icon name="arrow" size={10} /> drop-off <Icon name="arrow" size={10} /> destination</b><small>{route ? `${(route.distance / 1000).toFixed(1)} km · ${(route.duration / 60).toFixed(0)} min driving` : "Calculating road directions…"}</small></div>{directionsUrl && <a className="primary-button" href={directionsUrl} target="_blank" rel="noreferrer">Open in Google Maps <Icon name="external" size={10} /></a>}</div>
    {error ? <div className="route-error">{error}</div> : <RouteMap requests={route ? [delivery] : []} journey={routeJourney} currentLocation={currentLocation} locationStatus={currentLocation ? "ready" : "idle"} />}
  </div>;
}
