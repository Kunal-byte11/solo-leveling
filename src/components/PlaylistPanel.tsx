"use client";

import { useState } from "react";
import {
  AI_ROADMAP,
  chapterMark,
  formatDuration,
  formatTimestamp,
  isVideoWatched,
  nextToWatch,
  playlistProgress,
  videoMark,
  videoUrl,
  videosOf,
  watchedChapterCount,
  type GapEntry,
  type Stage,
  type VideoEntry,
} from "@/lib/roadmap";
import { usePlayer } from "./PlayerProvider";
import { SystemPanel } from "./SystemPanel";

const ROLE_LABEL = { core: "Core", skim: "Skim only", optional: "Optional" } as const;

function Badge({ role }: { role: VideoEntry["role"] }) {
  const tone = role === "core" ? "border-glow text-glow" : "border-line text-muted";
  return (
    <span className={`shrink-0 border px-1.5 py-0.5 font-mono text-xs uppercase tracking-wider ${tone}`}>
      {ROLE_LABEL[role]}
    </span>
  );
}

function Gap({ entry }: { entry: GapEntry }) {
  const elsewhere = entry.see.length > 0;
  return (
    <li className="border border-dashed border-line p-3 text-sm" data-kind="gap">
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs uppercase tracking-wider text-muted">
          {elsewhere ? "In other videos" : "No video yet"}
        </span>
        <span>{entry.title}</span>
      </p>
      {entry.note ? <p className="mt-1 text-xs text-muted">{entry.note}</p> : null}
      {elsewhere ? (
        <ul className="mt-2 flex flex-wrap gap-2">
          {entry.see.map((s) => (
            <li key={`${s.youtubeId}-${s.t}`}>
              <a
                href={videoUrl(s.youtubeId, s.t)}
                target="_blank"
                rel="noreferrer"
                className="border border-line px-2 py-1 font-mono text-xs hover:border-glow hover:text-glow"
              >
                ▶ {s.label} {formatTimestamp(s.t)}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function Video({ video, onToggle }: { video: VideoEntry; onToggle: (keys: string[], on: boolean) => void }) {
  const { watched } = usePlayer();
  const done = isVideoWatched(video, watched);
  const seen = watchedChapterCount(video, watched);

  function toggleVideo() {
    if (done) {
      // Unmark everything that made it count as watched.
      onToggle([videoMark(video), ...video.chapters.map((c) => chapterMark(video, c))].filter((k) => watched.has(k)), false);
    } else {
      onToggle([videoMark(video)], true);
    }
  }

  return (
    <li className={`border border-line p-3 ${done ? "opacity-60" : ""}`} data-kind="video" data-role={video.role} data-watched={done}>
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={done}
          onChange={toggleVideo}
          aria-label={`Mark "${video.label}" as watched`}
          className="mt-1 h-4 w-4 shrink-0 accent-[var(--glow)]"
        />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2">
            <a
              href={videoUrl(video.youtubeId)}
              target="_blank"
              rel="noreferrer"
              className={`font-medium hover:text-glow ${done ? "line-through" : ""}`}
            >
              {video.label}
            </a>
            <Badge role={video.role} />
          </p>
          <p className="mt-1 font-mono text-xs text-muted">
            {video.topic} · {formatDuration(video.seconds)} · {video.channel}
            {video.chapters.length > 0 ? ` · ${seen}/${video.chapters.length} chapters` : ""}
          </p>
          {video.note ? <p className="mt-1 text-xs text-muted">{video.note}</p> : null}
          {video.chapters.length > 0 ? (
            <details className="mt-2">
              <summary className="cursor-pointer font-mono text-xs uppercase tracking-wider text-muted hover:text-glow">
                Chapters
              </summary>
              <ul className="mt-2 space-y-1">
                {video.chapters.map((c) => {
                  const key = chapterMark(video, c);
                  const on = watched.has(videoMark(video)) || watched.has(key);
                  return (
                    <li key={c.t} className="flex items-center gap-3 text-sm">
                      <input
                        type="checkbox"
                        checked={on}
                        disabled={watched.has(videoMark(video))}
                        onChange={() => onToggle([key], !on)}
                        aria-label={`Mark chapter "${c.title}" as watched`}
                        className="h-4 w-4 shrink-0 accent-[var(--glow)]"
                      />
                      <a
                        href={videoUrl(video.youtubeId, c.t)}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 font-mono text-xs text-glow hover:underline"
                      >
                        {formatTimestamp(c.t)}
                      </a>
                      <span className={`min-w-0 ${on ? "text-muted line-through" : ""}`}>{c.title}</span>
                    </li>
                  );
                })}
              </ul>
            </details>
          ) : null}
        </div>
      </div>
    </li>
  );
}

function StageBlock({ stage, open, onToggle }: { stage: Stage; open: boolean; onToggle: (keys: string[], on: boolean) => void }) {
  const { watched } = usePlayer();
  const counted = videosOf(stage).filter((v) => v.role !== "optional");
  const done = counted.filter((v) => isVideoWatched(v, watched)).length;

  return (
    <details open={open} className="border border-line">
      <summary className="flex cursor-pointer items-baseline justify-between gap-3 p-3">
        <span className="text-sm font-medium">{stage.title}</span>
        <span className="shrink-0 font-mono text-xs text-muted">
          {counted.length === 0 ? "no videos" : `${done}/${counted.length} watched`}
        </span>
      </summary>
      <ol className="space-y-2 border-t border-line p-3">
        {stage.playlist.map((e) => {
          if (e.kind === "video") return <Video key={e.id} video={e} onToggle={onToggle} />;
          if (e.kind === "gap") return <Gap key={e.id} entry={e} />;
          return (
            <li key={e.id} className="system-panel p-3" data-kind="checkpoint" data-accent="true">
              <p className="font-mono text-xs uppercase tracking-wider text-glow">{e.title}</p>
              <p className="mt-1 text-sm">{e.description}</p>
            </li>
          );
        })}
      </ol>
    </details>
  );
}

export function PlaylistPanel() {
  const { watched, setWatched, schemaReady, connected } = usePlayer();
  const [error, setError] = useState<string | null>(null);
  const stages = AI_ROADMAP.stages;
  const progress = playlistProgress(stages, watched);
  const next = nextToWatch(AI_ROADMAP, watched);

  async function toggle(keys: string[], on: boolean) {
    setError(null);
    for (const k of keys) {
      const err = await setWatched(k, on);
      if (err) {
        setError(err);
        return;
      }
    }
  }

  return (
    <SystemPanel title="AI playlist">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 font-mono">
        <span className="text-3xl" data-testid="playlist-count">
          {progress.watched}
          <span className="text-lg text-muted"> / {progress.total} videos</span>
        </span>
        <span className="text-sm text-muted">{formatDuration(progress.secondsLeft)} left</span>
      </div>
      <p className="mb-4 text-sm text-muted">
        Core and skim videos count. Optional videos never do. Marks are manual, nothing tracks your watching.
      </p>
      {connected && !schemaReady ? (
        <p role="note" className="notice-panel mb-4 p-3 text-xs">
          Migration 0005 has not been run, so marks cannot be saved yet. See docs/supabase-setup.md.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mb-4 border border-danger p-3 text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="space-y-3">
        {stages.map((stage) => (
          <StageBlock key={stage.id} stage={stage} open={next?.stage.id === stage.id} onToggle={toggle} />
        ))}
      </div>
    </SystemPanel>
  );
}
