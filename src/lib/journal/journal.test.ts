import { describe, expect, it } from "vitest";
import { resetCount, saveBasics, undoReset } from "./actions";
import { BADGE_DAYS, INSIGHTS_MIN_ENTRIES, PIN_ITERATIONS, UNDO_MINUTES, WAIT_CHOICES, WAIT_MINUTES } from "./config";
import { computeInsights } from "./insights";
import { hashPin, isValidPin, verifyPin } from "./pin";
import { EMPTY_JOURNAL, entryTagsSchema, parseJournalData, type JournalData, type JournalEntry, type JournalState } from "./schema";
import { afterReset, afterUndo, badges, bestStreak, currentStreak, resetTags, startDayProblem, undoable, undoMsLeft } from "./streak";

const TODAY = "2026-03-11";
const data = (over: Partial<JournalData> = {}): JournalData => ({ ...EMPTY_JOURNAL, startDay: "2026-03-01", ...over });
const entry = (id: string, at: string, over: Partial<JournalEntry["tags"]> = {}): JournalEntry => ({ id, occurredAt: at, tags: { streak: 3, ...over } });

describe("the rules in one place", () => {
  it("has badges at 7, 30 and 90 days, patterns from 5 entries, and a 5 minute undo", () => {
    expect([...BADGE_DAYS]).toEqual([7, 30, 90]);
    expect(INSIGHTS_MIN_ENTRIES).toBe(5);
    expect(UNDO_MINUTES).toBe(5);
  });
  it("offers a wait of 10 to 15 minutes", () => {
    expect(WAIT_MINUTES).toEqual({ min: 10, max: 15 });
    expect([...WAIT_CHOICES].every((m) => m >= 10 && m <= 15)).toBe(true);
    expect(Math.min(...WAIT_CHOICES)).toBe(10);
    expect(Math.max(...WAIT_CHOICES)).toBe(15);
  });
});

describe("the count", () => {
  it("is day 0 on the start day and counts whole days after it", () => {
    expect(currentStreak(data({ startDay: TODAY }), TODAY)).toBe(0);
    expect(currentStreak(data({ startDay: "2026-03-10" }), TODAY)).toBe(1);
    expect(currentStreak(data({ startDay: "2025-12-11" }), TODAY)).toBe(90);
  });
  it("is 0 when nothing is set up, and never negative", () => {
    expect(currentStreak(data({ startDay: null }), TODAY)).toBe(0);
    expect(currentStreak(data({ startDay: "2026-03-20" }), TODAY)).toBe(0);
  });
  it("keeps the longest finished one as the best, unless the current one is longer", () => {
    expect(bestStreak(data({ best: 20 }), TODAY)).toBe(20);
    expect(bestStreak(data({ best: 3 }), TODAY)).toBe(10);
  });
  it("is a plain number of days, so nothing here touches XP, the gate or penalties", () => {
    expect(typeof currentStreak(data(), TODAY)).toBe("number");
  });
});

describe("badges at 7, 30 and 90 days", () => {
  const at = (days: number, best = 0) => badges(data({ startDay: new Date(Date.UTC(2026, 2, 11) - days * 86_400_000).toISOString().slice(0, 10), best }), TODAY);
  it("are earned the day the count reaches them, not before", () => {
    expect(at(6).map((b) => b.earned)).toEqual([false, false, false]);
    expect(at(7).map((b) => b.earned)).toEqual([true, false, false]);
    expect(at(29).map((b) => b.earned)).toEqual([true, false, false]);
    expect(at(30).map((b) => b.earned)).toEqual([true, true, false]);
    expect(at(89).map((b) => b.earned)).toEqual([true, true, false]);
    expect(at(90).map((b) => b.earned)).toEqual([true, true, true]);
  });
  it("stay earned after a reset, because they follow the best count", () => {
    expect(at(2, 35).map((b) => b.earned)).toEqual([true, true, false]);
  });
  it("say how many days are to go", () => {
    expect(at(2).map((b) => b.toGo)).toEqual([5, 28, 88]);
  });
});

describe("the start day", () => {
  it("accepts today and any earlier day", () => {
    expect(startDayProblem(TODAY, TODAY)).toBeNull();
    expect(startDayProblem("2020-01-01", TODAY)).toBeNull();
  });
  it("refuses a future day and anything that is not a date", () => {
    expect(startDayProblem("2026-03-12", TODAY)).toMatch(/future/);
    expect(startDayProblem("", TODAY)).toMatch(/date/i);
    expect(startDayProblem("soon", TODAY)).toMatch(/date/i);
    expect(startDayProblem("2026-13-45", TODAY)).toMatch(/date/i);
  });
});

