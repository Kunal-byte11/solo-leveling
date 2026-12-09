import { useSyncExternalStore } from "react";
import { DUCK_LEVEL, isDucked, onDuck } from "./duck";
import { addTracks, getBlob, listTracks, removeTrack, type AddResult, type Track } from "./library";

export type Repeat = "off" | "all" | "one";
export type MusicState = {
  /** The library has been read from the device. */
  ready: boolean;
  tracks: Track[];
  /** The track that is loaded (playing or paused), or null. */
  currentId: string | null;
  playing: boolean;
  /** Seconds into the track, and its length. */
  position: number;
  duration: number;
  /** 0 to 1. The music is turned down further while the voice speaks. */
  volume: number;
  shuffle: boolean;
  repeat: Repeat;
  error: string | null;
};

const VOLUME_KEY = "music-volume";
const SHUFFLE_KEY = "music-shuffle";
const REPEAT_KEY = "music-repeat";
export const DEFAULT_VOLUME = 0.5;

const read = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // The choice then lasts until the page is reloaded.
  }
};
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

const INITIAL: MusicState = {
  ready: false,
  tracks: [],
  currentId: null,
  playing: false,
  position: 0,
  duration: 0,
  volume: DEFAULT_VOLUME,
  shuffle: false,
  repeat: "off",
  error: null,
};
let state: MusicState = INITIAL;
const listeners = new Set<() => void>();
function set(patch: Partial<MusicState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const getMusicState = (): MusicState => state;
export const useMusic = (): MusicState => useSyncExternalStore(subscribe, () => state, () => INITIAL);

let audio: HTMLAudioElement | null = null;
let objectUrl: string | null = null;
let unduck: (() => void) | null = null;

/** The volume the speaker gets: the chosen volume, turned down while the voice speaks. */
export const effectiveVolume = (volume: number, ducked: boolean): number => clamp01(volume * (ducked ? DUCK_LEVEL : 1));

function applyVolume() {
  if (audio) audio.volume = effectiveVolume(state.volume, isDucked());
}

function ensureAudio(): HTMLAudioElement | null {
  if (typeof Audio === "undefined") return null;
  if (audio) return audio;
  const a = new Audio();
  a.preload = "auto";
  a.addEventListener("timeupdate", () => {
    const pos = Math.floor(a.currentTime);
    if (pos !== state.position) set({ position: pos });
  });
  a.addEventListener("loadedmetadata", () => set({ duration: Number.isFinite(a.duration) ? a.duration : 0 }));
  a.addEventListener("play", () => set({ playing: true }));
  a.addEventListener("pause", () => set({ playing: false }));
  a.addEventListener("ended", () => void advance(true));
  a.addEventListener("error", () => set({ playing: false, error: "That track could not be played." }));
  audio = a;
  unduck ??= onDuck(applyVolume);
  applyVolume();
  return a;
}

function releaseUrl() {
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }
}

// ---- the lock screen and headphone buttons -------------------------------------------------------------------------
function updateMediaSession(track: Track | undefined) {
  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
  const ms = navigator.mediaSession;
  try {
    ms.metadata = track && typeof MediaMetadata !== "undefined" ? new MediaMetadata({ title: track.name, artist: "Solo Leveling System" }) : null;
    ms.setActionHandler("play", () => void toggleMusic());
    ms.setActionHandler("pause", () => pauseMusic());
    ms.setActionHandler("previoustrack", () => void previousTrack());
    ms.setActionHandler("nexttrack", () => void nextTrack());
  } catch {
    // Some browsers do not support every action. The player works without them.
  }
}

// ---- the library --------------------------------------------------------------------------------------------------
export async function loadMusic(): Promise<void> {
  const volume = Number(read(VOLUME_KEY));
  const repeat = read(REPEAT_KEY);
  try {
    set({
      tracks: await listTracks(),
      ready: true,
      error: null,
      volume: read(VOLUME_KEY) !== null && Number.isFinite(volume) ? clamp01(volume) : DEFAULT_VOLUME,
      shuffle: read(SHUFFLE_KEY) === "1",
      repeat: repeat === "all" || repeat === "one" ? repeat : "off",
    });
  } catch (e) {
    set({ ready: true, error: (e as Error).message });
  }
  applyVolume();
}

export async function addMusic(files: readonly File[]): Promise<AddResult> {
  const result = await addTracks(files);
  set({ tracks: await listTracks() });
  return result;
}

