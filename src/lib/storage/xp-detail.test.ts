import { beforeEach, describe, expect, it } from "vitest";
import { FakeStorage } from "@/test/fake-storage";
import { createPlayer } from "@/lib/engine";
import type { StoredQuest } from "@/lib/storage/types";

const sets = (n: number, reps: number, weightKg: number) => Array.from({ length: n }, () => ({ reps, weightKg }));
const workout = (benchKg: number, benchSets = 4) => ({
  type: "workout_log" as const,
  exercises: [
    { exerciseId: "0025", name: "barbell bench press", sets: sets(benchSets, 8, benchKg) },
    { exerciseId: "0027", name: "barbell bent over row", sets: sets(4, 8, 50) },
  ],
});
let s: FakeStorage;
// These cover the older set-by-set gym quest, which phones may still hold from before the simple gym log.
const gymOn = async (day: string): Promise<StoredQuest> => {
  const q = (await s.ensureDailyQuests(day, 1)).find((x) => x.slug === "gym")!;
  q.proofType = "workout_log";
  q.params = { target: 8, unit: "sets" };
  return q;
};

beforeEach(() => {
  s = new FakeStorage({ ...createPlayer() });
});

describe("the XP event keeps how the XP was worked out", () => {
  it("stores the record count and volume bonus with the XP, at the moment it is awarded", async () => {
    await s.completeQuest((await gymOn("2026-03-02")).id, workout(60), "2026-03-02"); // baseline
    const r = await s.completeQuest((await gymOn("2026-03-09")).id, workout(65), "2026-03-09");
    expect(r).toEqual({ ok: true, alreadyDone: false, xpAwarded: 50 }); // 45 + 5 for one record
    expect(s.events.at(-1)).toEqual({ day: "2026-03-09", amount: 50, reason: "quest", detail: { prs: 1, volume: 0 } });
  });
  it("a first-ever workout stores zero records", async () => {
    await s.completeQuest((await gymOn("2026-03-02")).id, workout(60), "2026-03-02");
    expect(s.events[0]).toMatchObject({ amount: 45, detail: { prs: 0, volume: 0 } });
  });
  it("stores the volume bonus for sets beyond the minimum", async () => {
    await s.completeQuest((await gymOn("2026-03-02")).id, workout(60, 8), "2026-03-02"); // 12 sets
    expect(s.events[0]).toMatchObject({ amount: 49, detail: { prs: 0, volume: 4 } });
  });
  it("is never worked out again: changing history later leaves the stored XP alone", async () => {
    await s.completeQuest((await gymOn("2026-03-02")).id, workout(60), "2026-03-02");
    const today = await gymOn("2026-03-09");
    await s.completeQuest(today.id, workout(65), "2026-03-09");
    const stored = structuredClone(s.events.at(-1));

    // The earlier workout is edited away (or an import drops it). Re-asking must not recalculate anything.
    s.completions.shift();
    const again = await s.completeQuest(today.id, workout(65), "2026-03-09");
    expect(again).toEqual({ ok: true, alreadyDone: true, xpAwarded: 0 });
    expect(s.events).toHaveLength(2);
    expect(s.events.at(-1)).toEqual(stored);
    expect(s.events.at(-1)!.detail).toEqual({ prs: 1, volume: 0 });
  });
  it("XP is awarded once, even if Finish is pressed twice", async () => {
    const q = await gymOn("2026-03-09");
    const first = await s.completeQuest(q.id, workout(60), "2026-03-09");
    const second = await s.completeQuest(q.id, workout(100), "2026-03-09");
    expect(first).toMatchObject({ alreadyDone: false, xpAwarded: 45 });
    expect(second).toEqual({ ok: true, alreadyDone: true, xpAwarded: 0 });
    expect(s.events).toHaveLength(1);
  });
  it("other quests store an empty detail", async () => {
    const dsa = (await s.ensureDailyQuests("2026-03-09", 1)).find((q) => q.slug === "run")!;
    await s.completeQuest(dsa.id, { type: "run_entry", km: 3, minutes: 20 }, "2026-03-09");
    expect(s.events[0].detail).toEqual({});
  });
  it("a record only counts against earlier workouts, never against itself", async () => {
    const q = await gymOn("2026-03-09");
    await s.completeQuest(q.id, workout(100), "2026-03-09");
    expect(s.events[0].detail).toMatchObject({ prs: 0 });
  });
});
