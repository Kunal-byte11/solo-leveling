"use client";

import { useEffect, useState } from "react";
import { extendRest, restLeftMs, type Rest } from "@/lib/timer";
import { formatCountdown } from "@/lib/time";

type Props = {
  rest: Rest | null;
  onRest: (r: Rest | null) => void;
  /** Sets ticked so far, and the minimum the quest needs. */
  done: number;
  minSets: number;
  busy: boolean;
  disabled: boolean;
  error: string | null;
};

/** The rest countdown. Rendered only while a rest exists, so its timers only run then. */
function Readout({ rest, onRest }: { rest: Rest; onRest: (r: Rest | null) => void }) {
  const [now, setNow] = useState(() => Date.now());
  const left = restLeftMs(rest, now);
  const over = left === 0;

  useEffect(() => {
    if (over) {
      navigator.vibrate?.(200);
      return;
    }
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [over, rest]);

  // A locked phone freezes timers. The deadline is a clock time, so on unlock the display just catches up.
  useEffect(() => {
    const catchUp = () => setNow(Date.now());
    document.addEventListener("visibilitychange", catchUp);
    window.addEventListener("focus", catchUp);
    return () => {
      document.removeEventListener("visibilitychange", catchUp);
      window.removeEventListener("focus", catchUp);
    };
  }, []);

  const btn = "h-12 shrink-0 border border-line px-3 font-mono text-xs uppercase tracking-wider hover:border-glow";
  return (
    <>
      <div role="timer" aria-label="Rest timer" data-over={over} className="min-w-0 flex-1">
        <p className={`font-mono text-2xl tabular-nums leading-none ${over ? "text-glow" : ""}`}>
          {over ? "Rest over" : formatCountdown(left)}
        </p>
        <div className="mt-2 h-1 bg-line">
          <div className="h-full bg-glow" style={{ width: `${Math.min(100, Math.max(0, (1 - left / rest.total) * 100))}%` }} />
        </div>
      </div>
      {over ? null : (
        <button type="button" className={btn} onClick={() => onRest(extendRest(rest, 15))}>
          +15 s
        </button>
      )}
      <button type="button" className={btn} onClick={() => onRest(null)}>
        {over ? "Close" : "Skip"}
      </button>
    </>
  );
}

/** Always at the bottom of the workout: the rest countdown with +15 s and Skip, and Finish. */
export function WorkoutBar({ rest, onRest, done, minSets, busy, disabled, error }: Props) {
  return (
    <div
      data-testid="workout-bar"
      className="sticky bottom-0 z-10 -mx-4 -mb-4 border-t border-line bg-background p-3 sm:-mx-5 sm:-mb-5"
    >
      {error ? (
        <p role="alert" className="mb-2 border border-danger p-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex items-center gap-2">
        {rest ? (
          <Readout rest={rest} onRest={onRest} />
        ) : (
          <p data-testid="bar-idle" className="min-w-0 flex-1 font-mono text-[13px] uppercase tracking-wider text-muted">
            {done >= minSets ? "Ready to finish" : `Min ${minSets} sets`}
          </p>
        )}
        <button
          type="submit"
          aria-label="Finish workout"
          disabled={busy || disabled}
          className="h-12 shrink-0 border border-glow px-4 font-mono text-sm uppercase tracking-widest text-glow hover:bg-glow/10 disabled:opacity-40"
        >
          {busy ? "Saving" : "Finish"}
        </button>
      </div>
    </div>
  );
}
