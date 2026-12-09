import { MAX_SETTLE_DAYS } from "./config";
import { addDays, daysBetween, daysStrictlyBetween, type Day } from "./dates";
import { applyPenalty, penaltyFor } from "./penalty";
import type { PlayerState } from "./types";

export type DayCounts = { required: number; done: number };

export type DayOutcome = {
  day: Day;
  /** Required quests left undone. Zero on a rest day. */
  missed: number;
  rest: boolean;
  /** XP actually taken. It can be below the penalty when XP is already low. */
  lost: number;
  /** True when the day counts as missed, even if there was no XP left to take. */
  penalized: boolean;
};

export type Settlement = { state: PlayerState; outcomes: DayOutcome[] };

/**
 * Charges every finished day since the last check that was not fully completed.
 * - First ever check: nothing is charged for the past, the clock just starts yesterday.
 * - Rest days are free. A day with no quests at all counts as `defaultRequired` missed.
 * - Level never drops. XP stops at zero, and each day is capped (see config).
 * Pure: it never touches storage, so running it twice on the result changes nothing.
 */
export function settleMissedDays(
  state: PlayerState,
  today: Day,
  counts: ReadonlyMap<Day, DayCounts>,
  defaultRequired: number,
  /** Days that already have a penalty on record (for example from another device). They are not charged again. */
  charged: ReadonlySet<Day> = new Set(),
): Settlement {
  const yesterday = addDays(today, -1);
  const last = state.lastCheckedDay;
  if (last === null) return { state: { ...state, lastCheckedDay: yesterday }, outcomes: [] };

  const pending = daysStrictlyBetween(last, today).slice(-MAX_SETTLE_DAYS);
  let next: PlayerState = state;
  const outcomes: DayOutcome[] = [];

  for (const day of pending) {
    if (state.rest.days.includes(day)) {
      outcomes.push({ day, missed: 0, rest: true, lost: 0, penalized: false });
      continue;
    }
    if (charged.has(day)) {
      outcomes.push({ day, missed: 0, rest: false, lost: 0, penalized: false });
      continue;
    }
    const c = counts.get(day);
    const missed = Math.max(0, (c?.required ?? defaultRequired) - (c?.done ?? 0));
    if (missed === 0) {
      outcomes.push({ day, missed: 0, rest: false, lost: 0, penalized: false });
      continue;
    }
    const r = applyPenalty(next, missed);
    next = r.state;
    outcomes.push({ day, missed, rest: false, lost: r.lost, penalized: penaltyFor(missed) > 0 });
  }

  // Move the marker to yesterday, never backwards (for example if the clock was set back).
  const marker = daysBetween(last, yesterday) >= 0 ? yesterday : last;
  return { state: { ...next, lastCheckedDay: marker }, outcomes };
}

/** A penalty quest is added when any day in this settlement was a real miss. */
export const needsPenaltyQuest = (outcomes: readonly DayOutcome[]): boolean => outcomes.some((o) => o.penalized);
