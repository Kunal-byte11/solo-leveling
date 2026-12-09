import type { Day } from "./dates";
import type { StatKey } from "./config";

export type PlayerState = {
  /** The last day already checked for missed quests. Days after it are settled on the next open. */
  lastCheckedDay: Day | null;
  level: number;
  /** XP inside the current level, 0 <= xp < xpToNext(level). */
  xp: number;
  stats: Record<StatKey, number>;
  streak: {
    current: number;
    best: number;
    lastCompleteDay: Day | null;
    /** One missed day can be forgiven. Refills each month. */
    forgiveAvailable: boolean;
  };
  rest: {
    tokensLeft: number;
    monthKey: string | null;
    /** Days covered by a rest token. They never break a streak. */
    days: Day[];
  };
};
