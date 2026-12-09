import { describe, expect, it } from "vitest";
import {
  MAX_SETTLE_DAYS,
  PENALTY_XP_MAX_PER_DAY,
  addDays,
  createPlayer,
  needsPenaltyQuest,
  refreshMonth,
  settleMissedDays,
  spendRestToken,
  type DayCounts,
  type PlayerState,
} from "./index";

const TODAY = "2026-03-10";
const none = new Map<string, DayCounts>();
const player = (over: Partial<PlayerState> = {}): PlayerState => ({
  ...createPlayer(),
  lastCheckedDay: "2026-03-06",
  level: 4,
  xp: 100,
  ...over,
});

describe("settleMissedDays", () => {
  it("charges nothing for the past on the very first check, and starts the clock yesterday", () => {
    const r = settleMissedDays(createPlayer(), TODAY, none, 5);
    expect(r.outcomes).toEqual([]);
    expect(r.state.lastCheckedDay).toBe("2026-03-09");
    expect(r.state.xp).toBe(0);
  });

  it("does nothing when yesterday was already checked", () => {
    const p = player({ lastCheckedDay: "2026-03-09" });
    const r = settleMissedDays(p, TODAY, none, 5);
    expect(r.outcomes).toEqual([]);
    expect(r.state).toEqual(p);
  });

  it("charges a day with no quests as all five missed, capped at the daily maximum", () => {
    const r = settleMissedDays(player({ lastCheckedDay: "2026-03-08" }), TODAY, none, 5);
    expect(r.outcomes).toHaveLength(1);
    expect(r.outcomes[0]).toMatchObject({ day: "2026-03-09", missed: 5, penalized: true, lost: PENALTY_XP_MAX_PER_DAY });
    expect(r.state.xp).toBe(100 - PENALTY_XP_MAX_PER_DAY);
    expect(r.state.lastCheckedDay).toBe("2026-03-09");
  });

  it("charges 15 XP per missed quest on a partly done day", () => {
    const counts = new Map([["2026-03-09", { required: 5, done: 3 }]]);
    const r = settleMissedDays(player({ lastCheckedDay: "2026-03-08" }), TODAY, counts, 5);
    expect(r.outcomes[0]).toMatchObject({ missed: 2, lost: 30 });
    expect(r.state.xp).toBe(70);
  });

  it("does not charge a fully completed day", () => {
    const counts = new Map([["2026-03-09", { required: 5, done: 5 }]]);
    const r = settleMissedDays(player({ lastCheckedDay: "2026-03-08" }), TODAY, counts, 5);
    expect(r.outcomes[0]).toMatchObject({ missed: 0, penalized: false, lost: 0 });
    expect(r.state.xp).toBe(100);
    expect(needsPenaltyQuest(r.outcomes)).toBe(false);
  });

  it("charges every missed day separately, each with its own cap", () => {
    const r = settleMissedDays(player({ xp: 200 }), TODAY, none, 5); // 03-07, 03-08, 03-09
    expect(r.outcomes.map((o) => o.day)).toEqual(["2026-03-07", "2026-03-08", "2026-03-09"]);
    expect(r.state.xp).toBe(200 - 3 * PENALTY_XP_MAX_PER_DAY);
  });

  it("never lowers the level, and XP stops at zero", () => {
    const r = settleMissedDays(player({ xp: 20 }), TODAY, none, 5);
    expect(r.state.xp).toBe(0);
    expect(r.state.level).toBe(4);
    expect(r.outcomes.map((o) => o.lost)).toEqual([20, 0, 0]);
  });

  it("still counts a day as missed (and adds a penalty quest) when there is no XP left to take", () => {
    const r = settleMissedDays(player({ xp: 0, lastCheckedDay: "2026-03-08" }), TODAY, none, 5);
    expect(r.outcomes[0]).toMatchObject({ lost: 0, penalized: true });
    expect(needsPenaltyQuest(r.outcomes)).toBe(true);
  });

  it("does not charge rest-token days", () => {
    const withRest = spendRestToken(refreshMonth(player(), "2026-03-07"), "2026-03-08")!;
    const r = settleMissedDays(withRest, TODAY, none, 5);
    expect(r.outcomes.find((o) => o.day === "2026-03-08")).toMatchObject({ rest: true, lost: 0, penalized: false });
    expect(r.outcomes.filter((o) => o.penalized).map((o) => o.day)).toEqual(["2026-03-07", "2026-03-09"]);
  });

  it("skips days that already have a penalty on record", () => {
    const r = settleMissedDays(player({ lastCheckedDay: "2026-03-08" }), TODAY, none, 5, new Set(["2026-03-09"]));
    expect(r.outcomes[0]).toMatchObject({ penalized: false, lost: 0 });
    expect(r.state.xp).toBe(100);
  });

  it("only charges the most recent days after a long absence", () => {
    const r = settleMissedDays(player({ lastCheckedDay: "2026-01-01", xp: 100000 }), TODAY, none, 5);
    expect(r.outcomes).toHaveLength(MAX_SETTLE_DAYS);
    expect(r.outcomes.at(-1)!.day).toBe("2026-03-09");
    expect(r.state.xp).toBe(100000 - MAX_SETTLE_DAYS * PENALTY_XP_MAX_PER_DAY);
  });

  it("is idempotent: settling the result again changes nothing", () => {
    const first = settleMissedDays(player(), TODAY, none, 5);
    const second = settleMissedDays(first.state, TODAY, none, 5);
    expect(second.outcomes).toEqual([]);
    expect(second.state).toEqual(first.state);
  });

  it("never moves the marker backwards", () => {
    const r = settleMissedDays(player({ lastCheckedDay: addDays(TODAY, 3) }), TODAY, none, 5);
    expect(r.state.lastCheckedDay).toBe(addDays(TODAY, 3));
    expect(r.outcomes).toEqual([]);
  });

  it("does not mutate the input player", () => {
    const p = player();
    settleMissedDays(p, TODAY, none, 5);
    expect(p.xp).toBe(100);
    expect(p.lastCheckedDay).toBe("2026-03-06");
  });
});
