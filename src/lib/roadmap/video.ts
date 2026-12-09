import type { Chapter, PlaylistEntry, Roadmap, Stage, VideoEntry } from "./schema";
import { youtubeIdSchema } from "./schema";

/** Watch link built from the id. `t` jumps to a timestamp in seconds. */
export function videoUrl(youtubeId: string, t = 0): string {
  const id = youtubeIdSchema.parse(youtubeId);
  const start = Math.max(0, Math.floor(t));
  return `https://www.youtube.com/watch?v=${id}${start > 0 ? `&t=${start}s` : ""}`;
}

/** 754 -> "12:34", 7465 -> "2:04:25" */
export function formatTimestamp(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** A chapter length for people: 45 -> "45s", 1080 -> "18 min", 4140 -> "1h 09m" */
export function formatLength(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  return `${Math.floor(s / 3600)}h ${String(Math.round((s % 3600) / 60)).padStart(2, "0")}m`;
}

/** Seconds a chapter runs: until the next chapter starts, or the end of the video. */
export function chapterSeconds(video: Pick<VideoEntry, "seconds" | "chapters">, chapter: Pick<Chapter, "t">): number {
  const next = video.chapters.find((c) => c.t > chapter.t);
  return (next?.t ?? video.seconds) - chapter.t;
}

/** 41640 -> "11h 34m" */
export function formatDuration(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

// ---- Watched marks (manual, no watch-time tracking) ----
// A mark is either a whole video ("<id>") or one chapter ("<id>#<seconds>").

export const videoMark = (v: Pick<VideoEntry, "youtubeId">) => v.youtubeId;
export const chapterMark = (v: Pick<VideoEntry, "youtubeId">, c: Pick<Chapter, "t">) => `${v.youtubeId}#${c.t}`;

export function isVideoWatched(v: VideoEntry, marks: ReadonlySet<string>): boolean {
  if (marks.has(videoMark(v))) return true;
  return v.chapters.length > 0 && v.chapters.every((c) => marks.has(chapterMark(v, c)));
}

export function watchedChapterCount(v: VideoEntry, marks: ReadonlySet<string>): number {
  if (marks.has(videoMark(v))) return v.chapters.length;
  return v.chapters.filter((c) => marks.has(chapterMark(v, c))).length;
}

export const videosOf = (stage: Stage): VideoEntry[] =>
  stage.playlist.filter((e): e is VideoEntry => e.kind === "video");

export const allVideos = (roadmap: Roadmap): VideoEntry[] => roadmap.stages.flatMap(videosOf);

export type WatchNext = {
  stage: Stage;
  video: VideoEntry;
  /** The first chapter not marked yet. Null when the video has no chapter list. */
  chapter: Chapter | null;
  href: string;
};

/**
 * The next thing to watch: the first core or skim video that is not fully
 * watched, and inside it the first chapter not marked. Optional videos are never suggested.
 */
export function nextToWatch(roadmap: Roadmap, marks: ReadonlySet<string>): WatchNext | null {
  for (const stage of roadmap.stages) {
    for (const video of videosOf(stage)) {
      if (video.role === "optional" || isVideoWatched(video, marks)) continue;
      const chapter = video.chapters.find((c) => !marks.has(chapterMark(video, c))) ?? null;
      return { stage, video, chapter, href: videoUrl(video.youtubeId, chapter?.t ?? 0) };
    }
  }
  return null;
}

export type PlaylistProgress = { watched: number; total: number; seconds: number; secondsLeft: number };

/** Counts core and skim videos only. Optional ones never count against you. */
export function playlistProgress(stages: Stage[], marks: ReadonlySet<string>): PlaylistProgress {
  let watched = 0;
  let total = 0;
  let seconds = 0;
  let secondsLeft = 0;
  for (const stage of stages) {
    for (const v of videosOf(stage)) {
      if (v.role === "optional") continue;
      total += 1;
      seconds += v.seconds;
      if (isVideoWatched(v, marks)) watched += 1;
      else secondsLeft += v.seconds;
    }
  }
  return { watched, total, seconds, secondsLeft };
}

export const isVideo = (e: PlaylistEntry): e is VideoEntry => e.kind === "video";

export type TopicWatch =
  | { kind: "chapter"; stage: Stage; video: VideoEntry; chapter: Chapter; seconds: number; href: string; optional: boolean }
  | { kind: "video"; stage: Stage; video: VideoEntry; href: string; optional: boolean }
  /** The topic has video material and every piece of it is marked watched. */
  | { kind: "watched" }
  /** No video or chapter in the playlist covers this topic. */
  | { kind: "none" };

/**
 * What to watch for one roadmap topic: the first chapter, in playlist order, that
 * teaches the topic and is not marked watched. Videos with no chapter list count as
 * one piece. Optional videos are used only when no core or skim video covers the topic.
 */
export function nextWatchForTopic(roadmap: Roadmap, topicId: string, marks: ReadonlySet<string>): TopicWatch {
  type Candidate = { stage: Stage; video: VideoEntry; chapter: Chapter | null };
  const all: Candidate[] = [];
  for (const stage of roadmap.stages) {
    for (const video of videosOf(stage)) {
      if (video.chapters.length === 0) {
        if (video.topics.includes(topicId)) all.push({ stage, video, chapter: null });
        continue;
      }
      for (const chapter of video.chapters) if (chapter.topics.includes(topicId)) all.push({ stage, video, chapter });
    }
  }
  if (all.length === 0) return { kind: "none" };

  const core = all.filter((c) => c.video.role !== "optional");
  const pool = core.length > 0 ? core : all;
  const pending = pool.find((c) =>
    c.chapter === null
      ? !marks.has(videoMark(c.video))
      : !(marks.has(videoMark(c.video)) || marks.has(chapterMark(c.video, c.chapter))),
  );
  if (!pending) return { kind: "watched" };

  const optional = pending.video.role === "optional";
  if (pending.chapter === null) {
    return { kind: "video", stage: pending.stage, video: pending.video, href: videoUrl(pending.video.youtubeId), optional };
  }
  return {
    kind: "chapter",
    stage: pending.stage,
    video: pending.video,
    chapter: pending.chapter,
    seconds: chapterSeconds(pending.video, pending.chapter),
    href: videoUrl(pending.video.youtubeId, pending.chapter.t),
    optional,
  };
}

/** The line shown on the AI quest card. A link when there is something to watch. */
export function watchLine(w: TopicWatch): { text: string; href?: string } {
  switch (w.kind) {
    case "chapter":
      return {
        text: `Watch next${w.optional ? " (optional)" : ""}: ${w.video.label} · ${w.chapter.title} · ${formatLength(w.seconds)} (from ${formatTimestamp(w.chapter.t)})`,
        href: w.href,
      };
    case "video":
      return {
        text: `Watch next${w.optional ? " (optional)" : ""}: ${w.video.label} · ${formatDuration(w.video.seconds)}`,
        href: w.href,
      };
    case "watched":
      return { text: "You marked every video chapter for this topic as watched." };
    case "none":
      return { text: "No video for this topic yet. Use the docs or your own source." };
  }
}
