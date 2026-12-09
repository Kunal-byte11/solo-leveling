"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { elapsedMs } from "@/lib/timer";
import {
  dsaTimerKey,
  minutesWorked,
  msToUnlock,
  openProblem,
  parseDsaTimer,
  pauseDsa,
  resultsUnlocked,
  resumeDsa,
  type DsaTimer,
} from "./timer";

const CHANGE = "dsa-timer-change";

function write(problemId: string, t: DsaTimer) {
  window.localStorage.setItem(dsaTimerKey(problemId), JSON.stringify(t));
  window.dispatchEvent(new Event(CHANGE));
}

/** Forget a problem's timer, for example once its result is saved or it is skipped. */
export function clearDsaTimer(problemId: string) {
  window.localStorage.removeItem(dsaTimerKey(problemId));
  window.dispatchEvent(new Event(CHANGE));
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/**
 * The saved timer for one problem, shared by every component that shows it (the card and the dialog),
 * kept in localStorage so it survives a reload.
 */
export function useDsaTimer(problemId: string | null) {
  const raw = useSyncExternalStore(
    subscribe,
    () => (problemId ? window.localStorage.getItem(dsaTimerKey(problemId)) : null),
    () => null,
  );
  const timer = useMemo(() => parseDsaTimer(raw), [raw]);
  const [now, setNow] = useState(() => Date.now());
  const running = timer.startedAt !== null;

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);

  // A locked phone freezes timers. The clock time is saved, so on return the display just catches up.
  useEffect(() => {
    const catchUp = () => setNow(Date.now());
    document.addEventListener("visibilitychange", catchUp);
    window.addEventListener("focus", catchUp);
    return () => {
      document.removeEventListener("visibilitychange", catchUp);
      window.removeEventListener("focus", catchUp);
    };
  }, []);

  const act = (fn: (t: DsaTimer, at: number) => DsaTimer) => {
    if (!problemId) return;
    const at = Date.now();
    setNow(at);
    write(problemId, fn(timer, at));
  };

  return {
    timer,
    elapsedMs: elapsedMs(timer, now),
    /** Whether the time for a result taking `minutes` has been worked (and the link opened). Default: the usual minimum. */
    unlockedFor: (minutes?: number) => resultsUnlocked(timer, now, minutes),
    msToUnlockFor: (minutes?: number) => msToUnlock(timer, now, minutes),
    unlocked: resultsUnlocked(timer, now),
    minutes: () => minutesWorked(timer, Date.now()),
    running,
    /** Call when the problem link is opened: marks it opened and starts the clock. */
    open: () => act(openProblem),
    pause: () => act(pauseDsa),
    resume: () => act(resumeDsa),
  };
}
