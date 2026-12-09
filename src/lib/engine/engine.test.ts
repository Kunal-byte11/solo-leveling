import { describe, expect, it } from "vitest";
import {
  PENALTY_XP_MAX_PER_DAY,
  REST_TOKENS_PER_MONTH,
  addDays,
  addXp,
  applyPenalty,
  createPlayer,
  daysBetween,
  difficultyMultiplier,
  gainStat,
  missedDays,
  nextRank,
  penaltyFor,
  rankForLevel,
  recordCompleteDay,
  refreshMonth,
  scaledTarget,
  spendRestToken,
  toLocalDay,
  xpToNext,
} from "./index";

describe("dates", () => {
  it("maps one instant to different local days by time zone", () => {
    const instant = new Date("2026-01-05T23:30:00Z");
    expect(toLocalDay(instant, "Asia/Kolkata")).toBe("2026-01-06");
    expect(toLocalDay(instant, "America/New_York")).toBe("2026-01-05");
  });
  it("counts days across month and year ends", () => {
    expect(daysBetween("2025-12-31", "2026-01-01")).toBe(1);
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
  });
  it("is unaffected by daylight saving jumps", () => {
    expect(daysBetween("2026-03-07", "2026-03-09")).toBe(2);
  });
});

describe("level boundaries", () => {
  it("needs 100 XP for level 1", () => {
    expect(xpToNext(1)).toBe(100);
  });
  it("stays below the threshold at xpToNext - 1", () => {
    const r = addXp(createPlayer(), xpToNext(1) - 1);
    expect(r.state.level).toBe(1);
    expect(r.state.xp).toBe(99);
    expect(r.levelsGained).toBe(0);
  });
  it("levels up exactly at the threshold with zero carry", () => {
    const r = addXp(createPlayer(), xpToNext(1));
    expect(r.state.level).toBe(2);
    expect(r.state.xp).toBe(0);
    expect(r.levelsGained).toBe(1);
  });
  it("carries overflow XP into the next level", () => {
    const r = addXp(createPlayer(), xpToNext(1) + 25);
    expect(r.state.level).toBe(2);
    expect(r.state.xp).toBe(25);
  });
  it("can gain several levels from one big award", () => {
    const r = addXp(createPlayer(), xpToNext(1) + xpToNext(2) + 5);
    expect(r.state.level).toBe(3);
    expect(r.state.xp).toBe(5);
    expect(r.levelsGained).toBe(2);
  });
  it("ignores zero, negative and invalid awards", () => {
    const p = createPlayer();
    for (const bad of [0, -10, NaN, Infinity]) {
      expect(addXp(p, bad).state).toBe(p);
    }
  });
  it("does not mutate its input", () => {
    const p = createPlayer();
    addXp(p, 500);
    expect(p.level).toBe(1);
    expect(p.xp).toBe(0);
  });
  it("stops at max level", () => {
    const r = addXp(createPlayer(), 1e12);
    expect(r.state.level).toBe(100);
    expect(r.state.xp).toBeLessThan(xpToNext(100));
  });
});

describe("rank changes", () => {
  it("maps levels to ranks at each boundary", () => {
    expect(rankForLevel(1)).toBe("E");
    expect(rankForLevel(9)).toBe("E");
    expect(rankForLevel(10)).toBe("D");
    expect(rankForLevel(19)).toBe("D");
    expect(rankForLevel(20)).toBe("C");
    expect(rankForLevel(34)).toBe("C");
    expect(rankForLevel(35)).toBe("B");
    expect(rankForLevel(50)).toBe("A");
    expect(rankForLevel(69)).toBe("A");
    expect(rankForLevel(70)).toBe("S");
  });
  it("reports the next rank, and none at S", () => {
    expect(nextRank(1)).toEqual({ rank: "D", minLevel: 10 });
    expect(nextRank(70)).toBeNull();
  });
  it("flags a rank-up only when the level crosses a boundary", () => {
    const at9 = { ...createPlayer(), level: 9, xp: 0 };
    expect(addXp(at9, xpToNext(9)).rankedUp).toBe(true);
    expect(addXp(at9, 10).rankedUp).toBe(false);
  });
});

describe("stats", () => {
  it("starts every stat at 10 and adds to one stat only", () => {
    const p = gainStat(createPlayer(), "str", 3);
    expect(p.stats.str).toBe(13);
    expect(p.stats.int).toBe(10);
  });
  it("ignores non-positive gains", () => {
    const p = createPlayer();
    expect(gainStat(p, "int", 0)).toBe(p);
    expect(gainStat(p, "int", -2)).toBe(p);
  });
});

