import { useSyncExternalStore } from "react";

/**
 * Which full-screen messages are open. The daily quest popup opens once on the first open of each new local day.
 * The previews are for development only (see PreviewButtons) and never run in production.
 */
export type OverlayState = {
  dailyOpen: boolean;
  /** A preview of the daily popup, which shows even if today's was already seen. */
  dailyPreview: boolean;
  penaltyPreview: boolean;
  levelPreview: "levelup" | "rankup" | null;
};
const INITIAL: OverlayState = { dailyOpen: false, dailyPreview: false, penaltyPreview: false, levelPreview: null };
export const DAILY_KEY = "daily-popup-day";

let state: OverlayState = INITIAL;
const listeners = new Set<() => void>();
function set(next: Partial<OverlayState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useOverlayState = (): OverlayState => useSyncExternalStore(subscribe, () => state, () => INITIAL);

const seenToday = (day: string) => {
  try {
    return window.localStorage.getItem(DAILY_KEY) === day;
  } catch {
    return false;
  }
};
/** Opens the daily popup unless it was already shown on this local day. Marks the day as shown straight away, so it appears once. */
export function openDailyIfDue(day: string): void {
  if (state.dailyOpen || seenToday(day)) return;
  try {
    window.localStorage.setItem(DAILY_KEY, day);
  } catch {
    // Without storage it may show again on a reload. That is better than never showing it.
  }
  set({ dailyOpen: true });
}
export const closeDaily = () => set({ dailyOpen: false, dailyPreview: false });
export const previewDaily = () => set({ dailyOpen: true, dailyPreview: true });
export const previewPenalty = (on: boolean) => set({ penaltyPreview: on });
export const previewLevel = (kind: "levelup" | "rankup" | null) => set({ levelPreview: kind });
/** For tests. */
export const resetOverlayState = () => {
  state = INITIAL;
  listeners.forEach((l) => l());
};
