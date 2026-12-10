import { useEffect, useState } from "react";
import Icon from "@/shared/ui/Icon.jsx";
import TravellerProfileSummary from "../profiles/TravellerProfileSummary.jsx";
import RequesterDeliveryTimeline from "./RequesterDeliveryTimeline.jsx";

export default function RequesterDeliveryDetails({ delivery, tracking, mapboxToken, className = "" }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.body.style.overflow = originalOverflow;
    };
  }, [open]);

  return <>
    <button className={`requester-details-button ${className}`.trim()} type="button" onClick={() => setOpen(true)}>
      <Icon name="clock" size={14} />
      {delivery.traveller_id ? "Track delivery" : "Delivery updates"}
    </button>
    {open && <div className="requester-details-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section className="requester-details-dialog" role="dialog" aria-modal="true" aria-labelledby={`delivery-details-${delivery.id}`}>
        <button className="requester-details-close" type="button" aria-label="Close delivery details" onClick={() => setOpen(false)}><Icon name="close" size={14} /></button>
        <span className="section-kicker">DELIVERY TRACKING</span>
        <h2 id={`delivery-details-${delivery.id}`}>{delivery.item}</h2>
        <p className="requester-details-route">{delivery.from} <Icon name="arrow" size={13} /> {delivery.to}</p>
        {delivery.traveller_id && <TravellerProfileSummary name={delivery.travellerName} profile={delivery.travellerProfile} />}
        <RequesterDeliveryTimeline delivery={delivery} tracking={tracking} mapboxToken={mapboxToken} />
        <div className="requester-details-footer">
          <span><small>Agreed delivery fee</small><b>₹{delivery.reward}</b></span>
          <span><small>Deliver by</small><b>{delivery.deadline ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(delivery.deadline)) : "—"}</b></span>
        </div>
      </section>
    </div>}
  </>;
}