describe("difficulty", () => {
  it("is flat for levels 1 to 5 and steps every 5 levels", () => {
    expect(difficultyMultiplier(1)).toBe(1);
    expect(difficultyMultiplier(5)).toBe(1);
    expect(difficultyMultiplier(6)).toBeCloseTo(1.1);
    expect(difficultyMultiplier(11)).toBeCloseTo(1.2);
  });
  it("caps at double", () => {
    expect(difficultyMultiplier(500)).toBe(2);
  });
  it("scales and rounds targets", () => {
    expect(scaledTarget(10, 1)).toBe(10);
    expect(scaledTarget(10, 6)).toBe(11);
    expect(scaledTarget(45, 11)).toBe(54);
  });
});

describe("penalties", () => {
  it("is zero for no misses and grows per missed quest", () => {
    expect(penaltyFor(0)).toBe(0);
    expect(penaltyFor(1)).toBe(15);
    expect(penaltyFor(2)).toBe(30);
  });
  it("is capped so one bad day cannot spiral", () => {
    expect(penaltyFor(5)).toBe(PENALTY_XP_MAX_PER_DAY);
    expect(penaltyFor(50)).toBe(PENALTY_XP_MAX_PER_DAY);
  });
  it("never drops XP below zero or lowers the level", () => {
    const p = { ...createPlayer(), level: 4, xp: 10 };
    const r = applyPenalty(p, 5);
    expect(r.state.xp).toBe(0);
    expect(r.state.level).toBe(4);
    expect(r.lost).toBe(10);
  });
  it("takes the full penalty when there is enough XP", () => {
    const p = { ...createPlayer(), xp: 80 };
    const r = applyPenalty(p, 2);
    expect(r.state.xp).toBe(50);
    expect(r.lost).toBe(30);
  });
});

describe("streaks", () => {
  const day = (n: number) => addDays("2026-03-02", n);
  const play = (days: number[]) =>
    days.reduce((s, n) => recordCompleteDay(s, day(n)), createPlayer());

  it("starts at 1 on the first complete day", () => {
    expect(play([0]).streak.current).toBe(1);
  });
  it("counts consecutive days", () => {
    const s = play([0, 1, 2]);
    expect(s.streak.current).toBe(3);
    expect(s.streak.best).toBe(3);
  });
  it("ignores a second completion on the same day", () => {
    const once = play([0]);
    expect(recordCompleteDay(once, day(0))).toBe(once);
  });
  it("forgives exactly one missed day", () => {
    const s = play([0, 1, 3]);
    expect(s.streak.current).toBe(3);
    expect(s.streak.forgiveAvailable).toBe(false);
  });
  it("resets after a second miss once forgiveness is spent", () => {
    const s = play([0, 1, 3, 5]);
    expect(s.streak.current).toBe(1);
    expect(s.streak.best).toBe(3);
  });
  it("resets after two missed days in a row", () => {
    expect(play([0, 1, 4]).streak.current).toBe(1);
  });
  it("adds discipline for each complete day only once", () => {
    const s = play([0, 1]);
    expect(s.stats.dis).toBe(12);
  });
  it("ignores a date in the past", () => {
    const s = play([5]);
    expect(recordCompleteDay(s, day(2))).toBe(s);
  });
});

describe("rest-day tokens", () => {
  const start = "2026-03-02";
  const withTokens = () => refreshMonth(createPlayer(), start);

  it("grants the monthly allowance", () => {
    expect(withTokens().rest.tokensLeft).toBe(REST_TOKENS_PER_MONTH);
  });
  it("spends one token per rest day and refuses duplicates", () => {
    const a = spendRestToken(withTokens(), "2026-03-03")!;
    expect(a.rest.tokensLeft).toBe(REST_TOKENS_PER_MONTH - 1);
    expect(spendRestToken(a, "2026-03-03")).toBeNull();
  });
  it("refuses when none are left", () => {
    let s = withTokens();
    for (let i = 0; i < REST_TOKENS_PER_MONTH; i++) s = spendRestToken(s, addDays(start, i + 1))!;
    expect(spendRestToken(s, addDays(start, 10))).toBeNull();
  });
  it("lets a rest day keep the streak without using forgiveness", () => {
    let s = recordCompleteDay(withTokens(), start);
    s = spendRestToken(s, "2026-03-03")!;
    expect(missedDays(s, "2026-03-04")).toBe(0);
    s = recordCompleteDay(s, "2026-03-04");
    expect(s.streak.current).toBe(2);
    expect(s.streak.forgiveAvailable).toBe(true);
  });
  it("refills tokens and forgiveness when the month changes", () => {
    let s = withTokens();
    s = spendRestToken(s, "2026-03-03")!;
    s = { ...s, streak: { ...s.streak, forgiveAvailable: false } };
    const next = refreshMonth(s, "2026-04-01");
    expect(next.rest.tokensLeft).toBe(REST_TOKENS_PER_MONTH);
    expect(next.streak.forgiveAvailable).toBe(true);
  });
  it("does not refill inside the same month", () => {
    const s = spendRestToken(withTokens(), "2026-03-03")!;
    expect(refreshMonth(s, "2026-03-28")).toBe(s);
  });
});
