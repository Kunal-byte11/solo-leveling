// Makes ONE motivational line in several deep voices, so you can listen and choose. It writes to audition/ (not part of the app,
// and not in git). Nothing here changes the app's own voice files.
//
//   node --env-file=.env.local scripts/audition-voice.mjs
//
// Then open the audition/ folder, play the files in order, and tell me the number you like. Switching the app to that voice is a
// small change in src/lib/voice/lines.json, followed by: node --env-file=.env.local scripts/generate-voice.mjs --force
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { audioFromResponse, buildRequest, deepenArgs, keysFrom, looksLikeMp3, redact } from "./voice-lib.mjs";

const root = path.resolve(import.meta.dirname, "..");
const config = JSON.parse(readFileSync(path.join(root, "src/lib/voice/lines.json"), "utf8"));
const out = path.join(root, "audition");
const keys = keysFrom(process.env);
const secrets = Object.values(keys);
const LINE = "Rank up. <pauses> You were not born strong. You became strong, one day at a time.";
const PLAIN = LINE.replace(/\s*<[^>]+>\s*/g, " ").replace(/\s+/g, " ").trim(); // Sarvam does not use the voice tags

const gnani = (voice, speed) => ({ ...config, gnani: { ...config.gnani, voice, speed } });
const sarvam = (model, speaker, extra = {}) => ({ ...config, sarvam: { ...config.sarvam, model, speaker, ...extra } });

// name, provider, config for that provider, the text, whether to deepen
const variants = [
  ["1-arko-deepened-slow (what the app has now)", "gnani", gnani("Arko", 0.8), LINE, true],
  ["2-arko-deepened-normal-speed", "gnani", gnani("Arko", 1), LINE, true],
  ["3-arko-plain-not-deepened", "gnani", gnani("Arko", 0.8), LINE, false],
  ["4-harshad-deepened (deep and grounded)", "gnani", gnani("Harshad", 0.8), LINE, true],
  ["5-vinod-deepened (mature, seasoned)", "gnani", gnani("Vinod", 0.8), LINE, true],
  ["6-yashraj-deepened (smooth, magnetic)", "gnani", gnani("Yashraj", 0.8), LINE, true],
  ["7-sarvam-aditya-lowest-pitch-deepened", "sarvam", sarvam("bulbul:v3", "aditya", { pitch: -0.5, pace: 0.85 }), PLAIN, true],
  ["8-sarvam-rustom-suspense-deepened", "sarvam", sarvam("bulbul:v4-flash", "rustom_en_suspense", { pitch: -0.3, pace: 0.9 }), PLAIN, true],
  ["9-sarvam-ashwin-energetic-deepened (hero energy)", "sarvam", sarvam("bulbul:v4-flash", "ashwin_en_sports_energetic", { pitch: -0.3, pace: 0.9 }), PLAIN, true],
  ["10-sarvam-girish-documentary-deepened", "sarvam", sarvam("bulbul:v4-flash", "girish_en_documentary", { pitch: -0.3, pace: 0.9 }), PLAIN, true],
];

if (process.argv.includes("--dry-run")) {
  for (const [name, provider] of variants) console.log(`${name} (${provider})`);
  process.exit(0);
}
if (!keys.gnani && !keys.sarvam) {
  console.error("Set GNANI_API_KEY and/or SARVAM_API_KEY in .env.local, and run with --env-file=.env.local.");
  process.exit(1);
}
mkdirSync(out, { recursive: true });

async function synth(provider, cfg, text) {
  const { url, init } = buildRequest(provider, cfg, text, keys[provider]);
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(45_000) });
  const body = new Uint8Array(await res.arrayBuffer());
  if (!res.ok) throw new Error(`${provider} answered ${res.status}: ${redact(Buffer.from(body).toString("utf8").slice(0, 160), secrets)}`);
  const audio = audioFromResponse(provider, body);
  if (!looksLikeMp3(audio)) throw new Error(`${provider} did not return an MP3`);
  return audio;
}

const notes = [`The line: ${PLAIN}`, ""];
const cache = new Map();
for (const [name, provider, cfg, text, deepen] of variants) {
  const file = path.join(out, `${name}.mp3`);
  if (!keys[provider]) {
    console.log(`  skipped ${name}: no ${provider} key`);
    continue;
  }
  try {
    const cacheKey = JSON.stringify([provider, cfg[provider], text]);
    let raw = cache.get(cacheKey);
    if (!raw) {
      raw = await synth(provider, cfg, text);
      cache.set(cacheKey, raw);
      await new Promise((r) => setTimeout(r, 500));
    }
    const rawPath = `${file}.raw.mp3`;
    writeFileSync(rawPath, raw);
    const args = deepen ? deepenArgs(config.deepen, rawPath, file) : null;
    if (args) {
      const r = spawnSync("ffmpeg", args, { encoding: "utf8" });
      if (r.status !== 0) throw new Error(`ffmpeg failed: ${(r.stderr || "").slice(0, 160)}`);
    } else copyFileSync(rawPath, file);
    rmSync(rawPath, { force: true });
    notes.push(name);
    console.log(`  made  ${name}`);
  } catch (e) {
    console.log(`  FAILED ${name}: ${redact(e.message, secrets)}`);
  }
}
writeFileSync(path.join(out, "README.txt"), notes.join("\n") + "\n");
console.log(`\nListen in: ${out}`);
