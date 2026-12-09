import {
  DIFFICULTY_LEVELS_PER_STEP,
  DIFFICULTY_MAX,
  DIFFICULTY_STEP,
} from "./config";

/** Multiplier applied to quest targets (reps, minutes, km). */
export function difficultyMultiplier(level: number): number {
  const steps = Math.floor((Math.max(1, level) - 1) / DIFFICULTY_LEVELS_PER_STEP);
  return Math.min(DIFFICULTY_MAX, 1 + steps * DIFFICULTY_STEP);
}

export function scaledTarget(base: number, level: number): number {
  return Math.round(base * difficultyMultiplier(level));
}
