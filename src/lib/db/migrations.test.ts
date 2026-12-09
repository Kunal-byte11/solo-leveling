// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Applies every migration to a throwaway local Postgres, with stand-ins for what Supabase provides
// (the auth schema and roles). It proves the SQL runs, and that row-level security does what we claim.

const DIR = path.resolve(import.meta.dirname, "../../../supabase/migrations");
const files = readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort();

let db: PGlite;
let A: string;
let B: string;

const SETUP = `
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create role anon nologin; create role authenticated nologin;
  grant usage on schema public to anon, authenticated, public;
  alter default privileges in schema public grant all on tables to anon, authenticated;
`;

/** Runs one statement as a signed-in user (or as nobody). RLS applies to them. */
async function as(uid: string | null, sql: string, params: unknown[] = []) {
  await db.exec(`reset role; select set_config('test.uid', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"};`);
  try {
    return { ok: true as const, rows: (await db.query(sql, params)).rows as Record<string, unknown>[] };
  } catch (e) {
    return { ok: false as const, error: (e as Error).message };
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SETUP);
  for (const f of files) await db.exec(readFileSync(path.join(DIR, f), "utf8"));
  A = (await db.query<{ id: string }>(`insert into auth.users (email) values ('a@x.test') returning id`)).rows[0].id;
  B = (await db.query<{ id: string }>(`insert into auth.users (email) values ('b@x.test') returning id`)).rows[0].id;
}, 60_000);
afterAll(async () => {
  await db.close();
});

