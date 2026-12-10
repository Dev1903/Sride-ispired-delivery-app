import Icon from "@/shared/ui/Icon.jsx";
import PagePanel from "@/shared/ui/PagePanel.jsx";

export default function SettingsPage({
  user, initials, avatarPreview, avatarUrl, displayName, onDisplayNameChange, onChoosePhoto, onSaveProfile,
  newPassword, onNewPasswordChange, confirmPassword, onConfirmPasswordChange, onChangePassword,
  dashboardMode, onModeChange, theme, onToggleTheme, onSignOut,
}) {
  return (
    <PagePanel kicker="YOUR ACCOUNT" title="Settings" copy="Manage your profile, sign-in security, appearance, and how you use Wayfarer.">
      <div className="settings-layout">
        <section className="settings-card">
          <div className="settings-card-heading"><div><b>Profile details</b><small>How other Wayfarer members see you.</small></div></div>
          <form className="settings-form" onSubmit={onSaveProfile}>
            <div className="settings-avatar-row">
              <span className="settings-avatar">{avatarPreview || avatarUrl ? <img src={avatarPreview || avatarUrl} alt="Profile preview" /> : initials}</span>
              <label className="upload-avatar-button">Change photo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={onChoosePhoto} disabled={!user} /></label>
              <small>PNG, JPG, or WebP · up to 5 MB</small>
            </div>
            <label>Display name<input value={displayName} onChange={(event) => onDisplayNameChange(event.target.value)} placeholder="Your name" disabled={!user} /></label>
            <label>Email address<input value={user?.email || "Sign in to connect an email"} readOnly /></label>
            {!user && <p className="settings-hint">Sign in to edit and save your account profile.</p>}
            <button className="primary-button" type="submit" disabled={!user}>Save profile</button>
          </form>
        </section>
        <section className="settings-card">
          <div className="settings-card-heading"><div><b>Password &amp; security</b><small>Choose a new password for your account.</small></div></div>
          <form className="settings-form" onSubmit={onChangePassword}>
            <label>New password<input type="password" autoComplete="new-password" minLength="8" value={newPassword} onChange={(event) => onNewPasswordChange(event.target.value)} placeholder="At least 8 characters" disabled={!user} required /></label>
            <label>Confirm new password<input type="password" autoComplete="new-password" minLength="8" value={confirmPassword} onChange={(event) => onConfirmPasswordChange(event.target.value)} placeholder="Enter it again" disabled={!user} required /></label>
            <button className="secondary-button" type="submit" disabled={!user}>Update password</button>
            {!user && <p className="settings-hint">Sign in to change your password.</p>}
          </form>
        </section>
        <section className="settings-card settings-preferences">
          <div className="settings-card-heading"><div><b>Preferences</b><small>Choose your current role and appearance.</small></div></div>
          <div className="settings-preference-row">
            <div><b>Current mode</b><small>Switch between travelling and requesting any time.</small></div>
            <div className="settings-mode-buttons">
              <button className={dashboardMode === "traveller" ? "selected" : ""} onClick={() => onModeChange("traveller")}><Icon name="route" size={15} /> Traveller</button>
              <button className={dashboardMode === "requester" ? "selected" : ""} onClick={() => onModeChange("requester")}><Icon name="box" size={15} /> Requester</button>
            </div>
          </div>
          <div className="settings-preference-row">
            <div><b>Appearance</b><small>Set the dashboard theme.</small></div>
            <button className="secondary-button settings-theme-button" onClick={onToggleTheme}><Icon name={theme === "dark" ? "sun" : "moon"} size={15} /> {theme === "dark" ? "Dark mode on" : "Light mode on"}</button>
          </div>
          <div className="settings-preference-row settings-signout-row">
            <div><b>Sign out</b><small>End this session on this device.</small></div>
            <button className="secondary-button" onClick={onSignOut}>Sign out</button>
          </div>
        </section>
      </div>
    </PagePanel>
  );
}
