import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DUCK_LEVEL, resetDuckForTests, setDucked } from "./duck";
import type { Track } from "./library";

const T = (id: string): Track => ({ id, name: `Song ${id}`, type: "audio/mpeg", size: 1000, addedAt: Number(id.charCodeAt(0)) });
let tracks: Track[];
let blobs: Record<string, Blob | null>;
vi.mock("./library", () => ({
  listTracks: vi.fn(async () => [...tracks]),
  getBlob: vi.fn(async (id: string) => blobs[id] ?? null),
  removeTrack: vi.fn(async (id: string) => {
    tracks = tracks.filter((t) => t.id !== id);
  }),
  addTracks: vi.fn(async () => ({ added: [], skipped: [] })),
}));

import * as P from "./player";

let el: FakeAudio;
let playError: { name: string } | null;
class FakeAudio {
  src = "";
  volume = 1;
  currentTime = 0;
  duration = 200;
  paused = true;
  preload = "";
  private h = new Map<string, (() => void)[]>();
  constructor() {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    el = this;
  }
  addEventListener(n: string, f: () => void) {
    this.h.set(n, [...(this.h.get(n) ?? []), f]);
  }
  emit(n: string) {
    (this.h.get(n) ?? []).forEach((f) => f());
  }
  removeAttribute() {
    this.src = "";
  }
  async play() {
    if (playError) throw playError;
    this.paused = false;
    this.emit("play");
  }
  pause() {
    this.paused = true;
    this.emit("pause");
  }
}

beforeEach(async () => {
  window.localStorage.clear();
  playError = null;
  tracks = [T("a"), T("b"), T("c")];
  blobs = { a: new Blob(["a"]), b: new Blob(["b"]), c: new Blob(["c"]) };
  P.resetMusicForTests();
  resetDuckForTests();
  vi.stubGlobal("Audio", FakeAudio);
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
  await P.loadMusic();
});
afterEach(() => vi.unstubAllGlobals());

describe("nextId", () => {
  const list = [T("a"), T("b"), T("c")];
  it("goes down the list and stops at the end", () => {
    expect(P.nextId(list, "a", false, "off")).toBe("b");
    expect(P.nextId(list, "c", false, "off")).toBeNull();
  });
  it("wraps with repeat all", () => expect(P.nextId(list, "c", false, "all")).toBe("a"));
  it("starts at the top when nothing is loaded, and is null for no tracks", () => {
    expect(P.nextId(list, null, false, "off")).toBe("a");
    expect(P.nextId([], null, false, "off")).toBeNull();
  });
  it("shuffle never repeats the current track", () => {
    for (const r of [0, 0.5, 0.99, 1]) expect(P.nextId(list, "b", true, "off", () => r)).not.toBe("b");
  });
});

