import { daysBetween, type Day } from "@/lib/engine/dates";
import { BADGE_DAYS, UNDO_MINUTES } from "./config";
import type { EntryTags, JournalData, JournalEntry } from "./schema";

/** Day 0 is the start day itself. A start day in the future counts as day 0. */
export const currentStreak = (data: JournalData, today: Day): number =>
  data.startDay === null ? 0 : Math.max(0, daysBetween(data.startDay, today));

/** The longest streak: the best finished one, or the current one if that is longer. */
export const bestStreak = (data: JournalData, today: Day): number => Math.max(data.best, currentStreak(data, today));

export type Badge = { days: number; earned: boolean; toGo: number };
/** 7, 30 and 90 day badges. A badge is earned once the best streak has reached it. No XP. */
export const badges = (data: JournalData, today: Day): Badge[] => {
  const best = bestStreak(data, today);
  return BADGE_DAYS.map((days) => ({ days, earned: best >= days, toGo: Math.max(0, days - currentStreak(data, today)) }));
};

/** Why a start day cannot be used, or null when it is fine. */
export function startDayProblem(startDay: string, today: Day): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDay) || Number.isNaN(Date.parse(startDay))) return "Pick a date.";
  if (daysBetween(today, startDay) > 0) return "The start day cannot be in the future.";
  return null;
}

/** The journal after the count is reset today. The finished streak is kept as the best when it is the longest. */
export function afterReset(data: JournalData, today: Day): JournalData {
  return { ...data, startDay: today, best: Math.max(data.best, currentStreak(data, today)) };
}

/** The tags saved with an entry, including what Undo needs to put the old numbers back. */
export function resetTags(data: JournalData, today: Day, chosen: Pick<EntryTags, "mood" | "place" | "trigger"> = {}): EntryTags {
  const tags: EntryTags = { streak: currentStreak(data, today), before: { start: data.startDay, best: data.best } };
  if (chosen.mood) tags.mood = chosen.mood;
  if (chosen.place) tags.place = chosen.place;
  if (chosen.trigger) tags.trigger = chosen.trigger;
  return tags;
}

/** The newest entry, if it was made within the undo window. Only the newest can be undone. */
export function undoable(entries: readonly JournalEntry[], now: number): JournalEntry | null {
  const newest = [...entries].sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))[0];
  if (!newest?.tags.before) return null;
  return now - Date.parse(newest.occurredAt) < UNDO_MINUTES * 60_000 ? newest : null;
}
/** Milliseconds left to undo an entry (0 when it is too late). */
export const undoMsLeft = (entry: JournalEntry, now: number): number => Math.max(0, UNDO_MINUTES * 60_000 - (now - Date.parse(entry.occurredAt)));

/** The data with an entry's reset taken back. */
export const afterUndo = (data: JournalData, entry: JournalEntry): JournalData =>
  entry.tags.before ? { ...data, startDay: entry.tags.before.start, best: entry.tags.before.best } : data;
