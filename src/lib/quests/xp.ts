import { RESULT_XP_FACTOR } from "@/lib/dsa/config";
import { HINT_XP_FACTOR } from "@/lib/engine/config";
import { workoutXp, type WorkoutRecord } from "@/lib/gym/progress";
import type { Proof } from "./proof";

export type XpContext = {
  /** Earlier workouts, to find personal records. */
  priorWorkouts?: readonly WorkoutRecord[];
  /** The quest's minimum sets. Sets beyond it earn volume XP. */
  minSets?: number;
};

/**
 * XP actually earned for a proof.
 * - DSA pays by result (RESULT_XP_FACTOR); old typed entries pay by the hint ladder.
 * - Gym adds volume and personal-record bonuses (see workoutXp).
 * - Everything else pays the quest's full XP.
 */
export function xpForProof(baseXp: number, proof: Proof, ctx: XpContext = {}): number {
  if (proof.type === "workout_log") {
    return workoutXp(baseXp, ctx.minSets ?? 0, proof, ctx.priorWorkouts ?? []).xp;
  }
  if (proof.type !== "problem_log") return baseXp;
  const factors = proof.problems.map((p) => (p.result ? RESULT_XP_FACTOR[p.result] : HINT_XP_FACTOR[p.hintLevel as 1 | 2 | 3 | 4 | 5]));
  const average = factors.reduce((a, b) => a + b, 0) / factors.length;
  return Math.max(1, Math.round(baseXp * average));
}
