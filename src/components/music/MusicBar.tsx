"use client";
import { useEffect } from "react";
import { clock } from "@/lib/music/name";
import { loadMusic, nextTrack, previousTrack, toggleMusic, useMusic } from "@/lib/music/player";

const round = "flex h-11 w-11 shrink-0 items-center justify-center border border-line font-mono text-base hover:border-glow disabled:opacity-40";

/** Previous, play or pause, and next, at least 44px each. */
function Controls({ playing, disabled }: { playing: boolean; disabled: boolean }) {
  return (
    <div className="flex shrink-0 gap-1.5">
      <button type="button" aria-label="Previous track" className={round} disabled={disabled} onClick={() => void previousTrack()}>
        <span aria-hidden>⏮</span>
      </button>
      <button type="button" aria-label={playing ? "Pause" : "Play"} className={`${round} border-glow text-glow`} disabled={disabled} onClick={() => void toggleMusic()}>
        <span aria-hidden>{playing ? "⏸" : "▶"}</span>
      </button>
      <button type="button" aria-label="Next track" className={round} disabled={disabled} onClick={() => void nextTrack()}>
        <span aria-hidden>⏭</span>
      </button>
    </div>
  );
}

/**
 * The music controls. "floating" sits above the bottom nav on every screen while a track is loaded. "inline" sits inside a screen
 * that covers the page (the gym workout, the wait-it-out screen), and shows whenever you have music.
 */
export function MusicBar({ variant }: { variant: "floating" | "inline" }) {
  const m = useMusic();
  useEffect(() => {
    if (variant === "floating") void loadMusic();
  }, [variant]);
  const current = m.tracks.find((t) => t.id === m.currentId);
  const visible = variant === "floating" ? m.currentId !== null && current !== undefined : m.tracks.length > 0;
  // Leave room at the bottom of the page so the floating bar never covers the last thing on a screen.
  useEffect(() => {
    if (variant !== "floating") return;
    const root = document.documentElement;
    if (visible) root.setAttribute("data-mini-player", "");
    else root.removeAttribute("data-mini-player");
    return () => root.removeAttribute("data-mini-player");
  }, [variant, visible]);
  if (!visible) return null;
  const title = current?.name ?? "Music";
  const body = (
    <div data-testid={`music-bar-${variant}`} role="group" aria-label="Music" className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="truncate font-mono text-[13px] text-foreground" data-testid="music-title">
          {current ? title : "Music: tap play"}
        </p>
        <p className="font-mono text-[13px] tabular-nums text-muted" data-testid="music-time">
          {current ? `${clock(m.position)} / ${clock(m.duration)}` : `${m.tracks.length} ${m.tracks.length === 1 ? "track" : "tracks"}`}
        </p>
      </div>
      <Controls playing={m.playing} disabled={m.tracks.length === 0} />
    </div>
  );
  if (variant === "inline") return <div className="border border-line bg-background p-2">{body}</div>;
  return (
    <div className="fixed inset-x-0 bottom-[calc(68px+env(safe-area-inset-bottom))] z-20">
      <div className="mx-auto max-w-5xl px-4">
        <div className="relative border-x border-t border-line bg-background p-2">
          <div aria-hidden className="absolute inset-x-0 top-0 h-[2px] bg-line">
            <div className="h-full bg-glow" style={{ width: `${m.duration > 0 ? Math.min(100, (m.position / m.duration) * 100) : 0}%` }} />
          </div>
          {body}
        </div>
      </div>
    </div>
  );
}
