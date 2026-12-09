"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { Stage, Topic } from "@/lib/roadmap/schema";
import { formatCountdown } from "@/lib/time";
import {
  EMPTY_TIMER,
  elapsedMinutes,
  elapsedMs,
  parseTimer,
  pauseTimer,
  startTimer,
  type TimerState,
} from "@/lib/timer";
import { Checkbox, Field, SubmitRow, inputClass, smallButton, type SubmitFn } from "./ui";

const MIN_SUMMARY = 30;

type Props = {
  /** Minutes the quest needs. */
  target: number;
  /** localStorage key, so the timer survives a reload. One per quest. */
  timerKey: string;
  next: { stage: Stage; topic: Topic } | null;
  /** Shown instead of the roadmap topic, for example on the penalty quest. */
  heading?: string;
  /** The next video to watch, with a timestamp link. */
  watch?: { href?: string; text: string } | null;
  onSubmit: SubmitFn;
};

function loadTimer(key: string): TimerState {
  if (typeof window === "undefined") return EMPTY_TIMER;
  return parseTimer(window.localStorage.getItem(key));
}

export function FocusSessionForm({ target, timerKey, next, heading, watch, onSubmit }: Props) {
  const [timer, setTimer] = useState<TimerState>(() => loadTimer(timerKey));
  const [now, setNow] = useState(() => Date.now());
  const [summary, setSummary] = useState("");
  const [topicDone, setTopicDone] = useState(false);
  const [teddy, setTeddy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const running = timer.startedAt !== null;
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);

  function save(t: TimerState) {
    setTimer(t);
    window.localStorage.setItem(timerKey, JSON.stringify(t));
  }

  const minutes = elapsedMinutes(timer, now);
  const left = Math.max(0, target - minutes);
  const summaryOk = summary.trim().length >= MIN_SUMMARY;
  const ready = left === 0 && summaryOk;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const err = await onSubmit({
      type: "focus_session",
      minutes: elapsedMinutes(timer, Date.now()),
      summary,
      topicId: heading ? undefined : next?.topic.id,
      topicDone: next && !heading ? topicDone : false,
      taughtTeddy: teddy,
    });
    setBusy(false);
    if (err) setError(err);
    else window.localStorage.removeItem(timerKey);
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      {heading ? (
        <p className="system-panel p-3 text-sm" data-accent="true">
          {heading}
        </p>
      ) : next ? (
        <div className="system-panel p-3" data-accent="true">
          <p className="font-mono text-xs uppercase tracking-widest text-muted">{next.stage.title}</p>
          <p className="mt-1 text-lg font-medium">{next.topic.title}</p>
          {next.topic.group ? <p className="text-sm text-muted">{next.topic.group}</p> : null}
        </div>
      ) : (
        <p className="notice-panel p-3 text-xs">Every roadmap topic is done. Log what you studied below.</p>
      )}

      {watch ? (
        watch.href ? (
          <a
            href={watch.href}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-start gap-2 border border-line px-3 py-2.5 font-mono text-[13px] leading-snug text-foreground hover:border-glow hover:text-glow"
          >
            <span aria-hidden className="text-glow">
              ▶
            </span>
            <span className="min-w-0 flex-1">{watch.text}</span>
            <span aria-hidden className="text-muted">
              ↗
            </span>
          </a>
        ) : (
          <p className="border border-line px-3 py-2.5 font-mono text-[13px] leading-snug text-muted">{watch.text}</p>
        )
      ) : null}

      <div className="system-panel p-4 text-center">
        <p className="font-mono text-5xl tabular-nums" aria-label="Elapsed time">
          {formatCountdown(elapsedMs(timer, now))}
        </p>
        <p className="mt-2 font-mono text-xs uppercase tracking-widest text-muted">
          {left === 0 ? "Target reached" : `${left} min to go (target ${target})`}
        </p>
        <div className="mt-4 flex justify-center gap-2">
          {running ? (
            <button type="button" className={smallButton} onClick={() => save(pauseTimer(timer, Date.now()))}>
              Pause
            </button>
          ) : (
            <button type="button" className={smallButton} onClick={() => save(startTimer(timer, Date.now()))}>
              {timer.accumulatedMs > 0 ? "Resume" : "Start"}
            </button>
          )}
          <button
            type="button"
            className={smallButton}
            disabled={timer.accumulatedMs === 0 && !running}
            onClick={() => {
              if (window.confirm("Reset the timer to zero?")) save(EMPTY_TIMER);
            }}
          >
            Reset
          </button>
        </div>
      </div>

      <Field
        label="What did you learn?"
        hint={`${summary.trim().length}/${MIN_SUMMARY} characters. Write it in your own words.`}
      >
        <textarea className={inputClass} rows={4} value={summary} onChange={(e) => setSummary(e.target.value)} />
      </Field>

      <div className="space-y-2">
        {next && !heading ? <Checkbox label="I finished this topic" checked={topicDone} onChange={setTopicDone} /> : null}
        <Checkbox label="I explained it to my teddy" checked={teddy} onChange={setTeddy} />
      </div>
      <SubmitRow busy={busy} disabled={!ready} error={error} />
    </form>
  );
}
