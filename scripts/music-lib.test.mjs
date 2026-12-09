// @vitest-environment node
import { describe, expect, it } from "vitest";
import { audioName, ffmpegArgsForTrack } from "./music-lib.mjs";

describe("audio names for the prepared files", () => {
  it("cleans the four videos' names", () => {
    expect(audioName("NEFFEX - Fight Back [Official Video] No.37.mp4")).toBe("NEFFEX - Fight Back");
    expect(audioName("NEFFEX - Grateful [Copyright Free] No.54.mp4")).toBe("NEFFEX - Grateful");
    expect(audioName("SawanoHiroyuki[nZk]_XAI 『DARK ARIA ＜LV2＞』 Music Video.mp4")).toBe("SawanoHiroyuki[nZk] - XAI DARK ARIA LV2");
    expect(audioName("Veezha Veera Lyrical (Tamil) _ OM _ Dhanush _ Mammootty _ Sai Pallavi _ Rajkumar _ Sai Abhyankkar.mp4")).toBe("Veezha Veera");
  });
  it("makes names that are safe as file names", () => {
    expect(audioName('a/b:c*d?"e<f>g|h.mp3')).not.toMatch(/[/\\:*?"<>|]/);
  });
  it("never returns an empty name", () => {
    expect(audioName("")).toBe("Track");
    expect(audioName("[Official Video].mp4")).toBe("Track");
  });
});

describe("the ffmpeg command for one track", () => {
  const args = ffmpegArgsForTrack("in.mp4", "out.mp3", "My Song");
  it("keeps the sound only: no picture", () => {
    expect(args).toContain("-vn");
  });
  it("evens out the loudness, and writes a stereo MP3 at 128 kbps", () => {
    expect(args[args.indexOf("-af") + 1]).toMatch(/^loudnorm=I=-16/);
    expect(args[args.indexOf("-b:a") + 1]).toBe("128k");
    expect(args[args.indexOf("-ac") + 1]).toBe("2");
    expect(args).toContain("libmp3lame");
  });
  it("reads the input, writes the output, and tags the title", () => {
    expect(args[args.indexOf("-i") + 1]).toBe("in.mp4");
    expect(args.at(-1)).toBe("out.mp3");
    expect(args).toContain("title=My Song");
  });
});
