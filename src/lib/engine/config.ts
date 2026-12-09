// Every tunable number lives here. Change the game by editing this file only.

export const STAT_KEYS = ["int", "str", "end", "lng", "dis"] as const;
export type StatKey = (typeof STAT_KEYS)[number];

export const STAT_META: Record<StatKey, { code: string; name: string }> = {
  int: { code: "INT", name: "Intelligence" },
  str: { code: "STR", name: "Strength" },
  end: { code: "END", name: "Endurance" },
  lng: { code: "LNG", name: "Language" },
  dis: { code: "DIS", name: "Discipline" },
};

export const START_STAT = 10;

/** XP needed to go from `level` to `level + 1`. */
export const XP_BASE = 100;
export const XP_EXPONENT = 1.5;

export const MAX_LEVEL = 100;

/** Rank by the minimum level that unlocks it. Must stay sorted ascending. */
export const RANKS = [
  { rank: "E", minLevel: 1 },
  { rank: "D", minLevel: 10 },
  { rank: "C", minLevel: 20 },
  { rank: "B", minLevel: 35 },
  { rank: "A", minLevel: 50 },
  { rank: "S", minLevel: 70 },
] as const;
export type Rank = (typeof RANKS)[number]["rank"];

/** Quest targets grow gently: +10% every 5 levels, capped at double. */
export const DIFFICULTY_LEVELS_PER_STEP = 5;
export const DIFFICULTY_STEP = 0.1;
export const DIFFICULTY_MAX = 2;

/** Penalties: XP only. Level never drops, and one day's loss is capped. */
export const PENALTY_XP_PER_MISSED_QUEST = 15;
export const PENALTY_XP_MAX_PER_DAY = 45;

/** Streaks. */
export const REST_TOKENS_PER_MONTH = 2;
export const DISCIPLINE_PER_COMPLETE_DAY = 1;

/**
 * DSA hint ladder (tutor notes): the more help a problem needed, the less XP.
 * 1 = solved alone ... 5 = saw the full solution.
 */
export const HINT_XP_FACTOR: Record<1 | 2 | 3 | 4 | 5, number> = {
  1: 1,
  2: 0.9,
  3: 0.75,
  4: 0.5,
  5: 0.25,
};

/** A missed day adds one penalty quest of this many focus minutes. It is not scaled by level. */
export const PENALTY_QUEST_MINUTES = 25;
/** After a long absence only the most recent days are charged. */
export const MAX_SETTLE_DAYS = 31;

/** Gym quest: minimum sets, and the XP bonuses on top of the quest's base XP. */
export const GYM_MIN_SETS = 8;
export const GYM_VOLUME_XP_PER_EXTRA_SET = 1;
export const GYM_VOLUME_XP_CAP = 10;
export const GYM_PR_XP = 5;
export const GYM_PR_XP_CAP = 15;
