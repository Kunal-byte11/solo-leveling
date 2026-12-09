"use client";
import { useEffect, useRef, useState } from "react";
import { clock } from "@/lib/music/name";
import { addMusic, cycleRepeat, loadMusic, playTrack, removeMusic, seekMusic, setMusicVolume, setShuffle, toggleMusic, useMusic } from "@/lib/music/player";
import { PageTitle } from "../PageTitle";
import { Checkbox, smallButton } from "../proof/ui";
import { SystemPanel } from "../SystemPanel";
import { MusicBar } from "./MusicBar";

const REPEAT_LABEL = { off: "Repeat: off", all: "Repeat: all", one: "Repeat: one" } as const;
const mb = (bytes: number) => `${(bytes / 1e6).toFixed(1)} MB`;

/** Settings, then Music. Your own files, kept on this device only. */
export function MusicView() {
  const m = useMusic();
  const input = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<{ kind: "ok" | "error"; lines: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void loadMusic();
  }, []);

  async function add(files: FileList | null) {
    if (!files || files.length === 0) return;
    setBusy(true);
    try {
      const r = await addMusic([...files]);
      const lines = [
        ...(r.added.length ? [`Added ${r.added.length} ${r.added.length === 1 ? "track" : "tracks"}.`] : []),
        ...r.skipped.map((s) => `${s.name}: ${s.why}`),
      ];
      setNote({ kind: r.added.length ? "ok" : "error", lines });
    } catch (e) {
      setNote({ kind: "error", lines: [(e as Error).message] });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="space-y-5">
      <PageTitle kicker="[ Settings ]">Music</PageTitle>
      <div className="max-w-md space-y-5">
        <SystemPanel title="Add music">
          <p className="mb-3 text-sm text-muted">
            Pick audio files (MP3, M4A, WAV, FLAC) or videos with sound (MP4). They are kept on this device only, in this browser. Nothing is uploaded, so the
            music is never on the website or in GitHub. On a phone, add the files from the phone.
          </p>
          <input ref={input} type="file" multiple hidden accept="audio/*,video/mp4,video/webm,.mp3,.m4a,.aac,.wav,.ogg,.opus,.flac,.mp4,.webm,.mkv" onChange={(e) => void add(e.target.files)} />
          <button type="button" className={`${smallButton} min-h-11`} disabled={busy} onClick={() => input.current?.click()}>
            {busy ? "Adding..." : "Add files"}
          </button>
          {note ? (
            <ul role="status" className={`mt-3 space-y-1 text-sm ${note.kind === "error" ? "text-danger" : "text-glow"}`}>
              {note.lines.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          ) : null}
        </SystemPanel>

        <SystemPanel title="Player">
          {m.tracks.length === 0 ? (
            <p className="text-sm text-muted">{m.ready ? "No music yet. Add some files above." : "Loading..."}</p>
          ) : (
            <div className="space-y-4">
              <MusicBar variant="inline" />
              <label className="block">
                <span className="mb-1 block font-mono text-[13px] uppercase tracking-widest text-muted">Position</span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, Math.floor(m.duration))}
                  value={Math.min(m.position, Math.max(1, Math.floor(m.duration)))}
                  disabled={m.currentId === null}
                  onChange={(e) => seekMusic(Number(e.target.value))}
                  className="h-11 w-full accent-[var(--glow)]"
                />
              </label>
              <label className="block">
                <span className="mb-1 block font-mono text-[13px] uppercase tracking-widest text-muted">Volume {Math.round(m.volume * 100)}%</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(m.volume * 100)}
                  onChange={(e) => setMusicVolume(Number(e.target.value) / 100)}
                  className="h-11 w-full accent-[var(--glow)]"
                />
              </label>
              <div className="flex flex-wrap items-center gap-4">
                <Checkbox label="Shuffle" checked={m.shuffle} onChange={setShuffle} />
                <button type="button" className={`${smallButton} min-h-11`} onClick={cycleRepeat}>
                  {REPEAT_LABEL[m.repeat]}
                </button>
              </div>
              {m.error ? (
                <p role="alert" className="text-sm text-danger">
                  {m.error}
                </p>
              ) : null}
            </div>
          )}
        </SystemPanel>

        {m.tracks.length > 0 ? (
          <SystemPanel title="Library">
            <ul className="space-y-2">
              {m.tracks.map((t) => {
                const on = t.id === m.currentId;
                return (
                  <li key={t.id} data-current={on} className={`flex items-center gap-2 border p-2 ${on ? "border-glow" : "border-line"}`}>
                    <button
                      type="button"
                      aria-label={on && m.playing ? `Pause ${t.name}` : `Play ${t.name}`}
                      className="flex h-11 w-11 shrink-0 items-center justify-center border border-line font-mono hover:border-glow"
                      onClick={() => (on ? void toggleMusic() : void playTrack(t.id))}
                    >
                      <span aria-hidden>{on && m.playing ? "⏸" : "▶"}</span>
                    </button>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px]">{t.name}</span>
                      <span className="block font-mono text-[13px] text-muted">
                        {mb(t.size)}
                        {on ? ` · ${clock(m.position)} / ${clock(m.duration)}` : ""}
                      </span>
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${t.name}`}
                      className="h-11 shrink-0 border border-line px-3 font-mono text-[13px] uppercase tracking-wider hover:border-danger"
                      onClick={() => {
                        if (window.confirm(`Remove "${t.name}" from this device?`)) void removeMusic(t.id);
                      }}
                    >
                      Remove
                    </button>
                  </li>
                );
              })}
            </ul>
          </SystemPanel>
        ) : null}

        <SystemPanel title="About">
          <p className="text-sm text-muted">
            While the voice speaks, the music turns down, then comes back. The controls show above the menu on every screen, inside the gym workout, and on the
            wait-it-out screen. Lock-screen and headphone buttons work where the phone supports them. If the browser clears its storage, add the files again.
          </p>
        </SystemPanel>
      </div>
    </div>
  );
}
