import { INSIGHTS_MIN_ENTRIES, TAG_CHOICES, type TagKind } from "./config";
import type { JournalEntry } from "./schema";

export const TIME_BUCKETS = ["Night (0-5)", "Morning (6-11)", "Afternoon (12-17)", "Evening (18-23)"] as const;
export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export type Count = { label: string; count: number };

export type Insights = {
  entries: number;
  byTime: Count[];
  byWeekday: Count[];
  /** For each tag kind, the choices that were used, most common first. */
  byTag: Record<TagKind, Count[]>;
  /** The average streak, in days, when the count was reset. */
  averageStreak: number;
};

const bucketOf = (hour: number) => (hour < 6 ? 0 : hour < 12 ? 1 : hour < 18 ? 2 : 3);

/** Null until there are INSIGHTS_MIN_ENTRIES entries: a handful of entries would only show noise. */
export function computeInsights(entries: readonly JournalEntry[]): Insights | null {
  if (entries.length < INSIGHTS_MIN_ENTRIES) return null;
  const time = TIME_BUCKETS.map((label) => ({ label, count: 0 }));
  const week = WEEKDAYS.map((label) => ({ label, count: 0 }));
  const byTag = { mood: [], place: [], trigger: [] } as Record<TagKind, Count[]>;
  for (const kind of Object.keys(TAG_CHOICES) as TagKind[]) {
    byTag[kind] = (TAG_CHOICES[kind] as readonly string[])
      .map((label) => ({ label, count: entries.filter((e) => e.tags[kind] === label).length }))
      .filter((c) => c.count > 0)
      .sort((a, b) => b.count - a.count);
  }
  for (const e of entries) {
    const d = new Date(e.occurredAt);
    time[bucketOf(d.getHours())].count++;
    week[d.getDay()].count++;
  }
  const average = entries.reduce((n, e) => n + e.tags.streak, 0) / entries.length;
  return { entries: entries.length, byTime: time, byWeekday: week, byTag, averageStreak: Math.round(average * 10) / 10 };
}
