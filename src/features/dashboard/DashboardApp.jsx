import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "@/shared/ui/Icon.jsx";
import RouteMap from "@/features/maps/RouteMap.jsx";
import PagePanel from "@/shared/ui/PagePanel.jsx";
import AuthModal from "@/shared/ui/AuthModal.jsx";
import LocationAutocomplete from "@/features/maps/LocationAutocomplete.jsx";
import ProfileMenu from "@/features/profiles/ProfileMenu.jsx";
import { getWayfarerTier } from "@/features/profiles/tiers.js";
import SettingsPage from "@/features/dashboard/pages/SettingsPage.jsx";
import EarningsPage from "@/features/dashboard/pages/EarningsPage.jsx";
import HistoryPage from "@/features/dashboard/pages/HistoryPage.jsx";
import RequesterDeliveryDetails from "@/features/deliveries/RequesterDeliveryDetails.jsx";
import TravellerDeliveryRoute from "@/features/deliveries/TravellerDeliveryRoute.jsx";
import { initialRequests } from "@/data/demoData.js";
import { supabase, supabaseConfigured } from "@/supabase/client.js";
import { acceptDelivery, createDeliveryRequest, deleteDeliveryRequest, deleteJourney as deleteJourneyRow, editDeliveryRequest, loadEarningsSummary, markAllNotificationsRead as markAllNotificationsReadRow, markNotificationRead as markNotificationReadRow, proposeDeliveryDeadline, proposeDeliveryReward, rateDelivery as rateDeliveryRow, respondToDeadlineProposal, respondToDeliveryReward, saveJourney as saveJourneyRow, shareDeliveryLocation, updateDeliveryStatus, watchDeliveryTracking, watchJourney, watchMyDeliveries, watchNotifications, watchRouteMatches } from "@/supabase/rideRepository.js";
import { buildJourneyRoute, geocodeAddress, getDrivingRoute, matchRequestsToJourney, suggestDeliveryFee } from "@/routing/mapboxRouting.js";
import { distanceBetweenCoordinatesKm, getRouteProgress } from "@/routing/routeProgress.js";
import { isDeliveryTrackingDay } from "@/routing/deliverySchedule.js";
import { dashboardNavigation } from "./navigation.js";
import useDashboardNavigation from "./useDashboardNavigation.js";

function formatDeadline(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(date);
}

function formatNotificationTime(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Just now";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(date);
}

function formatJourneyDate(value) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }) : value;
}

function formatJourneyTime(value) {
  const date = new Date(`1970-01-01T${value}`);
  return Number.isFinite(date.getTime()) ? date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : value;
}

function formatToday() {
  return new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long" }).format(new Date()).toUpperCase();
}

