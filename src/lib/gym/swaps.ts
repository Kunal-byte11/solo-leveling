import { getExercise, type Exercise } from "./catalogue";

/**
 * Swap list: what to do instead when the equipment is taken. Maps an exercise id to its fallbacks.
 * - Barbell squat and bench press fall back to dumbbells for when the rack or bench is busy.
 * - The pull-up falls back to the band-assisted pull-up for when bodyweight reps are not there yet.
 */
export const SWAPS: Readonly<Record<string, readonly string[]>> = {
  "0043": ["1760"], // barbell full squat -> dumbbell goblet squat
  "0025": ["0289"], // barbell bench press -> dumbbell bench press
  "0652": ["0970"], // pull-up -> band assisted pull-up
};

export function swapsFor(exerciseId: string | undefined): Exercise[] {
  if (!exerciseId) return [];
  return (SWAPS[exerciseId] ?? []).map(getExercise).filter((e): e is Exercise => e !== undefined);
}
