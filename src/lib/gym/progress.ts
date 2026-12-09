import {
  GYM_PR_XP,
  GYM_PR_XP_CAP,
  GYM_VOLUME_XP_CAP,
  GYM_VOLUME_XP_PER_EXTRA_SET,
} from "@/lib/engine/config";
import { addDays, daysBetween, type Day } from "@/lib/engine/dates";
import type { Proof } from "@/lib/quests/proof";
import type { CompletionRecord } from "@/lib/roadmap/pick";
import { getExercise } from "./catalogue";
import { startingWeightKg, startingWeightNote } from "./start";
import type { RoutineExercise } from "./routine";

export type SetLog = { reps: number; weightKg: number };
export type LoggedExercise = { exerciseId?: string; name: string; sets: SetLog[] };
export type WorkoutRecord = { day: Day; sessionId?: string; exercises: LoggedExercise[] };
type WorkoutProof = Extract<Proof, { type: "workout_log" }>;

/** Gym workouts out of the finished-quest history, oldest first. */
export function workoutHistory(records: readonly CompletionRecord[]): WorkoutRecord[] {
  return records
    .filter((r): r is CompletionRecord & { proof: WorkoutProof } => r.slug === "gym" && r.proof.type === "workout_log")
    .map((r) => ({ day: r.day, sessionId: r.proof.sessionId, exercises: r.proof.exercises }))
    .sort((a, b) => daysBetween(b.day, a.day));
}

const norm = (name: string) => name.trim().toLowerCase();
const same = (e: LoggedExercise, id: string | undefined, name?: string) =>
  id !== undefined ? e.exerciseId === id : name !== undefined && norm(e.name) === norm(name);

export type SessionResult = { day: Day; sets: SetLog[] };

/** Every past session of one exercise, oldest first. Matched by catalogue id, or by name for free text. */
export function resultsFor(history: readonly WorkoutRecord[], id: string | undefined, name?: string): SessionResult[] {
  const out: SessionResult[] = [];
  for (const w of history) {
    const sets = w.exercises.filter((e) => same(e, id, name)).flatMap((e) => e.sets);
    if (sets.length > 0) out.push({ day: w.day, sets });
  }
  return out;
}

/** Epley estimate of a one-rep max. Only trusted up to 12 reps, so higher reps are capped there. */
export function e1rm(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  const r = Math.min(reps, 12);
  return r === 1 ? weightKg : weightKg * (1 + r / 30);
}

const roundHalf = (n: number) => Math.round(n * 2) / 2;

/** The nearest weight you can actually load: a multiple of `step`, with float noise removed. */
export function roundToStep(weightKg: number, step: number): number {
  if (!(step > 0)) return roundHalf(weightKg);
  return Number((Math.round(weightKg / step) * step).toFixed(2));
}

/** Add weight: round to a loadable weight, and always move up by at least one step. */
const raise = (top: number, increment: number, step: number) => {
  const next = roundToStep(top + increment, step);
  return next > top ? next : Number((top + step).toFixed(2));
};

/** Deload by 10%: round to a loadable weight, and always end up lighter than before. */
const deload = (top: number, step: number) => {
  const next = roundToStep(top * 0.9, step);
  return next < top ? next : Math.max(0, Number((top - step).toFixed(2)));
};
const bestE1rm = (sets: readonly SetLog[]) => Math.max(0, ...sets.map((s) => e1rm(s.weightKg, s.reps)));
const bestReps = (sets: readonly SetLog[]) => Math.max(0, ...sets.filter((s) => s.weightKg === 0).map((s) => s.reps));

export type PersonalRecord = {
  exerciseId?: string;
  name: string;
  kind: "e1rm" | "reps";
  /** The new best, and the one it beat. */
  value: number;
  previous: number;
};

/**
 * Records set by one workout compared with everything before it. An exercise you have never
 * logged has nothing to beat, so its first log sets the baseline and is not a record.
 * At most one record per exercise per workout.
 */
