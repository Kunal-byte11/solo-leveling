"use client";

import { useEffect, useState } from "react";

export type WakeState = "on" | "off" | "unsupported";

type WakeLockSentinelLike = { release(): Promise<void>; addEventListener(type: "release", cb: () => void): void };
type WakeLockApi = { request(type: "screen"): Promise<WakeLockSentinelLike> };

const api = (): WakeLockApi | undefined =>
  typeof navigator !== "undefined" ? (navigator as unknown as { wakeLock?: WakeLockApi }).wakeLock : undefined;

/**
 * Keeps the screen on while `active`. Browsers drop the lock when the page is hidden, so it is
 * asked for again when the page comes back. Where the API is missing the state says "unsupported".
 */
export function useWakeLock(active: boolean): WakeState {
  const supported = api() !== undefined;
  const [held, setHeld] = useState(false);

  useEffect(() => {
    const wake = api();
    if (!active || !wake) return;
    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;

    const acquire = () => {
      if (document.visibilityState !== "visible") return;
      wake
        .request("screen")
        .then((s) => {
          if (cancelled) return void s.release();
          sentinel = s;
          setHeld(true);
          s.addEventListener("release", () => setHeld(false));
        })
        .catch(() => setHeld(false)); // refused (battery saver, no permission): the workout still works
    };

    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", acquire);
      void sentinel?.release();
      setHeld(false);
    };
  }, [active]);

  if (!supported) return "unsupported";
  return active && held ? "on" : "off";
}
