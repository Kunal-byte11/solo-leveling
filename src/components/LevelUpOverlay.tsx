"use client";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { PlayerState } from "@/lib/engine/types";
import { nextRank, rankForLevel } from "@/lib/engine";
import { readBaseline, statChanges, writeBaseline, type Baseline } from "@/lib/level-baseline";
import { previewLevel, useOverlayState } from "@/lib/overlay-state";
import { playVoice } from "@/lib/voice/play";
import { usePlayer, type LevelUpEvent } from "./PlayerProvider";

/** The CONTINUE button shows up this long after the screen opens. It must be well inside 3 seconds. */
const CONTINUE_AFTER_MS = 900;
/** The new level counts up over about this long. */
const COUNT_MS = 600;

/** Counts from `from` to `to`. With reduced motion it shows `to` straight away. */
function useCountUp(from: number, to: number, instant: boolean): number {
  const [n, setN] = useState(from);
  useEffect(() => {
    if (instant || from >= to) return;
    let cur = from;
    const id = setInterval(() => {
      cur += 1;
      setN(cur);
      if (cur >= to) clearInterval(id);
    }, Math.max(60, Math.min(220, Math.floor(COUNT_MS / (to - from)))));
    return () => clearInterval(id);
  }, [from, to, instant]);
  return instant || from >= to ? to : n;
}

function Panel({ event, player, reduce, preview, onContinue }: { event: LevelUpEvent; player: PlayerState; reduce: boolean; preview: boolean; onContinue: () => void }) {
  // Read once when the screen opens. It is replaced only after CONTINUE.
  const [baseline] = useState<Baseline | null>(readBaseline);
  const from = baseline && baseline.level < event.level ? baseline.level : Math.max(1, event.level - 1);
  const level = useCountUp(from, event.level, reduce);
  const changes = statChanges(baseline, player.stats);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    playVoice(event.rankedUp ? "rankup" : "levelup");
  }, [event.rankedUp]);
  useEffect(() => {
    const id = setTimeout(() => setReady(true), reduce ? 0 : CONTINUE_AFTER_MS);
    return () => clearTimeout(id);
  }, [reduce]);
  useEffect(() => {
    if (!ready) return;
    const onKey = (e: KeyboardEvent) => (e.key === "Escape" || e.key === "Enter") && onContinue();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ready, onContinue]);
  return (
    <motion.div
      className="system-panel flex w-[min(92vw,26rem)] flex-col items-center gap-3 px-6 py-8 text-center"
      initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.92 }}
      animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1 }}
      transition={{ duration: reduce ? 0.2 : 0.3, ease: "easeOut" }}
    >
      {preview ? <p className="font-mono text-[13px] uppercase tracking-widest text-muted">Preview (development only)</p> : null}
      <p className="system-title">[ System ]</p>
      <h2 id="level-up-title" className="page-title text-5xl">
        {event.rankedUp ? "Rank Up" : "Level Up"}
      </h2>
      {event.rankedUp ? (
        <div
          data-testid="overlay-rank-badge"
          data-rank={event.rank}
          data-rank-glow
          aria-label={`New rank ${event.rank}`}
          className="flex h-28 w-28 items-center justify-center border border-glow font-display text-[88px] font-bold leading-none"
        >
          {event.rank}
        </div>
      ) : null}
      <div className="font-mono">
        <p className="text-[13px] uppercase tracking-widest text-muted">Level</p>
        <p data-testid="overlay-level" aria-live="off" className={`text-[64px] leading-none tabular-nums ${event.rankedUp ? "" : "glow-text"}`}>
          {String(level).padStart(2, "0")}
        </p>
      </div>
      <p className="font-mono text-base">
        <span className="text-muted">Rank</span>{" "}
        <span data-rank={event.rank} data-testid="overlay-rank">
          {event.rank}
        </span>
      </p>
      <div data-testid="overlay-stats" className="min-h-6 font-mono text-[13px]">
        {changes.length > 0 ? (
          <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1" aria-label="Stat changes since the last level">
            {changes.map((c) => (
              <li key={c.key} data-stat={c.key}>
                {c.code} +{c.by}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">No stat changes since the last level.</p>
        )}
      </div>
      <div className="h-12 w-full">
        {ready ? (
          <motion.button
            type="button"
            onClick={onContinue}
            autoFocus
            className="h-12 w-full border border-glow font-mono text-sm uppercase tracking-widest text-glow hover:bg-glow/10"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.2 }}
          >
            Continue
          </motion.button>
        ) : null}
      </div>
    </motion.div>
  );
}

/** The event a preview button shows: your own level, or the next rank's first level. Nothing is saved. */
function previewEvent(kind: "levelup" | "rankup", level: number): LevelUpEvent {
  const up = kind === "rankup" ? nextRank(level) : null;
  const shownLevel = up ? up.minLevel : level;
  return { id: -1, level: shownLevel, rank: rankForLevel(shownLevel), rankedUp: up !== null };
}

/** The level-up and rank-up screen: a dim, a quick flash, the new level counting up, and a CONTINUE button. */
export function LevelUpOverlay() {
  const { event, dismiss, player, loading } = usePlayer();
  const { levelPreview } = useOverlayState();
  const reduce = useReducedMotion() ?? false;
  // Remember the stats and level the first time they are known, and again after each level-up is shown.
  useEffect(() => {
    if (!loading && readBaseline() === null) writeBaseline({ level: player.level, stats: player.stats });
  }, [loading, player.level, player.stats]);
  const shown = event ?? (levelPreview ? previewEvent(levelPreview, player.level) : null);
  const isPreview = event === null && shown !== null;
  function onContinue() {
    if (isPreview) return previewLevel(null);
    writeBaseline({ level: player.level, stats: player.stats });
    dismiss();
  }
  return (
    <AnimatePresence>
      {shown ? (
        <motion.div
          key={isPreview ? `preview-${levelPreview}` : shown.id}
          role="dialog"
          aria-modal="true"
          aria-labelledby="level-up-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/85 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          {reduce ? null : (
            <motion.div
              aria-hidden
              data-testid="overlay-flash"
              className="pointer-events-none absolute inset-0 bg-glow"
              initial={{ opacity: 0.35 }}
              animate={{ opacity: 0 }}
              transition={{ duration: 0.35, ease: "easeOut" }}
            />
          )}
          <Panel event={shown} player={player} reduce={reduce} preview={isPreview} onContinue={onContinue} />
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
