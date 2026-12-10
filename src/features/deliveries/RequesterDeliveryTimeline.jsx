import { useEffect, useState } from "react";
import { distanceBetweenCoordinatesKm } from "@/routing/routeProgress.js";
import { getDrivingRoute } from "@/routing/mapboxRouting.js";
import { formatDeliveryDay, isDeliveryTrackingDay } from "@/routing/deliverySchedule.js";

function shortTime(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

function relativeTime(value, now) {
  if (!value) return "";
  const minutes = Math.max(0, Math.floor((now - Date.parse(value)) / 60000));
  return minutes < 1 ? "Updated just now" : `Updated ${minutes} min ago`;
}

export default function RequesterDeliveryTimeline({ delivery, tracking, mapboxToken, className = "" }) {
  const [now, setNow] = useState(Date.now());
  const [routeEstimate, setRouteEstimate] = useState(null);
  const [tripDistanceKm, setTripDistanceKm] = useState(null);
  const trackingDay = isDeliveryTrackingDay(delivery.deadline);
  const isLive = trackingDay && ["Picked up", "In transit"].includes(delivery.status) && tracking;
  const trackingPoint = tracking ? [Number(tracking.longitude), Number(tracking.latitude)] : null;
  const dropPoint = delivery.deliveryCoordinates;
  const pickupPoint = delivery.pickupCoordinates;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!pickupPoint || !dropPoint || !mapboxToken) { setTripDistanceKm(null); return undefined; }
    let cancelled = false;
    getDrivingRoute([pickupPoint, dropPoint], mapboxToken)
      .then((route) => { if (!cancelled) setTripDistanceKm(route.distance / 1000); })
      .catch(() => { if (!cancelled) setTripDistanceKm(null); });
    return () => { cancelled = true; };
  }, [delivery.id, mapboxToken, pickupPoint?.[0], pickupPoint?.[1], dropPoint?.[0], dropPoint?.[1]]);

  useEffect(() => {
    if (!isLive || !trackingPoint || !dropPoint || !mapboxToken) {
      setRouteEstimate(null);
      return undefined;
    }
    let cancelled = false;
    getDrivingRoute([trackingPoint, dropPoint], mapboxToken)
      .then((route) => {
        if (!cancelled) setRouteEstimate({
          km: route.distance / 1000,
          minutes: Math.ceil(route.duration / 60),
          percent: tripDistanceKm ? Math.max(0, Math.min(100, Math.round((1 - route.distance / (tripDistanceKm * 1000)) * 100))) : null,
        });
      })
      .catch(() => { if (!cancelled) setRouteEstimate(null); });
    return () => { cancelled = true; };
  }, [isLive, tracking?.updated_at, mapboxToken, dropPoint?.[0], dropPoint?.[1], tripDistanceKm]);

  const steps = [
    { title: "Request placed", at: delivery.created_at },
    { title: "Traveller confirmed", at: delivery.accepted_at },
    { title: "Item picked up", at: delivery.picked_up_at },
    { title: "On the way", at: delivery.in_transit_at },
    { title: "Delivered", at: delivery.delivered_at },
  ];
  const lastCompleted = delivery.status === "Delivered" ? 4
    : delivery.status === "In transit" ? 3
      : delivery.status === "Picked up" ? 2
        : delivery.status === "Accepted" ? 1 : 0;

  let locationMessage = "Live travel updates begin when the traveller picks up your item.";
  if (delivery.status === "Delivered") locationMessage = `Delivered${delivery.delivered_at ? ` at ${shortTime(delivery.delivered_at)}` : ""}.`;
  else if (delivery.status === "Price proposed") locationMessage = "A delivery fee is being negotiated. Tracking begins once the traveller accepts and picks up your item.";
  else if (delivery.status === "Deadline proposed") locationMessage = "The traveller proposed a new deadline. Tracking begins after the proposal is accepted and the item is picked up.";
  else if (isLive && trackingPoint && dropPoint) {
    const straightKm = distanceBetweenCoordinatesKm(trackingPoint, dropPoint);
    const km = routeEstimate?.km ?? straightKm;
    const minutes = routeEstimate?.minutes ?? Math.ceil(straightKm / 0.5);
    locationMessage = km < 0.3
      ? "The traveller is very close to your delivery address."
      : `Your traveller is about ${km.toFixed(1)} km from the drop-off${minutes ? ` · around ${minutes} min away` : ""}.`;
  } else if (delivery.status === "In transit") locationMessage = "Your item is on the way. Waiting for the next location update.";
  else if (delivery.status === "Picked up") locationMessage = "Your item has been picked up. Live travel updates are starting.";

  if (!trackingDay && delivery.status !== "Delivered") {
    return <div className={`requester-tracking-scheduled ${className}`.trim()}>Tracking opens on {formatDeliveryDay(delivery.deadline)}.</div>;
  }

  return (
    <section className={`requester-tracking-card ${className}`.trim()} aria-label="Delivery tracking updates">
      <div className="requester-tracking-heading"><b>Delivery updates</b><span className={isLive ? "tracking-live-indicator" : ""}>{isLive ? "LIVE" : delivery.status === "Delivered" ? "COMPLETE" : "TRACKING"}</span></div>
      <div className="delivery-timeline">
        {steps.map((step, index) => {
          const isOnWayProgress = delivery.status === "In transit" && index === 3;
          const fallbackPercent = pickupPoint && trackingPoint && dropPoint
            ? Math.max(0, Math.min(100, Math.round((1 - distanceBetweenCoordinatesKm(trackingPoint, dropPoint) / Math.max(distanceBetweenCoordinatesKm(pickupPoint, dropPoint), 0.1)) * 100)))
            : 0;
          const progressPercent = routeEstimate?.percent ?? fallbackPercent;
          return <div className={`delivery-timeline-step ${index < lastCompleted || (delivery.status === "Delivered" && index === 4) ? "complete" : ""} ${index === lastCompleted && delivery.status !== "Delivered" ? "current" : ""} ${isOnWayProgress ? "on-way-progress" : ""}`} style={isOnWayProgress ? { "--timeline-progress": `${progressPercent}%` } : undefined} key={step.title}>
            <i aria-hidden="true" />
            <div><b>{step.title}</b><small>{step.at ? shortTime(step.at) : index === lastCompleted + 1 ? "Up next" : ""}</small></div>
          </div>
        })}
      </div>
      <div className="requester-tracking-message"><b>{locationMessage}</b>{isLive && tracking?.updated_at && <small>{relativeTime(tracking.updated_at, now)}</small>}</div>
    </section>
  );
}
