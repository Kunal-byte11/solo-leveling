// All game dates are local calendar days as "YYYY-MM-DD" strings,
// never timestamps, so the midnight rollover follows the user's time zone.

export type Day = string;

/** The calendar day an instant falls on in the given IANA time zone. */
export function toLocalDay(instant: Date, timeZone?: string): Day {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

const MS_PER_DAY = 86_400_000;

function toUtcMs(day: Day): number {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Whole days from `from` to `to`. Negative if `to` is earlier. */
export function daysBetween(from: Day, to: Day): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / MS_PER_DAY);
}

export function addDays(day: Day, n: number): Day {
  return new Date(toUtcMs(day) + n * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Days strictly between `from` and `to` (both excluded). */
export function daysStrictlyBetween(from: Day, to: Day): Day[] {
  const out: Day[] = [];
  for (let i = 1; i < daysBetween(from, to); i++) out.push(addDays(from, i));
  return out;
}

/** "YYYY-MM" of a day. */
export function monthKey(day: Day): string {
  return day.slice(0, 7);
}
