"use client";
import { useEffect } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { PENALTY_QUEST_MINUTES, PENALTY_XP_PER_MISSED_QUEST } from "@/lib/engine/config";
import { numberSizeClass } from "@/lib/fit-number";
import { previewPenalty, useOverlayState } from "@/lib/overlay-state";
import { PENALTY_TEMPLATE } from "@/lib/quests/templates";
import { playVoice } from "@/lib/voice/play";
import { usePlayer } from "./PlayerProvider";

/**
 * The penalty screen: a red takeover that pulses slowly. It states what really happened (days missed, XP taken) and the
 * penalty quest that was added, and nothing the app cannot enforce. One tap anywhere closes it, and it never traps focus.
 */
export function PenaltyScreen() {
  const { penalties, quests, dismissPenalties } = usePlayer();
  const { penaltyPreview } = useOverlayState();
  const reduce = useReducedMotion() ?? false;
  const real = penalties.length > 0;
  const open = real || penaltyPreview;
  useEffect(() => {
    if (open) playVoice("penalty");
  }, [open]);
  // A preview uses the game's own numbers and wording, and says so.
  const days = real ? penalties.length : 1;
  const lost = real ? penalties.reduce((n, p) => n + p.lost, 0) : PENALTY_XP_PER_MISSED_QUEST;
  const questText = real ? quests.find((q) => q.slug === "penalty")?.title : PENALTY_TEMPLATE.title(PENALTY_QUEST_MINUTES);
  const close = () => (real ? dismissPenalties() : previewPenalty(false));
  const digits = String(lost).length;
  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="penalty"
          role="alert"
          data-testid="penalty-screen"
          onClick={close}
          className="fixed inset-0 z-50 flex cursor-pointer items-center justify-center bg-background p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-danger/15" />
          {/* The one glow on this screen: a red edge that pulses slowly. Still when the person asked for less motion. */}
          <motion.div
            aria-hidden
            data-testid="penalty-pulse"
            className="pointer-events-none absolute inset-0 shadow-[inset_0_0_110px_var(--danger)]"
            initial={{ opacity: 0.5 }}
            animate={reduce ? { opacity: 0.5 } : { opacity: [0.3, 0.8, 0.3] }}
            transition={reduce ? { duration: 0 } : { duration: 3, repeat: Infinity, ease: "easeInOut" }}
          />
          <motion.div
            className="relative w-[min(92vw,26rem)] space-y-4 border border-danger bg-background p-6 text-center"
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
          >
            {real ? null : <p className="font-mono text-[13px] uppercase tracking-widest text-muted">Preview (development only)</p>}
            <h2 className="font-mono text-base uppercase leading-snug tracking-widest text-danger">[ WARNING ] PENALTY QUEST ISSUED</h2>
            <p className="text-[15px]">
              You missed {days} {days === 1 ? "day" : "days"}.
            </p>
            {lost > 0 ? (
              <div>
                <p data-testid="penalty-xp" className={`max-w-full whitespace-nowrap font-mono leading-none tabular-nums text-danger ${numberSizeClass(digits)}`}>
                  -{lost}
                </p>
                <p className="mt-1 font-mono text-[13px] uppercase tracking-widest text-muted">XP lost</p>
              </div>
            ) : (
              <p data-testid="penalty-xp" className="text-[15px]">
                You had no XP to lose.
              </p>
            )}
            {questText ? (
              <div className="border border-line p-3 text-left">
                <p className="font-mono text-[13px] uppercase tracking-widest text-muted">Penalty quest</p>
                <p data-testid="penalty-quest" className="mt-1 text-[15px]">
                  {questText}
                </p>
              </div>
            ) : null}
            <p className="text-[13px] text-muted">Your level did not change.</p>
            <button
              type="button"
              onClick={close}
              autoFocus
              className="h-12 w-full border border-danger font-mono text-sm uppercase tracking-widest text-danger hover:bg-danger/10"
            >
              Dismiss
            </button>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
