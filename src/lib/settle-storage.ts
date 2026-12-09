import { addDays, daysStrictlyBetween, settleMissedDays, type Day, type DayCounts, type DayOutcome } from "@/lib/engine";
import type { PlayerState } from "@/lib/engine";
import { CORE_SLUGS } from "@/lib/quests/templates";
import type { GameStorage } from "@/lib/storage/types";

/**
 * Charges missed days using what is stored, then writes one penalty record per charged day.
 * Safe to run on every open: days already on record are skipped, and the marker moves to yesterday.
 */
export async function settleWithStorage(
  storage: GameStorage,
  player: PlayerState,
  today: Day,
): Promise<{ player: PlayerState; outcomes: DayOutcome[] }> {
  const last = player.lastCheckedDay;
  const pending = last === null ? [] : daysStrictlyBetween(last, today);
  const counts = new Map<Day, DayCounts>();
  let charged = new Set<Day>();

  if (pending.length > 0) {
    const from = pending[0];
    const to = addDays(today, -1);
    const [quests, events] = await Promise.all([storage.questsInRange(from, to), storage.xpEventsInRange(from, to)]);
    for (const q of quests.filter((x) => x.required)) {
      const c = counts.get(q.day) ?? { required: 0, done: 0 };
      c.required += 1;
      if (q.completedAt) c.done += 1;
      counts.set(q.day, c);
    }
    charged = new Set(events.filter((e) => e.reason === "penalty").map((e) => e.day));
  }

  const settled = settleMissedDays(player, today, counts, CORE_SLUGS.length, charged);
  for (const o of settled.outcomes.filter((x) => x.penalized)) {
    await storage.recordPenalty(o.day, o.lost);
  }
  return { player: settled.state, outcomes: settled.outcomes };
}
