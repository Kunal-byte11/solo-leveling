// Turns the videos in music/ into small audio files in music-audio/, ready to add in the app's Music page.
// Both folders are for you only: they are in .gitignore and are never committed, pushed or deployed.
//
//   node scripts/prepare-music.mjs             make an MP3 from each video that does not have one yet
//   node scripts/prepare-music.mjs --force     make them all again
//   node scripts/prepare-music.mjs --dry-run   show what would be made
//
// Each MP3 is stereo, 44.1 kHz, 128 kbps (about 1 MB per minute), with the loudness evened out so no track is much louder than another.
// The video's own title becomes the track name. It needs ffmpeg.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { audioName, ffmpegArgsForTrack } from "./music-lib.mjs";

const root = path.resolve(import.meta.dirname, "..");
const inDir = path.join(root, "music");
const outDir = path.join(root, "music-audio");
const force = process.argv.includes("--force");
const dry = process.argv.includes("--dry-run");

if (!existsSync(inDir)) {
  console.error(`No folder at ${inDir}. Put your videos or audio files in music/ first.`);
  process.exit(1);
}
const sources = readdirSync(inDir).filter((f) => /\.(mp4|mkv|webm|m4a|mp3|wav|flac|ogg|aac)$/i.test(f)).sort();
if (sources.length === 0) {
  console.error("music/ has no audio or video files.");
  process.exit(1);
}
if (!dry && spawnSync("ffmpeg", ["-version"]).status !== 0) {
  console.error("ffmpeg is needed but was not found. Install it first.");
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });
let made = 0;
for (const file of sources) {
  const name = audioName(file);
  const out = path.join(outDir, `${name}.mp3`);
  if (existsSync(out) && !force) {
    console.log(`  skip  ${name} (already made)`);
    continue;
  }
  if (dry) {
    console.log(`  make  ${name}`);
    continue;
  }
  const r = spawnSync("ffmpeg", ffmpegArgsForTrack(path.join(inDir, file), out, name), { encoding: "utf8" });
  if (r.status !== 0) {
    console.error(`  FAILED ${name}: ${(r.stderr || "").slice(0, 200)}`);
    continue;
  }
  made++;
  console.log(`  made  ${name}  (${(statSync(out).size / 1e6).toFixed(1)} MB)`);
}
console.log(dry ? "" : `\nDone: ${made} made. Add them from the Music page (Settings, then Music). They stay on your device, in your browser's storage.`);
