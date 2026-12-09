// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { audioFromResponse, buildRequest, deepenArgs, fingerprint, keysFrom, looksLikeMp3, plan, providerOrder, redact, voiceOf } from "./voice-lib.mjs";

const config = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../src/lib/voice/lines.json"), "utf8"));
const KEY = "test-key-1234567890";

describe("the Gnani request", () => {
  const { url, init } = buildRequest("gnani", config, "Level up.", KEY);
  const body = JSON.parse(init.body);
  it("goes to the Gnani endpoint with the key in a header, never in the URL or the body", () => {
    expect(url).toBe("https://api.vachana.ai/api/v1/tts/inference");
    expect(init.method).toBe("POST");
    expect(init.headers["X-API-Key-ID"]).toBe(KEY);
    expect(url).not.toContain(KEY);
    expect(init.body).not.toContain(KEY);
  });
  it("asks for the text, the voice, the model and a small MP3", () => {
    expect(body).toMatchObject({ text: "Level up.", voice: "Arko", model: "timbre-v3.0", language: "en-IN" });
    expect(body.audio_config).toMatchObject({ container: "mp3", bitrate: "64k" });
  });
  it("asks for the slower, weightier pace set in the settings, and leaves speed out when it is 1", () => {
    expect(body.speed).toBe(config.gnani.speed);
    expect(config.gnani.speed).toBeLessThan(1);
    const plain = JSON.parse(buildRequest("gnani", { ...config, gnani: { ...config.gnani, speed: 1 } }, "x", KEY).init.body);
    expect("speed" in plain).toBe(false);
  });
});

describe("the Sarvam request", () => {
  const { url, init } = buildRequest("sarvam", config, "Rank up.", KEY);
  const body = JSON.parse(init.body);
  it("goes to the Sarvam endpoint with the key in its header, never in the URL or the body", () => {
    expect(url).toBe("https://api.sarvam.ai/text-to-speech");
    expect(init.headers["api-subscription-key"]).toBe(KEY);
    expect(url).not.toContain(KEY);
    expect(init.body).not.toContain(KEY);
  });
  it("asks for the text, an English voice and an MP3", () => {
    expect(body).toMatchObject({ text: "Rank up.", language_code: "en-IN", speaker: "shubh", model: "bulbul:v3", output_audio_codec: "mp3" });
  });
  it("asks for a lower pitch and a slower pace, within the ranges Sarvam allows", () => {
    expect(body.pitch).toBe(config.sarvam.pitch);
    expect(body.pitch).toBeLessThan(0);
    expect(body.pitch).toBeGreaterThanOrEqual(-0.5);
    expect(body.pace).toBeLessThan(1);
    expect(body.pace).toBeGreaterThanOrEqual(0.5);
    const none = JSON.parse(buildRequest("sarvam", { ...config, sarvam: { speaker: "shubh", model: "bulbul:v3", language_code: "en-IN", output_audio_codec: "mp3", speech_sample_rate: 24000 } }, "x", KEY).init.body);
    expect(["pitch", "pace", "loudness"].filter((k) => k in none)).toEqual([]);
  });
});

describe("reading the answer", () => {
  it("Gnani sends the audio itself", () => {
    expect(audioFromResponse("gnani", new Uint8Array([0xff, 0xf3, 1, 2])).length).toBe(4);
  });
  it("Sarvam sends JSON with base64 audio", () => {
    const b64 = Buffer.from([0xff, 0xf3, 9, 9, 9]).toString("base64");
    const out = audioFromResponse("sarvam", Buffer.from(JSON.stringify({ request_id: "x", audios: [b64] })));
    expect([...out]).toEqual([0xff, 0xf3, 9, 9, 9]);
  });
  it("an answer with no audio is an error", () => {
    expect(() => audioFromResponse("sarvam", Buffer.from('{"audios":[]}'))).toThrow(/no audio/);
    expect(() => audioFromResponse("sarvam", Buffer.from('{"audios":[""]}'))).toThrow(/no audio/);
  });
  it("tells MP3 data from other data", () => {
    expect(looksLikeMp3(new Uint8Array([0x49, 0x44, 0x33, 4]))).toBe(true); // ID3 tag
    expect(looksLikeMp3(new Uint8Array([0xff, 0xf3, 0x40, 0xc0]))).toBe(true); // frame sync
    expect(looksLikeMp3(new Uint8Array([0x52, 0x49, 0x46, 0x46]))).toBe(false); // RIFF, a WAV file
    expect(looksLikeMp3(Buffer.from('{"error":1}'))).toBe(false);
    expect(looksLikeMp3(new Uint8Array([]))).toBe(false);
  });
});

