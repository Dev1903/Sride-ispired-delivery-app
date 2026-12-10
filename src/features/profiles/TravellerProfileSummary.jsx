import { useState } from "react";
import Icon from "@/shared/ui/Icon.jsx";
import { getWayfarerTier } from "./tiers.js";

export default function TravellerProfileSummary({ name = "Traveller", avatarUrl = "", profile = { average: null, count: 0 }, className = "" }) {
  const [profileOpen, setProfileOpen] = useState(false);
  const tier = getWayfarerTier(profile.average);
  const initials = name.split(/\s+/).filter(Boolean).map((part) => part[0]).join("").slice(0, 2).toUpperCase();

  return (
    <>
      <section className={`traveller-profile-summary ${className}`.trim()} role="button" tabIndex={0} aria-haspopup="dialog" aria-label={`View ${name}'s traveller profile`} onClick={() => setProfileOpen(true)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setProfileOpen(true); } }}>
        <span className={`traveller-avatar-ring ring-${tier.code.toLowerCase()}`} title={tier.name}>
          <span className="traveller-profile-avatar">{avatarUrl ? <img src={avatarUrl} alt="" /> : initials || "WF"}</span>
          <span className={`traveller-tier-code tier-${tier.code.toLowerCase()}`} title={tier.name}>{tier.code}</span>
        </span>
        <div className="traveller-profile-info">
          <b>{name}</b>
          <small>{profile.average == null ? "No ratings yet" : <><Icon name="star" size={10} /> {profile.average.toFixed(1)} · {profile.count} rating{profile.count === 1 ? "" : "s"}</>}</small>
        </div>
      </section>
      {profileOpen && <div className="traveller-profile-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setProfileOpen(false); }}>
        <section className="traveller-profile-dialog" role="dialog" aria-modal="true" aria-label={`${name}'s traveller profile`}>
          <button className="traveller-profile-close" type="button" aria-label="Close traveller profile" onClick={() => setProfileOpen(false)}><Icon name="close" size={14} /></button>
          <div className={`traveller-avatar-ring ring-${tier.code.toLowerCase()} traveller-avatar-ring-large`}>
            <span className="traveller-profile-avatar">{avatarUrl ? <img src={avatarUrl} alt="" /> : initials || "WF"}</span>
          </div>
          <h2>{name}</h2>
          <span className={`traveller-tier tier-${tier.code.toLowerCase()} traveller-tier-large`}><b>{tier.code}</b><small>{tier.name}</small></span>
          <div className="traveller-profile-rating-large">{profile.average == null ? "Not rated yet" : <><b><Icon name="star" size={15} /> {profile.average.toFixed(1)} / 5</b><small>From {profile.count} completed-delivery rating{profile.count === 1 ? "" : "s"}</small></>}</div>
          <p className="traveller-tier-description">Wayfarer tiers are based on the average rating from completed deliveries. {tier.range}.</p>
        </section>
      </div>}
    </>
  );
}