export async function removeMusic(id: string): Promise<void> {
  if (state.currentId === id) stopMusic();
  await removeTrack(id);
  set({ tracks: await listTracks() });
}

// ---- playing ------------------------------------------------------------------------------------------------------
export function stopMusic(): void {
  audio?.pause();
  if (audio) audio.removeAttribute("src");
  releaseUrl();
  updateMediaSession(undefined);
  set({ currentId: null, playing: false, position: 0, duration: 0 });
}

export async function playTrack(id: string): Promise<void> {
  const a = ensureAudio();
  if (!a) return set({ error: "This browser cannot play music." });
  const blob = await getBlob(id);
  if (!blob) return set({ error: "That track is no longer on this device.", tracks: await listTracks() });
  releaseUrl();
  objectUrl = URL.createObjectURL(blob);
  a.src = objectUrl;
  applyVolume();
  set({ currentId: id, position: 0, duration: 0, error: null });
  updateMediaSession(state.tracks.find((t) => t.id === id));
  try {
    await a.play();
  } catch (e) {
    // The browser may want a tap first. The track stays loaded, paused, ready to play.
    set({ playing: false, error: (e as { name?: string }).name === "NotAllowedError" ? "Tap play to start the music." : "That track could not be played." });
  }
}

export async function toggleMusic(): Promise<void> {
  if (state.currentId === null) {
    const first = state.shuffle ? state.tracks[Math.floor(Math.random() * state.tracks.length)] : state.tracks[0];
    if (first) await playTrack(first.id);
    return;
  }
  const a = ensureAudio();
  if (!a) return;
  if (a.paused) {
    try {
      await a.play();
      set({ error: null });
    } catch {
      set({ error: "Tap play to start the music." });
    }
  } else a.pause();
}

export function pauseMusic(): void {
  audio?.pause();
}

/** The id of the track that comes after `fromId`: random with shuffle, else the next in the list (wrapping with repeat "all"). */
export function nextId(tracks: readonly Track[], fromId: string | null, shuffle: boolean, repeat: Repeat, rng: () => number = Math.random): string | null {
  if (tracks.length === 0) return null;
  const at = tracks.findIndex((t) => t.id === fromId);
  if (shuffle && tracks.length > 1) {
    const others = tracks.filter((t) => t.id !== fromId);
    return others[Math.min(others.length - 1, Math.floor(rng() * others.length))].id;
  }
  if (at === -1) return tracks[0].id;
  if (at + 1 < tracks.length) return tracks[at + 1].id;
  return repeat === "all" ? tracks[0].id : null;
}

/** Moves on when a track ends (`ended`) or the Next button is pressed. */
async function advance(ended: boolean): Promise<void> {
  if (ended && state.repeat === "one" && state.currentId) return playTrack(state.currentId);
  const id = nextId(state.tracks, state.currentId, state.shuffle, ended ? state.repeat : "all");
  if (id) await playTrack(id);
  else stopMusic();
}
export const nextTrack = (): Promise<void> => advance(false);

export async function previousTrack(): Promise<void> {
  if (state.currentId === null) return;
  if (state.position > 3 && audio) {
    audio.currentTime = 0;
    return;
  }
  const at = state.tracks.findIndex((t) => t.id === state.currentId);
  const prev = state.tracks[(at - 1 + state.tracks.length) % state.tracks.length];
  if (prev) await playTrack(prev.id);
}

export function seekMusic(seconds: number): void {
  if (!audio || state.currentId === null) return;
  audio.currentTime = Math.min(Math.max(0, seconds), state.duration || seconds);
  set({ position: Math.floor(audio.currentTime) });
}

export function setMusicVolume(volume: number): void {
  const v = clamp01(volume);
  write(VOLUME_KEY, String(v));
  set({ volume: v });
  applyVolume();
}
export function setShuffle(on: boolean): void {
  write(SHUFFLE_KEY, on ? "1" : "0");
  set({ shuffle: on });
}
export function cycleRepeat(): void {
  const next: Repeat = state.repeat === "off" ? "all" : state.repeat === "all" ? "one" : "off";
  write(REPEAT_KEY, next);
  set({ repeat: next });
}

/** For tests. */
export function resetMusicForTests(): void {
  audio = null;
  releaseUrl();
  unduck?.();
  unduck = null;
  state = INITIAL;
  listeners.forEach((l) => l());
}
