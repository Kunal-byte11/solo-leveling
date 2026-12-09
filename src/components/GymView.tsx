"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { addDays, weekStart } from "@/lib/engine";
import { PER_SIDE, getExercise, type Exercise } from "@/lib/gym/catalogue";
import { personalBests, weeklyMuscles, workoutHistory } from "@/lib/gym/progress";
import { WEEKDAYS, newRoutineExercise, routineSchema, type Routine, type RoutineExercise, type Session } from "@/lib/gym/routine";
import { STARTERS, blankRoutine, starterRoutine, type StarterKind } from "@/lib/gym/starters";
import { ExercisePicker } from "./ExercisePicker";
import { PageTitle } from "./PageTitle";
import { usePlayer } from "./PlayerProvider";
import { SystemPanel } from "./SystemPanel";
import { inputClass, smallButton } from "./proof/ui";

const newId = () => crypto.randomUUID();
const numVal = (n: number) => (Number.isFinite(n) ? n : "");
const toNum = (v: string) => (v.trim() === "" ? NaN : Number(v));

/** `label` is "accessible name · visible text". */
function NumberField({ label, value, step, onChange }: { label: string; value: number; step?: number; onChange: (n: number) => void }) {
  const [name, visible] = label.split(" · ");
  return (
    <label className="block">
      <span className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-muted">{visible}</span>
      <input
        type="number"
        aria-label={name}
        className={inputClass}
        value={numVal(value)}
        step={step ?? 1}
        onChange={(e) => onChange(toNum(e.target.value))}
      />
    </label>
  );
}

function ExerciseEditor({
  rx, index, count, onChange, onMove, onRemove,
}: {
  rx: RoutineExercise; index: number; count: number;
  onChange: (rx: RoutineExercise) => void; onMove: (d: -1 | 1) => void; onRemove: () => void;
}) {
  const info = getExercise(rx.exerciseId);
  const n = info?.name ?? rx.exerciseId;
  return (
    <li className="space-y-3 border border-line p-3" data-testid="routine-exercise">
      <div className="flex items-start justify-between gap-3">
        <p>
          <span className="capitalize">{n}</span>
          {PER_SIDE[rx.exerciseId] ? <span className="ml-2 font-mono text-xs text-gold">{PER_SIDE[rx.exerciseId]}</span> : null}
        </p>
        <div className="flex shrink-0 gap-1">
          <button type="button" className={smallButton} disabled={index === 0} onClick={() => onMove(-1)} aria-label={`Move ${n} up`}>↑</button>
          <button type="button" className={smallButton} disabled={index === count - 1} onClick={() => onMove(1)} aria-label={`Move ${n} down`}>↓</button>
          <button type="button" className={smallButton} disabled={count === 1} onClick={onRemove} aria-label={`Remove ${n}`}>×</button>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        <NumberField label={`${n} sets · Sets`} value={rx.sets} onChange={(v) => onChange({ ...rx, sets: v })} />
        <NumberField label={`${n} min reps · Min reps`} value={rx.repMin} onChange={(v) => onChange({ ...rx, repMin: v })} />
        <NumberField label={`${n} max reps · Max reps`} value={rx.repMax} onChange={(v) => onChange({ ...rx, repMax: v })} />
        <NumberField label={`${n} rest seconds · Rest (s)`} value={rx.restSec} step={15} onChange={(v) => onChange({ ...rx, restSec: v })} />
        <NumberField label={`${n} add weight kg · Add (kg)`} value={rx.incrementKg} step={0.5} onChange={(v) => onChange({ ...rx, incrementKg: v })} />
        <NumberField label={`${n} smallest step kg · Step (kg)`} value={rx.stepKg} step={0.25} onChange={(v) => onChange({ ...rx, stepKg: v })} />
        <label className="col-span-3 block sm:col-span-2">
          <span className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-muted">Progression</span>
          <select
            aria-label={`${n} progression`}
            className={inputClass}
            value={rx.progression}
            onChange={(e) => onChange({ ...rx, progression: e.target.value as RoutineExercise["progression"] })}
          >
            <option value="double">Rep range, then add weight</option>
            <option value="linear">Hit every set, then add weight</option>
          </select>
        </label>
      </div>
      <p className="text-xs text-muted">
        Add = what to add when you earn it (0 = reps only). Step = the smallest change you can load. Suggestions are rounded to it.
      </p>
    </li>
  );
}

