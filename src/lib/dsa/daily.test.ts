import { describe, expect, it } from "vitest";
import type { Attempt } from "./attempts";
import { bonusSlot, dailyPlan } from "./daily";
import { DSA_DAILY_RESULTS, DSA_RESULTS, NEW_RESULTS, type DsaResult, type DsaSlot } from "./config";
import { nextUnsolved } from "./order";
import { dsaView } from "./state";
import { DSA_ROADMAP, findItem } from "@/lib/roadmap";

const TODAY = "2026-03-10";
const D = { yesterday: "2026-03-09", two: "2026-03-08", four: "2026-03-06", seven: "2026-03-03", eight: "2026-03-02" };
const practice = DSA_ROADMAP.stages.flatMap((s) => s.topics).flatMap((t) => t.items).filter((i) => i.kind === "practice");
const byDifficulty = (d: string | undefined, n: number) => practice.filter((i) => i.difficulty === d).slice(0, n).map((i) => i.id);
const [HARD] = byDifficulty("hard", 1);
const [MED] = byDifficulty("medium", 1);
const [EASY, EASY2] = byDifficulty("easy", 2);
const [UNRATED] = byDifficulty(undefined, 1);
let seq = 0;
const A = (problemId: string, day: string, result: DsaResult = "alone", slot: DsaSlot | null = null): Attempt => ({
  problemId, day, result, minutes: 12, slot, at: `2026-01-01T00:00:${String(seq++ % 60).padStart(2, "0")}Z`,
});
const plan = (attempts: Attempt[], skips = new Map<string, string>()) =>
  dailyPlan(DSA_ROADMAP, attempts, new Set(attempts.map((a) => a.problemId)), skips, TODAY);
const ids = (slots: ReturnType<typeof plan>) => slots.map((s) => s.problem?.item.id);
const pendingOf = (slots: ReturnType<typeof plan>) => slots.filter((s) => !s.done);
const firstNew = (n: number, solved: string[] = []) => nextUnsolved(DSA_ROADMAP, new Set(solved), new Map(), n).map((p) => p.item.id);

describe("the holiday plan: 2 new, 2 redo, 1 from memory", () => {
  it("has five slots, and no redo history means every slot is a new problem, in tracker order", () => {
    const p = plan([]);
    expect(p).toHaveLength(DSA_DAILY_RESULTS);
    expect(ids(p)).toEqual(firstNew(5));
    expect(p.map((s) => s.fallback)).toEqual([false, false, true, true, true]);
    expect(p.map((s) => s.label)).toEqual(["New problem", "New problem", ...Array(3).fill("New problem: nothing to redo")]);
    expect(p.every((s) => s.record === "new" && s.results === NEW_RESULTS)).toBe(true);
  });

  it("memory takes the hardest problem from yesterday; redo slot 1 takes the one that needed the most help; slot 2 comes from 2 to 7 days ago", () => {
    const attempts = [
      A(HARD, D.yesterday, "alone"),
      A(EASY, D.yesterday, "solution"),
      A(UNRATED, D.yesterday, "hints"),
      A(MED, D.four, "alone"),
      A(EASY2, D.eight, "solution"), // too old for the 2 to 7 day slot
    ];
    const p = plan(attempts);
    const [n1, n2, redoY, redoW, mem] = p;
    expect([n1.kind, n2.kind, redoY.kind, redoW.kind, mem.kind]).toEqual(["new", "new", "redo-recent", "redo-window", "memory"]);
    expect(mem.problem!.item.id).toBe(HARD);
    expect(redoY.problem!.item.id).toBe(EASY); // saw the solution beats hints
    expect(redoW.problem!.item.id).toBe(MED);
    expect([redoY, redoW, mem].some((s) => s.fallback)).toBe(false);
    expect(ids(p).slice(0, 2)).toEqual(firstNew(2, attempts.map((a) => a.problemId)));
  });

  it("offers all four results on redo and memory slots, and only three on a new problem", () => {
    const p = plan([A(HARD, D.yesterday), A(EASY, D.yesterday), A(MED, D.four)]);
    expect(p.map((s) => s.results.length)).toEqual([3, 3, 4, 4, 4]);
    expect(p[2].results).toEqual(DSA_RESULTS);
    expect(p[0].results).not.toContain("memory");
    expect(p.map((s) => s.record)).toEqual(["new", "new", "redo", "redo", "memory"]);
  });

  it("within 2 to 7 days it prefers hints or the solution, then the older one", () => {
    const p = plan([A(MED, D.two, "alone"), A(EASY, D.four, "hints"), A(EASY2, D.seven, "solution"), A(UNRATED, D.seven, "alone")]);
    const w = p.find((s) => s.kind === "redo-window")!;
    expect(w.problem!.item.id).toBe(EASY2);
    const w2 = plan([A(MED, D.two, "alone"), A(UNRATED, D.seven, "alone")]).find((s) => s.kind === "redo-window")!;
    expect(w2.problem!.item.id).toBe(UNRATED); // equal need: the one not seen for longest
  });

  it("includes day 2 and day 7 but not day 8 or today's own attempts", () => {
    // Something from yesterday is there too, so redo slot 1 and the memory slot are taken and only the window slot can use MED.
    const only = (day: string) => plan([A(EASY, D.yesterday), A(MED, day)]).find((s) => s.kind === "redo-window");
    expect(only(D.two)).toBeDefined();
    expect(only(D.seven)).toBeDefined();
    expect(only(D.eight)).toBeUndefined();
    expect(only(TODAY)).toBeUndefined();
  });

  it("falls back to a new problem only for the slot that has nothing: one problem yesterday feeds memory, so redo slot 1 is new", () => {
    const p = plan([A(MED, D.yesterday)]);
    expect(p.map((s) => [s.kind, s.fallback])).toEqual([["new", false], ["new", false], ["new", true], ["new", true], ["memory", false]]);
    expect(p[4].problem!.item.id).toBe(MED);
    expect(new Set(ids(p)).size).toBe(5);
  });

  it("never serves the same problem twice in a day, and never a solved problem as a new one", () => {
    const attempts = [A(HARD, D.yesterday), A(EASY, D.yesterday), A(MED, D.four)];
    const p = plan(attempts);
    expect(new Set(ids(p)).size).toBe(5);
    for (const s of p.filter((x) => x.kind === "new")) expect(attempts.map((a) => a.problemId)).not.toContain(s.problem!.item.id);
  });
});

