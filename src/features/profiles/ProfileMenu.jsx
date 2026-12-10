import Icon from "@/shared/ui/Icon.jsx";
import TravellerProfileSummary from "./TravellerProfileSummary.jsx";

export default function ProfileMenu({
  name,
  email,
  avatarUrl,
  profile,
  theme,
  dashboardMode,
  onOpenSettings,
  onToggleTheme,
  onModeChange,
  onSignOut,
}) {
  return (
    <div className="profile-menu-content">
      <div className="profile-menu-heading">
        <b>{name}</b>
        <small>{email || "Demo profile"}</small>
      </div>
      <TravellerProfileSummary name={name} avatarUrl={avatarUrl} profile={profile} />
      <button className="profile-menu-item" onClick={onOpenSettings}>
        <Icon name="settings" size={16} /> Account settings
      </button>
      <div className="profile-menu-divider" />
      <div className="profile-menu-label">APPEARANCE</div>
      <button className="profile-menu-item" onClick={onToggleTheme}>
        <Icon name={theme === "dark" ? "sun" : "moon"} size={16} />
        Switch to {theme === "dark" ? "light" : "dark"} mode
      </button>
      <div className="profile-menu-divider" />
      <div className="profile-menu-label">ACTIVE MODE</div>
      <button className={`profile-menu-item ${dashboardMode === "traveller" ? "chosen" : ""}`} onClick={() => onModeChange("traveller")}>
        <Icon name="route" size={16} /> Traveller {dashboardMode === "traveller" && <span className="menu-check"><Icon name="check" size={11} /></span>}
      </button>
      <button className={`profile-menu-item ${dashboardMode === "requester" ? "chosen" : ""}`} onClick={() => onModeChange("requester")}>
        <Icon name="box" size={16} /> Requester {dashboardMode === "requester" && <span className="menu-check"><Icon name="check" size={11} /></span>}
      </button>
      <button className="profile-menu-item profile-menu-logout" onClick={onSignOut}>
        <Icon name="signout" size={15} /> {email ? "Sign out" : "Sign in"}
      </button>
    </div>
  );
}