export function GymView() {
  const { routine, saveRoutine, history, day, loading, error } = usePlayer();
  const [edited, setEdited] = useState<Routine | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [note, setNote] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const view = edited ?? routine;
  const dirty = edited !== null && JSON.stringify(edited) !== JSON.stringify(routine);

  const workouts = useMemo(() => workoutHistory(history), [history]);
  const start = day ? weekStart(day) : null;
  const week = useMemo(() => (start && day ? weeklyMuscles(workouts, start, addDays(start, 6)) : []), [workouts, start, day]);
  const bests = useMemo(() => personalBests(workouts, 8), [workouts]);

  const edit = (fn: (r: Routine) => Routine) => {
    if (view) setEdited(fn(view));
    setNote(null);
  };
  const editSession = (id: string, fn: (s: Session) => Session) =>
    edit((r) => ({ ...r, sessions: r.sessions.map((s) => (s.id === id ? fn(s) : s)) }));

  async function persist(r: Routine) {
    const ok = routineSchema.safeParse(r);
    if (!ok.success) {
      const i = ok.error.issues[0];
      setNote({ kind: "error", text: `${i.path.join(" ")}: ${i.message}` });
      return;
    }
    const err = await saveRoutine(ok.data);
    if (err) setNote({ kind: "error", text: err });
    else {
      setEdited(null);
      setNote({ kind: "ok", text: "Routine saved." });
    }
  }

  function chooseStarter(kind: StarterKind | "blank") {
    if (routine && !window.confirm("Replace your current routine?")) return;
    const id = newId();
    void persist(kind === "blank" ? blankRoutine(id) : starterRoutine(kind, id));
  }

  function addExercise(sessionId: string, e: Exercise) {
    editSession(sessionId, (s) => ({ ...s, exercises: [...s.exercises, newRoutineExercise(e)] }));
    setAdding(null);
  }

  function addSession() {
    edit((r) => {
      if (r.sessions.length >= 7) return r;
      let n = r.sessions.length + 1;
      while (r.sessions.some((s) => s.id === `day-${n}`)) n++;
      return { ...r, sessions: [...r.sessions, { id: `day-${n}`, name: `Day ${n}`, exercises: [newRoutineExercise({ id: "0025", equipment: "barbell" })] }] };
    });
  }

  return (
    <div className="space-y-5">
      <Link href="/tracker" className="font-mono text-xs uppercase tracking-widest text-muted hover:text-glow">
        ← Tracker
      </Link>
      <PageTitle kicker="[ Tracker ]">Gym</PageTitle>
      {error ? (
        <p role="alert" className="border border-danger p-3 text-sm text-danger">Could not load your data: {error}</p>
      ) : null}
      {loading ? <p className="notice-panel p-3 text-xs">Loading...</p> : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <SystemPanel title="Routine" accent>
            {!view ? (
              <div className="space-y-3">
                <p className="text-sm text-muted">Pick a starting plan. You can change every number afterwards.</p>
                {(Object.keys(STARTERS) as StarterKind[]).map((k) => (
                  <div key={k} className="space-y-2 border border-line p-3">
                    <p className="font-medium">{STARTERS[k].label}</p>
                    <p className="text-sm text-muted">{STARTERS[k].blurb}</p>
                    <button type="button" className={smallButton} onClick={() => chooseStarter(k)}>
                      Use {STARTERS[k].label}
                    </button>
                  </div>
                ))}
                <button type="button" className={smallButton} onClick={() => chooseStarter("blank")}>
                  Start from a blank routine
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                <label className="block">
                  <span className="mb-1 block font-mono text-xs uppercase tracking-widest text-muted">Name</span>
                  <input className={inputClass} aria-label="Routine name" value={view.name} onChange={(e) => edit((r) => ({ ...r, name: e.target.value }))} />
                </label>

                <fieldset className="space-y-2">
                  <legend className="mb-1 font-mono text-xs uppercase tracking-widest text-muted">Week</legend>
                  <div className="grid grid-cols-7 gap-1">
                    {WEEKDAYS.map((d, i) => (
                      <label key={d} className="block">
                        <span className="mb-1 block text-center font-mono text-[11px] uppercase text-muted">{d}</span>
                        <select
                          aria-label={`${d} session`}
                          className="h-10 w-full border border-line bg-background px-1 font-mono text-xs text-foreground outline-none focus:border-glow"
                          value={view.schedule[i] ?? ""}
                          onChange={(e) => edit((r) => ({ ...r, schedule: r.schedule.map((x, j) => (j === i ? e.target.value || null : x)) }))}
                        >
                          <option value="">Rest</option>
                          {view.sessions.map((s) => (
                            <option key={s.id} value={s.id}>{s.name}</option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                  <p className="text-xs text-muted">A rest day makes the gym quest optional. It never blocks the Gate or costs a penalty.</p>
                </fieldset>

                {view.sessions.map((s) => (
                  <section key={s.id} className="space-y-3 border border-line p-3" aria-label={s.name}>
                    <div className="flex items-end gap-2">
                      <label className="block flex-1">
                        <span className="mb-1 block font-mono text-xs uppercase tracking-widest text-muted">Session name</span>
                        <input className={inputClass} aria-label={`${s.name} name`} value={s.name} onChange={(e) => editSession(s.id, (x) => ({ ...x, name: e.target.value }))} />
                      </label>
                      <button
                        type="button"
                        className={smallButton}
                        disabled={view.sessions.length === 1}
                        onClick={() => edit((r) => ({ ...r, sessions: r.sessions.filter((x) => x.id !== s.id), schedule: r.schedule.map((x) => (x === s.id ? null : x)) }))}
                      >
                        Delete session
                      </button>
                    </div>
                    <ul className="space-y-3">
                      {s.exercises.map((rx, i) => (
                        <ExerciseEditor
                          key={`${rx.exerciseId}-${i}`}
                          rx={rx}
                          index={i}
                          count={s.exercises.length}
                          onChange={(n) => editSession(s.id, (x) => ({ ...x, exercises: x.exercises.map((y, j) => (j === i ? n : y)) }))}
                          onMove={(d) =>
                            editSession(s.id, (x) => {
                              const ex = [...x.exercises];
                              [ex[i], ex[i + d]] = [ex[i + d], ex[i]];
                              return { ...x, exercises: ex };
                            })
                          }
                          onRemove={() => editSession(s.id, (x) => ({ ...x, exercises: x.exercises.filter((_, j) => j !== i) }))}
                        />
                      ))}
                    </ul>
                    {adding === s.id ? (
                      <div className="space-y-2 border border-dashed border-line p-3">
                        <ExercisePicker onPick={(e) => addExercise(s.id, e)} />
                        <button type="button" className={smallButton} onClick={() => setAdding(null)}>Cancel</button>
                      </div>
                    ) : (
                      <button type="button" className={smallButton} disabled={s.exercises.length >= 20} onClick={() => setAdding(s.id)}>
                        Add exercise to {s.name}
                      </button>
                    )}
                  </section>
                ))}

                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className={smallButton} disabled={view.sessions.length >= 7} onClick={addSession}>Add session</button>
                  <button
                    type="button"
                    className="border border-glow px-3 py-2 font-mono text-[13px] uppercase tracking-widest text-glow hover:bg-glow/10 disabled:opacity-40"
                    disabled={!dirty}
                    onClick={() => view && persist(view)}
                  >
                    Save changes
                  </button>
                  {dirty ? <button type="button" className={smallButton} onClick={() => setEdited(null)}>Discard</button> : null}
                </div>
                <div className="space-y-2 border-t border-line pt-4">
                  <p className="font-mono text-xs uppercase tracking-widest text-muted">Replace with</p>
                  <div className="flex flex-wrap gap-2">
                    {(Object.keys(STARTERS) as StarterKind[]).map((k) => (
                      <button key={k} type="button" className={smallButton} onClick={() => chooseStarter(k)}>{STARTERS[k].label}</button>
                    ))}
                  </div>
                </div>
              </div>
            )}
            {note ? (
              <p role={note.kind === "error" ? "alert" : "status"} className={`mt-3 text-sm ${note.kind === "error" ? "text-danger" : "text-glow"}`}>
                {note.text}
              </p>
            ) : null}
          </SystemPanel>
        </div>

        <div className="space-y-5">
          <SystemPanel title="This week">
            {week.length === 0 ? (
              <p className="text-sm text-muted">No workouts logged this week yet.</p>
            ) : (
              <ul className="space-y-2" data-testid="muscle-week">
                {week.slice(0, 10).map((m) => (
                  <li key={m.muscle} className="flex items-baseline justify-between font-mono text-sm">
                    <span className="capitalize">{m.muscle}</span>
                    <span>
                      {m.direct} <span className="text-xs text-muted">sets{m.indirect > 0 ? ` +${m.indirect} indirect` : ""}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-muted">Sets for a muscle count in full. Secondary muscles count at half.</p>
          </SystemPanel>

          <SystemPanel title="Personal bests">
            {bests.length === 0 ? (
              <p className="text-sm text-muted">Log a workout and your best sets appear here.</p>
            ) : (
              <ul className="space-y-2" data-testid="bests">
                {bests.map((b) => (
                  <li key={b.key} className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 capitalize">{b.name}</span>
                    <span className="shrink-0 font-mono">{b.label}</span>
                  </li>
                ))}
              </ul>
            )}
          </SystemPanel>

          <SystemPanel title="Exercises">
            <ExercisePicker showSteps limit={30} />
            <p className="mt-3 text-xs text-muted">
              Exercise names, muscles and steps: see Credits in Settings. No images are used.
            </p>
          </SystemPanel>
        </div>
      </div>
    </div>
  );
}
