import { useSyncExternalStore } from "react";
import { setDucked } from "@/lib/music/duck";
import config from "./lines.json";

/**
 * The moments that have a voice. Each has several motivational lines, and one is picked each time. The wording and the voice live in
 * lines.json, and scripts/generate-voice.mjs makes the files.
 */
export type VoiceId = "daily" | "levelup" | "rankup" | "penalty" | "timesup";
export const MOMENTS: readonly VoiceId[] = ["daily", "levelup", "rankup", "penalty", "timesup"];
export type VoiceLine = { id: string; moment: string; text: string };
export const LINES: readonly VoiceLine[] = config.lines;
export const lineUrl = (lineId: string): string => `/audio/voice/${lineId}.mp3`;
/** The ids of the lines for one moment, in the order of lines.json. */
export const linesFor = (moment: VoiceId): string[] => LINES.filter((l) => l.moment === moment).map((l) => l.id);

/**
 * Picks the line to say for a moment. It is random, but never the same line twice in a row for that moment (when there is a choice),
 * so it does not feel repeated. `rng` is for tests.
 */
export function pickLine(moment: VoiceId, last: string | null, rng: () => number = Math.random): string {
  const all = linesFor(moment);
  const pool = all.length > 1 ? all.filter((id) => id !== last) : all;
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
}

export const VOICE_KEY = "voice-enabled";
/** A line that a browser refused to play (no tap yet) waits this long for the next tap. */
const PENDING_MS = 8000;

// ---- the on/off setting. Off until you turn it on. ---------------------------------------------------------------
const listeners = new Set<() => void>();
const read = (): boolean => {
  try {
    return window.localStorage.getItem(VOICE_KEY) === "1";
  } catch {
    return false;
  }
};
export function setVoiceEnabled(on: boolean): void {
  try {
    window.localStorage.setItem(VOICE_KEY, on ? "1" : "0");
  } catch {
    // Without storage the choice lasts only until the page is reloaded.
  }
  if (!on) stopVoice();
  listeners.forEach((l) => l());
}
export const useVoiceEnabled = (): boolean =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      window.addEventListener("storage", l);
      return () => {
        listeners.delete(l);
        window.removeEventListener("storage", l);
      };
    },
    read,
    () => false,
  );

// ---- playing ----------------------------------------------------------------------------------------------------
let current: HTMLAudioElement | null = null;
let pending: { lineId: string; at: number } | null = null;
const lastByMoment = new Map<VoiceId, string>();

export function stopVoice(): void {
  pending = null;
  if (current) {
    current.pause();
    current = null;
  }
  setDucked(false);
}

function start(lineId: string): void {
  if (typeof Audio === "undefined") return;
  const previous = current;
  previous?.pause();
  const audio = new Audio(lineUrl(lineId));
  current = audio;
  // The music turns down while the voice speaks, and comes back when it is done (or fails, or is cut off).
  const release = () => {
    if (current === audio) setDucked(false);
  };
  audio.addEventListener?.("ended", release);
  audio.addEventListener?.("error", release);
  const p = audio.play();
  setDucked(true);
  // Browsers block sound until the page has been tapped. The line is kept for the next tap instead of being lost.
  p?.catch((err: unknown) => {
    release();
    if ((err as { name?: string } | null)?.name === "NotAllowedError") waitForTap(lineId);
  });
}

function waitForTap(lineId: string): void {
  const first = pending === null;
  pending = { lineId, at: Date.now() };
  if (!first) return;
  const onTap = () => {
    window.removeEventListener("pointerdown", onTap, true);
    const p = pending;
    pending = null;
    if (p && Date.now() - p.at < PENDING_MS && read()) start(p.lineId);
  };
  window.addEventListener("pointerdown", onTap, true);
}

/**
 * Says a motivational line for a moment, if voice is turned on. Returns the line that was chosen (so a test or a screen can know),
 * or null when nothing was said. Never throws: a failed or blocked line is simply silent.
 */
export function playVoice(moment: VoiceId, opts: { force?: boolean; rng?: () => number } = {}): string | null {
  if (!opts.force && !read()) return null;
  try {
    const lineId = pickLine(moment, lastByMoment.get(moment) ?? null, opts.rng);
    lastByMoment.set(moment, lineId);
    start(lineId);
    return lineId;
  } catch {
    return null; // Silent is fine.
  }
}

/** For tests. */
export function resetVoiceForTests(): void {
  setDucked(false);
  current = null;
  pending = null;
  lastByMoment.clear();
}
