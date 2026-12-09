"use client";

import { useState } from "react";
import type { Attempt } from "@/lib/dsa/attempts";
import { DSA_MIN_MINUTES, MIN_MINUTES_FOR, RESULT_LABEL, RESULT_XP_FACTOR, SKIPS_PER_DAY, type DsaResult, type DsaSlot } from "@/lib/dsa/config";
import type { PlanSlot } from "@/lib/dsa/daily";
import { FALLBACK_NOTE, problemLink } from "@/lib/dsa/links";
import { clearDsaTimer, useDsaTimer } from "@/lib/dsa/use-timer";
import { formatCountdown } from "@/lib/time";
import { smallButton } from "../proof/ui";

const DIFFICULTY = { easy: "Easy", medium: "Medium", hard: "Hard", "medium-hard": "Medium/Hard" } as const;
const mmss = (ms: number) => formatCountdown(ms).slice(3); // MM:SS

const xpPercent = (r: DsaResult) => Math.round(RESULT_XP_FACTOR[r] * 100);
type Props = {
  mode: "dsa" | "redo";
  /** The problems for this quest: the ones already logged, then the ones still to do. */
  slots: readonly PlanSlot[];
  /** Results this quest needs, and the ones already saved today. */
  needed: number;
  logged: readonly Attempt[];
  canSkip: boolean;
  /** False until migrations 0007 and 0008 have been run. */
  ready: boolean;
  onResult: (problemId: string, result: DsaResult, minutes: number, slot: DsaSlot) => Promise<string | null>;
  onSkip: (problemId: string) => Promise<string | null>;
  /** Looks up a title for the confirmation line. */
  titleOf: (problemId: string) => string;
};
export function DsaPracticePanel({ mode, slots, needed, logged, canSkip, ready, onResult, onSkip, titleOf }: Props) {
  const [justLogged, setJustLogged] = useState<{ problemId: string; result: DsaResult; minutes: number } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = slots.filter((x) => !x.done && x.problem);
  // The slot being worked on: the one you tapped, else the first one still to do. Slots can go in any order.
  const active = (picked ? pending.find((x) => x.problem!.item.id === picked) : undefined) ?? pending[0] ?? null;
  const shown = justLogged ? null : (active?.problem ?? null);
  const t = useDsaTimer(shown?.item.id ?? null);
  const link = shown ? problemLink(shown.item) : null;
  const offered = active?.results ?? [];
  const canTap = (r: DsaResult) => t.unlockedFor(MIN_MINUTES_FOR[r]) && ready && !busy;
  async function tap(result: DsaResult) {
    if (!shown || !active) return;
    setBusy(true);
    setError(null);
    const minutes = t.minutes();
    const err = await onResult(shown.item.id, result, minutes, mode === "redo" ? "bonus" : active.record);
    setBusy(false);
    if (err) return setError(err);
    clearDsaTimer(shown.item.id);
    setPicked(null);
    setJustLogged({ problemId: shown.item.id, result, minutes });
  }
  async function skip() {
    if (!shown) return;
    setBusy(true);
    setError(null);
    const err = await onSkip(shown.item.id);
    setBusy(false);
    if (err) return setError(err);
    clearDsaTimer(shown.item.id);
  }
  // Which buttons are still locked, grouped by how long they need.
  const lockedGroups = [...new Set(offered.map((r) => MIN_MINUTES_FOR[r]))]
    .sort((a, b) => a - b)
    .filter((m) => !t.unlockedFor(m))
    .map((m) => ({ m, names: offered.filter((r) => MIN_MINUTES_FOR[r] === m).map((r) => RESULT_LABEL[r]) }));
  const gate = !ready
    ? "Run migrations 0007_dsa_progress.sql and 0008_dsa_holiday.sql to save DSA results."
    : !t.timer.opened
      ? "Open the problem to start the timer."
      : lockedGroups.length > 0
        ? lockedGroups.map((g) => `${g.names.join(" and ")} ${g.names.length === 1 ? "unlocks" : "unlock"} in ${mmss(t.msToUnlockFor(g.m))}.`).join(" ")
        : "Pick how it went.";
  const position = Math.min(logged.length + (justLogged ? 0 : 1), needed);
  return (
    <div className="space-y-4">
      <div data-testid="dsa-strip" className="space-y-1.5">
        <p className="font-mono text-[13px] uppercase tracking-widest text-foreground">
          {mode === "redo"
            ? "Redo · one result finishes it"
            : `Problem ${position}/${needed} · ${logged.length} logged today`}
        </p>
        {mode === "dsa" && active && !justLogged ? (
          <p className="font-mono text-xs uppercase tracking-wider text-glow" data-testid="slot-label">
            {active.label}
          </p>
        ) : null}
        <div className="flex gap-1" aria-hidden>
          {Array.from({ length: needed }, (_, i) => (
            <span key={i} className={`h-1 flex-1 ${i < logged.length ? "bg-glow" : "bg-line"}`} />
          ))}
        </div>
      </div>

      {mode === "dsa" && pending.length > 1 && !justLogged ? (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Today's problems">
          {pending.map((x, i) => (
            <button
              key={x.problem!.item.id}
              type="button"
              aria-pressed={x.problem!.item.id === active?.problem?.item.id}
              onClick={() => setPicked(x.problem!.item.id)}
              className="border border-line px-2 py-1 font-mono text-xs uppercase tracking-wider hover:border-glow aria-pressed:border-glow aria-pressed:text-glow"
            >
              {i + 1}. {x.label.split(":")[0]}
            </button>
          ))}
        </div>
      ) : null}
      {justLogged ? (
        <section aria-label="Result saved" className="space-y-3 border border-glow p-4" data-testid="just-logged">
          <p className="font-mono text-xs uppercase tracking-widest text-glow">Saved</p>
          <p className="font-display text-xl font-bold uppercase leading-tight tracking-wide">{titleOf(justLogged.problemId)}</p>
          <p className="font-mono text-[13px] text-foreground">
            {RESULT_LABEL[justLogged.result]} · {justLogged.minutes} min · {xpPercent(justLogged.result)}% XP
          </p>
          <button
            type="button"
            className="h-12 w-full border border-glow font-mono text-sm uppercase tracking-widest text-glow hover:bg-glow/10"
            onClick={() => {
              setJustLogged(null);
              setError(null);
            }}
          >
            Next question
          </button>
        </section>
      ) : shown && link ? (
        <section aria-label={shown.item.title} className="space-y-4">
          <div>
            <p className="font-mono text-[13px] text-muted">
              {shown.stage.title} · {shown.topic.title}
            </p>
            <h3 className="font-display text-[22px] font-bold uppercase leading-tight tracking-wide" data-testid="dsa-title">
              {shown.item.title}
            </h3>
            <div className="mt-1 flex flex-wrap gap-2">
              {shown.item.difficulty ? (
                <span data-testid="difficulty" className="border border-line px-1.5 py-0.5 font-mono text-xs uppercase tracking-wider text-foreground">
                  {DIFFICULTY[shown.item.difficulty]}
                </span>
              ) : null}
              {link.fallback ? (
                <span data-testid="fallback-flag" className="border border-gold px-1.5 py-0.5 font-mono text-xs uppercase tracking-wider text-gold">
                  {FALLBACK_NOTE[link.kind === "video" ? "video" : "article"]}
                </span>
              ) : null}
            </div>
          </div>

          <a
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => t.open()}
            onAuxClick={() => t.open()}
            className="flex h-12 items-center justify-center gap-2 border border-glow font-mono text-sm uppercase tracking-widest text-glow hover:bg-glow/10"
          >
            Open problem <span aria-hidden>↗</span>
          </a>

          <div className="system-panel p-3" data-accent={t.unlockedFor(Math.min(DSA_MIN_MINUTES, ...offered.map((r) => MIN_MINUTES_FOR[r])))}>
            <div className="flex items-center justify-between gap-3">
              <p className="font-mono text-3xl tabular-nums" aria-label="Time worked" data-testid="dsa-timer">
                {formatCountdown(t.elapsedMs)}
              </p>
              {t.timer.opened ? (
                t.running ? (
                  <button type="button" className={smallButton} onClick={t.pause}>Pause</button>
                ) : (
                  <button type="button" className={smallButton} onClick={t.resume}>Resume</button>
                )
              ) : null}
            </div>
            <div className="mt-2 h-1 bg-line" aria-hidden>
              <div className="h-full bg-glow" style={{ width: `${Math.min(100, (t.elapsedMs / (DSA_MIN_MINUTES * 60_000)) * 100)}%` }} />
            </div>
            <p className="mt-2 font-mono text-[13px] text-foreground" data-testid="gate-note">
              {gate}
            </p>
          </div>

          <div className="space-y-2" role="group" aria-label="How did it go?">
            {offered.map((r) => (
              <button
                key={r}
                type="button"
                disabled={!canTap(r)}
                onClick={() => tap(r)}
                className="flex h-14 w-full items-center justify-between border border-line px-4 font-mono text-sm uppercase tracking-widest enabled:hover:border-glow enabled:hover:text-glow disabled:opacity-40"
              >
                <span>{RESULT_LABEL[r]}</span>
                <span className="text-xs text-muted">{xpPercent(r)}% XP</span>
              </button>
            ))}
          </div>

          {error ? (
            <p role="alert" className="border border-danger p-3 text-sm text-danger">
              {error}
            </p>
          ) : null}

          {mode === "dsa" && active?.record === "new" ? (
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className={smallButton} disabled={!canSkip || busy || !ready} onClick={skip}>
                Skip this problem
              </button>
              <span className="font-mono text-xs text-muted" data-testid="skip-note">
                {canSkip ? `${SKIPS_PER_DAY} per day. It moves to the end of its topic.` : "Skip used today."}
              </span>
            </div>
          ) : null}

          {shown.topic.items.some((i) => i.kind === "theory") ? (
            <details>
              <summary className="cursor-pointer font-mono text-xs uppercase tracking-wider text-muted hover:text-glow">Theory for this topic</summary>
              <ul className="mt-2 space-y-1 text-sm">
                {shown.topic.items
                  .filter((i) => i.kind === "theory")
                  .map((i) => {
                    const href = i.videoUrl ?? i.articleUrl ?? i.url;
                    return (
                      <li key={i.id}>
                        {href ? (
                          <a href={href} target="_blank" rel="noopener noreferrer" className="underline hover:text-glow">
                            {i.title}
                          </a>
                        ) : (
                          i.title
                        )}
                      </li>
                    );
                  })}
              </ul>
            </details>
          ) : null}
        </section>
      ) : (
        <p className="notice-panel p-3 text-sm" data-testid="dsa-empty">
          {mode === "redo" ? "Nothing is due for a redo yet." : "You have worked through every problem on the list."}
        </p>
      )}

      {logged.length > 0 && !justLogged ? (
        <ul className="space-y-1 font-mono text-xs text-muted" aria-label="Logged today">
          {logged.map((a) => (
            <li key={a.problemId}>
              ✓ {titleOf(a.problemId)} · {RESULT_LABEL[a.result]}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

