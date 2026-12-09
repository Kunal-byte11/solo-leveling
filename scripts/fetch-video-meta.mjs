// Reads title, channel, length and chapters for every playlist video from YouTube
// and writes src/data/roadmaps/video-meta.json.   node scripts/fetch-video-meta.mjs
// Only parsed facts are stored. Page text is treated as untrusted data and never kept.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { ALL_YOUTUBE_IDS } from "./ai-playlist-plan.mjs";

const UA = "Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0";
const ID = /^[A-Za-z0-9_-]{11}$/;
const CHAPTER = /^\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s*[-–—:]?\s*(.+?)\s*$/;

export function parseChapters(description, seconds) {
  const found = [];
  for (const line of (description ?? "").split("\n")) {
    const m = CHAPTER.exec(line);
    if (!m) continue;
    const t = (m[1] ? Number(m[1]) * 3600 : 0) + Number(m[2]) * 60 + Number(m[3]);
    if (t >= seconds) continue;
    // Some creators write "start - end - title". Drop the end time from the title.
    const title = m[4].replace(/^(?:\d{1,2}:)?\d{1,2}:\d{2}\s*[-–—:]\s*/, "").trim();
    if (title) found.push({ t, title: title.slice(0, 120) });
  }
  // YouTube needs 3 or more chapters, in increasing order, to treat a list as chapters.
  const ordered = found.filter((c, i) => i === 0 || c.t > found[i - 1].t);
  return ordered.length >= 3 ? ordered : [];
}

async function one(id) {
  if (!ID.test(id)) throw new Error(`Bad video id ${id}`);
  const watch = `https://www.youtube.com/watch?v=${id}`;
  const o = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`, { signal: AbortSignal.timeout(15000) });
  if (!o.ok) throw new Error(`${id}: oembed ${o.status}`);
  const { title, author_name: channel } = await o.json();
  const page = await fetch(`${watch}&hl=en`, {
    headers: { "user-agent": UA, "accept-language": "en-US,en;q=0.9", cookie: "CONSENT=YES+1" },
    signal: AbortSignal.timeout(20000),
  });
  const html = await page.text();
  const seconds = Number(html.match(/"lengthSeconds":"(\d+)"/)?.[1]);
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error(`${id}: no duration found`);
  const raw = html.match(/"shortDescription":"((?:[^"\\]|\\.)*)"/)?.[1];
  const description = raw ? JSON.parse(`"${raw}"`) : "";
  return { youtubeId: id, title: String(title).slice(0, 200), channel: String(channel).slice(0, 80), seconds, chapters: parseChapters(description, seconds) };
}

const videos = [];
for (const id of ALL_YOUTUBE_IDS) {
  const v = await one(id);
  videos.push(v);
  console.log(id, `${(v.seconds / 3600).toFixed(1)}h`, `${v.chapters.length} chapters`, "|", v.title.slice(0, 60));
}
const out = path.resolve(import.meta.dirname, "../src/data/roadmaps/video-meta.json");
writeFileSync(out, JSON.stringify({ fetchedAt: new Date().toISOString().slice(0, 10), videos }, null, 2) + "\n");
console.log(`wrote ${videos.length} videos`);