describe("redo slot 1 uses the most recent day with logged problems, not strictly yesterday", () => {
  const label = (slots: ReturnType<typeof plan>) => slots[2].label;
  it("is yesterday's problem when you practised yesterday", () => {
    const p = plan([A(EASY, D.yesterday, "hints"), A(HARD, D.yesterday, "alone"), A(MED, D.four, "solution")]);
    expect(p[2].kind).toBe("redo-recent");
    expect(label(p)).toBe("Redo from yesterday");
    expect(p[2].problem!.item.id).toBe(EASY);
  });
  it("is the last day you practised after a break, and says how long ago", () => {
    // Nothing yesterday or the day before. Last session was 4 days ago, with two problems.
    const p = plan([A(MED, D.four, "alone"), A(EASY, D.four, "solution")]);
    expect(p[2].fallback).toBe(false);
    expect(p[2].problem!.item.id).toBe(EASY); // the one that needed the most help
    expect(label(p)).toBe("Redo from 4 days ago");
    expect(p[2].results).toEqual(DSA_RESULTS);
    expect(p[2].record).toBe("redo");
  });
  it("is not limited to the 2 to 7 day window: a session from a month ago still counts", () => {
    const p = plan([A(MED, "2026-02-05", "hints"), A(EASY, "2026-02-05", "alone")]);
    expect(p[4].problem!.item.id).toBe(MED); // memory takes the harder one
    expect(p[2].fallback).toBe(false);
    expect(p[2].problem!.item.id).toBe(EASY);
    expect(label(p)).toBe("Redo from 33 days ago");
  });
  it("leaves the window slot to another problem, and never serves one problem twice", () => {
    const p = plan([A(MED, D.four, "alone"), A(EASY, D.four, "solution"), A(UNRATED, D.seven, "alone")]);
    expect(p[2].problem!.item.id).toBe(EASY);
    expect(p[3].kind).toBe("redo-window");
    expect(p[3].problem!.item.id).toBe(UNRATED); // same need as MED, but not seen for longer
    expect(new Set(ids(p)).size).toBe(5);
  });
  it("memory uses the same most recent day, taking its hardest problem, and redo slot 1 takes another from that day", () => {
    const p = plan([A(MED, D.four, "hints"), A(HARD, D.four, "alone"), A(EASY, D.four, "solution")]);
    expect(p[4].kind).toBe("memory");
    expect(p[4].fallback).toBe(false);
    expect(p[4].problem!.item.id).toBe(HARD);
    expect(p[4].label).toBe("From memory: hardest of 4 days ago");
    expect(p[2].problem!.item.id).toBe(EASY); // the most help of what is left
    expect(p[2].label).toBe("Redo from 4 days ago");
    expect(p[4].results).toEqual(DSA_RESULTS);
    expect(p[4].record).toBe("memory");
  });
  it("keeps saying 'yesterday' when that is the day", () => {
    expect(plan([A(HARD, D.yesterday), A(EASY, D.yesterday)])[4].label).toBe("From memory: hardest of yesterday");
  });
  it("with one problem on the most recent day, memory takes it and redo slot 1 becomes a new problem", () => {
    const p = plan([A(MED, D.four, "alone")]);
    expect(p[4].problem!.item.id).toBe(MED);
    expect(p[4].fallback).toBe(false);
    expect(p[2].fallback).toBe(true);
  });
  it("does not move the memory slot to an older day as you log it", () => {
    const history = [A(HARD, D.four, "alone"), A(EASY, D.eight, "solution")];
    const before = plan(history);
    const mem = A(before[4].problem!.item.id, TODAY, "memory", "memory");
    const after = plan([...history, mem]);
    expect(after[0].done?.problemId).toBe(HARD);
    expect(pendingOf(after).some((s) => s.kind === "memory")).toBe(false);
  });
  it("does not move to an older day as you log today's redo problems", () => {
    const history = [A(EASY, D.four, "solution"), A(MED, D.four, "alone"), A(HARD, D.eight, "solution")];
    const before = plan(history);
    const logged = A(before[2].problem!.item.id, TODAY, "alone", "redo");
    const after = plan([...history, logged]);
    expect(after[0].done?.problemId).toBe(logged.problemId);
    expect(pendingOf(after).every((s) => s.problem?.item.id !== logged.problemId)).toBe(true);
    expect(pendingOf(after).filter((s) => s.kind === "redo-recent")).toHaveLength(0); // slot 1 is done, it does not reappear
  });
});
describe("any order, and the plan does not shuffle as you log", () => {
  const history = [A(HARD, D.yesterday, "alone"), A(EASY, D.yesterday, "solution"), A(MED, D.four, "hints")];
  it("keeps the rest of the plan the same after any one slot is logged", () => {
    const before = plan(history);
    for (const [i, rec] of [[0, "new"], [2, "redo"], [3, "redo"], [4, "memory"]] as const) {
      const logged = A(before[i].problem!.item.id, TODAY, "alone", rec);
      const after = plan([...history, logged]);
      expect(after[0].done?.problemId, `slot ${i}`).toBe(logged.problemId);
      expect(ids(pendingOf(after)).sort(), `slot ${i}`).toEqual(ids(before).filter((id) => id !== logged.problemId).sort());
    }
  });
  it("puts logged slots first, then the ones still to do, until all five are logged", () => {
    let attempts = [...history];
    const order = [4, 0, 3, 1, 2]; // memory first, then a new one, then the redo from 2-7 days...
    const first = plan(attempts);
    const picked = order.map((i) => ({ id: first[i].problem!.item.id, rec: first[i].record }));
    picked.forEach((x, n) => {
      attempts = [...attempts, A(x.id, TODAY, "alone", x.rec)];
      const p = plan(attempts);
      expect(p.filter((s) => s.done)).toHaveLength(n + 1);
      expect(pendingOf(p)).toHaveLength(DSA_DAILY_RESULTS - n - 1);
    });
    expect(plan(attempts).every((s) => s.done)).toBe(true);
  });
  it("counts a fallback saved as 'new' toward the five, so five new results end the day with nothing more to do", () => {
    let attempts: Attempt[] = [];
    for (let n = 0; n < 5; n++) {
      const next = pendingOf(plan(attempts))[0];
      attempts = [...attempts, A(next.problem!.item.id, TODAY, "alone", next.record)];
    }
    expect(attempts.every((a) => a.slot === "new")).toBe(true);
    expect(pendingOf(plan(attempts))).toHaveLength(0);
  });
  it("skipping a new problem replaces it, and it goes to the end of its topic", () => {
    const [a] = firstNew(1);
    const p = plan([], new Map([[a, TODAY]]));
    expect(ids(p)).not.toContain(a);
    expect(p).toHaveLength(5);
  });
  it("ignores the redo bonus quest's results: they do not count toward the five", () => {
    const attempts = [...history, A(MED, TODAY, "alone", "bonus")];
    expect(plan(attempts).filter((s) => s.done)).toHaveLength(0);
  });
  it("treats an old row with no slot as a new problem when it is a first attempt", () => {
    const [a] = firstNew(1);
    const p = plan([A(a, TODAY, "alone", null)]);
    expect(p[0].done?.problemId).toBe(a);
    expect(p[0].kind).toBe("new");
  });
});

