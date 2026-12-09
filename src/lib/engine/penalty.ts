import { PENALTY_XP_MAX_PER_DAY, PENALTY_XP_PER_MISSED_QUEST } from "./config";
import type { PlayerState } from "./types";

/** XP lost for a day with `missedQuests` unfinished core quests. Capped. */
export function penaltyFor(missedQuests: number): number {
  if (!Number.isFinite(missedQuests) || missedQuests <= 0) return 0;
  return Math.min(PENALTY_XP_MAX_PER_DAY, Math.floor(missedQuests) * PENALTY_XP_PER_MISSED_QUEST);
}

/**
 * Removes penalty XP. XP stops at 0 inside the current level, so a bad day
 * can never lower the level or the rank.
 */
export function applyPenalty(
  state: PlayerState,
  missedQuests: number,
): { state: PlayerState; lost: number } {
  const wanted = penaltyFor(missedQuests);
  const lost = Math.min(wanted, state.xp);
  return { state: { ...state, xp: state.xp - lost }, lost };
}