function toLocalDateTimeInput(value) {
  if (!value) return "";
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function selectedLocation(formData, fieldName) {
  try {
    const parsed = JSON.parse(formData.get(`${fieldName}Selection`) || "null");
    return parsed?.label === formData.get(fieldName)?.toString() ? parsed : null;
  } catch {
    return null;
  }
}

function createEmptyJourney() {
  return {
    from: "",
    to: "",
    date: "",
    time: "",
    departureDate: "",
    departureTime: "",
    maxDetourKm: 15,
    maxCarryKg: 5,
    startCoordinates: null,
    destinationCoordinates: null,
    departureAt: null,
    geometry: null,
    distanceKm: 0,
    durationMinutes: 0,
  };
}

function explainNoMatches(diagnostics) {
  if (!diagnostics) return "Checking nearby requests against this road route…";
  if (!diagnostics.candidateCount) return "No open requests were returned within 8 km of this road route. Confirm the request is still open and both saved locations are near the route.";
  if (!diagnostics.rejected) return `${diagnostics.candidateCount} nearby request${diagnostics.candidateCount === 1 ? "" : "s"} found; checking driving detours, deadlines, and carrying capacity…`;
  const rejected = diagnostics?.rejected ?? {};
  const reasons = [];
  if (rejected.detour ?? 0) reasons.push(`${rejected.detour} exceeded the detour limit`);
  if (rejected.deadline ?? 0) reasons.push(`${rejected.deadline} missed the delivery deadline`);
  if (rejected.capacity ?? 0) reasons.push(`${rejected.capacity} exceeded carrying capacity`);
  if (rejected.missingCoordinates ?? 0) reasons.push(`${rejected.missingCoordinates} had no saved map coordinates`);
  if (rejected.routing ?? 0) reasons.push(`${rejected.routing} could not be routed`);
  return `${diagnostics.candidateCount} nearby request${diagnostics.candidateCount === 1 ? "" : "s"} checked; ${reasons.join("; ") || "none passed the route checks"}.`;
}

function App() {
  const { activeTab, setActiveTab } = useDashboardNavigation();
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(!supabaseConfigured);
  const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN;
  const [theme, setTheme] = useState(
    () => localStorage.getItem("wayfarer-theme") || "light",
  );
  const [requests, setRequests] = useState(supabaseConfigured ? [] : initialRequests);
  const [accepted, setAccepted] = useState([]);
  const [deliveryTracking, setDeliveryTracking] = useState({});
  const [earnings, setEarnings] = useState(null);
  const [requestReward, setRequestReward] = useState("");
  const [requestWeightKg, setRequestWeightKg] = useState(0.5);
  const [requestRewardTouched, setRequestRewardTouched] = useState(false);
  const [requestQuoteKm, setRequestQuoteKm] = useState(null);
  const [requestLocations, setRequestLocations] = useState({ pickup: null, delivery: null });
  const [feeOfferId, setFeeOfferId] = useState(null);
  const [feeOfferValue, setFeeOfferValue] = useState("");
  const [ratingDrafts, setRatingDrafts] = useState({});
  const [ratingPrompt, setRatingPrompt] = useState(null);
  const [arrivalPrompt, setArrivalPrompt] = useState(null);
  const [routeDelivery, setRouteDelivery] = useState(null);
  const dismissedRatingPrompts = useRef(new Set());
  const dismissedArrivalPrompts = useRef(new Set());
  const previousDeliveryStatuses = useRef(new Map());
  const [notifications, setNotifications] = useState([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const notificationsRef = useRef(null);
  const notificationPanelRef = useRef(null);
  const searchInputRef = useRef(null);
  
  const [mobileSidebarExpanded, setMobileSidebarExpanded] = useState(false);
  const [dashboardMode, setDashboardMode] = useState(() => localStorage.getItem("wayfarer-dashboard-mode") || "traveller");
  const [filter, setFilter] = useState("Best match");
  const [modal, setModal] = useState("");
  const [notice, setNotice] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const toastTimeout = useRef(null);
  const [search, setSearch] = useState("");
  const [scrollToMatches, setScrollToMatches] = useState(false);

  useEffect(() => {
    for (const item of accepted) {
      const previousStatus = previousDeliveryStatuses.current.get(item.id);
      if (item.isRequester && item.status === "Delivered" && !item.myRating && previousStatus !== "Delivered" && !dismissedRatingPrompts.current.has(item.id)) {
        setRatingPrompt(item);
        break;
      }
    }
    previousDeliveryStatuses.current = new Map(accepted.map((item) => [item.id, item.status]));
  }, [accepted]);

  const [matchDiagnostics, setMatchDiagnostics] = useState(null);
  const [editingRequest, setEditingRequest] = useState(null);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [profileMenuPlacement, setProfileMenuPlacement] = useState("top");
  const profileMenuRef = useRef(null);
  const [displayName, setDisplayName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [journey, setJourney] = useState(createEmptyJourney);
  const [currentLocation, setCurrentLocation] = useState(null);
  const [currentLocationAccuracy, setCurrentLocationAccuracy] = useState(null);
  const [locationStatus, setLocationStatus] = useState("idle");

  useEffect(() => {
    if (!currentLocation || locationStatus !== "ready") return;
    const nearby = accepted.find((item) => {
      if (item.isRequester || !item.pickupCoordinates || !item.deliveryCoordinates) return false;
      const target = item.status === "In transit" ? item.deliveryCoordinates
        : ["Accepted", "Picked up"].includes(item.status) ? item.pickupCoordinates : null;
      if (!target) return false;
      const promptKey = `${item.id}:${item.status}`;
      const validCoordinates = target.length === 2 && target.every((value) => Number.isFinite(Number(value)));
      const radiusKm = Math.max(1, Math.min(1.5, (Number(currentLocationAccuracy) || 0) / 1000));
      return validCoordinates && !dismissedArrivalPrompts.current.has(promptKey)
        && distanceBetweenCoordinatesKm(currentLocation.map(Number), target.map(Number)) <= radiusKm;
    });
    if (nearby) setArrivalPrompt(nearby);
  }, [accepted, currentLocation, currentLocationAccuracy, locationStatus]);

  const locationRequested = useRef(false);
  const lastLocationShare = useRef(new Map());
  const flash = useCallback((message, requestedType) => {
    const text = String(message || "Something happened.");
    const inferredError = /could not|failed|error|denied|invalid|not found|choose |enter |sign in to|add your|do not match|cannot |only your/i.test(text);
    setNotice({ message: text, type: requestedType || (inferredError ? "error" : "success") });
    window.clearTimeout(toastTimeout.current);
    toastTimeout.current = window.setTimeout(() => setNotice(null), 4200);
  }, []);

  useEffect(() => {
    if (modal !== "request") return;
    setRequestReward(editingRequest?.reward ? String(editingRequest.reward) : "");
    setRequestRewardTouched(Boolean(editingRequest?.reward));
    setRequestWeightKg(Number(editingRequest?.weightKg || 0.5));
    setRequestQuoteKm(null);
    setRequestLocations({ pickup: null, delivery: null });
  }, [modal, editingRequest]);

  useEffect(() => {
    if (!supabaseConfigured || !user) { setEarnings(null); return; }
    loadEarningsSummary(supabase, user.id).then(setEarnings).catch((error) => flash(error.message || "Could not load earnings."));
  }, [user, accepted, flash]);

  const toggleProfileMenu = (placement) => {
    setProfileMenuPlacement(placement);
    setProfileMenuOpen((open) => !open);
  };

  const saveProfileSettings = async (event) => {
    event.preventDefault();
    if (!user || !supabaseConfigured) {
      flash("Sign in to save account profile changes.");
      return;
    }
    try {
      let nextAvatarUrl = avatarUrl;
      if (avatarFile) {
        const { error: uploadError } = await supabase.storage.from("avatars").upload(`${user.id}/avatar`, avatarFile, {
          upsert: true,
          contentType: avatarFile.type,
          cacheControl: "3600",
        });
        if (uploadError) throw uploadError;
        nextAvatarUrl = `${supabase.storage.from("avatars").getPublicUrl(`${user.id}/avatar`).data.publicUrl}?v=${Date.now()}`;
      }
      const { data, error } = await supabase.auth.updateUser({
        data: { display_name: displayName.trim(), avatar_url: nextAvatarUrl },
      });
      if (error) throw error;
      setUser(data.user);
      setAvatarUrl(nextAvatarUrl);
      setAvatarFile(null);
      setAvatarPreview("");
      flash("Profile settings saved.");
    } catch (error) {
      flash(error.message || "Could not save profile settings.");
    }
  };

  const changePassword = async (event) => {
    event.preventDefault();
    if (!supabaseConfigured || !user) {
      flash("Sign in to change your password.");
      return;
    }
    if (newPassword.length < 8) {
      flash("Use a password with at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      flash("The passwords do not match.");
      return;
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) flash(error.message);
    else {
      setNewPassword("");
      setConfirmPassword("");
      flash("Password changed.");
    }
  };

  const selectAvatarFile = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) {
      flash("Choose an image under 5 MB.");
      event.target.value = "";
      return;
    }
    setAvatarFile(file);
    const reader = new FileReader();
    reader.onload = () => setAvatarPreview(reader.result?.toString() || "");
    reader.readAsDataURL(file);
  };

  const requestCurrentLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setLocationStatus("unsupported");
      return;
    }
    setLocationStatus("loading");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setCurrentLocation([coords.longitude, coords.latitude]);
        setCurrentLocationAccuracy(coords.accuracy);
        setLocationStatus("ready");
      },
      (error) => setLocationStatus(error.code === error.PERMISSION_DENIED ? "denied" : "unavailable"),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  }, []);

  useEffect(() => {
    localStorage.setItem("wayfarer-theme", theme);
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  useEffect(() => {
    localStorage.setItem("wayfarer-dashboard-mode", dashboardMode);
  }, [dashboardMode]);

  useEffect(() => {
    if (!profileMenuOpen) return undefined;
    const dismiss = (event) => {
      if (!profileMenuRef.current?.contains(event.target)) setProfileMenuOpen(false);
    };
    document.addEventListener("mousedown", dismiss);
    return () => document.removeEventListener("mousedown", dismiss);
  }, [profileMenuOpen]);

  useEffect(() => {
    if (!notificationsOpen) return undefined;
    const dismiss = (event) => {
      if (!notificationsRef.current?.contains(event.target) && !notificationPanelRef.current?.contains(event.target)) setNotificationsOpen(false);
    };
    document.addEventListener("mousedown", dismiss);
    return () => document.removeEventListener("mousedown", dismiss);
  }, [notificationsOpen]);

  useEffect(() => {
    if (activeTab !== "Overview" || !scrollToMatches) return;
    document.getElementById("route-matches")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [activeTab, scrollToMatches]);

  useEffect(() => {
    const handleShortcut = (event) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      setDashboardMode("traveller");
      setActiveTab("Overview");
      if (!journey.geometry) {
        setModal("journey");
        return;
      }
      window.setTimeout(() => searchInputRef.current?.focus(), 80);
    };
    document.addEventListener("keydown", handleShortcut);
    return () => document.removeEventListener("keydown", handleShortcut);
  }, [journey.geometry]);

  useEffect(() => {
    if (activeTab !== "Overview" || dashboardMode !== "traveller" || locationRequested.current) return;
    locationRequested.current = true;
    requestCurrentLocation();
  }, [activeTab, dashboardMode, requestCurrentLocation]);

  useEffect(() => {
    if (!supabaseConfigured) return undefined;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const currentUser = session?.user || null;
      setUser(currentUser);
      if (!currentUser) setNotifications([]);
      setDisplayName(currentUser?.user_metadata?.display_name || "");
      setAvatarUrl(currentUser?.user_metadata?.avatar_url || "");
      setAvatarPreview("");
      setAvatarFile(null);
      if (!currentUser) {
        setAccepted([]);
        setRequests([]);
        setJourney(createEmptyJourney());
      }
      setAuthReady(true);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabaseConfigured || !authReady || !user) return undefined;
    return watchJourney(supabase, user.id, (savedJourney) => setJourney(savedJourney || createEmptyJourney()), (error) => flash(error.message));
  }, [user, authReady, flash]);

  useEffect(() => {
    if (!supabaseConfigured || !authReady || !user || !journey.geometry) return undefined;
    return watchRouteMatches(supabase, user.id, journey.geometry, (candidates) => {
      setMatchDiagnostics({ candidateCount: candidates.length, matchCount: 0, rejected: null });
      matchRequestsToJourney(journey, candidates, mapboxToken, setMatchDiagnostics)
        .then(setRequests)
        .catch((error) => flash(error.message));
    }, (error) => flash(error.message));
  }, [user, authReady, journey, mapboxToken, flash]);

  useEffect(() => {
    if (!supabaseConfigured || !authReady || !user) return undefined;
    return watchMyDeliveries(supabase, user.id, setAccepted, (error) => flash(error.message));
  }, [user, authReady, flash]);

  useEffect(() => {
    if (!supabaseConfigured || !authReady || !user) return undefined;
    return watchDeliveryTracking(supabase, user.id, setDeliveryTracking, (error) => flash(error.message));
  }, [user, authReady, flash]);

  useEffect(() => {
    const trackedDeliveries = accepted.filter((item) => !item.isRequester && ["Picked up", "In transit"].includes(item.status));
    const hasActiveTravellerDelivery = accepted.some((item) => !item.isRequester && ["Accepted", "Picked up", "In transit"].includes(item.status));
    const shouldTrackJourney = activeTab === "Overview" && dashboardMode === "traveller" && Boolean(journey.geometry);
    if (!trackedDeliveries.length && !shouldTrackJourney && !hasActiveTravellerDelivery) return undefined;
    if (!navigator.geolocation) { setLocationStatus("unsupported"); return undefined; }

    const watchId = navigator.geolocation.watchPosition(({ coords }) => {
      const coordinates = [coords.longitude, coords.latitude];
      setCurrentLocation(coordinates);
      setCurrentLocationAccuracy(coords.accuracy);
      setLocationStatus("ready");
      if (!supabaseConfigured || !user) return;
      const now = Date.now();
      trackedDeliveries.forEach((delivery) => {
        if (!isDeliveryTrackingDay(delivery.deadline)) return;
        const previous = lastLocationShare.current.get(delivery.id);
        const movedKm = previous ? distanceBetweenCoordinatesKm(previous.coordinates, coordinates) : Infinity;
        if (previous && now - previous.at < 60000 && movedKm < 0.15) return;
        lastLocationShare.current.set(delivery.id, { coordinates, at: now });
        shareDeliveryLocation(supabase, delivery.id, user.id, coordinates[0], coordinates[1], coords.accuracy)
          .catch((error) => flash(error.message || "Could not share the delivery location."));
      });
    }, (error) => {
      setLocationStatus(error.code === error.PERMISSION_DENIED ? "denied" : "unavailable");
    }, { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 });

    setLocationStatus("loading");
    return () => navigator.geolocation.clearWatch(watchId);
  }, [accepted, activeTab, dashboardMode, journey.geometry, user, flash]);

  useEffect(() => {
    if (!supabaseConfigured || !authReady || !user) return undefined;
    return watchNotifications(supabase, user.id, setNotifications, (error) => flash(error.message));
  }, [user, authReady, flash]);

  useEffect(() => {
    if (supabaseConfigured || !mapboxToken || !journey.geometry) return undefined;
    let cancelled = false;
    matchRequestsToJourney(journey, initialRequests, mapboxToken)
      .then((matches) => { if (!cancelled) setRequests(matches); })
      .catch((error) => { if (!cancelled) flash(error.message); });
    return () => { cancelled = true; };
  }, [mapboxToken, journey, flash]);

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
          : b.reward / Math.max(b.detour, 0.5) - a.reward / Math.max(a.detour, 0.5),
    );
  }, [requests, filter, search]);

  const acceptRequest = async (request) => {
    if (supabaseConfigured && !user) {
      setModal("auth");
      flash("Sign in to accept a delivery.");
      return;
    }
    if (supabaseConfigured) {
      try {
        await acceptDelivery(supabase, request, user);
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
    if (supabaseConfigured) {
      const nextStatus = currentDelivery?.status === "Accepted" ? "picked_up" : currentDelivery?.status === "Picked up" ? "in_transit" : "delivered";
      try {
        await updateDeliveryStatus(supabase, id, user.id, nextStatus);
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
  const proposeNewDeadline = async (request) => {
    const proposed = new Date(Date.parse(request.estimatedArrival) + 30 * 60 * 1000).toISOString();
    try {
      await proposeDeliveryDeadline(supabase, request.id, proposed);
      flash(`Later deadline proposed for ${request.item}. The requester can accept or decline it.`);
    } catch (error) {
      flash(error.message || "Could not send the deadline proposal.");
    }
  };
  const respondDeadline = async (request, accept) => {
    try {
      await respondToDeadlineProposal(supabase, request.id, accept);
      flash(accept ? "Deadline accepted. The traveller is assigned to your delivery." : "Proposal declined. Your request is open to other travellers.");
    } catch (error) {
      flash(error.message || "Could not respond to the deadline proposal.");
    }
  };
  const chooseFeeLocation = async (kind, place) => {
    const next = { ...requestLocations, [kind]: place };
    setRequestLocations(next);
    if (!next.pickup?.coordinates || !next.delivery?.coordinates || !mapboxToken) return;
    try {
      const route = await getDrivingRoute([next.pickup.coordinates, next.delivery.coordinates], mapboxToken);
      const km = route.distance / 1000;
      setRequestQuoteKm(km);
      if (!requestRewardTouched) setRequestReward(String(suggestDeliveryFee(km, requestWeightKg)));
    } catch {
      setRequestQuoteKm(null);
    }
  };
  const sendFeeOffer = async (request, amount) => {
    const reward = Math.round(Number(amount));
    if (!Number.isFinite(reward) || reward < 1 || reward > 100000) {
      flash("Enter a delivery fee between ₹1 and ₹100,000.");
      return;
    }
    if (supabaseConfigured && !user) { setModal("auth"); return; }
    try {
      if (supabaseConfigured) await proposeDeliveryReward(supabase, request.id, reward);
      else {
        setAccepted((items) => items.map((item) => item.id === request.id
          ? { ...item, status: "Price proposed", proposedReward: reward, rewardProposedBy: item.isRequester ? "requester" : "traveller" }
          : item));
        setRequests((items) => items.filter((item) => item.id !== request.id));
      }
      setFeeOfferId(null);
      setFeeOfferValue("");
      flash(`₹${reward} fee offer sent. The other person can accept or counteroffer.`);
    } catch (error) { flash(error.message || "Could not send the fee offer."); }
  };
  const respondFeeOffer = async (request, accept) => {
    try {
      if (supabaseConfigured) await respondToDeliveryReward(supabase, request.id, accept);
      else if (accept) setAccepted((items) => items.map((item) => item.id === request.id
        ? { ...item, status: "Accepted", reward: item.proposedReward || item.reward, proposedReward: null }
        : item));
      else setAccepted((items) => items.map((item) => item.id === request.id
        ? { ...item, status: "Open", proposedReward: null, traveller_id: null }
        : item));
      flash(accept ? "Fee accepted. The delivery is confirmed." : "Fee offer declined. The request is open again.");
    } catch (error) { flash(error.message || "Could not respond to the fee offer."); }
  };
  const submitDeliveryRating = async (request, event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const stars = Number(ratingDrafts[request.id]?.stars || 0);
    if (stars < 1 || stars > 5) { flash("Choose a star rating first."); return; }
    const review = form.get("review")?.toString() || "";
    try {
      if (supabaseConfigured) await rateDeliveryRow(supabase, request.id, stars, review);
      setAccepted((items) => items.map((item) => item.id === request.id
        ? { ...item, myRating: { stars, review }, deliveryRating: { stars, review } }
        : item));
      setRatingPrompt(null);
      flash("Thanks for rating your traveller.");
    } catch (error) { flash(error.message || "Could not save your rating."); }
  };
  const removeRequest = async (request) => {
    setConfirmDialog({
      title: "Delete this delivery request?",
      copy: `The request for “${request.item}” will be removed. This action cannot be undone.`,
      actionLabel: "Delete request",
      onConfirm: async () => {
        try {
          if (supabaseConfigured) await deleteDeliveryRequest(supabase, request.id, user.id);
          setAccepted((items) => items.filter((item) => item.id !== request.id));
          flash("Delivery request deleted.");
        } catch (error) { flash(error.message || "Could not delete this request."); }
      },
    });
  };
  const unreadNotificationCount = notifications.filter((notification) => !notification.read_at).length;
  const openNotification = async (notification) => {
    setNotificationsOpen(false);
    if (!notification.read_at && user) {
      const readAt = new Date().toISOString();
      setNotifications((items) => items.map((item) => item.id === notification.id ? { ...item, read_at: readAt } : item));
      try {
        await markNotificationReadRow(supabase, notification.id, user.id);
      } catch (error) {
        flash(error.message || "Could not mark the notification as read.");
      }
    }
    setDashboardMode(["deadline_accepted", "deadline_declined", "delivery_fee_countered"].includes(notification.kind) ? "traveller" : "requester");
    setActiveTab(notification.kind === "delivery_delivered" ? "History" : "Deliveries");
  };
  const markAllNotificationsRead = async () => {
    if (!user || !unreadNotificationCount) return;
    const readAt = new Date().toISOString();
    setNotifications((items) => items.map((item) => item.read_at ? item : { ...item, read_at: readAt }));
    try {
      await markAllNotificationsReadRow(supabase, user.id);
    } catch (error) {
      flash(error.message || "Could not mark notifications as read.");
    }
  };
  const createRequest = async (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const item = data.get("item")?.toString().trim() || "New delivery";
    const weightKg = Number(data.get("weightKg")) || 0.5;
    if (supabaseConfigured && !user) {
      setModal("auth");
      flash("Sign in to publish a delivery request.");
      return;
    }
    if (supabaseConfigured && !mapboxToken) {
      flash("Add your Mapbox token before publishing a mappable request.");
      return;
    }
    try {
      const originSelection = selectedLocation(data, "from");
      const destinationSelection = selectedLocation(data, "to");
      const [pickup, destination] = mapboxToken
        ? await Promise.all([
            originSelection || geocodeAddress(data.get("from").toString(), mapboxToken),
            destinationSelection || geocodeAddress(data.get("to").toString(), mapboxToken),
          ])
        : [{ label: data.get("from").toString(), area: data.get("from").toString(), coordinates: null }, { label: data.get("to").toString(), area: data.get("to").toString(), coordinates: null }];
      const deadline = new Date(data.get("deadline").toString()).toISOString();
      const roadDistanceKm = mapboxToken && pickup.coordinates && destination.coordinates
        ? (await getDrivingRoute([pickup.coordinates, destination.coordinates], mapboxToken)).distance / 1000
        : requestQuoteKm || 0;
      const calculatedFee = suggestDeliveryFee(roadDistanceKm, weightKg);
      const request = {
        id: editingRequest?.id || `local-${Date.now()}`,
        item,
        type: data.get("type")?.toString() || "Personal item",
        from: pickup.label,
        to: destination.label,
        pickupArea: pickup.area,
        deliveryArea: destination.area,
        pickupCoordinates: pickup.coordinates,
        deliveryCoordinates: destination.coordinates,
        pickup: pickup.area,
        drop: destination.area,
        detour: 0,
        minutes: 0,
        reward: Number(data.get("reward")) || calculatedFee,
        weight: `${weightKg} kg`,
        weightKg,
        deadline,
        requester_name: user?.user_metadata?.display_name || "You",
        initials: "YO",
        name: "You",
        color: "mint",
        icon: "box",
      };
      if (editingRequest) {
        if (supabaseConfigured) await editDeliveryRequest(supabase, editingRequest.id, request);
        else setRequests((items) => items.map((item) => item.id === editingRequest.id ? { ...item, ...request } : item));
        flash("Your delivery request has been updated.");
      } else if (supabaseConfigured) {
        await createDeliveryRequest(supabase, user, request);
        flash("Your request is live. We’ll match it against road routes.");
      } else if (mapboxToken && journey.geometry) {
        const matches = await matchRequestsToJourney(journey, [...requests, request], mapboxToken);
        setRequests(matches);
        flash("Your request is live and route matching is updated.");
      } else {
        setRequests((items) => [request, ...items]);
        flash("Your request is saved in this demo session.");
      }
    } catch (error) {
      flash(error.message || "Could not create that delivery request.");
      return;
    }
    setModal("");
    setEditingRequest(null);
    if (!editingRequest) setDashboardMode("requester");
    setActiveTab("Overview");
  };
  const saveJourney = async (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (supabaseConfigured && !user) {
      setModal("auth");
      flash("Sign in to save your journey.");
      return;
    }
    if (supabaseConfigured && !mapboxToken) {
      flash("Add your Mapbox token before saving a routed journey.");
      return;
    }
    const updatedJourney = {
      from: data.get("from")?.toString().trim() || "",
      to: data.get("to")?.toString().trim() || "",
      departureDate: data.get("date")?.toString(),
      departureTime: data.get("time")?.toString(),
      date: formatJourneyDate(data.get("date")?.toString()),
      time: formatJourneyTime(data.get("time")?.toString()),
      maxDetourKm: Number(data.get("detour")) || 15,
      maxCarryKg: Number(data.get("maxCarryKg")) || 5,
      departureAt: new Date(`${data.get("date")}T${data.get("time")}`).toISOString(),
    };
    try {
      if (mapboxToken) Object.assign(updatedJourney, await buildJourneyRoute(
        updatedJourney.from,
        updatedJourney.to,
        mapboxToken,
        selectedLocation(data, "from"),
        selectedLocation(data, "to"),
      ));
      if (supabaseConfigured) await saveJourneyRow(supabase, user.id, updatedJourney);
      setJourney(updatedJourney);
    } catch (error) {
      flash(error.message || "Could not save your journey.");
      return;
    }
    setModal("");
    flash("Your journey is published and matching is on.");
  };

  const removeJourney = async () => {
    if (!journey.geometry) return;
    setConfirmDialog({
      title: "Delete your journey?",
      copy: `Your ${journey.from} to ${journey.to} journey will be removed from route matching.`,
      actionLabel: "Delete journey",
      onConfirm: async () => {
        try {
          if (supabaseConfigured && user) await deleteJourneyRow(supabase, user.id);
          setJourney(createEmptyJourney());
          setRequests([]);
          setMatchDiagnostics(null);
          flash("Journey deleted. Your GPS location is still available on the map.");
        } catch (error) { flash(error.message || "Could not delete your journey."); }
      },
    });
  };

  const fullName = displayName || user?.email?.split("@")[0] || "Wayfarer member";
  const journeyProgress = getRouteProgress(journey.geometry, currentLocation);
  const visibleJourneyProgress = journeyProgress && journeyProgress.offRouteKm <= 5 ? journeyProgress : null;
  const activeTravellerDeliveries = useMemo(() => accepted.filter((item) => !item.isRequester && ["Accepted", "Picked up", "In transit"].includes(item.status)
    && item.pickupCoordinates?.length === 2 && item.deliveryCoordinates?.length === 2
    && [...item.pickupCoordinates, ...item.deliveryCoordinates].every((value) => Number.isFinite(Number(value)))), [accepted]);
  const initials = fullName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  const myTravellerTier = getWayfarerTier(earnings?.averageRating ?? null);
  const myTravellerProfile = { average: earnings?.averageRating ?? null, count: earnings?.ratingCount || 0 };
  const profileMenu = profileMenuOpen && (
    <div ref={profileMenuRef} className={`profile-menu ${profileMenuPlacement === "top" ? "profile-menu-top" : "profile-menu-bottom"}`}>
      <ProfileMenu
        name={fullName}
        email={user?.email}
        avatarUrl={avatarUrl}
        profile={myTravellerProfile}
        theme={theme}
        dashboardMode={dashboardMode}
        onOpenSettings={() => { setActiveTab("Settings"); setProfileMenuOpen(false); }}
        onToggleTheme={() => setTheme((current) => current === "dark" ? "light" : "dark")}
        onModeChange={setDashboardMode}
        onSignOut={async () => {
          setProfileMenuOpen(false);
          if (!user || !supabaseConfigured) { setModal("auth"); return; }
          const { error } = await supabase.auth.signOut();
          flash(error ? error.message : "You’ve signed out.");
        }}
      />
    </div>
  );

  return (
    <div className={`app-shell flex min-h-screen ${theme === "dark" ? "theme-dark dark" : "theme-light"}`}>
      <aside className={`sidebar fixed inset-y-0 left-0 z-20 flex flex-col transition-all duration-200 ${mobileSidebarExpanded ? "mobile-expanded" : ""}`}>
        <a
          className="brand flex items-center gap-2.5 font-extrabold"
          href="#overview"
          onClick={() => { setActiveTab("Overview"); setMobileSidebarExpanded(false); }}
        >
          <span className="brand-mark">
            <Icon name="route" size={21} />
          </span>
          <span>
            wayfarer<span className="brand-dot">.</span>
            <small>GO TOGETHER</small>
          </span>
        </a>
        <button className="mobile-sidebar-toggle items-center justify-center gap-2 rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-violet-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200" type="button" aria-label={mobileSidebarExpanded ? "Collapse navigation" : "Expand navigation"} aria-expanded={mobileSidebarExpanded} onClick={() => setMobileSidebarExpanded((expanded) => !expanded)}>
          <Icon name="chevron" size={16} />
          <span>{mobileSidebarExpanded ? "Collapse menu" : "Expand menu"}</span>
        </button>
        <span className="nav-label">WORKSPACE</span>
        <nav className="nav-list">
          {dashboardNavigation.filter(({ label }) => !["Safety", "Help"].includes(label)).map(({ label, icon }) => (
            <button
              key={label}
              className={`nav-link ${activeTab === label ? "active" : ""}`}
              onClick={() => { setActiveTab(label); setMobileSidebarExpanded(false); }}
            >
              <Icon name={icon} />
              <span>{label}</span>
              {label === "Deliveries" && accepted.filter((item) => item.status !== "Delivered").length > 0 && (
                <b className="nav-count">{accepted.filter((item) => item.status !== "Delivered").length}</b>
              )}
              {label === "Overview" && <span className="nav-active-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="profile-menu-anchor bottom-profile-anchor">
            <button className="profile" aria-expanded={profileMenuOpen && profileMenuPlacement === "bottom"} onClick={() => toggleProfileMenu("bottom")}>
              <span className={`avatar avatar-profile account-avatar-tier account-tier-${myTravellerTier.code.toLowerCase()}`} data-tier={myTravellerTier.code} title={myTravellerTier.name}>{avatarUrl ? <img src={avatarUrl} alt="" /> : initials}</span>
              <span>
                <b>{fullName}</b>
                <small>{dashboardMode === "traveller" ? "Traveller mode" : "Requester mode"}</small>
              </span>
              <span className="profile-dots">···</span>
            </button>
            {profileMenuPlacement === "bottom" && profileMenu}
          </div>
        </div>
      </aside>

      <main className="main-area flex min-h-screen flex-col pb-12">
        <header className="topbar sticky top-0 z-30 flex items-center justify-between bg-white/80 backdrop-blur">
          <div className="breadcrumbs">
            <span>Workspace</span>
            <Icon name="chevron" size={14} />
            <b>{activeTab}</b>
          </div>
          <div className="top-actions">
            <span className="live-pill">
              <i className={currentLocation ? "location-live" : "location-off"} /> {currentLocation ? "GPS active" : "Location off"}
            </span>
            <div className="notification-anchor" ref={notificationsRef}>
              <button
                className="icon-button notification"
                aria-label={unreadNotificationCount ? `Notifications, ${unreadNotificationCount} unread` : "Notifications"}
                aria-expanded={notificationsOpen}
                onClick={() => setNotificationsOpen((open) => !open)}
              >
                <Icon name="bell" />
                {unreadNotificationCount > 0 && <span className="notification-unread-dot" aria-label="Unread notifications" />}
              </button>
              {notificationsOpen && (
                typeof document !== "undefined" && createPortal(
                  <div className={theme === "dark" ? "theme-dark" : ""}>
                    <section className="notification-panel" aria-label="Notifications" ref={notificationPanelRef}>
                      <div className="notification-panel-heading">
                        <div><b>Notifications</b><small>{unreadNotificationCount ? `${unreadNotificationCount} unread` : "You’re all caught up"}</small></div>
                        <button onClick={markAllNotificationsRead} disabled={!unreadNotificationCount}>Mark all read</button>
                      </div>
                      {!user ? (
                        <div className="notification-empty">Sign in to see your delivery updates.</div>
                      ) : notifications.length ? (
                        <div className="notification-list">
                          {notifications.map((notification) => (
                            <button className={`notification-item ${notification.read_at ? "read" : "unread"}`} key={notification.id} onClick={() => openNotification(notification)}>
                              <span className="notification-item-icon"><Icon name="box" size={15} /></span>
                              <span className="notification-item-copy"><b>{notification.title}</b><small>{notification.body}</small><time>{formatNotificationTime(notification.created_at)}</time></span>
                              {!notification.read_at && <i className="notification-item-dot" />}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="notification-empty">Delivery acceptance, deadline, pickup, and delivery updates will appear here.</div>
                      )}
                    </section>
                  </div>,
                  document.body,
                )
              )}
            </div>
            <div className="profile-menu-anchor top-profile-anchor">
              <button className={`avatar avatar-top account-avatar account-avatar-tier account-tier-${myTravellerTier.code.toLowerCase()}`} data-tier={myTravellerTier.code} title={`${myTravellerTier.name} · Profile menu`} aria-label={`Open profile menu. ${myTravellerTier.name}`} aria-expanded={profileMenuOpen && profileMenuPlacement === "top"} onClick={() => toggleProfileMenu("top")}>
                {avatarUrl ? <img src={avatarUrl} alt="" /> : initials}
              </button>
              {profileMenuPlacement === "top" && profileMenu}
            </div>
          </div>
        </header>

        <div className="page-content mx-auto w-full max-w-[1150px] flex-1 pb-16">
          {activeTab === "Overview" && (
            <>
              <section className="welcome-row" id="overview">
                <div>
                  <div className="eyebrow">
                    <span className="eyebrow-star"><Icon name="sparkles" size={12} /></span> {formatToday()}
                    <span className="eyebrow-line" />
                  </div>
                  <h1>
                    Make your way <span>matter.</span>
                  </h1>
                  <p className="intro">
                    {dashboardMode === "traveller"
                      ? "Share a trip you’re already taking and see what fits along your route."
                      : "Request a delivery and find someone already travelling your way."}
                  </p>
                </div>
                <div className="welcome-actions">
                  {dashboardMode === "traveller" ? (
                    <>
                      <button className="primary-button" onClick={() => setModal("journey")}>
                        <Icon name="plus" size={17} /> Plan a journey
                      </button>
                      <button className="secondary-button request-cta" onClick={() => setDashboardMode("requester")}>I need a delivery</button>
                    </>
                  ) : (
                    <>
                      <button className="primary-button" onClick={() => { setEditingRequest(null); setModal("request"); }}>
                        <Icon name="plus" size={17} /> Request a delivery
                      </button>
                      <button className="secondary-button request-cta" onClick={() => setDashboardMode("traveller")}>I’m travelling</button>
                    </>
                  )}
                </div>
              </section>

              <section className="mode-selector" aria-label="Choose your Wayfarer mode">
                <div className="mode-selector-heading">
                  <span className="section-kicker">YOUR WAYFARER ROLE</span>
                  <small>You can switch any time. One account supports both.</small>
                </div>
                <div className="mode-selector-options">
                  <button className={`mode-option ${dashboardMode === "traveller" ? "selected" : ""}`} onClick={() => setDashboardMode("traveller")} aria-pressed={dashboardMode === "traveller"}>
                    <span className="mode-icon"><Icon name="route" size={18} /></span>
                    <span><b>I’m travelling</b><small>Share a route and carry items along the way</small></span>
                    {dashboardMode === "traveller" && <span className="mode-check"><Icon name="check" size={12} /></span>}
                  </button>
                  <button className={`mode-option ${dashboardMode === "requester" ? "selected" : ""}`} onClick={() => setDashboardMode("requester")} aria-pressed={dashboardMode === "requester"}>
                    <span className="mode-icon"><Icon name="box" size={18} /></span>
                    <span><b>I need a delivery</b><small>Post an item and agree on a delivery time</small></span>
                    {dashboardMode === "requester" && <span className="mode-check"><Icon name="check" size={12} /></span>}
                  </button>
                </div>
              </section>

              {dashboardMode === "traveller" && (journey.geometry ? <section className="journey-card">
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
                    <div className="journey-actions">
                      <button className="edit-button" onClick={() => setModal("journey")}>Edit journey <Icon name="external" size={11} /></button>
                      <button className="delete-request-button" onClick={removeJourney}>Delete journey</button>
                    </div>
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
                      <span className="highway-badge">VIA {activeTravellerDeliveries.length
                        ? activeTravellerDeliveries.map((delivery) => `${(delivery.pickup || delivery.from || "Pickup").split(",")[0]} · ${(delivery.drop || delivery.to || "Drop-off").split(",")[0]}`).join(" · ")
                        : "NH 19"}</span>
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
                        Max {journey.maxDetourKm || 15} km detour · {journey.maxCarryKg || 5} kg capacity
                      </span>
                    </div>
                  </div>
                  <div className="journey-progress">
                    <span style={{ width: `${visibleJourneyProgress?.percent || 0}%` }} />
                  </div>
                  <div className="journey-progress-caption">
                    {visibleJourneyProgress
                      ? `${visibleJourneyProgress.percent}% of your route · ${visibleJourneyProgress.remainingKm.toFixed(1)} km to destination`
                      : journeyProgress
                        ? `GPS is ${journeyProgress.offRouteKm.toFixed(1)} km from your planned route`
                        : "Route progress appears when GPS is active"}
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
                      <b>{requests.length}</b>
                      <small>Good matches</small>
                    </div>
                    <div>
                      <b>
                        {journey.distanceKm?.toFixed(0) || "—"}<span className="stat-unit">km</span>
                      </b>
                      <small>Route length</small>
                    </div>
                    <div>
                      <b>₹{requests.reduce((total, request) => total + Number(request.reward || 0), 0)}</b>
                      <small>Potential rewards</small>
                    </div>
                  </div>
                  <button className="route-status" onClick={() => document.getElementById("route-matches")?.scrollIntoView({ behavior: "smooth", block: "start" })}>
                    <span className="status-icon">
                      <Icon name="spark" size={16} />
                    </span>
                    <span>
                      <b>{requests.length ? "Route looking good" : "No route matches yet"}</b>
                      <small>{requests.length} deliveries fit your preferences · View route matches</small>
                    </span>
                    <Icon name="chevron" size={15} />
                  </button>
                </div>
              </section> : <section className="journey-empty-card">
                <div className="journey-empty-copy">
                  <span className="journey-symbol"><Icon name="route" size={18} /></span>
                  <div><h2>No journey published</h2><p>Plan a trip to see delivery requests along your route. Your current GPS position is marked on the map.</p></div>
                  <button className="primary-button" onClick={() => setModal("journey")}><Icon name="plus" size={16} /> Plan a journey</button>
                </div>
                <RouteMap requests={[]} journey={journey} currentLocation={currentLocation} locationStatus={locationStatus} onRequestLocation={requestCurrentLocation} />
              </section>)}

              {dashboardMode === "traveller" && journey.geometry && <section className="match-section" id="route-matches">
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
                      ref={searchInputRef}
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
                    <Icon name="chevron" size={9} />
                  </label>
                </div>
                <div className="match-layout">
                  <div className="request-list">
                    {filtered.length ? (
                      filtered.map((request) => (
                        <article className="request-card" key={request.id}>
                          <div className="request-top">
                            <div className={`item-icon ${request.color}`}>
                              <Icon name={request.icon} size={20} />
                            </div>
                            <span className="match-label">
                              <Icon name="spark" size={12} /> GREAT MATCH
                            </span>
                            <span className="reward">
                              <b>₹{request.reward}</b>
                              <small>offered fee</small>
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
                              By {formatDeadline(request.deadline)}
                            </span>
                          </div>
                          {request.deadlineMissed && (
                            <div className="form-note deadline-proposal-note">
                              <Icon name="clock" size={15} /> Your estimated arrival is {formatDeadline(request.estimatedArrival)}. Propose this later deadline to the requester?
                            </div>
                          )}
                          <div className="request-footer">
                            <div className="requester">
                              <span
                                className={`avatar avatar-${request.color}`}
                              >
                                {request.initials}
                              </span>
                              <span>
                                <b>{request.name}</b>
                                <small>Pickup-ready · Wayfarer member</small>
                              </span>
                            </div>
                            <div className="request-footer-actions">
                              <button className="accept-button" onClick={() => request.deadlineMissed ? proposeNewDeadline(request) : acceptRequest(request)}>
                                {request.deadlineMissed ? "Propose later deadline" : "Accept · ₹" + request.reward} <Icon name="arrow" size={14} />
                              </button>
                              {!request.deadlineMissed && <button className="secondary-button" onClick={() => { setFeeOfferId(feeOfferId === request.id ? null : request.id); setFeeOfferValue(String(request.reward)); }}>Counter fee</button>}
                            </div>
                          </div>
                          {feeOfferId === request.id && <form className="fee-offer-form" onSubmit={(event) => { event.preventDefault(); sendFeeOffer(request, feeOfferValue); }}>
                            <label>Your delivery fee offer<input type="number" min="1" max="100000" value={feeOfferValue} onChange={(event) => setFeeOfferValue(event.target.value)} required /></label>
                            <button className="accept-button" type="submit">Send offer</button>
                          </form>}
                        </article>
                      ))
                    ) : (
                      <div className="empty-state">
                        <span><Icon name="sparkles" size={18} /></span>
                        <h3>No requests found</h3>
                        <p>{supabaseConfigured ? explainNoMatches(matchDiagnostics) : "Try a different search or check back as new requests come in."}</p>
                        <button
                          className="secondary-button"
                          onClick={() => setSearch("")}
                        >
                          Clear search
                        </button>
                      </div>
                    )}
                  </div>
                  <RouteMap requests={filtered} viaRequests={activeTravellerDeliveries} mapboxToken={mapboxToken} journey={journey} currentLocation={currentLocation} locationStatus={locationStatus} onRequestLocation={requestCurrentLocation} />
                </div>
              </section>}

              {dashboardMode === "traveller" && <section className="how-section">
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
                  <span className="step-arrow"><Icon name="arrow" size={15} /></span>
                  <div>
                    <i>02</i>
                    <b>Pick what feels right</b>
                    <small>Know the detour, time, and reward upfront.</small>
                  </div>
                  <span className="step-arrow"><Icon name="arrow" size={15} /></span>
                  <div>
                    <i>03</i>
                    <b>Make someone's day</b>
                    <small>Drop it off. Keep the reward. Feel good.</small>
                  </div>
                </div>
              </section>}

              {dashboardMode === "requester" && (
                <section className="requester-dashboard">
                  <div className="requester-dashboard-heading">
                    <div>
                      <div className="section-kicker"><Icon name="box" size={14} /> YOUR REQUESTS</div>
                      <h2>Send something with care<span>.</span></h2>
                      <p>Track requests, update details, and respond to a traveller’s deadline or fee offer.</p>
                    </div>
                    <button className="primary-button" onClick={() => { setEditingRequest(null); setModal("request"); }}>
                      <Icon name="plus" size={16} /> New delivery request
                    </button>
                  </div>
                  {accepted.filter((item) => item.isRequester && item.status !== "Delivered").length ? (
                    <div className="requester-order-list">
                      {accepted.filter((item) => item.isRequester && item.status !== "Delivered").map((item) => (
                        <article className="requester-order" key={item.id}>
                          <div className={`item-icon ${item.color} requester-order-icon`}><Icon name={item.icon} size={20} /></div>
                          <div className="requester-order-main">
                            <b>{item.item}</b>
                            <small>{item.from} <Icon name="arrow" size={12} /> {item.to}</small>
                            <small>Reward ₹{item.reward} · Deliver by {formatDeadline(item.deadline)}</small>
                            {item.status === "Deadline proposed" && <p>{item.traveller_name || "Your traveller"} proposes delivery by {formatDeadline(item.proposedDeadlineAt)}.</p>}
                          </div>
                          <span className={`delivery-status requester-order-status status-${item.status.toLowerCase().replaceAll(" ", "-")}`}>{item.status === "Open" ? "Finding traveller" : item.status}</span>
                          {item.isRequester && <RequesterDeliveryDetails className="requester-order-tracking-button" delivery={item} tracking={deliveryTracking[item.id]} mapboxToken={mapboxToken} />}
                          {item.status === "Open" && <div className="requester-order-actions"><button className="secondary-button" onClick={() => { setEditingRequest(item); setModal("request"); }}>Edit request</button><button className="delete-request-button" onClick={() => removeRequest(item)}>Delete request</button></div>}
                          {item.status === "Deadline proposed" && <div className="requester-order-actions"><button className="accept-button" onClick={() => respondDeadline(item, true)}>Accept new deadline</button><button className="secondary-button" onClick={() => respondDeadline(item, false)}>Decline</button></div>}
                          {item.status === "Price proposed" && <>
                            <p className="price-proposal-copy">{item.rewardProposedBy === user?.id ? "Your counteroffer" : `${item.traveller_name || "Traveller"} offers`} ₹{item.proposedReward}</p>
                            {item.rewardProposedBy !== user?.id ? <div className="requester-order-actions">
                              <button className="accept-button" onClick={() => respondFeeOffer(item, true)}>Accept ₹{item.proposedReward}</button>
                              <button className="secondary-button" onClick={() => { setFeeOfferId(item.id); setFeeOfferValue(String(item.proposedReward)); }}>Counteroffer</button>
                              <button className="delete-request-button" onClick={() => respondFeeOffer(item, false)}>Decline</button>
                            </div> : <small className="price-proposal-copy">Waiting for the traveller to respond to your counteroffer.</small>}
                            {feeOfferId === item.id && <form className="fee-offer-form" onSubmit={(event) => { event.preventDefault(); sendFeeOffer(item, feeOfferValue); }}><label>Counter fee<input type="number" min="1" max="100000" value={feeOfferValue} onChange={(event) => setFeeOfferValue(event.target.value)} required /></label><button className="accept-button" type="submit">Send counteroffer</button></form>}
                          </>}
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="requester-empty">
                      <span className="mode-icon"><Icon name="box" size={20} /></span>
                      <b>No active delivery requests</b>
                      <small>Completed requests are in History. Create a new request whenever you need something delivered.</small>
                    </div>
                  )}
                </section>
              )}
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
              {journey.geometry ? <>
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
                <button className="delete-request-button" onClick={removeJourney}>Delete</button>
              </div>
              <button
                className="secondary-button"
                onClick={() => {
                  setScrollToMatches(true);
                  setDashboardMode("traveller");
                  setActiveTab("Overview");
                }}
              >
                View route matches
              </button>
              </> : <div className="journey-detail journey-detail-empty">
                <span className="detail-icon"><Icon name="route" /></span>
                <div><b>No journey published</b><small>Plan a journey to find delivery requests along your route.</small></div>
                <button className="primary-button" onClick={() => setModal("journey")}>Plan a journey</button>
              </div>}
            </PagePanel>
          )}
          {activeTab === "Settings" && <SettingsPage
            user={user}
            initials={initials}
            avatarPreview={avatarPreview}
            avatarUrl={avatarUrl}
            displayName={displayName}
            onDisplayNameChange={setDisplayName}
            onChoosePhoto={selectAvatarFile}
            onSaveProfile={saveProfileSettings}
            newPassword={newPassword}
            onNewPasswordChange={setNewPassword}
            confirmPassword={confirmPassword}
            onConfirmPasswordChange={setConfirmPassword}
            onChangePassword={changePassword}
            dashboardMode={dashboardMode}
            onModeChange={setDashboardMode}
            theme={theme}
            onToggleTheme={() => setTheme((current) => current === "dark" ? "light" : "dark")}
            onSignOut={async () => { if (!user || !supabaseConfigured) { setModal("auth"); return; } const { error } = await supabase.auth.signOut(); flash(error ? error.message : "You’ve signed out."); }}
          />}          {activeTab === "Deliveries" && (
            <PagePanel
              kicker="THE GOOD YOU’RE DOING"
              title="Your deliveries"
              copy="Keep an eye on the little things travelling with you."
              action={dashboardMode === "traveller" ? "Find more" : "Request delivery"}
              onAction={() => {
                if (dashboardMode === "traveller") setActiveTab("Overview");
                else { setActiveTab("Overview"); setEditingRequest(null); setModal("request"); }
              }}
            >
              {accepted.some((item) => !(item.isRequester && item.status === "Delivered")) ? (
                <div className="delivery-list">
                  {accepted.filter((item) => !(item.isRequester && item.status === "Delivered")).map((item) => (
                    <div className={`delivery-row ${item.isRequester ? "requester-delivery-row" : ""}`} key={item.id}>
                      <span className={`item-icon ${item.color} ${item.isRequester ? "requester-delivery-icon" : ""}`}>
                        <Icon name={item.icon} size={20} />
                      </span>
                      <div className={`delivery-info ${item.isRequester ? "requester-delivery-info" : ""}`}>
                        <b>{item.item}</b>
                        <small>
                          {item.from} <Icon name="arrow" size={12} /> {item.to}{" "}
                          · ₹{item.reward}
                        </small>
                      </div>
                      {item.isRequester && <RequesterDeliveryDetails className="requester-delivery-details-button" delivery={item} tracking={deliveryTracking[item.id]} mapboxToken={mapboxToken} />}
                      <span
                        className={`delivery-status ${item.isRequester ? "requester-delivery-status" : ""} status-${item.status.toLowerCase().replace(" ", "-")}`}
                      >
                        {item.isRequester && item.status === "Open" ? "Finding traveller" : item.isRequester && item.status === "Accepted" ? "Traveller accepted" : item.status}
                      </span>
                      {item.isRequester && item.status === "Deadline proposed" && (
                        <div className="deadline-response requester-delivery-response">
                          <small>Traveller proposes delivery by {formatDeadline(item.proposedDeadlineAt)}.</small>
                          <button className="accept-button" onClick={() => respondDeadline(item, true)}>Accept deadline</button>
                          <button className="secondary-button" onClick={() => respondDeadline(item, false)}>Decline</button>
                        </div>
                      )}
                          {item.status === "Price proposed" && (
                        <div className="fee-proposal-actions requester-delivery-offer">
                          <small>{item.rewardProposedBy === user?.id ? "You offered" : `${item.traveller_name || "Traveller"} offered`} ₹{item.proposedReward}</small>
                              {item.rewardProposedBy === user?.id ? <span className="price-proposal-copy">Waiting for the other person’s response.</span> : <>
                                <button className="accept-button" onClick={() => respondFeeOffer(item, true)}>Accept ₹{item.proposedReward}</button>
                                <button className="secondary-button" onClick={() => { setFeeOfferId(item.id); setFeeOfferValue(String(item.proposedReward)); }}>Counter</button>
                                <button className="delete-request-button" onClick={() => respondFeeOffer(item, false)}>Decline</button>
                              </>}
                          {feeOfferId === item.id && <form className="fee-offer-form" onSubmit={(event) => { event.preventDefault(); sendFeeOffer(item, feeOfferValue); }}><label>Counter fee<input type="number" min="1" max="100000" value={feeOfferValue} onChange={(event) => setFeeOfferValue(event.target.value)} required /></label><button className="accept-button" type="submit">Send counter</button></form>}
                        </div>
                      )}
                      {item.isRequester && item.status === "Open" && (
                        <div className="requester-order-actions requester-delivery-actions"><button className="secondary-button" onClick={() => { setEditingRequest(item); setModal("request"); }}>Edit request</button><button className="delete-request-button" onClick={() => removeRequest(item)}>Delete request</button></div>
                      )}
                      {!item.isRequester && item.status !== "Delivered" && (
                        <div className="traveller-delivery-actions">
                          <button className="secondary-button" onClick={() => setRouteDelivery(item)}>Route map</button>
                          <button className="accept-button" onClick={() => advanceStatus(item.id)}>
                          {item.status === "Accepted" ? "Mark picked up" : item.status === "Picked up" ? "Start delivery" : "Mark delivered"}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty-state">
                  <span><Icon name="sparkles" size={18} /></span>
                  <h3>Room for a good deed</h3>
                  <p>Completed requester deliveries are in History. Accept a route match to start another delivery.</p>
                  <button
                    className="primary-button"
                    onClick={() => { setDashboardMode("traveller"); setActiveTab("Overview"); }}
                  >
                    Explore your matches
                  </button>
                </div>
              )}
            </PagePanel>
          )}
          {activeTab === "Safety" && (
            <PagePanel
              kicker="TRAVEL WITH CARE"
              title="Safety first"
              copy="A few practical checks help keep every handoff clear and comfortable."
            >
              <div className="help-content-grid">
                <article className="help-card"><span>01</span><b>Check the item before pickup</b><p>Confirm the item and packaging match the request before taking responsibility for it.</p></article>
                <article className="help-card"><span>02</span><b>Agree on the handoff</b><p>Confirm the pickup and delivery details with the other person before the trip begins.</p></article>
                <article className="help-card"><span>03</span><b>Carry only what you are comfortable with</b><p>Decline items that are unsafe, prohibited, or outside your available capacity.</p></article>
                <article className="help-card"><span>04</span><b>Update delivery status honestly</b><p>Mark an item picked up, in transit, or delivered when that step has actually happened.</p></article>
              </div>
              <div className="help-actions"><button className="secondary-button" onClick={() => setActiveTab("Help")}>Visit help center</button><button className="secondary-button" onClick={() => setActiveTab("Overview")}>Back to overview</button></div>
            </PagePanel>
          )}
          {activeTab === "Help" && (
            <PagePanel
              kicker="WAYFARER HELP"
              title="How can we help?"
              copy="Quick answers for journeys, requests, maps, and delivery updates."
            >
              <div className="help-faq-list">
                <details><summary>Why don’t I see any route matches?</summary><p>Publish a journey first. Matching checks the road route, pickup and delivery locations, carrying capacity, detour, and deadline. A late deadline can be negotiated if the route itself fits.</p></details>
                <details><summary>Why is the map not showing my location?</summary><p>Allow location access for this site in your browser, then use “Use my location” on the map. Browser location access requires a secure connection, such as localhost or HTTPS.</p></details>
                <details><summary>Where can I change my profile or password?</summary><p>Open your profile menu and choose Account settings. You can update your display name, photo, password, theme, and active mode there.</p></details>
                <details><summary>Where do completed deliveries go?</summary><p>Completed deliveries are removed from active requester deliveries and appear under History.</p></details>
                <details><summary>How do I get live delivery notifications?</summary><p>Run the in-app notifications migration from the project’s supabase/migrations folder in your Supabase SQL Editor. Notifications update when a traveller accepts, proposes a deadline, picks up, or delivers an item.</p></details>
              </div>
              <div className="help-actions"><button className="secondary-button" onClick={() => setActiveTab("Settings")}>Open settings</button><button className="secondary-button" onClick={() => setActiveTab("Overview")}>Back to overview</button></div>
            </PagePanel>
          )}
          {activeTab === "Earnings" && <EarningsPage earnings={earnings} accepted={accepted} supabaseConfigured={supabaseConfigured} formatDeadline={formatDeadline} />}          {activeTab === "History" && <HistoryPage accepted={accepted} deliveryTracking={deliveryTracking} mapboxToken={mapboxToken} onRate={setRatingPrompt} />}
        </div>
        <footer className="footer">
          <span>© 2026 Wayfarer. Better journeys, together.</span>
          <span>
            <button className="footer-link" onClick={() => setActiveTab("Safety")}>Safety first</button>
            <i /> <button className="footer-link" onClick={() => setActiveTab("Help")}>Need a hand?</button>
            <i /> Made for the road <span className="footer-heart"><Icon name="heart" size={11} /></span>
          </span>
        </footer>
      </main>

      {modal === "auth" && <AuthModal client={supabase} onClose={() => setModal("")} onSuccess={() => { setModal(""); flash("You’re signed in. Your data is syncing."); }} />}
      {arrivalPrompt && (
        <div className="modal-backdrop delivery-prompt-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { dismissedArrivalPrompts.current.add(`${arrivalPrompt.id}:${arrivalPrompt.status}`); setArrivalPrompt(null); } }}>
          <section className="modal delivery-prompt-modal" role="dialog" aria-modal="true" aria-labelledby="arrival-prompt-title">
            <button className="modal-close" onClick={() => { dismissedArrivalPrompts.current.add(`${arrivalPrompt.id}:${arrivalPrompt.status}`); setArrivalPrompt(null); }} aria-label="Close dialog"><Icon name="close" /></button>
            <span className="modal-mark"><Icon name="route" /></span>
            <div className="section-kicker">YOU’RE NEAR {arrivalPrompt.status === "In transit" ? "DROP-OFF" : "PICKUP"}</div>
            <h2 id="arrival-prompt-title">{arrivalPrompt.status === "Accepted" ? "At the pickup location?" : arrivalPrompt.status === "Picked up" ? "Ready to start delivery?" : "At the drop-off location?"}</h2>
            <p>{arrivalPrompt.status === "In transit" ? `You’re close to ${arrivalPrompt.to}. Confirm after handing “${arrivalPrompt.item}” to the requester.` : `You’re close to ${arrivalPrompt.from}. Update the delivery when you have collected the item.`}</p>
            <div className="delivery-prompt-actions"><button className="secondary-button" onClick={() => { dismissedArrivalPrompts.current.add(`${arrivalPrompt.id}:${arrivalPrompt.status}`); setArrivalPrompt(null); }}>Later</button><button className="accept-button" onClick={async () => { const item = arrivalPrompt; setArrivalPrompt(null); await advanceStatus(item.id); }}>{arrivalPrompt.status === "Accepted" ? "Mark picked up" : arrivalPrompt.status === "Picked up" ? "Start delivery" : "Mark delivered"}</button></div>
          </section>
        </div>
      )}
      {routeDelivery && <div className="modal-backdrop delivery-prompt-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setRouteDelivery(null); }}><section className="modal traveller-route-modal" role="dialog" aria-modal="true" aria-labelledby="traveller-route-title"><button className="modal-close" onClick={() => setRouteDelivery(null)} aria-label="Close route dialog"><Icon name="close" /></button><div className="section-kicker">DELIVERY DIRECTIONS</div><h2 id="traveller-route-title">Your route with this delivery</h2><p>{routeDelivery.from} <Icon name="arrow" size={11} /> {routeDelivery.to} <Icon name="arrow" size={11} /> {journey.to || "Journey destination"}</p><TravellerDeliveryRoute delivery={routeDelivery} journey={journey} currentLocation={currentLocation} mapboxToken={mapboxToken} /></section></div>}
      {confirmDialog && <div className="modal-backdrop app-confirm-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setConfirmDialog(null); }}><section className="modal app-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="app-confirm-title"><button className="modal-close" onClick={() => setConfirmDialog(null)} aria-label="Close dialog"><Icon name="close" /></button><span className="modal-mark confirm-mark"><Icon name="warning" size={17} /></span><div className="section-kicker">PLEASE CONFIRM</div><h2 id="app-confirm-title">{confirmDialog.title}</h2><p>{confirmDialog.copy}</p><div className="delivery-prompt-actions"><button className="secondary-button" onClick={() => setConfirmDialog(null)}>Keep it</button><button className="delete-request-button" onClick={async () => { const action = confirmDialog.onConfirm; setConfirmDialog(null); await action(); }}>{confirmDialog.actionLabel}</button></div></section></div>}
      {ratingPrompt && !ratingPrompt.myRating && ratingPrompt.traveller_id && (
        <div className="modal-backdrop delivery-prompt-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { dismissedRatingPrompts.current.add(ratingPrompt.id); setRatingPrompt(null); } }}>
          <section className="modal delivery-prompt-modal" role="dialog" aria-modal="true" aria-labelledby="delivery-rating-title">
            <button className="modal-close" onClick={() => { dismissedRatingPrompts.current.add(ratingPrompt.id); setRatingPrompt(null); }} aria-label="Close dialog"><Icon name="close" /></button>
            <span className="modal-mark"><Icon name="spark" /></span>
            <div className="section-kicker">DELIVERY COMPLETE</div>
            <h2 id="delivery-rating-title">How was your delivery?</h2>
            <p>Your “{ratingPrompt.item}” has arrived. Rate the traveller to help other Wayfarers choose with confidence.</p>
            <form className="rating-form delivery-rating-prompt-form" onSubmit={(event) => submitDeliveryRating(ratingPrompt, event)}>
              <div className="rating-stars" role="group" aria-label="Choose a star rating">{[1, 2, 3, 4, 5].map((star) => <button key={star} type="button" className={star <= (ratingDrafts[ratingPrompt.id]?.stars || 0) ? "selected" : ""} aria-label={`${star} stars`} aria-pressed={star === ratingDrafts[ratingPrompt.id]?.stars} onClick={() => setRatingDrafts((drafts) => ({ ...drafts, [ratingPrompt.id]: { ...drafts[ratingPrompt.id], stars: star } }))}><Icon name="star" size={20} /></button>)}</div>
              <textarea name="review" maxLength="500" placeholder="Add a short note (optional)" />
              <div className="delivery-prompt-actions"><button className="secondary-button" type="button" onClick={() => { dismissedRatingPrompts.current.add(ratingPrompt.id); setRatingPrompt(null); }}>Later</button><button className="accept-button" type="submit">Submit rating</button></div>
            </form>
          </section>
        </div>
      )}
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
              onClick={() => { setModal(""); setEditingRequest(null); }}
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
                : editingRequest ? "UPDATE YOUR REQUEST" : "SEND SOMETHING WITH CARE"}
            </div>
            <h2 id="modal-title">
              {modal === "journey"
                ? "Where are you headed?"
                : editingRequest ? "Edit delivery request" : "What needs to get there?"}
            </h2>
            <p>
              {modal === "journey"
                ? "We’ll find deliveries that fit your actual journey."
                : editingRequest ? "Update the item, route, deadline, or reward while no traveller has accepted it." : "A traveller already going your way could bring it along."}
            </p>
            <form onSubmit={modal === "journey" ? saveJourney : createRequest}>
              {modal === "journey" ? (
                <>
                  <label>
                    Starting point
                    <LocationAutocomplete name="from" defaultValue={journey.from} placeholder="Search origin" token={mapboxToken} required currentLocation={currentLocation} />
                  </label>
                  <label>
                    Destination
                    <LocationAutocomplete name="to" defaultValue={journey.to} placeholder="Search destination" token={mapboxToken} required currentLocation={currentLocation} />
                  </label>
                  <div className="form-row">
                    <label>
                      Travel date
                      <input name="date" type="date" defaultValue={journey.departureDate || new Date().toISOString().slice(0, 10)} required />
                    </label>
                    <label>
                      Departure time
                      <input name="time" type="time" defaultValue={journey.departureTime || "09:00"} required />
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
                  <label>
                    Available carrying capacity
                    <select name="maxCarryKg" defaultValue={journey.maxCarryKg || 5}>
                      <option value="1">Up to 1 kg</option>
                      <option value="5">Up to 5 kg</option>
                      <option value="10">Up to 10 kg</option>
                      <option value="20">Up to 20 kg</option>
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
                      defaultValue={editingRequest?.item || ""}
                      required
                    />
                  </label>
                  <div className="form-row">
                    <label>
                      Pickup location
                      <LocationAutocomplete name="from" placeholder="Where can they collect it?" defaultValue={editingRequest?.from || ""} token={mapboxToken} required currentLocation={currentLocation} onSelect={(place) => chooseFeeLocation("pickup", place)} />
                    </label>
                    <label>
                      Delivery location
                      <LocationAutocomplete name="to" placeholder="Where should it go?" defaultValue={editingRequest?.to || ""} token={mapboxToken} required currentLocation={currentLocation} onSelect={(place) => chooseFeeLocation("delivery", place)} />
                    </label>
                  </div>
                  <div className="form-row">
                    <label>
                      Item type
                      <select name="type" defaultValue={editingRequest?.type || "Personal item"}>
                        <option>Personal item</option>
                        <option>Electronics</option>
                        <option>Food & treats</option>
                        <option>Books & gifts</option>
                      </select>
                    </label>
                    <label>
                      Approx. weight
                      <input name="weightKg" type="number" min="0.1" step="0.1" value={requestWeightKg} onChange={(event) => { const kg = Number(event.target.value) || 0.1; setRequestWeightKg(kg); if (!requestRewardTouched && requestQuoteKm != null) setRequestReward(String(suggestDeliveryFee(requestQuoteKm, kg))); }} required />
                    </label>
                  </div>
                  <label>
                    Offer a delivery fee
                    <input
                      name="reward"
                      type="number"
                      min="1"
                      value={requestReward}
                      placeholder={requestQuoteKm == null ? "Calculated from distance + weight" : `Suggested ₹${suggestDeliveryFee(requestQuoteKm, requestWeightKg)}`}
                      onChange={(event) => { setRequestRewardTouched(true); setRequestReward(event.target.value); }}
                    />
                  </label>
                  <div className="fee-calculator-note"><Icon name="spark" size={15} /><span><b>{requestQuoteKm == null ? "Suggested fee is calculated from road distance and item weight." : `Suggested fee: ₹${suggestDeliveryFee(requestQuoteKm, requestWeightKg)} for ${requestQuoteKm.toFixed(1)} km and ${requestWeightKg} kg.`}</b><small>Guide: ₹25 base + ₹5/km + ₹8/kg, rounded up to ₹10 (₹40 minimum). You can offer a different amount or negotiate it with a traveller.</small></span></div>
                  <label>
                    Deliver by
                    <input name="deadline" type="datetime-local" defaultValue={toLocalDateTimeInput(editingRequest?.deadline)} required />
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
                    : editingRequest ? "Save request changes" : "Find my traveller"}{" "}
                <Icon name="arrow" size={15} />
              </button>
            </form>
          </section>
        </div>
      )}
      {notice && <div className={`toast toast-${notice.type}`} role="status" aria-live="polite"><span><Icon name={notice.type === "error" ? "warning" : "check"} size={13} /></span><div><small>{notice.type === "error" ? "Needs attention" : "Wayfarer update"}</small><b>{notice.message}</b></div><button type="button" className="toast-close" aria-label="Dismiss notification" onClick={() => setNotice(null)}><Icon name="close" size={12} /></button></div>}
    </div>
  );
}

export default App;