describe("migrations", () => {
  it("are numbered without gaps, 0001 to 0008", () => {
    expect(files.map((f) => f.slice(0, 4))).toEqual(["0001", "0002", "0003", "0004", "0005", "0006", "0007", "0008"]);
  });
  it("every table in public has row-level security on", async () => {
    const r = await db.query(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(r.rows).toEqual([]);
  });
  it("every table has the four policies (profiles has two), so no table is open by accident", async () => {
    const r = await db.query<{ tablename: string; n: number }>(
      `select tablename, count(*)::int as n from pg_policies where schemaname = 'public' group by 1`,
    );
    const n = Object.fromEntries(r.rows.map((x) => [x.tablename, x.n]));
    expect(n.profiles).toBe(2);
    for (const t of ["players", "quests", "xp_events", "watch_marks", "routines", "workouts", "relapse_log"]) expect(n[t], t).toBe(4);
  });
  it("0006 can be run twice without an error", async () => {
    await db.exec(readFileSync(path.join(DIR, "0006_xp_event_detail.sql"), "utf8"));
  });
});

describe("Task 5: watched marks (0005)", () => {
  it("saves a video or a chapter, once", async () => {
    expect((await as(A, `insert into watch_marks (user_id, mark_key) values ($1, '_aWbUudZ5Yo')`, [A])).ok).toBe(true);
    expect((await as(A, `insert into watch_marks (user_id, mark_key) values ($1, 'YIv_GDxJqbA#19405')`, [A])).ok).toBe(true);
    expect((await as(A, `insert into watch_marks (user_id, mark_key) values ($1, '_aWbUudZ5Yo')`, [A])).ok).toBe(false);
  });
  it("rejects anything that is not a video id or a chapter mark", async () => {
    for (const bad of ["abc", "x; drop table players", "_aWbUudZ5Yo#abc", "_aWbUudZ5Yo#"]) {
      expect((await as(A, `insert into watch_marks (user_id, mark_key) values ($1, $2)`, [A, bad])).ok, bad).toBe(false);
    }
  });
  it("keeps one user's marks away from the other, and from signed-out visitors", async () => {
    expect((await as(B, `select * from watch_marks`)).ok && (await as(B, `select * from watch_marks`)).rows).toEqual([]);
    expect((await as(B, `insert into watch_marks (user_id, mark_key) values ($1, 'AB3J8ufDYHQ')`, [A])).ok).toBe(false);
    expect((await as(B, `delete from watch_marks returning *`)).ok && (await as(B, `delete from watch_marks returning *`)).rows).toEqual([]);
    expect((await as(null, `select * from watch_marks`)).ok).toBe(false);
    expect(((await as(A, `select * from watch_marks`)) as { rows: unknown[] }).rows).toHaveLength(2);
  });
});

describe("Task 5: penalties (0005)", () => {
  it("allows one penalty per user per day, and a quest's XP on the same day", async () => {
    const ins = (day: string, amount: number, reason: string) =>
      as(A, `insert into xp_events (user_id, day, amount, reason) values ($1, $2, $3, $4)`, [A, day, amount, reason]);
    expect((await ins("2026-03-02", -30, "penalty")).ok).toBe(true);
    expect((await ins("2026-03-02", -15, "penalty")).ok).toBe(false);
    expect((await ins("2026-03-03", -15, "penalty")).ok).toBe(true);
    expect((await ins("2026-03-02", 40, "quest")).ok).toBe(true);
  });
  it("another user can be charged on the same day, and cannot see or change A's", async () => {
    expect((await as(B, `insert into xp_events (user_id, day, amount, reason) values ($1,'2026-03-02',-15,'penalty')`, [B])).ok).toBe(true);
    const seen = await as(B, `select * from xp_events`);
    expect(seen.ok && seen.rows.every((r) => r.user_id === B)).toBe(true);
    const upd = await as(B, `update xp_events set amount = 0 where user_id = $1 returning *`, [A]);
    expect(upd.ok && upd.rows).toEqual([]);
  });
  it("stores the day last checked with the player, empty at first", async () => {
    expect((await as(A, `select last_checked_day from players where user_id = $1`, [A])).ok).toBe(true);
    const row = await as(A, `update players set last_checked_day = '2026-03-01' where user_id = $1 returning last_checked_day`, [A]);
    expect(row.ok && row.rows).toHaveLength(1);
    const other = await as(B, `update players set last_checked_day = '2000-01-01' where user_id = $1 returning *`, [A]);
    expect(other.ok && other.rows).toEqual([]);
  });
  it("allows a penalty quest row", async () => {
    const r = await as(A, `insert into quests (user_id, day, slug, title, stat, xp, required, proof_type, params)
      values ($1,'2026-03-04','penalty','Penalty','dis',0,true,'focus_session','{"target":25}')`, [A]);
    expect(r.ok).toBe(true);
  });
});

describe("Task 6: XP events keep how the XP was worked out (0006)", () => {
  const ins = (uid: string, day: string, detail: unknown, amount = 50) =>
    as(uid, `insert into xp_events (user_id, day, amount, reason, detail) values ($1, $2, $3, 'bonus', $4::jsonb)`, [uid, day, amount, JSON.stringify(detail)]);

  it("defaults to an empty object for events that have none", async () => {
    await as(A, `insert into xp_events (user_id, day, amount, reason) values ($1,'2026-04-01',10,'bonus')`, [A]);
    const r = await as(A, `select detail from xp_events where day = '2026-04-01'`);
    expect(r.ok && r.rows[0].detail).toEqual({});
  });
  it("stores and returns the record count and volume bonus", async () => {
    expect((await ins(A, "2026-04-02", { prs: 2, volume: 4, prNames: ["barbell bench press"] })).ok).toBe(true);
    const r = await as(A, `select amount, detail from xp_events where day = '2026-04-02'`);
    expect(r.ok && r.rows[0]).toEqual({ amount: 50, detail: { prs: 2, volume: 4, prNames: ["barbell bench press"] } });
  });
  it("only accepts a JSON object, never a number, list or text", async () => {
    for (const bad of [5, [1, 2], "prs", null]) {
      expect((await ins(A, "2026-04-03", bad)).ok, JSON.stringify(bad)).toBe(false);
    }
  });
  it("is private to its owner like the rest of the row", async () => {
    const seen = await as(B, `select detail from xp_events where day = '2026-04-02'`);
    expect(seen.ok && seen.rows).toEqual([]);
    expect((await ins(B, "2026-04-02", { prs: 99 })).ok).toBe(true);
    const mine = await as(A, `select detail from xp_events where day = '2026-04-02'`);
    expect(mine.ok && mine.rows).toHaveLength(1);
  });
  it("a quest's XP event is still unique per quest, so detail cannot be added by awarding twice", async () => {
    const q = await as(A, `insert into quests (user_id, day, slug, title, stat, xp, required, proof_type, params)
      values ($1,'2026-04-05','gym','Gym','str',45,true,'workout_log','{"target":8}') returning id`, [A]);
    const id = q.ok ? (q.rows[0].id as string) : "";
    const award = () => as(A, `insert into xp_events (user_id, day, amount, reason, quest_id, detail) values ($1,'2026-04-05',50,'quest',$2,'{"prs":1}')`, [A, id]);
    expect((await award()).ok).toBe(true);
    expect((await award()).ok).toBe(false);
  });
});

describe("the gym routine lives in the routines table", () => {
  it("is saved as jsonb and can only be read by its owner", async () => {
    const data = { kind: "ppl", sessions: [], schedule: [] };
    const id = "33333333-3333-4333-8333-333333333333";
    expect((await as(A, `insert into routines (id, user_id, name, data) values ($1,$2,'PPL',$3::jsonb)`, [id, A, JSON.stringify(data)])).ok).toBe(true);
    const mine = await as(A, `select data from routines`);
    expect(mine.ok && mine.rows[0].data).toEqual(data);
    const theirs = await as(B, `select * from routines`);
    expect(theirs.ok && theirs.rows).toEqual([]);
    expect((await as(B, `update routines set name = 'x' returning *`)).ok).toBe(true);
    const still = await as(A, `select name from routines`);
    expect(still.ok && still.rows[0]?.name).toBe("PPL"); // B's update touched nothing of A's
  });
});

describe("DSA practice (0007 and 0008)", () => {
  const ins = (uid: string, problem: string, day: string, result: string | null, minutes: number | null, slot: string | null = "new", skipped = false) =>
    as(uid, `insert into dsa_progress (user_id, problem_id, day, result, minutes, skipped, slot) values ($1,$2,$3,$4,$5,$6,$7)`, [uid, problem, day, result, minutes, skipped, slot]);
  it("asks 10 minutes for Solved alone and Solved with hints", async () => {
    expect((await ins(A, "dsa-1", "2026-05-01", "alone", 9)).ok).toBe(false);
    expect((await ins(A, "dsa-1", "2026-05-01", "hints", 9)).ok).toBe(false);
    expect((await ins(A, "dsa-1", "2026-05-01", "alone", 10)).ok).toBe(true);
    expect((await ins(A, "dsa-2", "2026-05-01", "hints", 10)).ok).toBe(true);
  });
  it("asks only 5 minutes for Saw the solution and Redid it from memory", async () => {
    expect((await ins(A, "dsa-3", "2026-05-01", "solution", 4)).ok).toBe(false);
    expect((await ins(A, "dsa-3", "2026-05-01", "solution", 5)).ok).toBe(true);
    expect((await ins(A, "dsa-4", "2026-05-01", "memory", 4, "redo")).ok).toBe(false);
    expect((await ins(A, "dsa-4", "2026-05-01", "memory", 5, "redo")).ok).toBe(true);
  });
  it("allows exactly the four results and the four slots", async () => {
    expect((await ins(A, "dsa-5", "2026-05-02", "bogus", 20)).ok).toBe(false);
    expect((await ins(A, "dsa-5", "2026-05-02", "alone", 20, "bogus")).ok).toBe(false);
    for (const [i, slot] of (["new", "redo", "memory", "bonus"] as const).entries()) {
      expect((await ins(A, `dsa-${10 + i}`, "2026-05-02", "alone", 20, slot)).ok, slot).toBe(true);
    }
  });
  it("does not accept 'from memory' on a new problem, and needs a slot for it", async () => {
    expect((await ins(A, "dsa-6", "2026-05-03", "memory", 20, "new")).ok).toBe(false);
    expect((await ins(A, "dsa-6", "2026-05-03", "memory", 20, null)).ok).toBe(false);
    expect((await ins(A, "dsa-6", "2026-05-03", "memory", 20, "memory")).ok).toBe(true);
  });
  it("keeps older rows with no slot valid", async () => {
    expect((await ins(A, "dsa-7", "2026-05-03", "alone", 12, null)).ok).toBe(true);
  });
  it("allows one result per problem per day", async () => {
    expect((await ins(A, "dsa-8", "2026-05-04", "alone", 12)).ok).toBe(true);
    expect((await ins(A, "dsa-8", "2026-05-04", "hints", 12)).ok).toBe(false);
    expect((await ins(A, "dsa-8", "2026-05-05", "hints", 12)).ok).toBe(true);
  });
  it("allows one skip per day, and a skip carries no result, minutes or slot", async () => {
    expect((await ins(A, "dsa-20", "2026-05-06", null, null, null, true)).ok).toBe(true);
    expect((await ins(A, "dsa-21", "2026-05-06", null, null, null, true)).ok).toBe(false);
    expect((await ins(A, "dsa-22", "2026-05-07", null, null, "new", true)).ok).toBe(false);
    expect((await ins(A, "dsa-22", "2026-05-07", "alone", null, null, true)).ok).toBe(false);
  });
  it("only accepts ids like dsa-31", async () => {
    expect((await ins(A, "two-sum", "2026-05-08", "alone", 12)).ok).toBe(false);
  });
  it("is private: the other user sees nothing, cannot write as A, and cannot change A's rows", async () => {
    const theirs = await as(B, `select * from dsa_progress`);
    expect(theirs.ok && theirs.rows).toEqual([]);
    expect((await ins(B, "dsa-1", "2026-05-01", "alone", 10)).ok).toBe(true); // B has their own copy of the same problem and day
    expect((await as(B, `insert into dsa_progress (user_id, problem_id, day, result, minutes, slot) values ($1,'dsa-90','2026-05-01','alone',12,'new')`, [A])).ok).toBe(false);
    await as(B, `update dsa_progress set minutes = 99 where user_id = $1`, [A]);
    await as(B, `delete from dsa_progress where user_id = $1`, [A]);
    const mine = await as(A, `select count(*)::int as n from dsa_progress where problem_id = 'dsa-1'`);
    expect(mine.ok && mine.rows[0].n).toBe(1);
    expect((await as(null, `select * from dsa_progress`)).ok).toBe(false);
  });
  it("0008 can be run twice without an error, and keeps the rows", async () => {
    const sql = readFileSync(path.join(DIR, "0008_dsa_holiday.sql"), "utf8");
    const before = await as(A, `select count(*)::int as n from dsa_progress`);
    await db.exec("reset role");
    await db.exec(sql);
    await db.exec(sql);
    const after = await as(A, `select count(*)::int as n from dsa_progress`);
    expect(after.ok && after.rows[0].n).toBe(before.ok && before.rows[0].n);
  });
  it("0008 leaves every row written under 0007 valid", async () => {
    const old = new PGlite();
    await old.exec(SETUP);
    for (const f of files.filter((x) => x < "0008")) await old.exec(readFileSync(path.join(DIR, f), "utf8"));
    const u = (await old.query<{ id: string }>(`insert into auth.users (email) values ('o@x.test') returning id`)).rows[0].id;
    await old.query(`insert into dsa_progress (user_id, problem_id, day, result, minutes) values ($1,'dsa-1','2026-04-01','alone',12), ($1,'dsa-2','2026-04-01','solution',30)`, [u]);
    await old.query(`insert into dsa_progress (user_id, problem_id, day, skipped) values ($1,'dsa-3','2026-04-01',true)`, [u]);
    // 0007 alone refuses a 5-minute result and a memory result.
    await expect(old.query(`insert into dsa_progress (user_id, problem_id, day, result, minutes) values ($1,'dsa-4','2026-04-02','solution',5)`, [u])).rejects.toThrow();
    await old.exec(readFileSync(path.join(DIR, "0008_dsa_holiday.sql"), "utf8"));
    const rows = await old.query<{ slot: string | null }>(`select slot from dsa_progress`);
    expect(rows.rows).toHaveLength(3);
    expect(rows.rows.every((r) => r.slot === null)).toBe(true);
    await old.query(`insert into dsa_progress (user_id, problem_id, day, result, minutes, slot) values ($1,'dsa-4','2026-04-02','solution',5,'new')`, [u]);
    await old.close();
  }, 60_000);
});

describe("Journal tables (0002): private to their owner, and the PIN record fits in the settings column", () => {
  const pin = { salt: "c2FsdHNhbHRzYWx0", hash: "aGFzaGhhc2hoYXNoaGFzaA==", iterations: 210000 };
  it("saves the settings, with the PIN record, as one row per user", async () => {
    const data = { why: "reason", startDay: "2026-03-01", best: 4, pin };
    expect((await as(A, `insert into clean_streak (user_id, data) values ($1, $2::jsonb) on conflict (user_id) do update set data = excluded.data`, [A, JSON.stringify(data)])).ok).toBe(true);
    expect((await as(A, `insert into clean_streak (user_id, data) values ($1, $2::jsonb) on conflict (user_id) do update set data = excluded.data`, [A, JSON.stringify({ ...data, best: 9 })])).ok).toBe(true);
    const mine = await as(A, `select data from clean_streak`);
    expect(mine.ok && mine.rows).toHaveLength(1);
    expect(mine.ok && mine.rows[0].data).toEqual({ ...data, best: 9 });
  });
  it("hides the settings from the other user and from signed-out visitors, and refuses writes for someone else", async () => {
    const theirs = await as(B, `select * from clean_streak`);
    expect(theirs.ok && theirs.rows).toEqual([]);
    expect((await as(B, `insert into clean_streak (user_id, data) values ($1, '{}')`, [A])).ok).toBe(false);
    await as(B, `update clean_streak set data = '{"best":999}'`);
    await as(B, `delete from clean_streak`);
    const still = await as(A, `select data from clean_streak`);
    expect(still.ok && (still.rows[0].data as { best: number }).best).toBe(9);
    expect((await as(null, `select * from clean_streak`)).ok).toBe(false);
  });
  it("saves entries with their tags, and the owner can delete one (Undo)", async () => {
    const tags = { streak: 12, mood: "tired", before: { start: "2026-02-19", best: 4 } };
    const ins = await as(A, `insert into relapse_log (user_id, occurred_at, tags) values ($1, '2026-03-05T21:30:00Z', $2::jsonb) returning id`, [A, JSON.stringify(tags)]);
    expect(ins.ok).toBe(true);
    const id = ins.ok ? (ins.rows[0].id as string) : "";
    const row = await as(A, `select tags from relapse_log where id = $1`, [id]);
    expect(row.ok && row.rows[0].tags).toEqual(tags);
    expect((await as(A, `delete from relapse_log where id = $1 returning id`, [id])).ok).toBe(true);
    const gone = await as(A, `select id from relapse_log where id = $1`, [id]);
    expect(gone.ok && gone.rows).toEqual([]);
  });
  it("keeps one user's entries from the other: unreadable, uneditable, undeletable", async () => {
    const ins = await as(A, `insert into relapse_log (user_id, tags) values ($1, '{"streak":1}') returning id`, [A]);
    const id = ins.ok ? (ins.rows[0].id as string) : "";
    const seen = await as(B, `select * from relapse_log`);
    expect(seen.ok && seen.rows).toEqual([]);
    await as(B, `update relapse_log set tags = '{"streak":99}' where id = $1`, [id]);
    await as(B, `delete from relapse_log where id = $1`, [id]);
    const mine = await as(A, `select tags from relapse_log where id = $1`, [id]);
    expect(mine.ok && mine.rows[0].tags).toEqual({ streak: 1 });
    expect((await as(B, `insert into relapse_log (user_id, tags) values ($1, '{}')`, [A])).ok).toBe(false);
  });
});
