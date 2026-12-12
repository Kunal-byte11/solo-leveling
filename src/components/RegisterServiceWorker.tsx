"use client";

import { useEffect } from "react";

/** Registers the app-shell service worker in production builds only. */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      // Check for a new version every time the app opens, so a fix reaches the phone straight away.
      .then((reg) => reg.update())
      .catch(() => {
        // Not fatal: the app works without it, just not offline.
      });
  }, []);
  return null;
}
