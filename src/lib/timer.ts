// Focus timer state is plain data so it can be saved and tested.
// Elapsed time comes from timestamps, so a sleeping tab or a reload loses nothing.

export type TimerState = { accumulatedMs: number; startedAt: number | null };

export const EMPTY_TIMER: TimerState = { accumulatedMs: 0, startedAt: null };

export function elapsedMs(t: TimerState, now: number): number {
  return t.accumulatedMs + (t.startedAt === null ? 0 : Math.max(0, now - t.startedAt));
}

export function elapsedMinutes(t: TimerState, now: number): number {
  return Math.floor(elapsedMs(t, now) / 60_000);
}

export function startTimer(t: TimerState, now: number): TimerState {
  return t.startedAt === null ? { ...t, startedAt: now } : t;
}

export function pauseTimer(t: TimerState, now: number): TimerState {
  return t.startedAt === null ? t : { accumulatedMs: elapsedMs(t, now), startedAt: null };
}

/** Reads saved state, falling back to an empty timer for anything malformed. */
export function parseTimer(raw: string | null): TimerState {
  if (!raw) return EMPTY_TIMER;
  try {
    const v = JSON.parse(raw) as Partial<TimerState>;
    const acc = typeof v.accumulatedMs === "number" && Number.isFinite(v.accumulatedMs) ? v.accumulatedMs : 0;
    const started = typeof v.startedAt === "number" && Number.isFinite(v.startedAt) ? v.startedAt : null;
    return { accumulatedMs: Math.max(0, acc), startedAt: started };
  } catch {
    return EMPTY_TIMER;
  }
}

// ---- Rest timer between sets: a deadline, so a sleeping tab or phone loses nothing ----

export type Rest = { endsAt: number; total: number };

export const startRest = (seconds: number, now: number): Rest => ({ endsAt: now + seconds * 1000, total: seconds * 1000 });
export const restLeftMs = (r: Rest, now: number): number => Math.max(0, r.endsAt - now);
export const extendRest = (r: Rest, seconds: number): Rest => ({ endsAt: r.endsAt + seconds * 1000, total: r.total + seconds * 1000 });
