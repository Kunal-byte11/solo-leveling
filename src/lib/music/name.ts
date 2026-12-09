/**
 * A clean track name from a file name (the same rules as scripts/music-lib.mjs). Video sites leave junk in the name:
 * "[Official Video]", "No.37", "Lyrical (Tamil)", a list of credits after " _ ", full-width brackets. They go, and so do characters
 * that are awkward in names. If nothing is left, the name is "Track".
 */
export function trackName(fileName: string): string {
  const slash = Math.max(fileName.lastIndexOf("/"), fileName.lastIndexOf("\\"));
  let name = fileName.slice(slash + 1);
  const dot = name.lastIndexOf(".");
  if (dot > 0) name = name.slice(0, dot);
  name = name.split(/\s_\s/)[0];
  name = name
    .replace(/[[(【『＜<][^\])】』＞>]*(official|video|lyrical|lyric|audio|copyright|music video|mv)[^\])】』＞>]*[\])】』＞>]/gi, " ")
    .replace(/\b(music video|official video|official audio|lyrical video|lyric video|lyrical)\b(\s*\((tamil|hindi|english|telugu)\))?/gi, " ")
    .replace(/\bNo\.\s?\d+\b/g, " ")
    .replace(/[『』「」＜＞]/g, " ")
    .replace(/\]_/g, "] - ")
    .replace(/[/\\:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[ _-]+$/g, "");
  return name.length > 0 ? name : "Track";
}

/** Formats seconds as m:ss (or h:mm:ss). */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}
