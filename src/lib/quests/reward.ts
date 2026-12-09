import type { Day } from "@/lib/engine/dates";
import { recordCompleteDay } from "@/lib/engine/streak";
import type { PlayerState } from "@/lib/engine/types";
import { addXp, gainStat } from "@/lib/engine/xp";
import type { StoredQuest } from "@/lib/storage/types";

export type QuestReward = { player: PlayerState; levelsGained: number; rankedUp: boolean };

/**
 * What finishing `quest` does to the player: +1 to its stat, the XP it earned, and, if that
 * was the last required quest of the day, the streak advance (+1 DIS).
 * `questsAfter` is the day's list with this quest already marked complete.
 */
export function applyQuestCompletion(
  player: PlayerState,
  quest: Pick<StoredQuest, "stat">,
  xpAwarded: number,
  questsAfter: Pick<StoredQuest, "required" | "completedAt">[],
  day: Day,
): QuestReward {
  const withStat = gainStat(player, quest.stat, 1);
  const xp = addXp(withStat, xpAwarded);
  const allRequiredDone = questsAfter.filter((q) => q.required).every((q) => q.completedAt);
  return {
    player: allRequiredDone ? recordCompleteDay(xp.state, day) : xp.state,
    levelsGained: xp.levelsGained,
    rankedUp: xp.rankedUp,
  };
}