export function detectPrs(prior: readonly WorkoutRecord[], current: readonly LoggedExercise[]): PersonalRecord[] {
  const prs: PersonalRecord[] = [];
  for (const e of current) {
    const before = resultsFor(prior, e.exerciseId, e.name).flatMap((r) => r.sets);
    if (before.length === 0) continue;
    const weighted = e.sets.some((s) => s.weightKg > 0);
    if (weighted) {
      const now = bestE1rm(e.sets);
      const was = bestE1rm(before);
      if (now > was + 1e-9) prs.push({ exerciseId: e.exerciseId, name: e.name, kind: "e1rm", value: roundHalf(now), previous: roundHalf(was) });
    } else {
      const now = bestReps(e.sets);
      const was = bestReps(before);
      if (now > was) prs.push({ exerciseId: e.exerciseId, name: e.name, kind: "reps", value: now, previous: was });
    }
  }
  return prs;
}

export type Suggestion = {
  /** Null only when nothing sensible can be suggested (for example a band exercise). */
  weightKg: number | null;
  reps: number;
  /** One plain sentence on why. */
  reason: string;
  /** The same in a few words, for a one-line note. */
  short: string;
  /** True when there is no history and the weight is a starting suggestion, not something earned. */
  starting?: boolean;
  /** What the last session looked like, for display. */
  last: string | null;
};

const fmtKg = (w: number) => (Number.isInteger(w) ? `${w}` : w.toFixed(1));
const describe = (sets: readonly SetLog[]) => {
  const top = Math.max(...sets.map((s) => s.weightKg));
  const at = sets.filter((s) => s.weightKg === top);
  return `${top === 0 ? "bodyweight" : `${fmtKg(top)} kg`} × ${at.map((s) => s.reps).join(", ")}`;
};

/** The sets done at the top weight of a session. Warm-ups and back-off sets at lighter weights are ignored. */
function working(sets: readonly SetLog[]) {
  const top = Math.max(...sets.map((s) => s.weightKg));
  return { top, sets: sets.filter((s) => s.weightKg === top) };
}

const metTarget = (ex: RoutineExercise, sets: readonly SetLog[], reps: number) =>
  sets.length >= ex.sets && sets.slice(0, ex.sets).every((s) => s.reps >= reps);

/**
 * What to do next time for one routine exercise, from its past sessions (oldest first).
 * - Missed reps never add weight.
 * - Hit the top of the range (double) or the target on every set (linear): add the increment.
 * - Missing the minimum at the same weight two sessions in a row: deload about 10%.
 * New weights are rounded to the exercise's loadable step (see roundToStep).
 */
export function suggestNext(ex: RoutineExercise, results: readonly SessionResult[]): Suggestion {
  const lastResult = results.at(-1);
  if (!lastResult) {
    const info = getExercise(ex.exerciseId);
    const start = startingWeightKg(info);
    if (start === null) {
      return { weightKg: null, reps: ex.repMin, reason: "First time. Start light and find a weight you can control.", short: "First time, start light", last: null, starting: true };
    }
    const weightKg = start === 0 ? 0 : roundToStep(start, ex.stepKg);
    return {
      weightKg,
      reps: ex.repMin,
      reason:
        start === 0
          ? "First time. Bodyweight to start. Add load later if the top of the range gets easy."
          : `First time. Starting with ${startingWeightNote(info)} (${fmtKg(weightKg)} kg). Change it to a weight you can control for the first set.`,
      short: start === 0 ? "First time, bodyweight" : `Start ${fmtKg(weightKg)} kg`,
      last: null,
      starting: true,
    };
  }

  const { top, sets } = working(lastResult.sets);
  const last = describe(lastResult.sets);
  const topHit = metTarget(ex, sets, ex.repMax);
  const minHit = metTarget(ex, sets, ex.repMin);

  if (topHit) {
    if (ex.incrementKg === 0) {
      return { weightKg: top, reps: ex.repMax, reason: "Top of the range. Add weight or a harder variation when you can.", short: "Add load or a harder move", last };
    }
    return {
      weightKg: raise(top, ex.incrementKg, ex.stepKg),
      reps: ex.repMin,
      reason: ex.progression === "linear" ? `All sets done. Add ${fmtKg(ex.incrementKg)} kg.` : `Top of the range on every set. Add ${fmtKg(ex.incrementKg)} kg and start the range again.`,
      short: `Add ${fmtKg(ex.incrementKg)} kg`,
      last,
    };
  }

  const before = results.at(-2);
  if (before) {
    const prev = working(before.sets);
    const stalled = prev.top === top && !metTarget(ex, prev.sets, ex.repMin) && !minHit;
    if (stalled && top > 0) {
      return { weightKg: deload(top, ex.stepKg), reps: ex.repMin, reason: "Missed the minimum reps twice at this weight. Deload about 10% and build back up.", short: "Deload 10%", last };
    }
  }

  if (ex.progression === "linear") {
    return { weightKg: top, reps: ex.repMax, reason: "Missed reps. Same weight again. Weight only goes up once every set is done.", short: "Same weight again", last };
  }
  const lowest = Math.min(...sets.map((s) => s.reps));
  return {
    weightKg: top,
    reps: Math.min(ex.repMax, Math.max(ex.repMin, lowest + 1)),
    reason: minHit ? "Same weight, add a rep." : "Below the minimum reps. Same weight, aim for the bottom of the range.",
    short: minHit ? "Add a rep" : "Same weight, aim for the minimum",
    last,
  };
}

