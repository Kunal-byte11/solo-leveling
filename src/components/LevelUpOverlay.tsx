"use client";

import { useEffect } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { usePlayer } from "./PlayerProvider";

const SHOW_MS = 2400;

export function LevelUpOverlay() {
  const { event, dismiss } = usePlayer();
  const reduce = useReducedMotion();

  useEffect(() => {
    if (!event) return;
    const id = setTimeout(dismiss, SHOW_MS);
    return () => clearTimeout(id);
  }, [event, dismiss]);

  return (
    <AnimatePresence>
      {event ? (
        <motion.div
          key={event.id}
          role="alert"
          onClick={dismiss}
          className="fixed inset-0 z-50 flex cursor-pointer items-center justify-center bg-background/80 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            className="system-panel flex flex-col items-center gap-2 px-14 py-10 text-center"
            data-accent="true"
            initial={reduce ? false : { scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 260, damping: 18 }}
          >
            <p className="system-title text-sm">[ System ]</p>
            <p className="page-title text-5xl text-glow">
              {event.rankedUp ? "Rank Up" : "Level Up"}
            </p>
            <p className="font-mono text-lg">
              Level {event.level} <span className="text-muted">/ Rank</span> {event.rank}
            </p>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
