// The parts of the music preparation that can be tested without ffmpeg or files.
import path from "node:path";

/**
 * A clean track name from a file name. Video sites leave junk in the name: "[Official Video]", "No.37", "Lyrical (Tamil)", a list
 * of film credits after " _ " (where the site had a "|"), full-width brackets. All of that goes, and characters that are awkward
 * in file names go too. If nothing is left, the name is "Track".
 */
export function audioName(fileName) {
  let name = path.parse(fileName).name;
  name = name.split(/\s_\s/)[0]; // "Title _ film _ cast ..." is "Title | film | cast ..."
  name = name
    .replace(/[\[\(【『＜<][^\]\)】』＞>]*(official|video|lyrical|lyric|audio|copyright|music video|mv)[^\]\)】』＞>]*[\]\)】』＞>]/gi, " ")
    .replace(/\b(music video|official video|official audio|lyrical video|lyric video|lyrical)\b(\s*\((tamil|hindi|english|telugu)\))?/gi, " ")
    .replace(/\bNo\.\s?\d+\b/g, " ")
    .replace(/[『』「」＜＞]/g, " ")
    .replace(/\]_/g, "] - ")
    .replace(/[\/\\:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[ _-]+$/g, "");
  return name.length > 0 ? name : "Track";
}

/** The ffmpeg arguments for one track: audio only, even loudness, stereo MP3 at 128 kbps, with the title as its tag. */
export function ffmpegArgsForTrack(input, output, title) {
  return [
    "-y", "-hide_banner", "-loglevel", "error",
    "-i", input,
    "-vn", // no picture
    "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
    "-ac", "2", "-ar", "44100",
    "-c:a", "libmp3lame", "-b:a", "128k",
    "-metadata", `title=${title}`,
    output,
  ];
}
