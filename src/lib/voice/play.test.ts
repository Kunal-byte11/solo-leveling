import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LINES, MOMENTS, VOICE_KEY, linesFor, lineUrl, pickLine, playVoice, resetVoiceForTests, setVoiceEnabled, stopVoice } from "./play";

type FakeAudio = { src: string; played: number; paused: boolean };
let made: FakeAudio[];
let playImpl: () => Promise<void> | undefined;
beforeEach(() => {
  made = [];
  playImpl = () => Promise.resolve();
  window.localStorage.clear();
  resetVoiceForTests();
  vi.stubGlobal(
    "Audio",
    class {
      src: string;
      played = 0;
      paused = false;
      constructor(src: string) {
        this.src = src;
        made.push(this);
      }
      play() {
        this.played++;
        return playImpl();
      }
      pause() {
        this.paused = true;
      }
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("the voice switch", () => {
  it("is off until it is turned on: nothing plays", () => {
    expect(playVoice("daily")).toBeNull();
    expect(made).toHaveLength(0);
  });
  it("plays one of that moment's lines once it is on", () => {
    setVoiceEnabled(true);
    for (const moment of MOMENTS) {
      const chosen = playVoice(moment);
      expect(chosen, moment).not.toBeNull();
      expect(linesFor(moment)).toContain(chosen);
      expect(made.at(-1)!.src).toBe(lineUrl(chosen!));
      expect(made.at(-1)!.played).toBe(1);
    }
    expect(made).toHaveLength(MOMENTS.length);
  });
  it("remembers the choice, and an unknown value means off", () => {
    setVoiceEnabled(true);
    expect(window.localStorage.getItem(VOICE_KEY)).toBe("1");
    window.localStorage.setItem(VOICE_KEY, "yes");
    playVoice("daily");
    expect(made).toHaveLength(0);
  });
  it("turning it off stops a line that is playing", () => {
    setVoiceEnabled(true);
    playVoice("penalty");
    setVoiceEnabled(false);
    expect(made[0].paused).toBe(true);
    playVoice("daily");
    expect(made).toHaveLength(1);
  });
  it("the sample plays even when the switch is off", () => {
    const chosen = playVoice("daily", { force: true });
    expect(made.map((a) => a.src)).toEqual([lineUrl(chosen!)]);
  });
  it("a new line cuts off the one before, so two voices never overlap", () => {
    setVoiceEnabled(true);
    playVoice("levelup");
    playVoice("penalty");
    expect(made[0].paused).toBe(true);
    expect(made[1].paused).toBe(false);
    stopVoice();
    expect(made[1].paused).toBe(true);
  });
});

describe("picking a line", () => {
  it("every moment has several lines to choose from", () => {
    for (const moment of MOMENTS) expect(linesFor(moment).length, moment).toBeGreaterThanOrEqual(4);
  });
  it("only ever picks a line that belongs to the moment", () => {
    for (const moment of MOMENTS) for (let i = 0; i < 40; i++) expect(linesFor(moment)).toContain(pickLine(moment, null));
  });
  it("can reach every line, from the first to the last", () => {
    const ids = linesFor("daily");
    expect(pickLine("daily", null, () => 0)).toBe(ids[0]);
    expect(pickLine("daily", null, () => 0.999999)).toBe(ids.at(-1));
    const seen = new Set(Array.from({ length: ids.length }, (_, i) => pickLine("daily", null, () => (i + 0.5) / ids.length)));
    expect(seen.size).toBe(ids.length);
  });
  it("never repeats the line it just said for that moment", () => {
    for (const moment of MOMENTS) {
      for (const last of linesFor(moment)) for (const r of [0, 0.3, 0.7, 0.999]) expect(pickLine(moment, last, () => r), `${moment} after ${last}`).not.toBe(last);
    }
  });
  it("says a different line each time it is played in a row", () => {
    setVoiceEnabled(true);
    const said = Array.from({ length: 12 }, () => playVoice("levelup"));
    for (let i = 1; i < said.length; i++) expect(said[i]).not.toBe(said[i - 1]);
  });
  it("is spread over the lines, not stuck on one", () => {
    setVoiceEnabled(true);
    const said = new Set(Array.from({ length: 60 }, () => playVoice("daily")));
    expect(said.size).toBeGreaterThan(2);
  });
  it("every line belongs to a known moment, and has plain wording", () => {
    for (const l of LINES) {
      expect(MOMENTS as readonly string[], l.id).toContain(l.moment);
      expect(l.id.startsWith(`${l.moment}-`), l.id).toBe(true);
      expect(l.text.length, l.id).toBeGreaterThan(10);
    }
  });
});

describe("when the browser will not play it", () => {
  it("never throws: a failed line is just silent", async () => {
    setVoiceEnabled(true);
    playImpl = () => Promise.reject(new Error("decode error"));
    expect(() => playVoice("daily")).not.toThrow();
    await tick();
    expect(made).toHaveLength(1);
  });
  it("works where there is no Audio at all", () => {
    setVoiceEnabled(true);
    vi.stubGlobal("Audio", undefined);
    expect(() => playVoice("daily")).not.toThrow();
  });
  it("keeps a line that was blocked until the next tap, and plays it then", async () => {
    setVoiceEnabled(true);
    playImpl = () => Promise.reject(Object.assign(new Error("blocked"), { name: "NotAllowedError" }));
    playVoice("daily");
    await tick();
    expect(made).toHaveLength(1);
    playImpl = () => Promise.resolve();
    window.dispatchEvent(new Event("pointerdown"));
    expect(made).toHaveLength(2);
    expect(made[1].src).toBe(made[0].src); // the same line that was blocked
    expect(made[1].played).toBe(1);
  });
  it("plays only the newest blocked line, and only once", async () => {
    setVoiceEnabled(true);
    playImpl = () => Promise.reject(Object.assign(new Error("blocked"), { name: "NotAllowedError" }));
    playVoice("daily");
    const newest = playVoice("penalty")!;
    await tick();
    playImpl = () => Promise.resolve();
    window.dispatchEvent(new Event("pointerdown"));
    window.dispatchEvent(new Event("pointerdown"));
    const replays = made.slice(2).filter((a) => a.played === 1);
    expect(replays.map((a) => a.src)).toEqual([lineUrl(newest)]);
  });
  it("lets an old blocked line go: after 8 seconds a tap says nothing", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    setVoiceEnabled(true);
    playImpl = () => Promise.reject(Object.assign(new Error("blocked"), { name: "NotAllowedError" }));
    playVoice("daily");
    await Promise.resolve();
    await Promise.resolve();
    const before = made.length;
    vi.setSystemTime(Date.now() + 9000);
    window.dispatchEvent(new Event("pointerdown"));
    expect(made).toHaveLength(before);
  });
  it("does not play the held line if voice was switched off meanwhile", async () => {
    setVoiceEnabled(true);
    playImpl = () => Promise.reject(Object.assign(new Error("blocked"), { name: "NotAllowedError" }));
    playVoice("daily");
    await tick();
    setVoiceEnabled(false);
    window.dispatchEvent(new Event("pointerdown"));
    expect(made).toHaveLength(1);
  });
});
