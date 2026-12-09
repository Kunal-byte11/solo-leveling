// @vitest-environment node
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import config from "./lines.json";
import { LINES, MOMENTS, linesFor, lineUrl } from "./play";

const root = path.resolve(import.meta.dirname, "../../..");
const dir = path.join(root, "public/audio/voice");
type Manifest = { lines: Record<string, { text: string; provider: "gnani" | "sarvam"; voice: string; fingerprint: string }> };
const manifest = (): Manifest => JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8"));
const fingerprint = (provider: "gnani" | "sarvam", text: string) =>
  createHash("sha256").update(JSON.stringify([provider, config[provider], config.deepen ?? null, text])).digest("hex").slice(0, 16);

describe("the motivational lines the app says", () => {
  it("has several lines for each of the five moments", () => {
    expect([...MOMENTS]).toEqual(["daily", "levelup", "rankup", "penalty", "timesup"]);
    for (const m of MOMENTS) expect(linesFor(m).length, m).toBeGreaterThanOrEqual(4);
    expect(LINES).toHaveLength(config.lines.length);
  });
  it("opens each moment's lines with what happened, then the motivation", () => {
    const starts: Record<string, RegExp> = { daily: /./, levelup: /^Level up\./, rankup: /^Rank up\./, penalty: /^Warning\. Penalty quest issued\./, timesup: /^Time's up\./ };
    for (const l of config.lines) expect(l.text, l.id).toMatch(starts[l.moment]);
    expect(config.lines.filter((l) => l.moment === "daily").some((l) => /daily quest has arrived|notification/i.test(l.text))).toBe(true);
  });
  it("is encouraging, not shaming: no insults or harsh words, even in the penalty lines", () => {
    for (const l of config.lines) expect(l.text, l.id).not.toMatch(/\b(stupid|idiot|pathetic|worthless|loser|useless|shame|disgrace|failure!)\b/i);
  });
  it("is every line different, and short enough to say in about 10 seconds", () => {
    expect(new Set(config.lines.map((l) => l.text)).size).toBe(config.lines.length);
    for (const l of config.lines) expect(l.text.length, l.id).toBeLessThan(130);
  });
  it("has the voice tags only where the voice can use them, and none spoken aloud on screen", () => {
    for (const l of config.lines) expect(l.text.match(/<[^>]+>/g) ?? [], l.id).toEqual(l.text.match(/<pauses>/g) ?? []);
  });
});

describe("the voice files the app plays", () => {
  it("has an MP3 for every line, served from public/audio/voice, and no others", () => {
    for (const l of config.lines) {
      const file = path.join(dir, `${l.id}.mp3`);
      expect(existsSync(file), l.id).toBe(true);
      const bytes = readFileSync(file);
      expect(bytes.length, l.id).toBeGreaterThan(8000); // not empty: at least a couple of seconds
      expect(bytes.length, l.id).toBeLessThan(120_000); // short lines only
      const mp3 = (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
      expect(mp3, `${l.id} is an MP3`).toBe(true);
      expect(lineUrl(l.id)).toBe(`/audio/voice/${l.id}.mp3`);
    }
    expect(readdirSync(dir).filter((f) => f.endsWith(".mp3")).sort()).toEqual(config.lines.map((l) => `${l.id}.mp3`).sort());
  });
  it("keeps all the files under 1.5 MB, so the site stays light (a phone only fetches the one it plays)", () => {
    const total = readdirSync(dir).filter((f) => f.endsWith(".mp3")).reduce((n, f) => n + statSync(path.join(dir, f)).size, 0);
    expect(total).toBeLessThan(1_500_000);
  });
  it("the manifest says what each file was made from, and nothing is out of date", () => {
    const m = manifest();
    expect(Object.keys(m.lines)).toEqual(config.lines.map((l) => l.id));
    for (const l of config.lines) {
      expect(m.lines[l.id].text, l.id).toBe(l.text);
      expect(m.lines[l.id].fingerprint, `${l.id} is out of date: run scripts/generate-voice.mjs`).toBe(fingerprint(m.lines[l.id].provider, l.text));
    }
  });
  it("uses one voice for every line, so the announcer never changes mid-game", () => {
    expect(new Set(Object.values(manifest().lines).map((m) => `${m.provider}:${m.voice}`)).size).toBe(1);
  });
  it("is deepened, with the settings the files were made with", () => {
    expect(config.deepen.enabled).toBe(true);
    expect(config.deepen.pitch).toBeLessThan(1); // lower than the voice service's own
    expect(config.deepen.pitch).toBeGreaterThan(0.7); // not so low that it turns into a growl
    expect(config.deepen.bass_db).toBeGreaterThan(0);
  });
});

describe("the keys stay out of the app", () => {
  const walk = (d: string, out: string[] = []) => {
    for (const f of readdirSync(path.join(root, d))) {
      const rel = path.join(d, f);
      if (statSync(path.join(root, rel)).isDirectory()) walk(rel, out);
      else if (/\.(tsx?|css|html|js|json)$/.test(f)) out.push(rel);
    }
    return out;
  };
  it("no file the browser can get mentions a voice key, and nothing in src or public reads one from the environment", () => {
    const hits = [...walk("src"), ...walk("public")].filter((f) => !/\.test\./.test(f)).filter((f) => /GNANI_API_KEY|SARVAM_API_KEY|VOICE_API_KEY/.test(readFileSync(path.join(root, f), "utf8")));
    expect(hits).toEqual([]);
  });
  it("only the voice scripts under scripts/ read the keys, and they read them from the environment", () => {
    const users = readdirSync(path.join(root, "scripts")).filter((f) => /GNANI_API_KEY|SARVAM_API_KEY/.test(readFileSync(path.join(root, "scripts", f), "utf8")) && !/\.test\./.test(f));
    expect(users.sort()).toEqual(["audition-voice.mjs", "generate-voice.mjs", "voice-lib.mjs"]);
  });
  it("the key names are NOT public: no NEXT_PUBLIC_ prefix, so Next.js can never send them to the browser", () => {
    const example = readFileSync(path.join(root, ".env.example"), "utf8");
    expect(example).toMatch(/^GNANI_API_KEY=$/m);
    expect(example).toMatch(/^SARVAM_API_KEY=$/m);
    expect(example).not.toMatch(/NEXT_PUBLIC_(GNANI|SARVAM)/);
  });
});
