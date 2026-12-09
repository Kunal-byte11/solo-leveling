import type { Exercise } from "./catalogue";

/**
 * A conservative first weight when you have never logged an exercise. It is a starting point to adjust, not a
 * prescription: nothing here knows your size or strength. The idea is "light enough to learn the movement".
 * - Barbell lifts: the empty bar (20 kg, a standard Olympic bar). An EZ bar is lighter.
 * - Dumbbells, in kg per hand: 8 for big muscles, 4 for small ones, 8 for calves.
 * - Machines and cables: 10 kg, a light stack.
 * - Bodyweight: 0, since the body is the load.
 * Anything else (bands, rollers, cardio machines) has no sensible number, so it returns null.
 */
export function startingWeightKg(e: Pick<Exercise, "equipment" | "target"> | undefined): number | null {
  if (!e) return null;
  switch (e.equipment) {
    case "body weight":
      return 0;
    case "barbell":
    case "olympic barbell":
    case "trap bar":
      return 20;
    case "ez barbell":
      return 10;
    case "dumbbell":
      return BIG_MUSCLES.has(e.target) || e.target === "calves" ? 8 : 4;
    case "kettlebell":
      return 8;
    case "cable":
    case "leverage machine":
    case "sled machine":
    case "smith machine":
      return 10;
    default:
      return null;
  }
}

const BIG_MUSCLES = new Set(["pectorals", "quads", "glutes", "hamstrings", "lats", "upper back", "spine", "traps"]);

/** A short phrase for where the number came from, used in the one-line note. */
export function startingWeightNote(e: Pick<Exercise, "equipment"> | undefined): string {
  switch (e?.equipment) {
    case "barbell":
    case "olympic barbell":
    case "trap bar":
      return "the empty bar";
    case "ez barbell":
      return "a light EZ bar";
    case "dumbbell":
    case "kettlebell":
      return "light dumbbells, per hand";
    case "body weight":
      return "your bodyweight";
    default:
      return "a light weight";
  }
}