describe("which provider is tried", () => {
  it("auto tries Gnani, then Sarvam, using only the keys that exist", () => {
    expect(providerOrder("auto", { gnani: "a", sarvam: "b" })).toEqual(["gnani", "sarvam"]);
    expect(providerOrder("auto", { gnani: "", sarvam: "b" })).toEqual(["sarvam"]);
    expect(providerOrder("auto", { gnani: "", sarvam: "" })).toEqual([]);
  });
  it("a named provider is the only one, and needs its own key", () => {
    expect(providerOrder("sarvam", { gnani: "a", sarvam: "b" })).toEqual(["sarvam"]);
    expect(providerOrder("gnani", { gnani: "", sarvam: "b" })).toEqual([]);
  });
  it("reads the two key names from the environment", () => {
    expect(keysFrom({ GNANI_API_KEY: "g", SARVAM_API_KEY: "s", OTHER: "x" })).toEqual({ gnani: "g", sarvam: "s" });
    expect(keysFrom({})).toEqual({ gnani: "", sarvam: "" });
  });
  it("names the voice used", () => {
    expect(voiceOf("gnani", config)).toBe("Arko");
    expect(voiceOf("sarvam", config)).toBe("shubh");
  });
});

describe("making only what is needed", () => {
  const lines = config.lines;
  const made = (provider, text) => ({ provider, fingerprint: fingerprint(provider, config, text) });
  const haveAll = Object.fromEntries(lines.map((l) => [l.id, made("gnani", l.text)]));
  it("makes everything when nothing is made", () => {
    expect(plan(lines, {}, () => false, { config }).map((p) => p.action)).toEqual(lines.map(() => "make"));
  });
  it("skips lines that are made with the same wording and voice, so running it again costs nothing", () => {
    expect(plan(lines, haveAll, () => true, { config }).map((p) => p.action)).toEqual(lines.map(() => "skip"));
  });
  it("makes a line again when its wording changes", () => {
    const changed = lines.map((l, i) => (i === 0 ? { ...l, text: "A different line." } : l));
    expect(plan(changed, haveAll, () => true, { config }).map((p) => p.action)).toEqual(["make", ...lines.slice(1).map(() => "skip")]);
  });
  it("makes every line again when the voice changes", () => {
    const other = { ...config, gnani: { ...config.gnani, voice: "Shivani" } };
    expect(plan(lines, haveAll, () => true, { config: other }).every((p) => p.action === "make")).toBe(true);
  });
  it("makes a line again when its file is missing", () => {
    const target = lines.find((l) => l.moment === "penalty").id;
    const result = plan(lines, haveAll, (id) => id !== target, { config });
    expect(result.find((p) => p.id === target).action).toBe("make");
    expect(result.filter((p) => p.action === "make")).toHaveLength(1);
  });
  it("--force makes everything, and --only picks lines", () => {
    expect(plan(lines, haveAll, () => true, { config, force: true }).every((p) => p.action === "make")).toBe(true);
    expect(plan(lines, haveAll, () => true, { config, only: [lines[0].id] }).map((p) => p.id)).toEqual([lines[0].id]);
  });
  it("a line made by the fallback provider is kept as long as its own settings are unchanged", () => {
    const have = { ...haveAll, [lines[0].id]: made("sarvam", lines[0].text) };
    expect(plan(lines, have, () => true, { config }).find((p) => p.id === lines[0].id).action).toBe("skip");
  });
});

