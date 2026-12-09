"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { PER_SIDE, getExercise, type Exercise } from "@/lib/gym/catalogue";
import { parseDraft, type DraftBlock } from "@/lib/gym/draft";
import { detectPrs, resultsFor, suggestNext, workoutHistory } from "@/lib/gym/progress";
import { newRoutineExercise, sessionForDay, type Routine, type RoutineExercise } from "@/lib/gym/routine";
import { swapsFor } from "@/lib/gym/swaps";
import type { CompletionRecord } from "@/lib/roadmap/pick";
import { restLeftMs, startRest, type Rest } from "@/lib/timer";
import { useWakeLock } from "@/lib/wakelock";
import { MusicBar } from "../music/MusicBar";
import { ExercisePicker } from "../ExercisePicker";
import { Instructions } from "../Instructions";
import { WorkoutBar } from "../WorkoutBar";
import { Stepper } from "./Stepper";
import { num, smallButton, type SubmitFn } from "./ui";

type Block = DraftBlock;
const FREE = "free";
const fmt = (n: number) => String(Number(n.toFixed(2)));
const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `b${Date.now()}${Math.random()}`);
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const COLS = "grid-cols-[1rem_1fr_1fr_3rem]";

function makeBlock(rx: RoutineExercise, name: string, workouts: ReturnType<typeof workoutHistory>): Block {
  const s = suggestNext(rx, resultsFor(workouts, rx.exerciseId));
  return {
    key: newKey(),
    exerciseId: rx.exerciseId,
    name,
    restSec: rx.restSec,
    stepKg: rx.stepKg,
    targetSets: rx.sets,
    repMin: rx.repMin,
    repMax: rx.repMax,
    suggestion: s,
    sets: Array.from({ length: rx.sets }, () => ({
      reps: String(s.reps),
      weight: s.weightKg === null ? "" : fmt(s.weightKg),
      done: false,
    })),
  };
}

/** "3 × 6-10 · per leg · Rest 2:30" */
function targetLine(b: Block): string {
  const parts: string[] = [];
  if (b.targetSets && b.repMin && b.repMax) parts.push(`${b.targetSets} × ${b.repMin === b.repMax ? b.repMin : `${b.repMin}-${b.repMax}`}`);
  else parts.push(`${b.sets.length} sets`);
  if (b.exerciseId && PER_SIDE[b.exerciseId]) parts.push(PER_SIDE[b.exerciseId]);
  parts.push(`Rest ${mmss(b.restSec)}`);
  return parts.join(" · ");
}

type Props = {
  /** localStorage key for the workout in progress. */
  draftKey: string;
  /** Minimum sets the quest asks for. */
  minSets: number;
  routine: Routine | null;
  day: string;
  history: CompletionRecord[];
  onSubmit: SubmitFn;
};

