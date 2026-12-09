import type { Routine, RoutineExercise } from "./routine";

type Spec = [
  id: string, sets: number, repMin: number, repMax: number, restSec: number,
  incrementKg: number, stepKg: number, progression: "linear" | "double",
];
const ex = ([exerciseId, sets, repMin, repMax, restSec, incrementKg, stepKg, progression]: Spec): RoutineExercise => ({
  exerciseId, sets, repMin, repMax, restSec, incrementKg, stepKg, progression,
});

// Barbell, dumbbell and bodyweight only. No machines, no cables.
// Written for this app from generic, long-established training ideas, not copied from any other app.
// Exercise ids are from src/data/gym/exercises.json (a test checks every id exists and the equipment).
// Dumbbells go up 2 kg at a time (a typical rack), barbells 2.5 kg (a pair of 1.25 kg plates).

const PUSH: Spec[] = [
  ["0025", 3, 6, 10, 150, 2.5, 2.5, "double"], // barbell bench press
  ["0314", 3, 8, 12, 120, 2, 2, "double"], // dumbbell incline bench press
  ["0091", 3, 6, 10, 120, 2.5, 2.5, "double"], // barbell seated overhead press
  ["0334", 3, 12, 15, 60, 2, 2, "double"], // dumbbell lateral raise
  ["0430", 3, 10, 15, 60, 2, 2, "double"], // dumbbell overhead triceps extension
];
const PULL: Spec[] = [
  ["0027", 3, 6, 10, 150, 2.5, 2.5, "double"], // barbell bent over row
  ["0652", 3, 6, 10, 120, 0, 2.5, "double"], // pull-up (swap to the band-assisted one if needed)
  ["0292", 3, 8, 12, 90, 2, 2, "double"], // dumbbell one-arm row
  ["0378", 3, 12, 15, 60, 2, 2, "double"], // dumbbell rear delt fly
  ["0294", 3, 8, 12, 60, 2, 2, "double"], // dumbbell biceps curl
  ["0313", 2, 10, 12, 60, 2, 2, "double"], // dumbbell hammer curl
];
const LEGS: Spec[] = [
  ["0043", 3, 5, 8, 180, 2.5, 2.5, "double"], // barbell full squat
  ["0085", 3, 8, 10, 120, 2.5, 2.5, "double"], // barbell romanian deadlift
  ["0410", 3, 8, 12, 120, 2, 2, "double"], // dumbbell bulgarian split squat (per leg)
  ["3562", 3, 8, 12, 90, 2.5, 2.5, "double"], // barbell hip thrust
  ["0417", 4, 10, 15, 60, 2, 2, "double"], // dumbbell standing calf raise
];
const FIVE_A: Spec[] = [
  ["0043", 5, 5, 5, 180, 5, 2.5, "linear"], // squat
  ["0025", 5, 5, 5, 180, 2.5, 2.5, "linear"], // bench press
  ["0027", 5, 5, 5, 180, 2.5, 2.5, "linear"], // bent over row
];
const FIVE_B: Spec[] = [
  ["0043", 5, 5, 5, 180, 5, 2.5, "linear"], // squat
  ["0091", 5, 5, 5, 180, 2.5, 2.5, "linear"], // overhead press
  ["0032", 1, 5, 5, 180, 5, 2.5, "linear"], // deadlift, one heavy set
];

export type StarterKind = "ppl" | "5x5";

export const STARTERS: Record<StarterKind, { label: string; blurb: string }> = {
  ppl: {
    label: "Push / Pull / Legs",
    blurb: "Six sessions a week, Monday to Saturday, Sunday off. Barbell, dumbbell and bodyweight only. Hit the top of the rep range on every set, then add weight.",
  },
  "5x5": {
    label: "5×5 strength",
    blurb: "Three lifting days: Monday A, Wednesday B, Friday A. Five sets of five with a barbell, add weight whenever you complete them all.",
  },
};

export function starterRoutine(kind: StarterKind, id: string): Routine {
  if (kind === "ppl") {
    return {
      id,
      name: "Push / Pull / Legs",
      kind,
      sessions: [
        { id: "push", name: "Push", exercises: PUSH.map(ex) },
        { id: "pull", name: "Pull", exercises: PULL.map(ex) },
        { id: "legs", name: "Legs", exercises: LEGS.map(ex) },
      ],
      schedule: ["push", "pull", "legs", "push", "pull", "legs", null],
    };
  }
  return {
    id,
    name: "5×5 strength",
    kind,
    sessions: [
      { id: "a", name: "Workout A", exercises: FIVE_A.map(ex) },
      { id: "b", name: "Workout B", exercises: FIVE_B.map(ex) },
    ],
    schedule: ["a", null, "b", null, "a", null, null],
  };
}

export const blankRoutine = (id: string): Routine => ({
  id,
  name: "My routine",
  kind: "custom",
  sessions: [
    {
      id: "day-1",
      name: "Day 1",
      exercises: [{ exerciseId: "0025", sets: 3, repMin: 8, repMax: 12, restSec: 90, incrementKg: 2.5, stepKg: 2.5, progression: "double" }],
    },
  ],
  schedule: ["day-1", null, "day-1", null, "day-1", null, null],
});
