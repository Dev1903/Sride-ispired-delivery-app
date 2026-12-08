import { useCallback, useEffect, useMemo, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import Icon from "./components/Icon.jsx";
import RouteMap from "./components/RouteMap.jsx";
import PagePanel from "./components/PagePanel.jsx";
import AuthModal from "./components/AuthModal.jsx";
import { initialRequests } from "./data/demoData.js";
import { firebaseAuth, firebaseEnabled } from "./firebase/firebaseClient.js";
import { acceptDelivery as acceptFirestoreDelivery, createDeliveryRequest as createFirestoreRequest, saveJourney as saveFirestoreJourney, updateDeliveryStatus, watchJourney, watchOpenRequests, watchTravellerDeliveries } from "./firebase/deliveryRepository.js";
import "./App.css";

function App() {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(!firebaseEnabled);
  const [theme, setTheme] = useState(
    () => localStorage.getItem("wayfarer-theme") || "light",
  );
  const [requests, setRequests] = useState(initialRequests);
  const [accepted, setAccepted] = useState([]);
  const [activeTab, setActiveTab] = useState("Overview");
  const [filter, setFilter] = useState("Best match");
  const [modal, setModal] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [journey, setJourney] = useState({
    from: "Kolkata",
    to: "Durgapur",
    date: "Today, 8 Dec",
    time: "2:30 PM",
  });
  const flash = useCallback((message) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3000);
  }, []);

  useEffect(() => {
    localStorage.setItem("wayfarer-theme", theme);
  }, [theme]);

  useEffect(() => {
    if (!firebaseEnabled) return undefined;
    return onAuthStateChanged(firebaseAuth, (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setAccepted([]);
        setJourney({ from: "Kolkata", to: "Durgapur", date: "Today, 8 Dec", time: "2:30 PM" });
      }
      setAuthReady(true);
    });
  }, []);

  useEffect(() => {
    if (!firebaseEnabled || !authReady) return undefined;
    const stopRequests = watchOpenRequests(setRequests, (error) => flash(error.message));
    if (!user) {
      return stopRequests;
    }
    const stopDeliveries = watchTravellerDeliveries(user.uid, setAccepted, (error) => flash(error.message));
    const stopJourney = watchJourney(user.uid, setJourney, (error) => flash(error.message));
    return () => { stopRequests(); stopDeliveries(); stopJourney(); };
  }, [user, authReady, flash]);

  const filtered = useMemo(() => {
    const found = requests.filter((r) =>
      `${r.item} ${r.pickup} ${r.drop} ${r.name}`
        .toLowerCase()
        .includes(search.toLowerCase()),
    );
    return [...found].sort((a, b) =>
      filter === "Highest reward"
        ? b.reward - a.reward
        : filter === "Least detour"
          ? a.detour - b.detour
          : b.reward / b.detour - a.reward / a.detour,
    );
  }, [requests, filter, search]);

  const acceptRequest = async (request) => {
    if (firebaseEnabled && !user) {
      setModal("auth");
      flash("Sign in to accept a delivery.");
      return;
    }
    if (firebaseEnabled) {
      try {
        await acceptFirestoreDelivery(request.id, user);
        flash(`${request.item} added to your deliveries`);
      } catch (error) {
        flash(error.message || "Could not accept this delivery.");
      }
      return;
    }
    setAccepted((items) =>
      items.some((item) => item.id === request.id)
        ? items
        : [...items, { ...request, status: "Accepted" }],
    );
    setRequests((items) => items.filter((item) => item.id !== request.id));
    flash(`${request.item} added to your deliveries`);
  };
  const advanceStatus = async (id) => {
    const currentDelivery = accepted.find((item) => item.id === id);
    if (firebaseEnabled) {
      const nextStatus = currentDelivery?.status === "Accepted" ? "picked_up" : currentDelivery?.status === "Picked up" ? "in_transit" : "delivered";
      try {
        await updateDeliveryStatus(id, nextStatus);
        flash(`Delivery marked ${nextStatus.replace("_", " ")}.`);
      } catch (error) {
        flash(error.message || "Could not update delivery status.");
      }
      return;
    }
    setAccepted((items) =>
      items.map((item) =>
        item.id === id
          ? {
              ...item,
              status:
                item.status === "Accepted"
                  ? "Picked up"
                  : item.status === "Picked up"
                    ? "In transit"
                    : "Delivered",
            }
          : item,
      ),
    );
  };
  const createRequest = (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const item = data.get("item")?.toString().trim() || "New delivery";
    const request = {
        id: Date.now(),
        item,
        type: data.get("type")?.toString() || "Personal item",
        from: data.get("from")?.toString() || "Kolkata",
        to: data.get("to")?.toString() || "Bardhaman",
        pickup: "Kolkata",
        drop: "Bardhaman",
        detour: 3.4,
        minutes: 10,
        reward: Number(data.get("reward")) || 220,
        weight: data.get("weight")?.toString() || "0.5 kg",
        deadline: "Today, 9:00 PM",
        initials: "YO",
        name: "You",
        color: "mint",
        icon: "◇",
      };
    if (firebaseEnabled) {
      if (!user) {
        setModal("auth");
        flash("Sign in to publish a delivery request.");
        return;
      }
      createFirestoreRequest(user, request)
        .then(() => flash("Your request is live. We’ll look for a route match."))
        .catch((error) => flash(error.message || "Could not publish the request."));
    } else {
      setRequests((items) => [request, ...items]);
      flash("Your request is live. We’ll find a route match.");
    }
    setModal("");
    setActiveTab("Overview");
  };
  const saveJourney = (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const updatedJourney = {
      from: data.get("from")?.toString() || "Kolkata",
      to: data.get("to")?.toString() || "Durgapur",
      date: data.get("date")?.toString() || "Today, 8 Dec",
      time: data.get("time")?.toString() || "2:30 PM",
    };
    setJourney(updatedJourney);
    if (firebaseEnabled) {
      if (!user) {
        setModal("auth");
        flash("Sign in to save your journey.");
        return;
      }
      saveFirestoreJourney(user.uid, updatedJourney).catch((error) => flash(error.message || "Could not save your journey."));
    }
    setModal("");
    flash("Your journey is published and matching is on.");
  };

  return (
    <div
      className={`app-shell ${theme === "dark" ? "theme-dark dark" : "theme-light"}`}
    >
      <aside className="sidebar">
        <a
          className="brand"
          href="#overview"
          onClick={() => setActiveTab("Overview")}
        >
          <span className="brand-mark">
            <Icon name="route" size={21} />
          </span>
          <span>
            wayfarer<span className="brand-dot">.</span>
            <small>GO TOGETHER</small>
          </span>
        </a>
        <div className="workspace">
          <span className="workspace-icon">S</span>
          <span>
            <b>Sunny's workspace</b>
            <small>Personal account</small>
          </span>
          <span className="workspace-switch">⌄</span>
        </div>
        <span className="nav-label">WORKSPACE</span>
        <nav className="nav-list">
          {[
            ["Overview", "grid"],
            ["My journeys", "route"],
            ["Deliveries", "box"],
            ["History", "clock"],
          ].map(([label, icon]) => (
            <button
              key={label}
              className={`nav-link ${activeTab === label ? "active" : ""}`}
              onClick={() => setActiveTab(label)}
            >
              <Icon name={icon} />
              <span>{label}</span>
              {label === "Deliveries" && accepted.length > 0 && (
                <b className="nav-count">{accepted.length}</b>
              )}
              {label === "Overview" && <span className="nav-active-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="invite-card">
            <div className="invite-icon">✳</div>
            <strong>Good things travel together.</strong>
            <p>Bring a friend along and earn ₹100 each.</p>
            <button
              onClick={() => {
                navigator.clipboard?.writeText("WAYFARER100");
                flash("Invite code copied");
              }}
            >
              Invite a friend <Icon name="arrow" size={14} />
            </button>
          </div>
          <button className="profile">
            <span className="avatar avatar-profile">SK</span>
            <span>
              <b>Sunny Kumar</b>
              <small>Verified traveller</small>
            </span>
            <span className="profile-dots">···</span>
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs">
            <span>Workspace</span>
            <Icon name="chevron" size={14} />
            <b>{activeTab}</b>
          </div>
          <div className="top-actions">
            <span className="live-pill">
              <i /> Kolkata, India
            </span>
            <button
              className="icon-button notification"
              aria-label="Notifications"
              onClick={() => flash("You’re all caught up")}
            >
              <Icon name="bell" />
            </button>
            <button
              className="theme-toggle flex items-center justify-center gap-2 transition-colors"
              type="button"
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              aria-pressed={theme === "dark"}
              onClick={() =>
                setTheme((current) => (current === "dark" ? "light" : "dark"))
              }
            >
              <Icon name={theme === "dark" ? "sun" : "moon"} size={15} />
              <span>{theme === "dark" ? "Light" : "Dark"}</span>
            </button>
            {firebaseEnabled ? (
              user ? (
                <button className="avatar avatar-top account-avatar" title="Sign out" onClick={() => signOut(firebaseAuth).then(() => flash("You’ve signed out.")).catch((error) => flash(error.message))}>
                  {(user.displayName || user.email || "U").split(/\s|@/).filter(Boolean).map((part) => part[0]).join("").slice(0, 2).toUpperCase()}
                </button>
              ) : (
                <button className="account-button" onClick={() => setModal("auth")}>Sign in</button>
              )
            ) : <span className="avatar avatar-top">SK</span>}
          </div>
        </header>

        <div className="page-content">
          {activeTab === "Overview" && (
            <>
              <section className="welcome-row">
                <div>
                  <div className="eyebrow">
                    <span className="eyebrow-star">✳</span> TUESDAY, 8 DECEMBER
                    2026 <span className="eyebrow-line" />
                  </div>
                  <h1>
                    Make your way <span>matter.</span>
                  </h1>
                  <p className="intro">
                    Good afternoon, Sunny. Your next journey could make
                    someone’s day.
                  </p>
                </div>
                <div className="welcome-actions">
                  <button
                    className="primary-button"
                    onClick={() => setModal("journey")}
                  >
                    <Icon name="plus" size={17} /> Plan a journey
                  </button>
                  <button className="secondary-button request-cta" onClick={() => setModal("request")}>
                    Send something
                  </button>
                </div>
              </section>

              <section className="journey-card">
                <div className="journey-main">
                  <div className="journey-heading">
                    <div className="journey-title">
                      <span className="journey-symbol">
                        <Icon name="route" size={18} />
                      </span>
                      <span>
                        <b>Your upcoming journey</b>
                        <small>Let's put those spare miles to good use.</small>
                      </span>
                    </div>
                    <button
                      className="edit-button"
                      onClick={() => setModal("journey")}
                    >
                      Edit journey <span>↗</span>
                    </button>
                  </div>
                  <div className="journey-route">
                    <div className="route-stops">
                      <span className="stop start-stop" />
                      <span className="stop-line" />
                      <span className="stop end-stop" />
                    </div>
                    <div className="route-city start-city">
                      <b>{journey.from}</b>
                      <small>Starting point</small>
                    </div>
                    <div className="route-mid">
                      <span className="highway-badge">VIA NH 19</span>
                    </div>
                    <div className="route-city end-city">
                      <b>{journey.to}</b>
                      <small>Destination</small>
                    </div>
                    <div className="journey-meta">
                      <span>
                        <Icon name="clock" size={15} />
                        {journey.date} · {journey.time}
                      </span>
                      <i />
                      <span>
                        <Icon name="route" size={15} />
                        Max 15 km detour
                      </span>
                    </div>
                  </div>
                  <div className="journey-progress">
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
                <div className="journey-stats">
                  <div className="stat-heading">
                    YOUR ROUTE AT A GLANCE{" "}
                    <span className="status-live">
                      <i /> LIVE
                    </span>
                  </div>
                  <div className="stat-grid">
                    <div>
                      <b>3</b>
                      <small>Good matches</small>
                    </div>
                    <div>
                      <b>
                        34<span className="stat-unit">km</span>
                      </b>
                      <small>Route length</small>
                    </div>
                    <div>
                      <b>₹810</b>
                      <small>Potential rewards</small>
                    </div>
                  </div>
                  <div className="route-status">
                    <span className="status-icon">
                      <Icon name="spark" size={16} />
                    </span>
                    <span>
                      <b>Route looking good</b>
                      <small>3 deliveries fit your preferences</small>
                    </span>
                    <Icon name="chevron" size={15} />
                  </div>
                </div>
              </section>

              <section className="match-section">
                <div className="section-heading">
                  <div>
                    <div className="section-kicker">
                      <Icon name="spark" size={14} /> HANDPICKED FOR YOUR ROUTE
                    </div>
                    <h2>
                      Good things, along the way<span>.</span>
                    </h2>
                    <p>
                      Requests that actually fit your road, timing, and carrying
                      space.
                    </p>
                  </div>
                  <button
                    className="text-button"
                    onClick={() => setActiveTab("Deliveries")}
                  >
                    Your deliveries <Icon name="arrow" size={15} />
                  </button>
                </div>
                <div className="match-toolbar">
                  <span className="match-count">
                    <b>{filtered.length}</b> requests on your route{" "}
                    <span className="live-dot" />
                  </span>
                  <label className="search-box">
                    <Icon name="search" size={16} />
                    <input
                      aria-label="Search requests"
                      placeholder="Search requests..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                    <kbd>⌘ K</kbd>
                  </label>
                  <label className="sort-select">
                    <span>Sort by</span>
                    <select
                      aria-label="Sort requests"
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    >
                      <option>Best match</option>
                      <option>Least detour</option>
                      <option>Highest reward</option>
                    </select>
                  </label>
                </div>
                <div className="match-layout">
                  <div className="request-list">
                    {filtered.length ? (
                      filtered.map((request) => (
                        <article className="request-card" key={request.id}>
                          <div className="request-top">
                            <div className={`item-icon ${request.color}`}>
                              {request.icon}
                            </div>
                            <span className="match-label">
                              <Icon name="spark" size={12} /> GREAT MATCH
                            </span>
                            <span className="reward">
                              <b>₹{request.reward}</b>
                              <small>your reward</small>
                            </span>
                          </div>
                          <h3>{request.item}</h3>
                          <div className="request-type">
                            {request.type} <span>·</span> {request.weight}
                          </div>
                          <div className="request-route">
                            <div className="mini-route">
                              <i />
                              <span />
                              <i />
                            </div>
                            <div className="request-locations">
                              <b>{request.from}</b>
                              <small>{request.to}</small>
                            </div>
                          </div>
                          <div className="match-chips">
                            <span>
                              <Icon name="route" size={13} />
                              <b>+{request.detour} km</b> detour
                            </span>
                            <span>
                              <Icon name="clock" size={13} />
                              <b>+{request.minutes} min</b>
                            </span>
                            <span>
                              <Icon name="clock" size={13} />
                              By {request.deadline.replace("Today, ", "")}
                            </span>
                          </div>
                          <div className="request-footer">
                            <div className="requester">
                              <span
                                className={`avatar avatar-${request.color}`}
                              >
                                {request.initials}
                              </span>
                              <span>
                                <b>{request.name}</b>
                                <small>Pickup-ready · Verified</small>
                              </span>
                            </div>
                            <button
                              className="accept-button"
                              onClick={() => acceptRequest(request)}
                            >
                              Accept delivery <Icon name="arrow" size={14} />
                            </button>
                          </div>
                        </article>
                      ))
                    ) : (
                      <div className="empty-state">
                        <span>✳</span>
                        <h3>No requests found</h3>
                        <p>
                          Try a different search or check back as new requests
                          come in.
                        </p>
                        <button
                          className="secondary-button"
                          onClick={() => setSearch("")}
                        >
                          Clear search
                        </button>
                      </div>
                    )}
                  </div>
                  <RouteMap requests={filtered} journey={journey} />
                </div>
              </section>

              <section className="how-section">
                <div>
                  <div className="section-kicker">
                    THE BETTER WAY TO GET THERE
                  </div>
                  <h2>
                    You're going anyway<span>.</span>
                  </h2>
                  <p>
                    Make the trip a little more useful. A few extra minutes can
                    mean a lot to someone.
                  </p>
                </div>
                <div className="how-steps">
                  <div>
                    <i>01</i>
                    <b>Share where you're headed</b>
                    <small>We'll find requests along your actual route.</small>
                  </div>
                  <span className="step-arrow">→</span>
                  <div>
                    <i>02</i>
                    <b>Pick what feels right</b>
                    <small>Know the detour, time, and reward upfront.</small>
                  </div>
                  <span className="step-arrow">→</span>
                  <div>
                    <i>03</i>
                    <b>Make someone's day</b>
                    <small>Drop it off. Keep the reward. Feel good.</small>
                  </div>
                </div>
              </section>
            </>
          )}

          {activeTab === "My journeys" && (
            <PagePanel
              kicker="YOUR ROAD, YOUR CALL"
              title="My journeys"
              copy="Share a trip you’re already taking and see what fits along the way."
              action="Plan a journey"
              onAction={() => setModal("journey")}
            >
              <div className="journey-detail">
                <span className="detail-icon">
                  <Icon name="route" />
                </span>
                <div>
                  <b>
                    {journey.from} <Icon name="arrow" size={14} /> {journey.to}
                  </b>
                  <small>
                    {journey.date} · {journey.time} · Up to 15 km detour
                  </small>
                </div>
                <span className="detail-badge">Published</span>
                <button
                  className="edit-button"
                  onClick={() => setModal("journey")}
                >
                  Edit
                </button>
              </div>
              <button
                className="secondary-button"
                onClick={() => setActiveTab("Overview")}
              >
                View route matches
              </button>
            </PagePanel>
          )}
          {activeTab === "Deliveries" && (
            <PagePanel
              kicker="THE GOOD YOU’RE DOING"
              title="Your deliveries"
              copy="Keep an eye on the little things travelling with you."
              action="Find more"
              onAction={() => setActiveTab("Overview")}
            >
              {accepted.length ? (
                <div className="delivery-list">
                  {accepted.map((item) => (
                    <div className="delivery-row" key={item.id}>
                      <span className={`item-icon ${item.color}`}>
                        {item.icon}
                      </span>
                      <div className="delivery-info">
                        <b>{item.item}</b>
                        <small>
                          {item.from} <Icon name="arrow" size={12} /> {item.to}{" "}
                          · ₹{item.reward}
                        </small>
                      </div>
                      <span
                        className={`delivery-status status-${item.status.toLowerCase().replace(" ", "-")}`}
                      >
                        {item.status}
                      </span>
                      <button
                        className="accept-button"
                        onClick={() => advanceStatus(item.id)}
                      >
                        {item.status === "Delivered"
                          ? "Complete"
                          : item.status === "Accepted"
                            ? "Mark picked up"
                            : item.status === "Picked up"
                              ? "Start delivery"
                              : "Mark delivered"}
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty-state">
                  <span>✳</span>
                  <h3>Room for a good deed</h3>
                  <p>Accept a route match and it’ll show up here.</p>
                  <button
                    className="primary-button"
                    onClick={() => setActiveTab("Overview")}
                  >
                    Explore your matches
                  </button>
                </div>
              )}
            </PagePanel>
          )}
          {activeTab === "History" && (
            <PagePanel
              kicker="EVERY MILE ADDS UP"
              title="Your history"
              copy="A little good goes a long way."
            >
              <div className="history-summary">
                <span>DELIVERIES COMPLETED</span>
                <b>
                  {
                    accepted.filter((item) => item.status === "Delivered")
                      .length
                  }
                </b>
                <small>Every delivery is one less dedicated trip.</small>
              </div>
              <div className="delivery-list">
                {accepted
                  .filter((item) => item.status === "Delivered")
                  .map((item) => (
                    <div className="delivery-row" key={item.id}>
                      <span className={`item-icon ${item.color}`}>
                        {item.icon}
                      </span>
                      <div className="delivery-info">
                        <b>{item.item}</b>
                        <small>
                          {item.from} <Icon name="arrow" size={12} /> {item.to}
                        </small>
                      </div>
                      <span className="delivery-status status-delivered">
                        Delivered
                      </span>
                      <b className="history-reward">+₹{item.reward}</b>
                    </div>
                  ))}
              </div>
            </PagePanel>
          )}
        </div>
        <footer className="footer">
          <span>© 2026 Wayfarer. Better journeys, together.</span>
          <span>
            <a href="#safety">Safety first</a>
            <i /> <a href="#help">Need a hand?</a>
            <i /> Made for the road <span className="footer-heart">♥</span>
          </span>
        </footer>
      </main>

      {modal === "auth" && <AuthModal onClose={() => setModal("")} onSuccess={() => { setModal(""); flash("You’re signed in. Your data is syncing."); }} />}
      {modal && modal !== "auth" && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModal("");
          }}
        >
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
          >
            <button
              className="modal-close"
              onClick={() => setModal("")}
              aria-label="Close dialog"
            >
              <Icon name="close" />
            </button>
            <span className="modal-mark">
              <Icon name={modal === "journey" ? "route" : "box"} />
            </span>
            <div className="section-kicker">
              {modal === "journey"
                ? "SHARE THE ROAD"
                : "SEND SOMETHING WITH CARE"}
            </div>
            <h2 id="modal-title">
              {modal === "journey"
                ? "Where are you headed?"
                : "What needs to get there?"}
            </h2>
            <p>
              {modal === "journey"
                ? "We’ll find deliveries that fit your actual journey."
                : "A traveller already going your way could bring it along."}
            </p>
            <form onSubmit={modal === "journey" ? saveJourney : createRequest}>
              {modal === "journey" ? (
                <>
                  <label>
                    Starting point
                    <input name="from" defaultValue={journey.from} required />
                  </label>
                  <label>
                    Destination
                    <input name="to" defaultValue={journey.to} required />
                  </label>
                  <div className="form-row">
                    <label>
                      Travel date
                      <input name="date" defaultValue={journey.date} required />
                    </label>
                    <label>
                      Departure time
                      <input name="time" defaultValue={journey.time} required />
                    </label>
                  </div>
                  <label>
                    Maximum extra detour
                    <select name="detour" defaultValue="15">
                      <option value="5">Up to 5 km</option>
                      <option value="15">Up to 15 km</option>
                      <option value="30">Up to 30 km</option>
                    </select>
                  </label>
                </>
              ) : (
                <>
                  <label>
                    Item name
                    <input
                      name="item"
                      placeholder="e.g. A book for my sister"
                      required
                    />
                  </label>
                  <div className="form-row">
                    <label>
                      Pickup location
                      <input
                        name="from"
                        placeholder="Where can they collect it?"
                        required
                      />
                    </label>
                    <label>
                      Delivery location
                      <input
                        name="to"
                        placeholder="Where should it go?"
                        required
                      />
                    </label>
                  </div>
                  <div className="form-row">
                    <label>
                      Item type
                      <select name="type">
                        <option>Personal item</option>
                        <option>Electronics</option>
                        <option>Food & treats</option>
                        <option>Books & gifts</option>
                      </select>
                    </label>
                    <label>
                      Approx. weight
                      <input name="weight" placeholder="e.g. 0.5 kg" />
                    </label>
                  </div>
                  <label>
                    Offer a delivery reward
                    <input
                      name="reward"
                      type="number"
                      min="1"
                      defaultValue="220"
                      required
                    />
                  </label>
                  <div className="form-note">
                    <Icon name="spark" size={15} /> Your request is for an item
                    ready for pickup.
                  </div>
                </>
              )}
              <button className="primary-button modal-submit" type="submit">
                {modal === "journey"
                  ? "Publish my journey"
                  : "Find my traveller"}{" "}
                <Icon name="arrow" size={15} />
              </button>
            </form>
          </section>
        </div>
      )}
      {notice && (
        <div className="toast">
          <span>✓</span>
          {notice}
        </div>
      )}
    </div>
  );
}

export default App;
