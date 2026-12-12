import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPlayer } from "@/lib/engine";
import { validProofFor } from "@/test/proofs";
import { starterRoutine } from "@/lib/gym/starters";
import { SupabaseStorage } from "./supabase";

const env = process.env;
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const creds = {
  a: { email: env.TEST_USER_A_EMAIL, password: env.TEST_USER_A_PASSWORD },
  b: { email: env.TEST_USER_B_EMAIL, password: env.TEST_USER_B_PASSWORD },
};
const configured = Boolean(url && key && creds.a.email && creds.a.password && creds.b.email && creds.b.password);

// A day far in the future so test rows never mix with real play. Cleaned up after.
const DAY = "2099-01-01";
const TABLES_WITH_USER_ID = [
  "players", "stats", "streaks", "rest_tokens", "quests", "quest_completions",
  "xp_events", "weekly_reviews", "routines", "workouts", "clean_streak", "relapse_log",
];

/** Removes everything a test run created. XP history survives quest deletion by design. */
async function clean(s: { db: SupabaseClient; id: string }) {
  await s.db.from("xp_events").delete().eq("user_id", s.id).eq("day", DAY);
  await s.db.from("quests").delete().eq("user_id", s.id).eq("day", DAY);
  await s.db.from("dsa_progress").delete().eq("user_id", s.id).gte("day", "2099-01-01"); // errors harmlessly before 0007
  // The test users have no real Journal, so everything in it is test data.
  await s.db.from("relapse_log").delete().eq("user_id", s.id);
  await s.db.from("clean_streak").delete().eq("user_id", s.id);
}

async function signIn(who: "a" | "b"): Promise<{ db: SupabaseClient; id: string }> {
  const db = createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.auth.signInWithPassword({
    email: creds[who].email!,
    password: creds[who].password!,
  });
  if (error || !data.user) throw new Error(`Test user ${who.toUpperCase()} sign-in failed: ${error?.message}`);
  return { db, id: data.user.id };
}