describe("resetting and undoing", () => {
  it("starts again today and keeps the finished count as the best when it was the longest", () => {
    expect(afterReset(data({ startDay: "2026-02-19", best: 4 }), TODAY)).toMatchObject({ startDay: TODAY, best: 20 });
    expect(afterReset(data({ startDay: "2026-03-09", best: 40 }), TODAY)).toMatchObject({ startDay: TODAY, best: 40 });
  });
  it("saves what Undo needs: the old start day and best", () => {
    const d = data({ startDay: "2026-02-19", best: 4 });
    expect(resetTags(d, TODAY, { mood: "tired" })).toEqual({ mood: "tired", streak: 20, before: { start: "2026-02-19", best: 4 } });
  });
  it("puts the old numbers back exactly", () => {
    const d = data({ startDay: "2026-02-19", best: 4, why: "keep", pin: { salt: "aaaaaaaa", hash: "bbbbbbbb", iterations: 1 } });
    const e = { id: "1", occurredAt: "2026-03-11T10:00:00Z", tags: resetTags(d, TODAY) };
    expect(afterUndo(afterReset(d, TODAY), e)).toEqual(d);
  });
  it("can undo only the newest entry, and only for five minutes", () => {
    const old = entry("old", "2026-03-11T09:00:00Z", { before: { start: null, best: 0 } });
    const fresh = entry("fresh", "2026-03-11T10:00:00Z", { before: { start: "2026-03-01", best: 2 } });
    const t = (min: number) => Date.parse("2026-03-11T10:00:00Z") + min * 60_000;
    expect(undoable([old, fresh], t(0))?.id).toBe("fresh");
    expect(undoable([fresh, old], t(4.9))?.id).toBe("fresh");
    expect(undoable([old, fresh], t(5))).toBeNull();
    expect(undoMsLeft(fresh, t(1))).toBe(4 * 60_000);
    expect(undoMsLeft(fresh, t(9))).toBe(0);
  });
  it("cannot undo an entry that has no saved numbers", () => {
    expect(undoable([entry("x", "2026-03-11T10:00:00Z")], Date.parse("2026-03-11T10:00:30Z"))).toBeNull();
  });
});

function fakeStore() {
  const calls: string[] = [];
  const store = {
    entries: [] as JournalEntry[],
    data: null as JournalData | null,
    failSave: false,
    failDelete: false,
    async addJournalEntry(i: { occurredAt: string; tags: JournalEntry["tags"] }) {
      calls.push("add");
      const e = { id: `e${store.entries.length + 1}`, ...i };
      store.entries.push(e);
      return e;
    },
    async saveJournalData(d: JournalData) {
      calls.push("save");
      if (store.failSave) throw new Error("save failed");
      store.data = d;
    },
    async deleteJournalEntry(id: string) {
      calls.push("delete");
      if (store.failDelete) throw new Error("delete failed");
      store.entries = store.entries.filter((e) => e.id !== id);
    },
  };
  return { store, calls };
}
const stateOf = (d: JournalData, entries: JournalEntry[] = []): JournalState => ({ data: d, entries });

describe("actions", () => {
  const now = new Date("2026-03-11T10:00:00Z");
  it("reset writes the entry first, then the new start day", async () => {
    const { store, calls } = fakeStore();
    const next = await resetCount(store, stateOf(data({ startDay: "2026-03-01" })), TODAY, now, { trigger: "idle time" });
    expect(calls).toEqual(["add", "save"]);
    expect(next.data).toMatchObject({ startDay: TODAY, best: 10 });
    expect(next.entries).toHaveLength(1);
    expect(next.entries[0].tags).toMatchObject({ trigger: "idle time", streak: 10 });
  });
  it("takes the entry back out if the new start day cannot be saved, so the two never disagree", async () => {
    const { store, calls } = fakeStore();
    store.failSave = true;
    await expect(resetCount(store, stateOf(data()), TODAY, now)).rejects.toThrow("save failed");
    expect(calls).toEqual(["add", "save", "delete"]);
    expect(store.entries).toEqual([]);
  });
  it("undo restores the numbers, then removes the entry", async () => {
    const { store, calls } = fakeStore();
    const before = stateOf(data({ startDay: "2026-03-01", best: 2 }));
    const reset = await resetCount(store, before, TODAY, now);
    calls.length = 0;
    const undone = await undoReset(store, reset, new Date(now.getTime() + 60_000));
    expect(calls).toEqual(["save", "delete"]);
    expect(undone.data).toEqual(before.data);
    expect(undone.entries).toEqual([]);
  });
  it("undo puts the reset back if the entry cannot be removed", async () => {
    const { store } = fakeStore();
    const reset = await resetCount(store, stateOf(data({ startDay: "2026-03-01" })), TODAY, now);
    store.failDelete = true;
    await expect(undoReset(store, reset, new Date(now.getTime() + 60_000))).rejects.toThrow("delete failed");
    expect(store.data).toEqual(reset.data);
  });
  it("undo is refused after five minutes", async () => {
    const { store, calls } = fakeStore();
    const reset = await resetCount(store, stateOf(data()), TODAY, now);
    calls.length = 0;
    await expect(undoReset(store, reset, new Date(now.getTime() + 5 * 60_000))).rejects.toThrow(/too late/i);
    expect(calls).toEqual([]);
  });
  it("saving the reason and start day keeps the PIN and the best", async () => {
    const { store } = fakeStore();
    const pin = { salt: "aaaaaaaa", hash: "bbbbbbbb", iterations: 1 };
    const next = await saveBasics(store, stateOf(data({ best: 9, pin })), { why: "my reason", startDay: "2026-02-01" });
    expect(next.data).toMatchObject({ why: "my reason", startDay: "2026-02-01", best: 9, pin });
  });
  it("only ever calls the journal's own storage methods: no quest, XP, streak or penalty method is reachable", async () => {
    const { store } = fakeStore();
    const spy = new Proxy(store, { get: (t, k) => { if (!(k in t)) throw new Error(`unexpected call to ${String(k)}`); return Reflect.get(t, k); } });
    await resetCount(spy, stateOf(data()), TODAY, now);
    await saveBasics(spy, stateOf(data()), { why: "", startDay: TODAY });
  });
});