// ---- Weekly muscle summary ----

export type MuscleWeek = { muscle: string; direct: number; indirect: number };

/**
 * Sets per muscle for the days from `start` to `end`. A set counts fully for the exercise's target
 * muscle and half for each secondary muscle. Muscles with no sets are not listed.
 */
export function weeklyMuscles(history: readonly WorkoutRecord[], start: Day, end: Day): MuscleWeek[] {
  const map = new Map<string, MuscleWeek>();
  const row = (m: string) => map.get(m) ?? map.set(m, { muscle: m, direct: 0, indirect: 0 }).get(m)!;
  for (const w of history) {
    if (daysBetween(start, w.day) < 0 || daysBetween(w.day, end) < 0) continue;
    for (const e of w.exercises) {
      const info = e.exerciseId ? getExercise(e.exerciseId) : undefined;
      if (!info) continue;
      row(info.target).direct += e.sets.length;
      for (const m of info.secondary) row(m).indirect += e.sets.length * 0.5;
    }
  }
  return [...map.values()].sort((a, b) => b.direct + b.indirect - (a.direct + a.indirect) || a.muscle.localeCompare(b.muscle));
}

// ---- XP ----

export const totalSets = (exercises: readonly { sets: readonly unknown[] }[]) => exercises.reduce((n, e) => n + e.sets.length, 0);

/**
 * XP for a workout: the quest's base XP, +1 per set beyond the minimum (up to +10),
 * and +5 per record (up to +15). So a workout is worth at most base + 25.
 */
export function workoutXp(baseXp: number, minSets: number, proof: WorkoutProof, prior: readonly WorkoutRecord[]) {
  const extraSets = Math.max(0, totalSets(proof.exercises) - Math.max(0, minSets));
  const volume = Math.min(GYM_VOLUME_XP_CAP, extraSets * GYM_VOLUME_XP_PER_EXTRA_SET);
  const prs = detectPrs(prior, proof.exercises);
  const prBonus = Math.min(GYM_PR_XP_CAP, prs.length * GYM_PR_XP);
  return { xp: baseXp + volume + prBonus, volume, prBonus, prs };
}

export { addDays };


// ---- Personal bests ----

export type PersonalBest = { key: string; exerciseId?: string; name: string; day: Day; label: string; score: number };

/** Each exercise's best set so far: highest estimated 1RM, or most reps for bodyweight. Newest first. */
export function personalBests(history: readonly WorkoutRecord[], limit = 10): PersonalBest[] {
  const best = new Map<string, PersonalBest>();
  for (const w of history) {
    for (const e of w.exercises) {
      const key = e.exerciseId ?? `name:${norm(e.name)}`;
      for (const s of e.sets) {
        const weighted = s.weightKg > 0;
        const score = weighted ? e1rm(s.weightKg, s.reps) : s.reps;
        const cur = best.get(key);
        if (cur && cur.score >= score) continue;
        best.set(key, {
          key,
          exerciseId: e.exerciseId,
          name: e.name,
          day: w.day,
          score,
          label: weighted ? `${fmtKg(s.weightKg)} kg × ${s.reps}` : `${s.reps} reps`,
        });
      }
    }
  }
  return [...best.values()].sort((a, b) => daysBetween(a.day, b.day) || a.name.localeCompare(b.name)).slice(0, limit);
}
