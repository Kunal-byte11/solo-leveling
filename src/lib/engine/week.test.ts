import { describe, expect, it } from "vitest";
import { buildWeekReview, weekStart, type WeekQuest } from "./index";

const CORE = ["dsa", "ai", "english", "run", "gym"];
const day = (d: string, done: string[], slugs = CORE): WeekQuest[] =>
  slugs.map((slug) => ({ day: d, slug, required: true, completed: done.includes(slug) }));

describe("weekStart", () => {
  it("is the Monday of the week", () => {
    expect(weekStart("2026-03-09")).toBe("2026-03-09"); // Monday
    expect(weekStart("2026-03-11")).toBe("2026-03-09"); // Wednesday
    expect(weekStart("2026-03-15")).toBe("2026-03-09"); // Sunday
    expect(weekStart("2026-03-16")).toBe("2026-03-16");
  });
  it("crosses month and year ends", () => {
    expect(weekStart("2026-03-01")).toBe("2026-02-23"); // Sunday
    expect(weekStart("2026-01-01")).toBe("2025-12-29"); // Thursday
  });
});

describe("buildWeekReview", () => {
  const start = "2026-03-09";

  it("summarizes a full finished week", () => {
    const quests = [
      ...day("2026-03-09", CORE),
      ...day("2026-03-10", ["dsa", "ai", "english", "run"]),
      ...day("2026-03-11", CORE),
    ];
    const r = buildWeekReview(start, "2026-03-12", quests, [], [], CORE);
    expect(r.days.map((d) => d.complete)).toEqual([true, false, true, false]); // 03-12 is today, still open
    expect(r.days[3]).toMatchObject({ complete: false, missed: false });
    expect(r.completeDays).toBe(2);
    expect(r.countedDays).toBe(3);
    expect(r.slipped).toEqual([{ slug: "gym", missed: 1 }]);
    expect(r.goals.find((g) => g.slug === "dsa")).toEqual({ slug: "dsa", done: 3, total: 3 });
    expect(r.goals.find((g) => g.slug === "gym")).toEqual({ slug: "gym", done: 2, total: 3 });
  });

  it("does not count today until it is complete, and ignores future days", () => {
    const quests = day("2026-03-10", ["dsa"]);
    const r = buildWeekReview(start, "2026-03-10", [...day("2026-03-09", CORE), ...quests], [], [], CORE);
    expect(r.days).toHaveLength(2);
    expect(r.days[1]).toMatchObject({ complete: false, missed: false });
    expect(r.slipped).toEqual([]);
  });

  it("counts a past day with no quests as every goal missed", () => {
    const r = buildWeekReview(start, "2026-03-11", day("2026-03-11", []), [], [], CORE);
    expect(r.days[0]).toMatchObject({ day: "2026-03-09", required: 5, done: 0, missed: true });
    expect(r.slipped.map((s) => s.slug).sort()).toEqual([...CORE].sort());
    expect(r.slipped.every((s) => s.missed === 2)).toBe(true);
  });

  it("leaves rest days out of the totals", () => {
    const r = buildWeekReview(start, "2026-03-12", day("2026-03-10", CORE), [], ["2026-03-09"], CORE);
    expect(r.days[0]).toMatchObject({ rest: true, missed: false });
    expect(r.countedDays).toBe(2); // 03-10 done and 03-11 missed. The rest day and today are not counted.
    expect(r.completeDays).toBe(1);
  });

  it("sums XP earned and lost from events inside the week only", () => {
    const events = [
      { day: "2026-03-09", amount: 40, reason: "quest" },
      { day: "2026-03-10", amount: 35, reason: "quest" },
      { day: "2026-03-10", amount: -30, reason: "penalty" },
      { day: "2026-03-02", amount: 999, reason: "quest" },
      { day: "2026-03-16", amount: -999, reason: "penalty" },
    ];
    const r = buildWeekReview(start, "2026-03-12", [], events, [], CORE);
    expect(r.xpEarned).toBe(75);
    expect(r.xpLost).toBe(30);
  });

  it("includes the penalty quest in the goals when it was required that day", () => {
    const quests = [...day("2026-03-10", CORE, ["penalty", ...CORE])];
    const r = buildWeekReview(start, "2026-03-11", quests, [], [], CORE);
    expect(r.slipped.map((s) => s.slug)).toContain("penalty");
  });

  it("sorts slipped goals worst first", () => {
    const quests = [...day("2026-03-09", ["dsa", "ai", "english", "run"]), ...day("2026-03-10", ["dsa", "ai", "english"])];
    const r = buildWeekReview(start, "2026-03-11", quests, [], [], CORE);
    expect(r.slipped[0]).toEqual({ slug: "gym", missed: 2 });
    expect(r.slipped[1]).toEqual({ slug: "run", missed: 1 });
  });
});
