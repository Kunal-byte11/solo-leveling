"use client";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { closeDaily, openDailyIfDue, useOverlayState } from "@/lib/overlay-state";
import { displayQuest } from "@/lib/quests/display";
import { playVoice } from "@/lib/voice/play";
import { usePlayer } from "./PlayerProvider";

export const KICKER = "[ NOTIFICATION ]";
export const TITLE = "DAILY QUEST HAS ARRIVED";
export const HEADLINE = `${KICKER} ${TITLE}`;
/** One letter every 10 ms: the whole headline types in about 0.4 seconds. */
const TYPE_MS = 10;

/** Types `text` out, or shows it whole at once (reduced motion). */
function useTyped(text: string, instant: boolean): string {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (instant) return;
    const id = setInterval(() => setN((c) => (c >= text.length ? c : c + 1)), TYPE_MS);
    return () => clearInterval(id);
  }, [text, instant]);
  return instant ? text : text.slice(0, n);
}

function Popup({ reduce, preview, onAccept }: { reduce: boolean; preview: boolean; onAccept: () => void }) {
  const { quests } = usePlayer();
  const typed = useTyped(HEADLINE, reduce);
  useEffect(() => {
    playVoice("daily");
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => (e.key === "Escape" || e.key === "Enter") && onAccept();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onAccept]);
  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Daily quest"
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-md"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      {reduce ? null : (
        <motion.div
          aria-hidden
          data-testid="daily-flash"
          className="pointer-events-none absolute inset-0 bg-glow"
          initial={{ opacity: 0.3 }}
          animate={{ opacity: 0 }}
          transition={{ duration: 0.35, ease: "easeOut" }}
        />
      )}
      <motion.div
        data-opaque="true"
        data-brackets="all"
        className="system-panel w-[min(94vw,28rem)] p-5"
        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
      >
        {(["tl", "tr", "bl", "br"] as const).map((c) => (
          <span key={c} aria-hidden data-corner={c} className="bracket" />
        ))}
        {preview ? <p className="mb-2 font-mono text-[13px] uppercase tracking-widest text-muted">Preview (development only)</p> : null}
        {/* The headline carries this screen's one glow. */}
        <h2 aria-label={HEADLINE} data-testid="daily-headline" className="glow-text min-h-[4.5rem] text-glow">
          <span aria-hidden className="block font-mono text-[13px] uppercase leading-snug tracking-widest" data-testid="daily-kicker">
            {typed.slice(0, KICKER.length)}
          </span>{" "}
          <span aria-hidden className="mt-1 block font-display text-[28px] font-bold uppercase leading-tight tracking-wide" data-testid="daily-title">
            {typed.slice(KICKER.length + 1)}
          </span>
        </h2>
        <ul aria-label="Today's quests" className="mt-4 space-y-2">
          {quests.map(displayQuest).map((q) => (
            <li key={q.id} data-slug={q.slug} className="flex items-baseline justify-between gap-3 border-b border-line pb-2 text-[15px]">
              <span className="min-w-0">
                {q.title}
                {q.required ? null : <span className="ml-2 font-mono text-[13px] uppercase tracking-wider text-muted">{q.slug === "gym" ? "Optional" : "Bonus"}</span>}
              </span>
              <span className="shrink-0 font-mono text-[15px] text-gold">{q.xp > 0 ? `+${q.xp} XP` : "No XP"}</span>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={onAccept}
          autoFocus
          className="mt-5 h-12 w-full border border-glow font-mono text-sm uppercase tracking-widest text-glow hover:bg-glow/10"
        >
          Accept
        </button>
      </motion.div>
    </motion.div>
  );
}

/** Shows today's quests once, on the first open of each new local day. If a penalty screen is up, it waits for that to be dismissed. */
export function DailyQuestPopup() {
  const { quests, day, loading, penalties } = usePlayer();
  const { dailyOpen, dailyPreview, penaltyPreview } = useOverlayState();
  const reduce = useReducedMotion() ?? false;
  const ready = !loading && day !== null && quests.length > 0;
  useEffect(() => {
    if (ready && day) openDailyIfDue(day);
  }, [ready, day]);
  return <AnimatePresence>{dailyOpen && ready && penalties.length === 0 && !penaltyPreview ? <Popup key="daily" reduce={reduce} preview={dailyPreview} onAccept={closeDaily} /> : null}</AnimatePresence>;
}