describe("making the voice deeper", () => {
  const args = deepenArgs(config.deepen, "in.mp3", "out.mp3");
  const filter = args[args.indexOf("-af") + 1];
  it("is off when it is switched off", () => {
    expect(deepenArgs({ ...config.deepen, enabled: false }, "a", "b")).toBeNull();
    expect(deepenArgs(undefined, "a", "b")).toBeNull();
  });
  it("lowers the pitch without changing the speed, and shifts the formants so the voice sounds bigger", () => {
    expect(filter).toContain(`rubberband=pitch=${config.deepen.pitch}:tempo=1:formant=shifted`);
  });
  it("lifts the low end, evens out the level, and gives the same loudness to every line", () => {
    expect(filter).toContain(`bass=g=${config.deepen.bass_db}:f=${config.deepen.bass_hz}`);
    expect(filter).toContain("acompressor");
    expect(filter).toContain(`loudnorm=I=${config.deepen.loudness_lufs}`);
  });
  it("gives each echo a quieter repeat than the one before, and the counts match", () => {
    const m = filter.match(/aecho=[\d.]+:[\d.]+:([\d|]+):([\d.|]+)/);
    expect(m).not.toBeNull();
    expect(m[1].split("|")).toHaveLength(m[2].split("|").length);
    const decays = m[2].split("|").map(Number);
    expect(decays).toEqual([...decays].sort((a, b) => b - a));
  });
  it("leaves the echo out when there are no delays", () => {
    expect(deepenArgs({ ...config.deepen, echo_ms: [] }, "a", "b").join(" ")).not.toContain("aecho");
  });
  it("writes a mono MP3 at the set rate and bitrate, reading the input and writing the output named", () => {
    expect(args.slice(args.indexOf("-i"), args.indexOf("-i") + 2)).toEqual(["-i", "in.mp3"]);
    expect(args.at(-1)).toBe("out.mp3");
    expect(args).toContain("libmp3lame");
    expect(args[args.indexOf("-ar") + 1]).toBe(String(config.deepen.sample_rate));
    expect(args[args.indexOf("-b:a") + 1]).toBe(config.deepen.bitrate);
    expect(args[args.indexOf("-ac") + 1]).toBe("1");
  });
  it("makes every line again when the deepening changes, because it is part of what a line is made from", () => {
    const a = fingerprint("gnani", config, "Level up.");
    expect(fingerprint("gnani", { ...config, deepen: { ...config.deepen, pitch: 0.8 } }, "Level up.")).not.toBe(a);
    expect(fingerprint("gnani", { ...config, deepen: { ...config.deepen, enabled: false } }, "Level up.")).not.toBe(a);
    expect(fingerprint("gnani", config, "Level up.")).toBe(a);
  });
});

describe("keys never leak", () => {
  it("hides a key if it shows up in a message", () => {
    expect(redact(`bad key ${KEY} here`, [KEY, ""])).toBe("bad key [hidden] here");
    expect(redact("nothing here", [KEY])).toBe("nothing here");
  });
  it("the script reads keys only from the environment and never writes them anywhere", () => {
    for (const name of ["generate-voice.mjs", "audition-voice.mjs"]) {
      const script = readFileSync(path.resolve(import.meta.dirname, name), "utf8");
      expect(script, name).toMatch(/keysFrom\(process\.env\)/);
      // Every write is of audio, the manifest, a note or a folder: never a key.
      for (const m of script.matchAll(/writeFileSync\(([^;]*)\)/g)) expect(m[1], name).not.toMatch(/key/i);
      expect(script, name).not.toMatch(/console\.(log|error)\([^;]*keys\./);
    }
  });
});
