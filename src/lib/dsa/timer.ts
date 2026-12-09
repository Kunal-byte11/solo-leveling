import { elapsedMs, pauseTimer, startTimer, type TimerState } from "@/lib/timer";
import { DSA_MAX_MINUTES, DSA_MIN_MINUTES } from "./config";

// The practice timer is plain data built from clock times, so a reload, a closed tab or a locked phone
// loses nothing. It also remembers whether you have opened the problem link.

export type DsaTimer = TimerState & { opened: boolean };

export const EMPTY_DSA_TIMER: DsaTimer = { accumulatedMs: 0, startedAt: null, opened: false };
export const dsaTimerKey = (problemId: string) => `dsa-timer:${problemId}`;

/** Reads a saved timer. Anything missing or damaged becomes a fresh one. */
export function parseDsaTimer(raw: string | null): DsaTimer {
  if (!raw) return EMPTY_DSA_TIMER;
  try {
    const v = JSON.parse(raw) as Partial<DsaTimer>;
    const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
    return {
      accumulatedMs: finite(v.accumulatedMs) ? Math.max(0, v.accumulatedMs) : 0,
      startedAt: finite(v.startedAt) ? v.startedAt : null,
      opened: v.opened === true,
    };
  } catch {
    return EMPTY_DSA_TIMER;
  }
}

/** Opening the problem marks it opened and starts the clock (if it is not already running). */
export const openProblem = (t: DsaTimer, now: number): DsaTimer => ({ ...startTimer(t, now), opened: true });
export const pauseDsa = (t: DsaTimer, now: number): DsaTimer => ({ ...pauseTimer(t, now), opened: t.opened });
export const resumeDsa = (t: DsaTimer, now: number): DsaTimer => ({ ...startTimer(t, now), opened: t.opened });

export const MIN_MS = DSA_MIN_MINUTES * 60_000;
const msFor = (minutes: number) => minutes * 60_000;
/** A result button unlocks once the problem was opened AND the time for that result (in minutes) has been worked. */
export const resultsUnlocked = (t: DsaTimer, now: number, minutes: number = DSA_MIN_MINUTES): boolean =>
  t.opened && elapsedMs(t, now) >= msFor(minutes);
/** Whole milliseconds still to work before a result unlocks (0 when unlocked). */
export const msToUnlock = (t: DsaTimer, now: number, minutes: number = DSA_MIN_MINUTES): number => Math.max(0, msFor(minutes) - elapsedMs(t, now));
/** The minutes to log: whole minutes worked, never above the cap, so a timer left running cannot inflate it. */
export const minutesWorked = (t: DsaTimer, now: number): number => Math.min(DSA_MAX_MINUTES, Math.floor(elapsedMs(t, now) / 60_000));
