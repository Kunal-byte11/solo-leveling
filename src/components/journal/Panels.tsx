"use client";
import { useState } from "react";
import { INSIGHTS_MIN_ENTRIES, WHY_MAX_CHARS } from "@/lib/journal/config";
import type { Insights } from "@/lib/journal/insights";
import type { Badge } from "@/lib/journal/streak";
import { startDayProblem } from "@/lib/journal/streak";
import { inputClass, smallButton } from "../proof/ui";

/** Tracks a count against a maximum as a thin bar. */
function Bars({ title, rows }: { title: string; rows: readonly { label: string; count: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div>
      <p className="mb-1 font-mono text-xs uppercase tracking-widest text-muted">{title}</p>
      <ul className="space-y-1">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-2 text-sm">
            <span className="w-32 shrink-0 truncate">{r.label}</span>
            <span className="h-2 flex-1 bg-line" aria-hidden>
              <span className="block h-full bg-glow" style={{ width: `${(r.count / max) * 100}%` }} />
            </span>
            <span className="w-6 text-right font-mono text-xs">{r.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Patterns from the entries. Nothing is shown until there are enough entries for it to mean something. */
export function InsightsPanel({ insights, entries }: { insights: Insights | null; entries: number }) {
  if (!insights) {
    return (
      <p data-testid="insights-locked" className="text-sm text-muted">
        Patterns appear after {INSIGHTS_MIN_ENTRIES} entries ({entries} so far).
      </p>
    );
  }
  return (
    <div className="space-y-4" data-testid="insights">
      <p className="text-sm">
        {insights.entries} entries. The count was at {insights.averageStreak} days on average when it was reset.
      </p>
      <Bars title="Time of day" rows={insights.byTime} />
      <Bars title="Day of week" rows={insights.byWeekday} />
      {(["mood", "place", "trigger"] as const).map((k) =>
        insights.byTag[k].length > 0 ? <Bars key={k} title={k === "mood" ? "Mood" : k === "place" ? "Place" : "Trigger"} rows={insights.byTag[k]} /> : null,
      )}
    </div>
  );
}

/** 7, 30 and 90 day badges. They give nothing but the badge. */
export function BadgesPanel({ badges }: { badges: readonly Badge[] }) {
  return (
    <ul className="grid grid-cols-3 gap-2" aria-label="Badges">
      {badges.map((b) => (
        <li
          key={b.days}
          data-earned={b.earned}
          className={`border p-3 text-center ${b.earned ? "border-gold text-gold" : "border-line text-muted"}`}
        >
          <p className="font-display text-2xl font-bold">{b.days}</p>
          <p className="font-mono text-xs uppercase tracking-wider">{b.earned ? "days: earned" : `${b.toGo} to go`}</p>
        </li>
      ))}
    </ul>
  );
}

/** Edit the reason and the start day. */
export function BasicsForm({
  why,
  startDay,
  today,
  submitLabel = "Save",
  onSave,
  onCancel,
}: {
  why: string;
  startDay: string | null;
  today: string;
  submitLabel?: string;
  onSave: (v: { why: string; startDay: string }) => Promise<void>;
  onCancel?: () => void;
}) {
  const [w, setW] = useState(why);
  const [d, setD] = useState(startDay ?? today);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const problem = startDayProblem(d, today);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await onSave({ why: w.trim(), startDay: d });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-3" aria-label="Reason and first day">
      <label className="block">
        <span className="mb-1 block font-mono text-xs uppercase tracking-widest text-muted">Why I started</span>
        <textarea value={w} onChange={(e) => setW(e.target.value)} maxLength={WHY_MAX_CHARS} rows={3} className={inputClass} />
        <span className="mt-1 block text-xs text-muted">Shown in large type when you need a minute. {w.length}/{WHY_MAX_CHARS}</span>
      </label>
      <label className="block">
        <span className="mb-1 block font-mono text-xs uppercase tracking-widest text-muted">Start day</span>
        <input type="date" value={d} max={today} onChange={(e) => setD(e.target.value)} className={inputClass} />
      </label>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex gap-3">
        <button type="submit" className={smallButton} disabled={busy}>
          {submitLabel}
        </button>
        {onCancel ? (
          <button type="button" className={smallButton} onClick={onCancel}>
            Cancel
          </button>
        ) : null}
      </div>
    </form>
  );
}
