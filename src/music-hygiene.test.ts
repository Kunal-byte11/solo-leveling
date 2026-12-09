// @vitest-environment node
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("your music stays off GitHub", () => {
  it("ignores the music folders", () => {
    const ignore = readFileSync(".gitignore", "utf8").split("\n").map((l) => l.trim());
    for (const dir of ["/music/", "/music-audio/", "/audition/"]) expect(ignore, dir).toContain(dir);
  });
  it("tracks no audio or video outside public/audio/voice/", () => {
    const files = execSync("git ls-files", { encoding: "utf8" }).split("\n").filter(Boolean);
    const bad = files.filter((f) => /\.(mp3|mp4|m4a|wav|flac|ogg|opus|webm|mkv|aac)$/i.test(f) && !f.startsWith("public/audio/voice/"));
    expect(bad).toEqual([]);
  });
});
