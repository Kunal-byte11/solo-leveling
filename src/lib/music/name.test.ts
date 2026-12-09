import { describe, expect, it } from "vitest";
import { clock, trackName } from "./name";

describe("track names", () => {
  it("cleans the names the four videos in the music folder have", () => {
    expect(trackName("NEFFEX - Fight Back [Official Video] No.37.mp4")).toBe("NEFFEX - Fight Back");
    expect(trackName("NEFFEX - Grateful [Copyright Free] No.54.mp4")).toBe("NEFFEX - Grateful");
    expect(trackName("SawanoHiroyuki[nZk]_XAI 『DARK ARIA ＜LV2＞』 Music Video.mp4")).toBe("SawanoHiroyuki[nZk] - XAI DARK ARIA LV2");
    expect(trackName("Veezha Veera Lyrical (Tamil) _ OM _ Dhanush _ Mammootty _ Sai Pallavi _ Rajkumar _ Sai Abhyankkar.mp4")).toBe("Veezha Veera");
  });
  it("drops the extension and any folder", () => {
    expect(trackName("My Song.mp3")).toBe("My Song");
    expect(trackName("C:\\Users\\me\\Music\\My Song.flac")).toBe("My Song");
    expect(trackName("/home/me/music/My Song.m4a")).toBe("My Song");
  });
  it("keeps a plain name as it is", () => {
    expect(trackName("Fight_Back.mp3")).toBe("Fight_Back");
    expect(trackName("Eminem - Lose Yourself.mp3")).toBe("Eminem - Lose Yourself");
  });
  it("never ends up empty", () => {
    expect(trackName("")).toBe("Track");
    expect(trackName("[Official Video].mp3")).toBe("Track");
  });
  it("matches the script that makes the audio files, so a track is called the same either way", async () => {
    const { audioName } = await import("../../../scripts/music-lib.mjs");
    for (const f of ["NEFFEX - Fight Back [Official Video] No.37.mp4", "Veezha Veera Lyrical (Tamil) _ OM _ Dhanush.mp4", "Plain Name.mp3", "SawanoHiroyuki[nZk]_XAI 『DARK ARIA ＜LV2＞』 Music Video.mp4"]) {
      expect(trackName(f), f).toBe(audioName(f));
    }
  });
});

describe("the clock", () => {
  it("shows minutes and seconds, and hours when needed", () => {
    expect(clock(0)).toBe("0:00");
    expect(clock(65)).toBe("1:05");
    expect(clock(196.9)).toBe("3:16");
    expect(clock(3725)).toBe("1:02:05");
  });
  it("copes with nonsense", () => {
    expect(clock(NaN)).toBe("0:00");
    expect(clock(-5)).toBe("0:00");
    expect(clock(Infinity)).toBe("0:00");
  });
});
