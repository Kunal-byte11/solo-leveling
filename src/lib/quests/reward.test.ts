import { describe, expect, it } from "vitest";
import { createPlayer } from "@/lib/engine";
import { applyQuestCompletion } from "./reward";

const quest = { stat: "int" as const };
const done = "2026-03-02T10:00:00Z";

describe("applyQuestCompletion", () => {
  it("adds XP and +1 to the quest's stat", () => {
    const r = applyQuestCompletion(createPlayer(), quest, 40, [{ required: true, completedAt: done }, { required: true, completedAt: null }], "2026-03-02");
    expect(r.player.xp).toBe(40);
    expect(r.player.stats.int).toBe(11);
    expect(r.player.streak.current).toBe(0);
  });

  it("advances the streak once the last required quest is done", () => {
    const r = applyQuestCompletion(createPlayer(), quest, 40, [{ required: true, completedAt: done }, { required: false, completedAt: null }], "2026-03-02");
    expect(r.player.streak.current).toBe(1);
    expect(r.player.stats.dis).toBe(11);
  });

  it("does not let an unfinished bonus quest block the streak", () => {
    const r = applyQuestCompletion(createPlayer(), quest, 40, [{ required: true, completedAt: done }, { required: false, completedAt: null }], "2026-03-02");
    expect(r.player.streak.current).toBe(1);
  });

  it("reports a level-up", () => {
    const r = applyQuestCompletion(createPlayer(), { stat: "str" }, 120, [{ required: false, completedAt: done }, { required: true, completedAt: null }], "2026-03-02");
    expect(r.levelsGained).toBe(1);
    expect(r.player.level).toBe(2);
  });
});