describe.skipIf(!configured)("Supabase live: RLS isolation and storage contract", () => {
  let A: { db: SupabaseClient; id: string };
  let B: { db: SupabaseClient; id: string };
  let storageA: SupabaseStorage;
  let storageB: SupabaseStorage;
  let anon: SupabaseClient;

  beforeAll(async () => {
    A = await signIn("a");
    B = await signIn("b");
    storageA = new SupabaseStorage(A.db, A.id);
    storageB = new SupabaseStorage(B.db, B.id);
    anon = createClient(url!, key!, { auth: { persistSession: false } });
    for (const s of [A, B]) {
      await clean(s);
    }
  });

  afterAll(async () => {
    for (const s of [A, B]) {
      if (s) await clean(s);
    }
  });

  describe("RLS", () => {
    it("signed-out visitors cannot read any table", async () => {
      for (const t of TABLES_WITH_USER_ID) {
        const r = await anon.from(t).select("*").limit(1);
        expect(r.data ?? [], `anon read of ${t}`).toEqual([]);
      }
    });

    it("user B cannot see user A's rows in any table", async () => {
      await storageA.ensureDailyQuests(DAY, 1);
      for (const t of TABLES_WITH_USER_ID) {
        const r = await B.db.from(t).select("*").eq("user_id", A.id);
        expect(r.error, `B read of ${t}`).toBeNull();
        expect(r.data, `B read of ${t}`).toEqual([]);
      }
    });

    it("user B cannot update or delete user A's quest", async () => {
      const { data } = await A.db.from("quests").select("id,title").eq("day", DAY).eq("slug", "dsa").single();
      const upd = await B.db.from("quests").update({ title: "hacked" }).eq("id", data!.id).select();
      expect(upd.data).toEqual([]);
      const del = await B.db.from("quests").delete().eq("id", data!.id).select();
      expect(del.data).toEqual([]);
      const after = await A.db.from("quests").select("title").eq("id", data!.id).single();
      expect(after.data!.title).toBe(data!.title);
    });

    it("user B cannot write a row owned by user A", async () => {
      const r = await B.db.from("quests").insert({
        user_id: A.id, day: DAY, slug: "evil", title: "x", stat: "int", xp: 1, proof_type: "check",
      });
      expect(r.error).not.toBeNull();
    });

    it("user B cannot complete user A's quest, even with B's own user_id (migration 0004)", async () => {
      const { data } = await A.db.from("quests").select("id").eq("day", DAY).eq("slug", "ai").single();
      const r = await B.db
        .from("quest_completions")
        .insert({ user_id: B.id, quest_id: data!.id, proof: { type: "check" } });
      expect(r.error).not.toBeNull();
      const ev = await B.db
        .from("xp_events")
        .insert({ user_id: B.id, day: DAY, amount: 5, reason: "quest", quest_id: data!.id });
      expect(ev.error).not.toBeNull();
    });

    it("user B cannot read A's data through the storage layer either", async () => {
      expect(await storageB.ensureDailyQuests(DAY, 1)).toHaveLength(6);
      const exported = await storageB.exportAll();
      // B's export contains only B's quests: A and B both have 6 on DAY, so 6, not 12.
      expect(exported.quests.filter((q) => q.day === DAY)).toHaveLength(6);
    });
  });

  describe("migration 0005 (skipped until it has been run)", () => {
    let ready = false;
    beforeAll(async () => {
      ready = await storageA.hasSchemaV5();
      if (!ready) console.warn("Migration 0005 is not applied: its live tests are skipped.");
      else for (const s of [A, B]) {
        await s.db.from("watch_marks").delete().eq("user_id", s.id);
        await s.db.from("xp_events").delete().eq("user_id", s.id).eq("reason", "penalty").eq("day", DAY);
      }
    });
    afterAll(async () => {
      if (!ready) return;
      for (const s of [A, B]) {
        await s.db.from("watch_marks").delete().eq("user_id", s.id);
        await s.db.from("xp_events").delete().eq("user_id", s.id).eq("reason", "penalty").eq("day", DAY);
      }
    });

    it("saves, lists and removes watched marks", async (ctx) => {
      if (!ready) ctx.skip();
      await storageA.setWatched("_aWbUudZ5Yo", true);
      await storageA.setWatched("YIv_GDxJqbA#19405", true);
      await storageA.setWatched("_aWbUudZ5Yo", true); // again: no duplicate, no error
      expect((await storageA.listWatched()).sort()).toEqual(["YIv_GDxJqbA#19405", "_aWbUudZ5Yo"]);
      await storageA.setWatched("_aWbUudZ5Yo", false);
      expect(await storageA.listWatched()).toEqual(["YIv_GDxJqbA#19405"]);
    });

    it("rejects malformed marks before they reach the database", async (ctx) => {
      if (!ready) ctx.skip();
      for (const bad of ["", "short", "x; drop table players", "_aWbUudZ5Yo#abc"]) {
        await expect(storageA.setWatched(bad, true)).rejects.toThrow(/invalid/i);
      }
    });

    it("keeps one user's marks away from the other", async (ctx) => {
      if (!ready) ctx.skip();
      expect(await storageB.listWatched()).toEqual([]);
      const read = await B.db.from("watch_marks").select("*").eq("user_id", A.id);
      expect(read.data).toEqual([]);
      const write = await B.db.from("watch_marks").insert({ user_id: A.id, mark_key: "AB3J8ufDYHQ" });
      expect(write.error).not.toBeNull();
      const del = await B.db.from("watch_marks").delete().eq("user_id", A.id).select();
      expect(del.data).toEqual([]);
      expect(await storageA.listWatched()).toEqual(["YIv_GDxJqbA#19405"]);
    });

    it("records at most one penalty per day", async (ctx) => {
      if (!ready) ctx.skip();
      expect(await storageA.recordPenalty(DAY, 30)).toBe(true);
      expect(await storageA.recordPenalty(DAY, 45)).toBe(false);
      const ev = await storageA.xpEventsInRange(DAY, DAY);
      expect(ev.filter((e) => e.reason === "penalty")).toEqual([{ day: DAY, amount: -30, reason: "penalty" }]);
    });

    it("keeps the last checked day with the player", async (ctx) => {
      if (!ready) ctx.skip();
      const original = await storageA.loadPlayer();
      await storageA.savePlayer({ ...original, lastCheckedDay: DAY });
      expect((await storageA.loadPlayer()).lastCheckedDay).toBe(DAY);
      await storageA.savePlayer({ ...original, lastCheckedDay: original.lastCheckedDay });
    });

    it("creates a penalty quest on request and lists it first", async (ctx) => {
      if (!ready) ctx.skip();
      const qs = await storageB.ensureDailyQuests(DAY, 1, { penalty: true });
      expect(qs.some((q) => q.slug === "penalty")).toBe(true);
      const range = await storageB.questsInRange(DAY, DAY);
      expect(range.some((q) => q.slug === "penalty" && q.required)).toBe(true);
    });
  });

  describe("gym routine (table exists since 0002)", () => {
    const wipe = async () => {
      for (const s of [A, B]) await s.db.from("routines").delete().eq("user_id", s.id);
    };
    beforeAll(wipe);
    afterAll(wipe);

    it("saves a routine and reads it back unchanged", async () => {
      const r = starterRoutine("ppl", crypto.randomUUID());
      await storageA.saveRoutine(r);
      expect(await storageA.getRoutine()).toEqual(r);
    });
    it("keeps exactly one routine: saving another replaces it", async () => {
      const second = starterRoutine("5x5", crypto.randomUUID());
      await storageA.saveRoutine(second);
      const rows = await A.db.from("routines").select("id").eq("user_id", A.id);
      expect(rows.data).toHaveLength(1);
      expect((await storageA.getRoutine())?.kind).toBe("5x5");
    });
    it("keeps an edited increment and step", async () => {
      const r = starterRoutine("ppl", crypto.randomUUID());
      r.sessions[0].exercises[0].incrementKg = 5;
      r.sessions[0].exercises[0].stepKg = 1.25;
      await storageA.saveRoutine(r);
      expect((await storageA.getRoutine())!.sessions[0].exercises[0]).toMatchObject({ incrementKg: 5, stepKg: 1.25 });
    });
    it("refuses an invalid routine and a non-UUID id before touching the database", async () => {
      await expect(storageA.saveRoutine({ ...starterRoutine("ppl", "not-a-uuid") })).rejects.toThrow(/UUID/);
      const bad = starterRoutine("ppl", crypto.randomUUID());
      bad.sessions[0].exercises[0].repMax = 1;
      await expect(storageA.saveRoutine(bad)).rejects.toThrow(/not valid/);
    });
    it("is private: user B sees none of A's routine and cannot change it", async () => {
      expect(await storageB.getRoutine()).toBeNull();
      const mine = (await A.db.from("routines").select("id").eq("user_id", A.id)).data![0].id;
      const upd = await B.db.from("routines").update({ name: "hacked" }).eq("id", mine).select();
      expect(upd.data).toEqual([]);
      const ins = await B.db.from("routines").insert({ user_id: A.id, name: "x", data: {} });
      expect(ins.error).not.toBeNull();
    });
    it("ignores a routine it cannot read instead of breaking the app", async () => {
      await A.db.from("routines").update({ data: { nonsense: true } }).eq("user_id", A.id);
      expect(await storageA.getRoutine()).toBeNull();
    });
    it("is included in a backup and restored from it", async () => {
      const r = starterRoutine("ppl", crypto.randomUUID());
      await storageA.saveRoutine(r);
      const backup = await storageA.exportAll();
      expect(backup.routine).toEqual(r);
      await A.db.from("routines").delete().eq("user_id", A.id);
      await storageA.importAll(backup);
      expect(await storageA.getRoutine()).toEqual(r);
    });
  });

  describe("XP event detail (skipped until migration 0006 has been run)", () => {
    let ready = false;
    beforeAll(async () => {
      ready = !(await A.db.from("xp_events").select("detail").limit(1)).error;
      if (!ready) console.warn("Migration 0006 is not applied: its live tests are skipped.");
    });
    it("start fresh deletes progress, keeps the journal settings, and resets the player", async (ctx) => {
      if (!ready) ctx.skip();
      const quests = await storageB.ensureDailyQuests(DAY, 1);
      await storageB.completeQuest(quests.find((q) => q.slug === "run")!.id, { type: "check" }, DAY);
      await storageB.savePlayer({ ...(await storageB.loadPlayer()), level: 5, xp: 10 });
      await storageB.startFresh();
      for (const t of ["quests", "quest_completions", "xp_events"]) {
        const r = await B.db.from(t).select("*", { count: "exact", head: true }).eq("user_id", B.id);
        expect(r.count, t).toBe(0);
      }
      expect(await storageB.loadPlayer()).toMatchObject({ level: 1, xp: 0, lastCheckedDay: null });
      // User A is untouched.
      expect((await A.db.from("players").select("user_id").eq("user_id", A.id)).data).toHaveLength(1);
    });
    it("one tap completes any quest in the real database, for its full XP", async (ctx) => {
      if (!ready) ctx.skip();
      const quests = await storageB.ensureDailyQuests(DAY, 1);
      const ai = quests.find((q) => q.slug === "ai")!;
      expect(await storageB.completeQuest(ai.id, { type: "check" }, DAY)).toEqual({ ok: true, alreadyDone: false, xpAwarded: ai.xp });
      expect(await storageB.completeQuest(ai.id, { type: "check" }, DAY)).toMatchObject({ ok: true, alreadyDone: true, xpAwarded: 0 });
    });
    it("pays the flat XP for a simple gym log and stores it with the XP event", async (ctx) => {
      if (!ready) ctx.skip();
      const quests = await storageB.ensureDailyQuests(DAY, 1);
      const gym = quests.find((q) => q.slug === "gym")!;
      const r = await storageB.completeQuest(gym.id, { type: "gym_session" }, DAY);
      expect(r).toEqual({ ok: true, alreadyDone: false, xpAwarded: 45 });
      const ev = await B.db.from("xp_events").select("amount").eq("quest_id", gym.id).single();
      expect(ev.data).toMatchObject({ amount: 45 });
    });
  });

  describe("DSA practice (skipped until migrations 0007 and 0008 have been run)", () => {
    let ready = false;
    const day = (n: number) => `2099-01-0${n}`;
    beforeAll(async () => {
      ready = await storageA.hasSchemaV7();
      if (!ready) console.warn("Migrations 0007 and 0008 are not applied: the DSA live tests are skipped.");
    });
    const log = (st: SupabaseStorage, problemId: string, d: string, result: "alone" | "hints" | "solution" | "memory", minutes: number, slot: "new" | "redo" | "memory" | "bonus" = "new") =>
      st.logDsaResult({ problemId, day: d, result, minutes, slot });
    it("saves a result with its slot and lists it back", async (ctx) => {
      if (!ready) ctx.skip();
      const w = await log(storageA, "dsa-30", day(1), "hints", 12);
      expect(w.ok).toBe(true);
      const rows = await storageA.listDsaProgress();
      expect(rows.find((r) => r.problemId === "dsa-30" && r.day === day(1))).toMatchObject({ result: "hints", minutes: 12, slot: "new", skipped: false });
    });
    it("asks 10 minutes for alone and hints, and 5 for solution and memory", async (ctx) => {
      if (!ready) ctx.skip();
      expect((await log(storageA, "dsa-31", day(2), "alone", 9)).ok).toBe(false);
      expect((await log(storageA, "dsa-31", day(2), "solution", 4)).ok).toBe(false);
      expect((await log(storageA, "dsa-31", day(2), "solution", 5)).ok).toBe(true);
      expect((await log(storageA, "dsa-32", day(2), "memory", 4, "memory")).ok).toBe(false);
      expect((await log(storageA, "dsa-32", day(2), "memory", 5, "memory")).ok).toBe(true);
    });
    it("is enforced by the database as well, not only by the app", async (ctx) => {
      if (!ready) ctx.skip();
      const raw = (over: Record<string, unknown>) =>
        A.db.from("dsa_progress").insert({ user_id: A.id, problem_id: "dsa-33", day: day(3), skipped: false, slot: "new", result: "alone", minutes: 12, ...over });
      expect((await raw({ minutes: 9 })).error).not.toBeNull();
      expect((await raw({ result: "solution", minutes: 4 })).error).not.toBeNull();
      expect((await raw({ result: "memory", minutes: 6, slot: "new" })).error).not.toBeNull();
      expect((await raw({ result: "bogus" })).error).not.toBeNull();
      expect((await raw({ slot: "bogus" })).error).not.toBeNull();
    });
    it("refuses 'from memory' on a new problem before it reaches the database", async (ctx) => {
      if (!ready) ctx.skip();
      expect(await log(storageA, "dsa-34", day(3), "memory", 20, "new")).toMatchObject({ ok: false, code: "invalid" });
    });
    it("allows one result per problem per day and one skip per day", async (ctx) => {
      if (!ready) ctx.skip();
      expect((await log(storageA, "dsa-35", day(4), "alone", 12)).ok).toBe(true);
      expect(await log(storageA, "dsa-35", day(4), "hints", 12)).toMatchObject({ ok: false, code: "duplicate" });
      expect((await storageA.skipDsaProblem({ problemId: "dsa-36", day: day(4) })).ok).toBe(true);
      expect(await storageA.skipDsaProblem({ problemId: "dsa-37", day: day(4) })).toMatchObject({ ok: false, code: "skip_used" });
    });
    it("is private to its owner", async (ctx) => {
      if (!ready) ctx.skip();
      expect((await log(storageA, "dsa-38", day(5), "alone", 12)).ok).toBe(true);
      expect((await storageB.listDsaProgress()).filter((r) => r.day >= "2099-01-01")).toEqual([]);
      const r = await B.db.from("dsa_progress").select("*").eq("user_id", A.id);
      expect(r.data).toEqual([]);
      await B.db.from("dsa_progress").delete().eq("user_id", A.id);
      expect((await storageA.listDsaProgress()).some((x) => x.problemId === "dsa-38")).toBe(true);
    });
    it("is included in a backup, with the slot", async (ctx) => {
      if (!ready) ctx.skip();
      const file = await storageA.exportAll();
      expect(file.dsaProgress.find((r) => r.problemId === "dsa-32" && r.day === day(2))).toMatchObject({ result: "memory", slot: "memory", minutes: 5 });
    });
  });
  describe("Journal (tables exist since 0002, no migration needed)", () => {
    const pin = { salt: "c2FsdHNhbHRzYWx0", hash: "aGFzaGhhc2hoYXNoaGFzaA==", iterations: 1000 };
    it("saves the settings, with the PIN record, and reads them back", async () => {
      await storageA.saveJournalData({ why: "my reason", startDay: "2099-01-01", best: 4, pin });
      await storageA.saveJournalData({ why: "my reason", startDay: "2099-01-01", best: 9, pin });
      const j = await storageA.getJournal();
      expect(j.data).toEqual({ why: "my reason", startDay: "2099-01-01", best: 9, pin });
    });
    it("adds entries with their tags, lists them oldest first, and deletes one", async () => {
      const a = await storageA.addJournalEntry({ occurredAt: "2099-01-02T10:00:00.000Z", tags: { streak: 3, mood: "tired", before: { start: "2099-01-01", best: 0 } } });
      const b = await storageA.addJournalEntry({ occurredAt: "2099-01-01T09:00:00.000Z", tags: { streak: 1 } });
      const list = await storageA.getJournal();
      expect(list.entries.map((e) => e.id)).toEqual([b.id, a.id]);
      expect(list.entries[1].tags).toMatchObject({ streak: 3, mood: "tired", before: { start: "2099-01-01", best: 0 } });
      await storageA.deleteJournalEntry(b.id);
      expect((await storageA.getJournal()).entries.map((e) => e.id)).toEqual([a.id]);
    });
    it("refuses free text in a tag before it reaches the database", async () => {
      await expect(storageA.addJournalEntry({ occurredAt: "2099-01-03T10:00:00.000Z", tags: { streak: 1, mood: "a private sentence" } as never })).rejects.toThrow();
    });
    it("is private: user B sees nothing of A's, and cannot change or delete it", async () => {
      expect(await storageB.getJournal()).toEqual({ data: { why: "", startDay: null, best: 0, pin: null }, entries: [] });
      const entry = (await storageA.getJournal()).entries[0];
      await B.db.from("relapse_log").delete().eq("id", entry.id);
      await B.db.from("clean_streak").update({ data: { best: 999 } }).eq("user_id", A.id);
      const still = await storageA.getJournal();
      expect(still.entries.map((e) => e.id)).toContain(entry.id);
      expect(still.data.best).toBe(9);
      expect((await B.db.from("relapse_log").insert({ user_id: A.id, tags: {} })).error).not.toBeNull();
    });
    it("knows the account password, and no other", async () => {
      expect(await storageA.confirmPassword(creds.a.password!)).toBe(true);
      expect(await storageA.confirmPassword("definitely-not-the-password")).toBe(false);
      expect(await storageA.confirmPassword("")).toBe(false);
    });
    it("asks for the PIN record alone before the PIN: no reason, start day or entries come with it", async () => {
      const lock = await storageA.getJournalLock();
      expect(lock).toEqual({ pin });
      expect(Object.keys(lock)).toEqual(["pin"]);
      const raw = await A.db.from("clean_streak").select("pin:data->pin").eq("user_id", A.id).single();
      expect(Object.keys(raw.data!)).toEqual(["pin"]);
      expect(JSON.stringify(raw.data)).not.toContain("my reason");
    });
    it("says there is no PIN for a user with no Journal, and keeps users apart", async () => {
      expect(await storageB.getJournalLock()).toEqual({ pin: null });
    });
    it("sets a new PIN without touching the reason, start day, best or entries", async () => {
      const next = { salt: "bmV4dHNhbHRuZXh0", hash: "bmV4dGhhc2huZXh0aGFzaA==", iterations: 1000 };
      await storageA.setJournalPin(next);
      const j = await storageA.getJournal();
      expect(j.data).toEqual({ why: "my reason", startDay: "2099-01-01", best: 9, pin: next });
      expect(j.entries).toHaveLength(1);
      expect((await storageA.getJournalLock()).pin).toEqual(next);
      await storageA.setJournalPin(pin);
    });
    it("sets a PIN for a user who had none, and nobody else's", async () => {
      await storageB.setJournalPin(pin);
      expect(await storageB.getJournalLock()).toEqual({ pin });
      expect((await storageA.getJournal()).data.why).toBe("my reason");
    });
    it("leaves the Journal out of the main backup", async () => {
      const file = await storageA.exportAll();
      expect(file.journal).toBeNull();
      expect(JSON.stringify(file)).not.toContain("my reason");
      expect(JSON.stringify(file)).not.toContain(pin.hash);
    });
    it("has its own export: the reason, start day, best and entries, and no PIN", async () => {
      const out = await storageA.exportJournal();
      expect(out.version).toBe(1);
      expect(out.journal).toMatchObject({ why: "my reason", startDay: "2099-01-01", best: 9 });
      expect(out.journal.entries).toHaveLength(1);
      expect(JSON.stringify(out)).not.toContain(pin.hash);
      expect(JSON.stringify(out)).not.toContain("salt");
    });
    it("an older backup that has a Journal in it can still be restored, and keeps the current PIN", async () => {
      const file = await storageA.exportAll();
      const edited = { ...file, journal: { why: "restored reason", startDay: "2099-01-01", best: 9, entries: [] } };
      await storageA.importAll(edited);
      const after = await storageA.getJournal();
      expect(after.data).toEqual({ why: "restored reason", startDay: "2099-01-01", best: 9, pin });
      expect(after.entries).toEqual([]);
    });
    it("a backup with no Journal leaves the current one alone, and a failed restore does not lose it", async () => {
      await storageA.addJournalEntry({ occurredAt: "2099-01-05T10:00:00.000Z", tags: { streak: 2 } });
      const file = await storageA.exportAll();
      await storageA.importAll({ ...file, journal: null });
      expect((await storageA.getJournal()).entries).toHaveLength(1);
      const bad = { ...file, journal: { why: "x", startDay: "2099-01-01", best: 0, entries: [{ occurredAt: "not a time", tags: { streak: 1 } }] } };
      await expect(storageA.importAll(bad)).rejects.toThrow(/rejected/i);
      expect((await storageA.getJournal()).entries).toHaveLength(1);
      expect((await storageA.getJournal()).data.why).toBe("restored reason");
    });
  });
  describe("storage contract", () => {
    it("creates the day's quests once, however often it is called", async () => {
      const first = await storageA.ensureDailyQuests(DAY, 1);
      const second = await storageA.ensureDailyQuests(DAY, 1);
      expect(first).toHaveLength(6);
      expect(second.map((q) => q.id)).toEqual(first.map((q) => q.id));
      expect(first.map((q) => q.slug)).toEqual(["dsa", "ai", "english", "run", "gym", "redo"]);
    });

    it("does not rewrite a quest's target when the level changes later", async () => {
      const first = await storageA.ensureDailyQuests(DAY, 1);
      const later = await storageA.ensureDailyQuests(DAY, 30);
      expect(later.find((q) => q.slug === "ai")!.params.target).toBe(first.find((q) => q.slug === "ai")!.params.target);
    });

    it("rejects proof that does not meet the target and awards nothing", async () => {
      const quests = await storageA.ensureDailyQuests(DAY, 1);
      const ai = quests.find((q) => q.slug === "ai")!;
      const r = await storageA.completeQuest(
        ai.id,
        { type: "focus_session", minutes: 5, summary: "Too short a session for this quest.", taughtTeddy: false },
        DAY,
      );
      expect(r.ok).toBe(false);
      const events = await A.db.from("xp_events").select("id").eq("quest_id", ai.id);
      expect(events.data).toEqual([]);
    });

    it("awards XP exactly once, even if completion is submitted twice", async () => {
      const quests = await storageA.ensureDailyQuests(DAY, 1);
      const dsa = quests.find((q) => q.slug === "dsa")!;
      const proof = validProofFor(dsa);
      const [r1, r2] = await Promise.all([
        storageA.completeQuest(dsa.id, proof, DAY),
        storageA.completeQuest(dsa.id, proof, DAY),
      ]);
      const awarded = [r1, r2].filter((r) => r.ok && !r.alreadyDone);
      expect(awarded).toHaveLength(1);
      const events = await A.db.from("xp_events").select("id").eq("quest_id", dsa.id);
      expect(events.data).toHaveLength(1);
      const after = await storageA.ensureDailyQuests(DAY, 1);
      expect(after.find((q) => q.slug === "dsa")!.completedAt).not.toBeNull();
    });

    it("records the result-reduced XP, not the full quest XP: five 'Saw the solution' pay 60%", async () => {
      const quests = await storageB.ensureDailyQuests(DAY, 1);
      const dsa = quests.find((q) => q.slug === "dsa")!;
      const proof = {
        type: "problem_log",
        problems: [1, 2, 3, 4, 5].map((i) => ({
          problemId: `dsa-${i}`,
          title: `Problem ${i}`,
          hintLevel: 5,
          result: "solution",
          minutes: 6,
        })),
      };
      const r = await storageB.completeQuest(dsa.id, proof, DAY);
      expect(r).toEqual({ ok: true, alreadyDone: false, xpAwarded: 24 });
      const ev = await B.db.from("xp_events").select("amount").eq("quest_id", dsa.id).single();
      expect(ev.data!.amount).toBe(24);
      const done = await storageB.listCompletions();
      expect(done.some((c) => c.slug === "dsa" && c.day === DAY && c.proof.type === "problem_log")).toBe(true);
    });
    it("rejects the old placeholder proof at the storage layer too", async () => {
      const quests = await storageB.ensureDailyQuests(DAY, 1);
      const redo = quests.find((q) => q.slug === "redo")!;
      const fake = {
        type: "problem_log",
        problems: [{ title: "Debug problem 1", approach: "Placeholder approach for development.", hintLevel: 1 }],
      };
      expect(await storageB.completeQuest(redo.id, fake, DAY)).toEqual({
        ok: false,
        error: "Placeholder proof is not accepted",
      });
    });

    it("saves and reloads the player", async () => {
      const original = await storageA.loadPlayer();
      const p = createPlayer();
      p.level = 4;
      p.xp = 77;
      p.stats.int = 25;
      p.streak = { current: 3, best: 5, lastCompleteDay: DAY, forgiveAvailable: false };
      p.rest = { tokensLeft: 1, monthKey: "2099-01", days: [DAY] };
      await storageA.savePlayer(p);
      expect(await storageA.loadPlayer()).toEqual(p);
      await storageA.savePlayer(original);
    });

    it("export, wipe and import restores everything", async () => {
      await storageA.ensureDailyQuests(DAY, 1);
      const before = await storageA.exportAll();
      const wiped = await A.db.from("quests").delete().eq("user_id", A.id);
      expect(wiped.error).toBeNull();
      expect((await storageA.exportAll()).quests).toHaveLength(0);

      await storageA.importAll(before);
      const after = await storageA.exportAll();
      const strip = (f: typeof before) => ({ ...f, exportedAt: "" });
      expect(strip(after)).toEqual(strip(before));
      expect(after.quests.find((q) => q.slug === "dsa")!.completedAt).not.toBeNull();
    });

    it("rejects a bad backup without changing any data", async () => {
      const before = await storageA.exportAll();
      const bad = { ...before, quests: [{ ...before.quests[0], proofType: "teleport" }] };
      await expect(storageA.importAll(bad)).rejects.toThrow(/rejected/i);
      const after = await storageA.exportAll();
      expect(after.quests).toEqual(before.quests);
    });
  });
});
