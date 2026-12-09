import { describe, expect, it } from "vitest";
import { createPlayer } from "@/lib/engine";
import { checkImport } from "./export";

const base = () => ({
  version: 1,
  exportedAt: "2026-03-02T10:00:00Z",
  player: createPlayer(),
  quests: [
    {
      day: "2026-03-02",
      slug: "gym",
      title: "Gym",
      stat: "str",
      xp: 45,
      required: true,
      proofType: "workout_log",
      params: { target: 1, unit: "workout" },
      completedAt: "2026-03-02T09:00:00Z",
      proof: { type: "workout_log", exercises: [{ name: "Squat", sets: [{ reps: 5, weightKg: 60 }] }] },
    },
  ],
  xpEvents: [{ day: "2026-03-02", amount: 45, reason: "quest", questSlug: "gym" }],
  weeklyReviews: [],
});

describe("checkImport", () => {
  it("accepts a valid backup", () => {
    expect(checkImport(base()).ok).toBe(true);
  });
  it("rejects garbage and wrong versions", () => {
    expect(checkImport(null).ok).toBe(false);
    expect(checkImport({ ...base(), version: 9 }).ok).toBe(false);
  });
  it("rejects a completed quest whose proof is invalid", () => {
    const f = base();
    f.quests[0].proof = { type: "workout_log", exercises: [] } as never;
    const r = checkImport(f);
    expect(r).toEqual({ ok: false, error: "Invalid proof in completed quest 2026-03-02/gym" });
  });
  it("rejects unknown proof types and duplicate quests", () => {
    const f = base();
    f.quests[0].proofType = "teleport";
    expect(checkImport(f).ok).toBe(false);
    const g = base();
    g.quests.push({ ...g.quests[0] });
    expect(checkImport(g)).toEqual({ ok: false, error: "Duplicate quest 2026-03-02/gym" });
  });
  it("rejects an unknown stat", () => {
    const f = base();
    f.quests[0].stat = "luck" as never;
    expect(checkImport(f).ok).toBe(false);
  });
});
describe("checkImport: DSA progress (migrations 0007 and 0008)", () => {
  const withRows = (rows: object[]) => ({ ...base(), dsaProgress: rows });
  const r = (over: Record<string, unknown> = {}) => ({ problemId: "dsa-3", day: "2026-03-01", result: "alone", minutes: 12, skipped: false, slot: "new", ...over });
  const err = (rows: object[]) => {
    const c = checkImport(withRows(rows));
    return c.ok ? null : c.error;
  };
  it("accepts a backup with no DSA rows, and one from before 0008 where rows have no slot", () => {
    expect(checkImport(base()).ok).toBe(true);
    const old = { problemId: "dsa-3", day: "2026-03-01", result: "alone", minutes: 12, skipped: false };
    const c = checkImport(withRows([old]));
    expect(c.ok && c.file.dsaProgress[0].slot).toBeNull();
  });
  it("accepts all four results, and a skip with no result, minutes or slot", () => {
    expect(err([r(), r({ problemId: "dsa-4", result: "hints" }), r({ problemId: "dsa-5", result: "solution", minutes: 5 })])).toBeNull();
    expect(err([r({ result: "memory", minutes: 5, slot: "memory" })])).toBeNull();
    expect(err([{ problemId: "dsa-3", day: "2026-03-01", result: null, minutes: null, skipped: true, slot: null }])).toBeNull();
  });
  it("applies the minimum for each result: 10 for alone and hints, 5 for solution and memory", () => {
    expect(err([r({ result: "alone", minutes: 9 })])).toMatch(/under 10 minutes/);
    expect(err([r({ result: "hints", minutes: 9 })])).toMatch(/under 10 minutes/);
    expect(err([r({ result: "solution", minutes: 4 })])).toMatch(/under 5 minutes/);
    expect(err([r({ result: "memory", minutes: 4, slot: "redo" })])).toMatch(/under 5 minutes/);
  });
  it("refuses 'from memory' on a new problem, like the database", () => {
    expect(err([r({ result: "memory", minutes: 6, slot: "new" })])).toMatch(/from memory on a new problem/);
    expect(err([r({ result: "memory", minutes: 6, slot: null })])).toMatch(/from memory on a new problem/);
  });
  it("refuses an unknown result or slot", () => {
    expect(err([r({ result: "bogus" })])).not.toBeNull();
    expect(err([r({ slot: "bogus" })])).not.toBeNull();
  });
  it("refuses the same problem twice on one day, and two skips on one day", () => {
    expect(err([r(), r({ result: "hints" })])).toMatch(/logged twice/);
    const skip = (id: string) => ({ problemId: id, day: "2026-03-01", result: null, minutes: null, skipped: true, slot: null });
    expect(err([skip("dsa-3"), skip("dsa-4")])).toMatch(/More than one skip/);
    expect(err([{ ...skip("dsa-3"), slot: "new" }])).toMatch(/has a result/);
  });
  it("keeps the slot when a backup is read", () => {
    const c = checkImport(withRows([r({ result: "memory", minutes: 6, slot: "memory" })]));
    expect(c.ok && c.file.dsaProgress[0]).toMatchObject({ result: "memory", slot: "memory" });
  });
});
describe("checkImport: Journal", () => {
  const journal = (over: Record<string, unknown> = {}) => ({
    why: "my reason",
    startDay: "2026-03-01",
    best: 12,
    entries: [{ occurredAt: "2026-03-05T21:30:00.000Z", tags: { streak: 4, mood: "tired", before: { start: "2026-03-01", best: 0 } } }],
    ...over,
  });
  const check = (j: unknown) => checkImport({ ...base(), journal: j });
  it("accepts a backup with no Journal, which leaves the current one alone", () => {
    const c = checkImport(base());
    expect(c.ok && c.file.journal).toBeNull();
  });
  it("accepts a Journal with entries and keeps the tags", () => {
    const c = check(journal());
    expect(c.ok && c.file.journal?.entries[0].tags).toMatchObject({ streak: 4, mood: "tired" });
  });
  it("never carries a PIN: one in the file is dropped", () => {
    const c = check({ ...journal(), pin: { salt: "aaaaaaaa", hash: "bbbbbbbb", iterations: 1 } });
    expect(c.ok && JSON.stringify(c.file.journal)).not.toContain("salt");
  });
  it("refuses a made-up time, a made-up start day and free text in a tag", () => {
    const bad = (j: unknown) => {
      const c = check(j);
      return c.ok ? null : c.error;
    };
    expect(bad(journal({ entries: [{ occurredAt: "2026-99-99T99:00:00Z", tags: { streak: 1 } }] }))).toMatch(/invalid time/);
    expect(bad(journal({ startDay: "2026-13-45" }))).toMatch(/not a date/);
    expect(bad(journal({ entries: [{ occurredAt: "2026-03-05T21:30:00Z", tags: { streak: 1, mood: "a private sentence" } }] }))).not.toBeNull();
    expect(bad(journal({ why: "x".repeat(201) }))).not.toBeNull();
  });
});
