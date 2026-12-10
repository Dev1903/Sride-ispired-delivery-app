"use client";

import { useEffect, useState } from "react";

export default function PwaManager() {
  const [waitingWorker, setWaitingWorker] = useState(null);
  const [installPrompt, setInstallPrompt] = useState(null);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return undefined;

    let registration;
    const checkForUpdate = () => {
      if (document.visibilityState === "visible") registration?.update().catch(() => {});
    };

    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((serviceWorkerRegistration) => {
        registration = serviceWorkerRegistration;
        if (registration.waiting && navigator.serviceWorker.controller) {
          setWaitingWorker(registration.waiting);
        }

        registration.addEventListener("updatefound", () => {
          const installingWorker = registration.installing;
          installingWorker?.addEventListener("statechange", () => {
            if (installingWorker.state === "installed" && navigator.serviceWorker.controller) {
              setWaitingWorker(installingWorker);
            }
          });
        });

        document.addEventListener("visibilitychange", checkForUpdate);
        checkForUpdate();
      })
      .catch(() => {});

    const interval = window.setInterval(checkForUpdate, 60 * 60 * 1000);
    const onInstallPrompt = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    window.addEventListener("beforeinstallprompt", onInstallPrompt);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", checkForUpdate);
      window.removeEventListener("beforeinstallprompt", onInstallPrompt);
    };
  }, []);

  const installApp = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
  };

  const applyUpdate = () => {
    if (!waitingWorker) return;
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      () => window.location.reload(),
      { once: true },
    );
    waitingWorker.postMessage({ type: "SKIP_WAITING" });
    setWaitingWorker(null);
  };

  if (!waitingWorker && !installPrompt) return null;

  return (
    <aside className="pwa-actions" aria-live="polite">
      {waitingWorker && (
        <div className="pwa-update-card">
          <div><b>Wayfarer has an update</b><small>Refresh to use the latest version.</small></div>
          <button type="button" onClick={applyUpdate}>Refresh</button>
        </div>
      )}
      {!waitingWorker && installPrompt && (
        <button className="pwa-install-button" type="button" onClick={installApp}>
          Install Wayfarer
        </button>
      )}
    </aside>
  );
}
