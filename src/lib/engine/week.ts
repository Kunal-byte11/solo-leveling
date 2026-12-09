import { addDays, daysBetween, type Day } from "./dates";

/** The Monday on or before `day`. */
export function weekStart(day: Day): Day {
  const [y, m, d] = day.split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return addDays(day, -((weekday + 6) % 7));
}

export type WeekQuest = { day: Day; slug: string; required: boolean; completed: boolean };
export type WeekEvent = { day: Day; amount: number; reason: string };

export type WeekDay = {
  day: Day;
  required: number;
  done: number;
  rest: boolean;
  /** Every required quest finished. */
  complete: boolean;
  /** The day is over (or today is complete) and something required was missed. */
  missed: boolean;
};

export type WeekReview = {
  weekStart: Day;
  days: WeekDay[];
  /** Per required quest slug: how many days it was done out of how many were counted. */
  goals: { slug: string; done: number; total: number }[];
  /** Goals sorted by how often they were missed, worst first. Only goals missed at least once. */
  slipped: { slug: string; missed: number }[];
  completeDays: number;
  countedDays: number;
  xpEarned: number;
  xpLost: number;
};

/**
 * Summarizes one Monday-to-Sunday week. Days after `today` are ignored, and today
 * only counts once it is complete (it is still in progress). A past day with no
 * quests at all is a missed day for every goal in `defaultSlugs`.
 */
export function buildWeekReview(
  start: Day,
  today: Day,
  quests: readonly WeekQuest[],
  events: readonly WeekEvent[],
  restDays: readonly Day[],
  defaultSlugs: readonly string[],
): WeekReview {
  const days: WeekDay[] = [];
  const goalTotals = new Map<string, { done: number; total: number }>();

  for (let i = 0; i < 7; i++) {
    const day = addDays(start, i);
    if (daysBetween(day, today) < 0) break;
    const required = quests.filter((q) => q.day === day && q.required);
    const rest = restDays.includes(day);
    const isToday = day === today;
    const slugs = required.length > 0 ? required.map((q) => q.slug) : isToday ? [] : [...defaultSlugs];
    const done = required.filter((q) => q.completed).length;
    const complete = required.length > 0 && done === required.length;
    const finished = !isToday || complete;

    days.push({
      day,
      required: required.length > 0 ? required.length : isToday ? 0 : defaultSlugs.length,
      done,
      rest,
      complete,
      missed: !rest && finished && !complete,
    });

    if (!rest && finished) {
      for (const slug of slugs) {
        const g = goalTotals.get(slug) ?? { done: 0, total: 0 };
        g.total += 1;
        if (required.some((q) => q.slug === slug && q.completed)) g.done += 1;
        goalTotals.set(slug, g);
      }
    }
  }

  const goals = [...goalTotals].map(([slug, g]) => ({ slug, ...g }));
  const slipped = goals
    .map((g) => ({ slug: g.slug, missed: g.total - g.done }))
    .filter((g) => g.missed > 0)
    .sort((a, b) => b.missed - a.missed || a.slug.localeCompare(b.slug));
  const inWeek = events.filter((e) => e.day >= start && e.day <= addDays(start, 6));

  return {
    weekStart: start,
    days,
    goals,
    slipped,
    completeDays: days.filter((d) => d.complete).length,
    // Finished days only. Today does not count until it is complete.
    countedDays: days.filter((d) => !d.rest && (d.complete || d.missed)).length,
    xpEarned: inWeek.filter((e) => e.amount > 0).reduce((n, e) => n + e.amount, 0),
    xpLost: -inWeek.filter((e) => e.amount < 0).reduce((n, e) => n + e.amount, 0),
  };
}

/** 0 = Monday ... 6 = Sunday, for a local calendar day. */
export function weekdayIndex(day: Day): number {
  const [y, m, d] = day.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}