export function GymQuestForm({ draftKey, minSets, routine, day, history, onSubmit }: Props) {
  const workouts = useMemo(() => workoutHistory(history), [history]);
  const todays = routine ? sessionForDay(routine, day) : null;

  const build = (id: string): Block[] => {
    const session = routine?.sessions.find((s) => s.id === id);
    return (session?.exercises ?? []).map((rx) => makeBlock(rx, getExercise(rx.exerciseId)?.name ?? rx.exerciseId, workouts));
  };

  // A workout in progress comes back exactly as it was left.
  const [saved] = useState(() => (typeof window === "undefined" ? null : parseDraft(window.localStorage.getItem(draftKey))));
  const [sessionId, setSessionId] = useState<string>(saved?.sessionId ?? todays?.id ?? FREE);
  const [blocks, setBlocks] = useState<Block[]>(() => saved?.blocks ?? build(todays?.id ?? FREE));
  const [current, setCurrent] = useState<number>(() => Math.min(saved?.current ?? 0, Math.max(0, (saved?.blocks.length ?? 1) - 1)));
  const [rest, setRest] = useState<Rest | null>(() => (saved?.rest && restLeftMs(saved.rest, Date.now()) > 0 ? saved.rest : null));
  const [swapOpen, setSwapOpen] = useState(false);
  const [searching, setSearching] = useState<"add" | "swap" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const wake = useWakeLock(true);

  useEffect(() => {
    window.localStorage.setItem(draftKey, JSON.stringify({ v: 1, sessionId, blocks, current, rest }));
  }, [draftKey, sessionId, blocks, current, rest]);

  const at = Math.min(current, Math.max(0, blocks.length - 1));
  const b = blocks[at] as Block | undefined;
  const doneCount = blocks.reduce((n, x) => n + x.sets.filter((s) => s.done).length, 0);
  const planned = blocks.reduce((n, x) => n + x.sets.length, 0);
  const currentSet = b ? b.sets.findIndex((s) => !s.done) : -1;
  const blockDone = (x: Block) => x.sets.length > 0 && x.sets.every((s) => s.done);

  const patchBlock = (key: string, fn: (x: Block) => Block) => setBlocks((bs) => bs.map((x) => (x.key === key ? fn(x) : x)));
  const patchSet = (key: string, i: number, patch: Partial<Block["sets"][number]>) =>
    patchBlock(key, (x) => ({ ...x, sets: x.sets.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));

  function changeSession(id: string) {
    if (doneCount > 0 && !window.confirm("Switching session clears the sets you ticked. Continue?")) return;
    setSessionId(id);
    setBlocks(build(id));
    setCurrent(0);
    setRest(null);
    setSwapOpen(false);
  }

  function addExercise(e: Exercise) {
    setBlocks((bs) => [...bs, makeBlock(newRoutineExercise(e), e.name, workouts)]);
    setCurrent(blocks.length);
    setSearching(null);
  }

  function swap(target: Block, e: Exercise) {
    if (target.sets.some((s) => s.done) && !window.confirm("Swapping clears the sets you ticked for this exercise. Continue?")) return;
    const rx: RoutineExercise = { ...newRoutineExercise(e), sets: target.sets.length, restSec: target.restSec };
    setBlocks((bs) => bs.map((x) => (x.key === target.key ? makeBlock(rx, e.name, workouts) : x)));
    setSwapOpen(false);
    setSearching(null);
  }

  function removeCurrent() {
    if (!b) return;
    setBlocks((bs) => bs.filter((x) => x.key !== b.key));
    setCurrent(Math.max(0, at - 1));
    setSwapOpen(false);
  }

  function toggleDone(x: Block, i: number) {
    const turningOn = !x.sets[i].done;
    patchSet(x.key, i, { done: turningOn });
    if (turningOn) setRest(startRest(x.restSec, Date.now()));
  }

  const lastOf = (x: Block) => resultsFor(workouts, x.exerciseId, x.exerciseId ? undefined : x.name).at(-1) ?? null;
  const doneSets = (x: Block) => x.sets.filter((s) => s.done).map((s) => ({ reps: num(s.reps) ?? 0, weightKg: num(s.weight) ?? 0 }));

  async function finish(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const err = await onSubmit({
      type: "workout_log",
      sessionId: sessionId === FREE ? undefined : sessionId,
      exercises: blocks
        .filter((x) => x.sets.some((s) => s.done))
        .map((x) => ({
          exerciseId: x.exerciseId,
          name: x.name,
          // A tick with an empty box is not valid proof: send undefined so the form says what is missing.
          sets: x.sets.filter((s) => s.done).map((s) => ({ reps: num(s.reps), weightKg: num(s.weight) })),
        })),
    });
    setBusy(false);
    if (err) setError(err);
    else window.localStorage.removeItem(draftKey);
  }

  const prs = b ? detectPrs(workouts, [{ exerciseId: b.exerciseId, name: b.name, sets: doneSets(b) }].filter((x) => x.sets.length > 0)) : [];
  const last = b ? lastOf(b) : null;
  const eachHand = b?.exerciseId ? getExercise(b.exerciseId)?.equipment === "dumbbell" : false;
  const oneLine = b?.suggestion ? [b.suggestion.last ? `Last ${b.suggestion.last}` : null, b.suggestion.short].filter(Boolean).join(" · ") : "";

  return (
    <form onSubmit={finish} className="space-y-4">
      <MusicBar variant="inline" />
      {routine ? (
        <label className="flex items-center gap-3">
          <span className="font-mono text-[13px] uppercase tracking-widest text-foreground">Session</span>
          <select
            className="h-11 min-w-0 flex-1 border border-line bg-background px-3 font-mono text-sm text-foreground outline-none focus:border-glow"
            value={sessionId}
            onChange={(e) => changeSession(e.target.value)}
            aria-label="Session"
          >
            {routine.sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.id === todays?.id ? " (today)" : ""}
              </option>
            ))}
            <option value={FREE}>Free workout</option>
          </select>
        </label>
      ) : (
        <p className="text-sm text-muted">No routine yet. Free workout. Set one up in Tracker, Gym.</p>
      )}
      {routine && !todays ? <p className="text-sm text-muted">Rest day in your routine. Training is optional.</p> : null}

      <div data-testid="progress-strip" className="space-y-1.5">
        <p className="font-mono text-[13px] uppercase tracking-widest text-foreground" data-testid="set-count">
          Exercise {blocks.length ? at + 1 : 0}/{blocks.length} · {doneCount}/{planned} sets
        </p>
        <div className="flex gap-1" aria-hidden>
          {blocks.map((x, i) => (
            <span key={x.key} className={`h-1 flex-1 ${blockDone(x) ? "bg-glow" : i === at ? "bg-glow/50" : "bg-line"}`} />
          ))}
        </div>
      </div>

      {b ? (
        <section aria-label={b.name} className="space-y-3">
          <div>
            <h3 className="font-display text-[22px] font-bold uppercase leading-tight tracking-wide">{b.name}</h3>
            <p className="font-mono text-[13px] text-foreground" data-testid="target-line">
              {targetLine(b)}
            </p>
            {oneLine ? (
              <p className="truncate font-mono text-[13px] text-muted" title={b.suggestion?.reason} data-testid="one-line-note">
                {oneLine}
              </p>
            ) : null}
            {prs.length > 0 ? (
              <p role="status" data-testid="pr-badge" className="mt-1 inline-block border border-gold px-2 py-0.5 font-mono text-xs uppercase tracking-wider text-gold">
                New personal record
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <div className={`grid ${COLS} gap-1.5 px-2 font-mono text-[13px] uppercase tracking-widest text-foreground`} aria-hidden>
              <span>Set</span>
              <span className="text-center">{eachHand ? "Kg each" : "Kg"}</span>
              <span className="text-center">Reps</span>
              <span />
            </div>
            {b.sets.map((s, i) => {
              const isCurrent = i === currentSet;
              return (
                <div
                  key={i}
                  role="group"
                  aria-label={`${b.name} set ${i + 1}`}
                  data-current={isCurrent}
                  data-done={s.done}
                  className={`grid h-16 ${COLS} items-center gap-1.5 border px-2 transition-opacity ${
                    s.done ? "border-line opacity-50" : isCurrent ? "border-glow shadow-[0_0_12px_var(--glow-soft)]" : "border-line"
                  }`}
                >
                  <span className="font-mono text-[13px] text-foreground">{i + 1}</span>
                  <Stepper name={`${b.name} set ${i + 1} weight`} value={s.weight} step={b.stepKg} onChange={(v) => patchSet(b.key, i, { weight: v })} />
                  <Stepper name={`${b.name} set ${i + 1} reps`} value={s.reps} step={1} onChange={(v) => patchSet(b.key, i, { reps: v })} />
                  <button
                    type="button"
                    aria-pressed={s.done}
                    aria-label={`${b.name} set ${i + 1} done`}
                    onClick={() => toggleDone(b, i)}
                    className={`flex h-12 w-12 items-center justify-center border text-2xl ${
                      s.done ? "border-glow bg-glow/20 text-glow" : "border-line text-muted hover:border-glow hover:text-glow"
                    }`}
                  >
                    ✓
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={smallButton}
              onClick={() => patchBlock(b.key, (x) => ({ ...x, sets: [...x.sets, { ...(x.sets.at(-1) ?? { reps: "", weight: "" }), done: false }] }))}
            >
              Add set
            </button>
            <button
              type="button"
              className={smallButton}
              disabled={last === null}
              onClick={() =>
                last && patchBlock(b.key, (x) => ({ ...x, sets: last.sets.map((s) => ({ reps: String(s.reps), weight: fmt(s.weightKg), done: false })) }))
              }
            >
              Same as last time
            </button>
            <button type="button" className={smallButton} onClick={() => setSwapOpen((o) => !o)}>
              Swap
            </button>
            <button type="button" className={smallButton} onClick={removeCurrent}>
              Remove
            </button>
          </div>

          {swapOpen ? (
            <div className="space-y-2 border border-dashed border-line p-3">
              <p className="font-mono text-[13px] uppercase tracking-widest text-foreground">Rack busy? Do this instead</p>
              {swapsFor(b.exerciseId).length > 0 ? (
                <ul className="space-y-2">
                  {swapsFor(b.exerciseId).map((a) => (
                    <li key={a.id}>
                      <button type="button" className={`${smallButton} w-full text-left`} onClick={() => swap(b, a)}>
                        Swap to {a.name}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">No ready-made swap for this one.</p>
              )}
              {searching === "swap" ? (
                <ExercisePicker pickLabel="Swap to" onPick={(e) => swap(b, e)} />
              ) : (
                <button type="button" className={smallButton} onClick={() => setSearching("swap")}>
                  Search another exercise
                </button>
              )}
            </div>
          ) : null}

          {b.exerciseId ? <Instructions exerciseId={b.exerciseId} /> : null}
        </section>
      ) : (
        <p className="text-sm text-muted">No exercises yet. Add one below.</p>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={`${smallButton} h-12`} disabled={at === 0 || blocks.length === 0} onClick={() => { setCurrent(at - 1); setSwapOpen(false); }}>
          ← Previous
        </button>
        <button
          type="button"
          className={`${smallButton} h-12 ${b && blockDone(b) && at < blocks.length - 1 ? "border-glow text-glow" : ""}`}
          disabled={at >= blocks.length - 1}
          onClick={() => { setCurrent(at + 1); setSwapOpen(false); }}
        >
          Next →
        </button>
      </div>

      {searching === "add" ? (
        <div className="space-y-2 border border-line p-3">
          <ExercisePicker onPick={addExercise} />
          <button type="button" className={smallButton} onClick={() => setSearching(null)}>
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" className={smallButton} onClick={() => setSearching("add")}>
          Add exercise
        </button>
      )}

      <details className="text-sm">
        <summary className="cursor-pointer font-mono text-[13px] uppercase tracking-widest text-muted hover:text-glow">Tips</summary>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-muted">
          <li data-testid="warmup-note">Warm up: do 2 lighter sets before your first heavy lift. Do not tick them here, only your working sets count.</li>
          <li>This workout is saved on this device as you go. It is only logged when you press Finish.</li>
          {b?.suggestion ? <li data-testid="why-note">{b.suggestion.reason}</li> : null}
          <li data-testid="wake-state">
            {wake === "on" ? "Screen stays on" : wake === "unsupported" ? "Screen may sleep: this browser cannot keep it on" : ""}
          </li>
        </ul>
      </details>

      <WorkoutBar rest={rest} onRest={setRest} done={doneCount} minSets={minSets} busy={busy} disabled={doneCount === 0} error={error} />
    </form>
  );
}