describe("the view and the bonus slot", () => {
  it("the card's current problem is the first slot still to do, and the view carries the plan", () => {
    const v = dsaView(DSA_ROADMAP, [], [], TODAY);
    expect(v.plan).toHaveLength(5);
    expect(v.current?.item.id).toBe(firstNew(1)[0]);
    const rows = [{ problemId: firstNew(1)[0], day: TODAY, result: "alone" as const, minutes: 12, skipped: false, slot: "new" as const }];
    const v2 = dsaView(DSA_ROADMAP, [], rows, TODAY);
    expect(v2.current?.item.id).toBe(firstNew(2)[1]);
    expect(v2.todaysDsa).toHaveLength(1);
  });
  it("a redo bonus result does not appear in the daily quest's results, and the reverse", () => {
    const rows = [
      { problemId: "dsa-30", day: D.eight, result: "solution" as const, minutes: 12, skipped: false, slot: "new" as const },
      { problemId: "dsa-30", day: TODAY, result: "memory" as const, minutes: 6, skipped: false, slot: "bonus" as const },
    ];
    const v = dsaView(DSA_ROADMAP, [], rows, TODAY);
    expect(v.todaysRedo.map((a) => a.problemId)).toEqual(["dsa-30"]);
    expect(v.todaysDsa).toHaveLength(0);
  });
  it("the bonus slot offers all four results and records as bonus-capable redo", () => {
    const f = findItem(DSA_ROADMAP, "dsa-30")!;
    const s = bonusSlot({ item: f.item, stage: f.stage, topic: f.topic });
    expect(s.results).toEqual(DSA_RESULTS);
  });
});
