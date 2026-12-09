"use client";
import { useEffect, useState } from "react";
import { WAIT_CHOICES, WAIT_MESSAGE_GRACE_MINUTES, WAIT_VIBRATION_MS } from "@/lib/journal/config";
import { formatCountdown } from "@/lib/time";
import { playVoice } from "@/lib/voice/play";
import { MusicBar } from "../music/MusicBar";

export const WAIT_KEY = "journal-wait";
/**
 * The end time of a wait in progress, or of one that ended less than an hour ago and was never closed, or null.
 * It is a clock time, so a reload or a locked phone loses nothing, and "time is up" is still there to read afterwards.
 */
export function activeWaitEnd(): number | null {
  try {
    const raw = window.localStorage.getItem(WAIT_KEY);
    const n = Number(raw);
    return raw !== null && Number.isFinite(n) && n > Date.now() - WAIT_MESSAGE_GRACE_MINUTES * 60_000 ? n : null;
  } catch {
    return null;
  }
}

/** Forgets a wait that already ended, so tapping the button starts a fresh one instead of showing the old "time is up". */
export function clearEndedWait(): void {
  try {
    const end = activeWaitEnd();
    if (end !== null && end <= Date.now()) window.localStorage.removeItem(WAIT_KEY);
  } catch {
    // Nothing to forget.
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
  const left = endAt === null ? 0 : Math.max(0, endAt - now);
  const over = endAt !== null && left === 0;
  // The phone buzzes once when the time runs out (where the browser allows it; iPhones do not).
  useEffect(() => {
    if (!over) return;
    navigator.vibrate?.([...WAIT_VIBRATION_MS]);
    playVoice("timesup");
  }, [over]);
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
        ) : over ? (
          <div role="status" data-testid="wait-over" className="space-y-2 border border-glow p-4">
            <p className="font-display text-5xl font-bold uppercase leading-none">Time&apos;s up</p>
            <p data-testid="wait-status" className="text-lg">
              You waited it out.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <p role="timer" aria-label="Time left" className="font-mono text-6xl tabular-nums">
              {formatCountdown(left).slice(3)}
            </p>
            <p data-testid="wait-status" className="text-base">
              Wait it out.
            </p>
          </div>
        )}
        <p data-testid="wait-prompt" className="border-l-2 border-glow pl-4 text-base leading-relaxed">
          Urges rise, peak and fade, usually within 10 to 15 minutes. You do not have to decide anything else right now. Stand up, drink a glass of water, walk
          around, and breathe out slowly. Then check back in.
        </p>
        <MusicBar variant="inline" />
        <button type="button" onClick={close} className="h-12 border border-line font-mono text-sm uppercase tracking-widest hover:border-glow">
          {over ? "Done" : "Close"}
        </button>
      </div>
    </div>
  );
}