describe("patterns", () => {
  const at = (hour: number, day = 11, over: Partial<JournalEntry["tags"]> = {}) => entry(`${hour}-${day}`, new Date(2026, 2, day, hour, 0).toISOString(), over);
  it("are hidden below five entries", () => {
    expect(computeInsights([at(1), at(2), at(3), at(4)])).toBeNull();
    expect(computeInsights([])).toBeNull();
  });
  it("appear at five, counting time of day, weekday, tags and the average count", () => {
    const i = computeInsights([
      at(1, 11, { mood: "bored", streak: 2 }),
      at(2, 12, { mood: "bored", trigger: "phone", streak: 4 }),
      at(14, 13, { mood: "tired", place: "home", streak: 6 }),
      at(20, 14, { trigger: "phone", streak: 8 }),
      at(23, 15, { streak: 10 }),
    ])!;
    expect(i.entries).toBe(5);
    expect(i.byTime.map((c) => c.count)).toEqual([2, 0, 1, 2]);
    expect(i.byTag.mood).toEqual([{ label: "bored", count: 2 }, { label: "tired", count: 1 }]);
    expect(i.byTag.trigger).toEqual([{ label: "phone", count: 2 }]);
    expect(i.byTag.place).toEqual([{ label: "home", count: 1 }]);
    expect(i.averageStreak).toBe(6);
    expect(i.byWeekday.reduce((n, c) => n + c.count, 0)).toBe(5);
  });
});

describe("the PIN", () => {
  it("accepts 4 to 6 digits and nothing else", () => {
    for (const ok of ["7305", "73051", "730518"]) expect(isValidPin(ok), ok).toBe(true);
    for (const bad of ["", "730", "7305186", "73a5", "73 05", "７３０５"]) expect(isValidPin(bad), bad).toBe(false);
  });
  it("stores a salted slow hash, never the PIN", async () => {
    const r = await hashPin("4821");
    expect(r.iterations).toBe(PIN_ITERATIONS);
    expect(JSON.stringify(r)).not.toContain("4821");
    expect(r.salt.length).toBeGreaterThanOrEqual(16);
  });
  it("gives the same PIN a different salt and hash each time", async () => {
    const [a, b] = await Promise.all([hashPin("4821", 1000), hashPin("4821", 1000)]);
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
  });
  it("accepts the right PIN and rejects a wrong one", async () => {
    const r = await hashPin("4821", 1000);
    expect(await verifyPin("4821", r)).toBe(true);
    expect(await verifyPin("4822", r)).toBe(false);
    expect(await verifyPin("", r)).toBe(false);
    expect(await verifyPin("48210000", r)).toBe(false);
  });
  it("uses the iteration count stored with the PIN, so it can be raised later", async () => {
    const old = await hashPin("4821", 1000);
    expect(await verifyPin("4821", old)).toBe(true);
    expect(await verifyPin("4821", { ...old, iterations: 2000 })).toBe(false);
  });
  it("treats a damaged record as a wrong PIN instead of crashing", async () => {
    expect(await verifyPin("4821", { salt: "%%%%%%%%", hash: "!!!!!!!!", iterations: 1000 })).toBe(false);
  });
});

describe("what is read from the database", () => {
  it("fills in defaults for an empty or damaged value", () => {
    expect(parseJournalData({})).toEqual(EMPTY_JOURNAL);
    expect(parseJournalData(null)).toEqual(EMPTY_JOURNAL);
    expect(parseJournalData("junk")).toEqual(EMPTY_JOURNAL);
    expect(parseJournalData({ startDay: "nope", best: -4, why: 5, pin: { salt: 1 } })).toEqual(EMPTY_JOURNAL);
  });
  it("keeps good values and drops only the bad one", () => {
    expect(parseJournalData({ why: "x", startDay: "2026-03-01", best: 4, pin: "bad" })).toEqual({ why: "x", startDay: "2026-03-01", best: 4, pin: null });
  });
  it("accepts only the fixed tag choices, so no free text can be stored in an entry", () => {
    expect(entryTagsSchema.safeParse({ streak: 1, mood: "bored" }).success).toBe(true);
    expect(entryTagsSchema.safeParse({ streak: 1, mood: "a long private sentence" }).success).toBe(false);
    expect(entryTagsSchema.safeParse({ streak: 1, trigger: "text" }).success).toBe(false);
  });
});

