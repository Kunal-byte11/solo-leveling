import { DISCIPLINE_PER_COMPLETE_DAY, REST_TOKENS_PER_MONTH } from "./config";
import { daysBetween, daysStrictlyBetween, monthKey, type Day } from "./dates";
import { gainStat } from "./xp";
import type { PlayerState } from "./types";

/** Refills tokens and the streak forgiveness when the month changes. */
export function refreshMonth(state: PlayerState, today: Day): PlayerState {
  const key = monthKey(today);
  if (state.rest.monthKey === key) return state;
  return {
    ...state,
    streak: { ...state.streak, forgiveAvailable: true },
    rest: { ...state.rest, tokensLeft: REST_TOKENS_PER_MONTH, monthKey: key },
  };
}

/** Spends a rest token to cover `day`. Returns null if none left or already covered. */
export function spendRestToken(state: PlayerState, day: Day): PlayerState | null {
  if (state.rest.tokensLeft <= 0 || state.rest.days.includes(day)) return null;
  return {
    ...state,
    rest: {
      ...state.rest,
      tokensLeft: state.rest.tokensLeft - 1,
      days: [...state.rest.days, day],
    },
  };
}

/** Missed days between the last complete day and today, ignoring rest days. */
export function missedDays(state: PlayerState, today: Day): number {
  const last = state.streak.lastCompleteDay;
  if (!last) return 0;
  return daysStrictlyBetween(last, today).filter((d) => !state.rest.days.includes(d)).length;
}

/**
 * Records that every core quest was finished on `today`.
 * - Same day twice: no change.
 * - No missed days: streak +1.
 * - Exactly one missed day and forgiveness available: streak +1, forgiveness used.
 * - Otherwise: streak restarts at 1.
 */
export function recordCompleteDay(state: PlayerState, today: Day): PlayerState {
  const base = refreshMonth(state, today);
  const last = base.streak.lastCompleteDay;
  if (last === today) return base;
  if (last !== null && daysBetween(last, today) < 0) return base;

  const missed = missedDays(base, today);
  let { current, forgiveAvailable } = base.streak;

  if (last === null || missed > 1 || (missed === 1 && !forgiveAvailable)) {
    current = 1;
  } else {
    if (missed === 1) forgiveAvailable = false;
    current += 1;
  }

  const next: PlayerState = {
    ...base,
    streak: {
      current,
      best: Math.max(base.streak.best, current),
      lastCompleteDay: today,
      forgiveAvailable,
    },
  };
  return gainStat(next, "dis", DISCIPLINE_PER_COMPLETE_DAY);
}
