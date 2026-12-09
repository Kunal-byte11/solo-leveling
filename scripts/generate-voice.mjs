// Makes the app's voice lines once, on your computer, and saves them as MP3 files in public/audio/voice/.
//
//   node --env-file=.env.local scripts/generate-voice.mjs              make the lines that are missing or changed
//   node --env-file=.env.local scripts/generate-voice.mjs --force      make every line again
//   node --env-file=.env.local scripts/generate-voice.mjs --only daily,levelup
//   node --env-file=.env.local scripts/generate-voice.mjs --provider gnani|sarvam|auto   (auto: Gnani, then Sarvam if it fails)
//   node scripts/generate-voice.mjs --dry-run                          show what would be made, with no keys and no requests
//
// After the voice service makes a line, ffmpeg deepens it (lower pitch, heavier low end, even loudness, a short echo) when
// "deepen" is on in src/lib/voice/lines.json. ffmpeg must be installed for that.
//
// The keys (GNANI_API_KEY, SARVAM_API_KEY) are read from the environment here and nowhere else. They are never written to a file,
// never printed, and never part of the app. The browser only ever gets the finished MP3 files.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { audioFromResponse, buildRequest, deepenArgs, fingerprint, keysFrom, looksLikeMp3, plan, providerOrder, redact, voiceOf } from "./voice-lib.mjs";

const root = path.resolve(import.meta.dirname, "..");
const config = JSON.parse(readFileSync(path.join(root, "src/lib/voice/lines.json"), "utf8"));
const outDir = path.join(root, "public/audio/voice");
const manifestPath = path.join(outDir, "manifest.json");

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const choice = value("provider") ?? "auto";
if (!["auto", "gnani", "sarvam"].includes(choice)) {
  console.error(`--provider must be auto, gnani or sarvam (got "${choice}")`);
  process.exit(1);
}
const only = value("only")?.split(",").map((s) => s.trim()).filter(Boolean) ?? null;
if (only) {
  const unknown = only.filter((id) => !config.lines.some((l) => l.id === id));
  if (unknown.length) {
    console.error(`Unknown line id: ${unknown.join(", ")}. Known: ${config.lines.map((l) => l.id).join(", ")}`);
    process.exit(1);
  }
}

const keys = keysFrom(process.env);
const secrets = Object.values(keys);
const order = providerOrder(choice, keys);
const dry = flag("dry-run");
if (!dry && order.length === 0) {
  console.error(
    choice === "auto"
      ? "No key found. Set GNANI_API_KEY or SARVAM_API_KEY in .env.local, then run: node --env-file=.env.local scripts/generate-voice.mjs"
      : `${choice === "gnani" ? "GNANI_API_KEY" : "SARVAM_API_KEY"} is not set. Add it to .env.local and run with --env-file=.env.local.`,
  );
  process.exit(1);
}

const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : { lines: {} };
const have = manifest.lines ?? {};
const todo = plan(config.lines, have, (id) => existsSync(path.join(outDir, `${id}.mp3`)), { force: flag("force"), only, config });

console.log(`Providers to try: ${dry ? "(dry run)" : order.join(", then ")}${config.deepen?.enabled === false ? "" : " | deepened with ffmpeg"}`);
for (const t of todo) console.log(`  ${t.action === "make" ? "make" : "skip"}  ${t.id.padEnd(8)} "${t.text}"`);
if (dry) process.exit(0);
if (todo.every((t) => t.action === "skip")) {
  console.log("Nothing to do: every line is already made. Use --force to make them again.");
  process.exit(0);
}

async function synthesize(provider, text) {
  const { url, init } = buildRequest(provider, config, text, keys[provider]);
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(45_000) });
  const body = new Uint8Array(await res.arrayBuffer());
  if (!res.ok) throw new Error(`${provider} answered ${res.status}: ${redact(Buffer.from(body).toString("utf8").slice(0, 200), secrets)}`);
  const audio = audioFromResponse(provider, body);
  if (!looksLikeMp3(audio)) throw new Error(`${provider} did not return an MP3`);
  return audio;
}

// Check ffmpeg BEFORE spending any credits.
if (config.deepen?.enabled !== false && deepenArgs(config.deepen, "a", "b")) {
  const probe = spawnSync("ffmpeg", ["-version"], { encoding: "utf8" });
  if (probe.error || probe.status !== 0) {
    console.error('ffmpeg is needed to deepen the voice but was not found. Install it, or set "deepen": { "enabled": false } in src/lib/voice/lines.json.');
    process.exit(1);
  }
}

function deepen(raw, finalPath) {
  const rawPath = `${finalPath}.raw.mp3`;
  writeFileSync(rawPath, raw);
  const args = deepenArgs(config.deepen, rawPath, finalPath);
  if (!args) {
    writeFileSync(finalPath, raw);
    rmSync(rawPath, { force: true });
    return raw;
  }
  const r = spawnSync("ffmpeg", args, { encoding: "utf8" });
  rmSync(rawPath, { force: true });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${(r.stderr || "").slice(0, 200)}`);
  return readFileSync(finalPath);
}

mkdirSync(outDir, { recursive: true });
let failed = 0;
for (const t of todo.filter((x) => x.action === "make")) {
  let done = false;
  const problems = [];
  for (const provider of order) {
    try {
      const raw = await synthesize(provider, t.text);
      const audio = deepen(raw, path.join(outDir, `${t.id}.mp3`));
      have[t.id] = {
        text: t.text,
        provider,
        voice: voiceOf(provider, config),
        fingerprint: fingerprint(provider, config, t.text),
        bytes: audio.length,
        madeAt: new Date().toISOString(),
      };
      console.log(`  made  ${t.id.padEnd(8)} with ${provider} (${voiceOf(provider, config)}), ${audio.length} bytes`);
      done = true;
      break;
    } catch (e) {
      problems.push(redact(e.message, secrets));
    }
  }
  if (!done) {
    failed++;
    console.error(`  FAILED ${t.id}: ${problems.join(" | ")}`);
  }
  await new Promise((r) => setTimeout(r, 400)); // one request at a time, politely
}
// Remove files for lines that no longer exist, so old audio is never served.
const known = new Set(config.lines.map((l) => `${l.id}.mp3`));
for (const f of readdirSync(outDir)) if (f.endsWith(".mp3") && !known.has(f)) rmSync(path.join(outDir, f));
// Keep the order of the lines file, and drop entries for lines that no longer exist.
const ordered = Object.fromEntries(config.lines.filter((l) => have[l.id]).map((l) => [l.id, have[l.id]]));
writeFileSync(manifestPath, JSON.stringify({ lines: ordered }, null, 2) + "\n");
console.log(failed ? `${failed} line(s) failed. The ones that worked were saved.` : "Done. Add public/audio/voice/ to git so the site can serve it.");
process.exit(failed ? 1 : 0);
