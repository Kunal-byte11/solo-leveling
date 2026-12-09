import { z } from "zod";
import { weekdayIndex } from "@/lib/engine/week";
import type { Day } from "@/lib/engine/dates";
import type { Exercise } from "./catalogue";

export const routineExerciseSchema = z
  .object({
    exerciseId: z.string().regex(/^\d{4}$/, "Not an exercise id"),
    sets: z.number().int().min(1).max(10),
    repMin: z.number().int().min(1).max(50),
    repMax: z.number().int().min(1).max(50),
    restSec: z.number().int().min(15).max(900),
    /** How much weight to add when you earn it. 0 means this exercise progresses by reps only. */
    incrementKg: z.number().min(0).max(20),
    /** The smallest change you can actually load (plate pair, dumbbell rack step). Suggestions are rounded to it. */
    stepKg: z.number().min(0.25).max(20).default(2.5),
    /** linear: add weight once every set hits the target reps. double: climb a rep range, then add weight. */
    progression: z.enum(["linear", "double"]),
  })
  .refine((e) => e.repMax >= e.repMin, { message: "Max reps cannot be below min reps", path: ["repMax"] });

export const sessionSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,30}$/, "Session id must be lowercase letters, numbers or dashes"),
  name: z.string().trim().min(1).max(40),
  exercises: z.array(routineExerciseSchema).min(1).max(20),
});

export const routineSchema = z
  .object({
    id: z.string().min(1).max(60),
    name: z.string().trim().min(1).max(60),
    kind: z.enum(["ppl", "5x5", "custom"]),
    sessions: z.array(sessionSchema).min(1).max(7),
    /** Monday first. A session id, or null for a rest day. */
    schedule: z.array(z.string().nullable()).length(7),
  })
  .superRefine((r, ctx) => {
    const ids = r.sessions.map((s) => s.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "Duplicate session id" });
    r.schedule.forEach((s, i) => {
      if (s !== null && !ids.includes(s)) ctx.addIssue({ code: "custom", message: `Day ${i + 1} uses an unknown session`, path: ["schedule", i] });
    });
  });

export type RoutineExercise = z.infer<typeof routineExerciseSchema>;
export type Session = z.infer<typeof sessionSchema>;
export type Routine = z.infer<typeof routineSchema>;

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** Today's planned session, or null on a rest day. */
export function sessionForDay(routine: Routine, day: Day): Session | null {
  const id = routine.schedule[weekdayIndex(day)];
  return routine.sessions.find((s) => s.id === id) ?? null;
}

/** True when the routine plans a rest day for this date. No routine means no rest day is planned. */
export const isRestDay = (routine: Routine | null, day: Day): boolean =>
  routine !== null && routine.schedule[weekdayIndex(day)] === null;

/** Default weight to add by equipment, in kg. Bodyweight moves by reps, not load. */
export function defaultIncrement(equipment: Exercise["equipment"]): number {
  if (equipment === "body weight") return 0;
  if (equipment === "dumbbell" || equipment === "kettlebell") return 2;
  return 2.5;
}

/** Default smallest loadable change by equipment: a pair of 1.25 kg plates, or one step on a dumbbell rack. */
export function defaultStep(equipment: Exercise["equipment"]): number {
  if (equipment === "dumbbell") return 2;
  if (equipment === "kettlebell") return 4;
  return 2.5;
}

export function newRoutineExercise(e: Pick<Exercise, "id" | "equipment">): RoutineExercise {
  return {
    exerciseId: e.id,
    sets: 3,
    repMin: 8,
    repMax: 12,
    restSec: 90,
    incrementKg: defaultIncrement(e.equipment),
    stepKg: defaultStep(e.equipment),
    progression: "double",
  };
}
