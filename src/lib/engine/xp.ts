import {
  MAX_LEVEL,
  RANKS,
  START_STAT,
  STAT_KEYS,
  XP_BASE,
  XP_EXPONENT,
  type Rank,
  type StatKey,
} from "./config";
import type { PlayerState } from "./types";

export function xpToNext(level: number): number {
  return Math.round(XP_BASE * level ** XP_EXPONENT);
}

export function rankForLevel(level: number): Rank {
  let current: Rank = RANKS[0].rank;
  for (const r of RANKS) if (level >= r.minLevel) current = r.rank;
  return current;
}

/** The next rank and the level that unlocks it, or null at the top rank. */
export function nextRank(level: number): { rank: Rank; minLevel: number } | null {
  return RANKS.find((r) => r.minLevel > level) ?? null;
}

export function createPlayer(): PlayerState {
  const stats = Object.fromEntries(STAT_KEYS.map((k) => [k, START_STAT])) as Record<StatKey, number>;
  return {
    lastCheckedDay: null,
    level: 1,
    xp: 0,
    stats,
    streak: { current: 0, best: 0, lastCompleteDay: null, forgiveAvailable: true },
    rest: { tokensLeft: 0, monthKey: null, days: [] },
  };
}

export type XpResult = {
  state: PlayerState;
  levelsGained: number;
  rankedUp: boolean;
};

/** Adds XP, carrying over into as many levels as it pays for. */
export function addXp(state: PlayerState, amount: number): XpResult {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { state, levelsGained: 0, rankedUp: false };
  }
  let { level, xp } = state;
  xp += Math.floor(amount);
  while (level < MAX_LEVEL && xp >= xpToNext(level)) {
    xp -= xpToNext(level);
    level += 1;
  }
  if (level >= MAX_LEVEL) xp = Math.min(xp, xpToNext(MAX_LEVEL) - 1);
  return {
    state: { ...state, level, xp },
    levelsGained: level - state.level,
    rankedUp: rankForLevel(level) !== rankForLevel(state.level),
  };
}

export function gainStat(state: PlayerState, stat: StatKey, amount: number): PlayerState {
  if (!Number.isFinite(amount) || amount <= 0) return state;
  return { ...state, stats: { ...state.stats, [stat]: state.stats[stat] + Math.floor(amount) } };
}