describe("the player", () => {
  it("loads the library and the saved choices", async () => {
    window.localStorage.setItem("music-volume", "0.8");
    window.localStorage.setItem("music-shuffle", "1");
    window.localStorage.setItem("music-repeat", "one");
    await P.loadMusic();
    expect(P.getMusicState()).toMatchObject({ ready: true, volume: 0.8, shuffle: true, repeat: "one" });
    expect(P.getMusicState().tracks).toHaveLength(3);
  });
  it("plays a track, then pauses and resumes it", async () => {
    await P.playTrack("a");
    expect(P.getMusicState()).toMatchObject({ currentId: "a", playing: true });
    expect(el.src).toBe("blob:x");
    await P.toggleMusic();
    expect(P.getMusicState().playing).toBe(false);
    await P.toggleMusic();
    expect(P.getMusicState().playing).toBe(true);
  });
  it("toggle with nothing loaded starts the first track", async () => {
    await P.toggleMusic();
    expect(P.getMusicState().currentId).toBe("a");
  });
  it("next and previous move through the list", async () => {
    await P.playTrack("a");
    await P.nextTrack();
    expect(P.getMusicState().currentId).toBe("b");
    await P.previousTrack();
    expect(P.getMusicState().currentId).toBe("a");
    await P.previousTrack();
    expect(P.getMusicState().currentId).toBe("c"); // wraps
  });
  it("previous restarts the track when you are more than 3 seconds in", async () => {
    await P.playTrack("b");
    el.currentTime = 40;
    el.emit("timeupdate");
    await P.previousTrack();
    expect(P.getMusicState().currentId).toBe("b");
    expect(el.currentTime).toBe(0);
  });
  it("moves on when a track ends, and stops after the last one", async () => {
    await P.playTrack("b");
    el.emit("ended");
    await vi.waitFor(() => expect(P.getMusicState().currentId).toBe("c"));
    el.emit("ended");
    await vi.waitFor(() => expect(P.getMusicState().currentId).toBeNull());
    expect(P.getMusicState().playing).toBe(false);
  });
  it("repeat one plays the same track again", async () => {
    window.localStorage.setItem("music-repeat", "one");
    await P.loadMusic();
    await P.playTrack("b");
    el.emit("ended");
    await vi.waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledTimes(2));
    expect(P.getMusicState().currentId).toBe("b");
  });
  it("cycles repeat off, all, one, off, and remembers it", () => {
    P.cycleRepeat();
    expect(P.getMusicState().repeat).toBe("all");
    P.cycleRepeat();
    expect(P.getMusicState().repeat).toBe("one");
    P.cycleRepeat();
    expect(P.getMusicState().repeat).toBe("off");
    P.cycleRepeat();
    expect(window.localStorage.getItem("music-repeat")).toBe("all");
  });
  it("saves shuffle", () => {
    P.setShuffle(true);
    expect(window.localStorage.getItem("music-shuffle")).toBe("1");
    expect(P.getMusicState().shuffle).toBe(true);
  });
  it("removing the playing track stops it", async () => {
    await P.playTrack("a");
    await P.removeMusic("a");
    expect(P.getMusicState()).toMatchObject({ currentId: null, playing: false });
    expect(P.getMusicState().tracks.map((t) => t.id)).toEqual(["b", "c"]);
  });
  it("saves the volume and keeps it between 0 and 1", () => {
    P.setMusicVolume(0.3);
    expect(window.localStorage.getItem("music-volume")).toBe("0.3");
    P.setMusicVolume(7);
    expect(P.getMusicState().volume).toBe(1);
    P.setMusicVolume(-2);
    expect(P.getMusicState().volume).toBe(0);
  });
  it("turns the music down while the voice speaks, then back up", async () => {
    P.setMusicVolume(0.8);
    await P.playTrack("a");
    expect(el.volume).toBeCloseTo(0.8);
    setDucked(true);
    expect(el.volume).toBeCloseTo(0.8 * DUCK_LEVEL);
    setDucked(false);
    expect(el.volume).toBeCloseTo(0.8);
    expect(P.effectiveVolume(1, true)).toBe(DUCK_LEVEL);
  });
  it("asks for a tap when the browser blocks autoplay, and keeps the track loaded", async () => {
    playError = { name: "NotAllowedError" };
    await P.playTrack("a");
    expect(P.getMusicState()).toMatchObject({ currentId: "a", playing: false, error: "Tap play to start the music." });
    playError = null;
    await P.toggleMusic();
    expect(P.getMusicState()).toMatchObject({ playing: true, error: null });
  });
  it("says so when a track is gone from the device", async () => {
    blobs.a = null;
    await P.playTrack("a");
    expect(P.getMusicState().error).toBe("That track is no longer on this device.");
    expect(P.getMusicState().currentId).toBeNull();
  });
  it("shows an error when the audio fails", async () => {
    await P.playTrack("a");
    el.emit("error");
    expect(P.getMusicState()).toMatchObject({ playing: false, error: "That track could not be played." });
  });
  it("seeks inside the track", async () => {
    await P.playTrack("a");
    el.emit("loadedmetadata");
    P.seekMusic(50);
    expect(el.currentTime).toBe(50);
    P.seekMusic(9999);
    expect(el.currentTime).toBe(200);
    P.seekMusic(-5);
    expect(el.currentTime).toBe(0);
  });
  it("hooks up the lock-screen and headphone buttons", async () => {
    const handlers: Record<string, () => void> = {};
    Object.defineProperty(navigator, "mediaSession", {
      configurable: true,
      value: { metadata: null, setActionHandler: (n: string, f: () => void) => (handlers[n] = f) },
    });
    vi.stubGlobal("MediaMetadata", class { constructor(public init: unknown) {} });
    await P.playTrack("a");
    expect(Object.keys(handlers).sort()).toEqual(["nexttrack", "pause", "play", "previoustrack"]);
    handlers.nexttrack();
    await vi.waitFor(() => expect(P.getMusicState().currentId).toBe("b"));
    handlers.pause();
    expect(P.getMusicState().playing).toBe(false);
    // @ts-expect-error cleanup of the stub
    delete navigator.mediaSession;
  });
});
