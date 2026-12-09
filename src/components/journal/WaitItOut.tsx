"use client";
import { useEffect, useState } from "react";
import { WAIT_CHOICES } from "@/lib/journal/config";
import { formatCountdown } from "@/lib/time";

export const WAIT_KEY = "journal-wait";
/** The end time of a wait in progress, or null. It is a clock time, so a reload or a locked phone loses nothing. */
export function activeWaitEnd(): number | null {
  try {
    const n = Number(window.localStorage.getItem(WAIT_KEY));
    return Number.isFinite(n) && n > Date.now() ? n : null;
  } catch {
    return null;
  }
}

/** A full-screen pause: your reason in large type, a timer, and a short prompt. Can be closed at any time. */
export function WaitItOut({ why, onClose }: { why: string; onClose: () => void }) {
  const [endAt, setEndAt] = useState<number | null>(() => activeWaitEnd());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (endAt === null) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    const catchUp = () => setNow(Date.now());
    document.addEventListener("visibilitychange", catchUp);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", catchUp);
    };
  }, [endAt]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  function start(minutes: number) {
    const end = Date.now() + minutes * 60_000;
    window.localStorage.setItem(WAIT_KEY, String(end));
    setNow(Date.now());
    setEndAt(end);
  }
  function close() {
    window.localStorage.removeItem(WAIT_KEY);
    onClose();
  }
  const left = endAt === null ? 0 : Math.max(0, endAt - now);
  const over = endAt !== null && left === 0;
  return (
    <div role="dialog" aria-modal="true" aria-label="Wait it out" className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-background p-5">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 py-6">
        <p className="font-mono text-xs uppercase tracking-widest text-muted">Your reason</p>
        <p data-testid="why-large" className="font-display text-3xl font-bold leading-tight sm:text-4xl">
          {why || "Add your reason on the Journal page, and it will show here."}
        </p>
        {endAt === null ? (
          <div className="space-y-3">
            <p className="text-base">How long can you give it?</p>
            <div className="flex gap-2" role="group" aria-label="Length">
              {WAIT_CHOICES.map((m) => (
                <button key={m} type="button" onClick={() => start(m)} className="h-14 flex-1 border border-line font-mono text-lg hover:border-glow">
                  {m} min
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <p role="timer" aria-label="Time left" className="font-mono text-6xl tabular-nums">
              {over ? "00:00" : formatCountdown(left).slice(3)}
            </p>
            <p data-testid="wait-status" className="text-base">
              {over ? "Time is up. You waited it out." : "Wait it out."}
            </p>
          </div>
        )}
        <p data-testid="wait-prompt" className="border-l-2 border-glow pl-4 text-base leading-relaxed">
          Urges rise, peak and fade, usually within 10 to 15 minutes. You do not have to decide anything else right now. Stand up, drink a glass of water, walk
          around, and breathe out slowly. Then check back in.
        </p>
        <button type="button" onClick={close} className="h-12 border border-line font-mono text-sm uppercase tracking-widest hover:border-glow">
          {over ? "Done" : "Close"}
        </button>
      </div>
    </div>
  );
}
