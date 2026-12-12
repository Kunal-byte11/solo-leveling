import type { SupabaseClient } from "@supabase/supabase-js";
import { STAT_KEYS, type StatKey } from "@/lib/engine/config";
import type { Day } from "@/lib/engine/dates";
import { createPlayer } from "@/lib/engine/xp";
import type { PlayerState } from "@/lib/engine/types";
import { KNOWN_SLUGS, generateDailyQuests } from "@/lib/quests/templates";
import { proofSchema, validateProof, type ProofType } from "@/lib/quests/proof";
import { xpForProof } from "@/lib/quests/xp";
import { workoutHistory, workoutXp } from "@/lib/gym/progress";
import { routineSchema, type Routine } from "@/lib/gym/routine";
import { z } from "zod";
import type { DsaRow } from "@/lib/dsa/attempts";
import { DSA_MAX_MINUTES, DSA_RESULTS, DSA_SLOTS, MIN_MINUTES_FOR, type DsaResult, type DsaSlot } from "@/lib/dsa/config";
import type { CompletionRecord } from "@/lib/roadmap/pick";
import { entryTagsSchema, parseJournalData, pinRecordSchema, type EntryTags, type JournalData, type JournalEntry, type JournalState, type PinRecord } from "@/lib/journal/schema";
import { checkImport } from "./export";
import {
  EXPORT_VERSION,
  MARK_KEY,
  type CompleteResult,
  type DsaWriteResult,
  type ExportFile,
  type GameStorage,
  type JournalExport,
  type StoredQuest,
} from "./types";

type QuestRow = {
  id: string;
  day: string;
  slug: string;
  title: string;
  stat: StatKey;
  xp: number;
  required: boolean;
  proof_type: ProofType;
  params: { target: number; unit: string };
};

const UNIQUE_VIOLATION = "23505";
// Supabase returns at most 1000 rows per request, so lists are read page by page.
const PAGE = 1000;

async function fetchAll<T>(
  context: string,
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    fail(context, error);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

function fail(context: string, error: { message: string } | null): void {
  if (error) throw new Error(`${context}: ${error.message}`);
}

/**
 * Supabase implementation of GameStorage. Row Level Security does the real
 * access control; `userId` is only used to fill the user_id column on writes.
 */
export class SupabaseStorage implements GameStorage {
  private v5: boolean | null = null;
  private v6: boolean | null = null;
  private v7: boolean | null = null;

  async hasSchemaV7(): Promise<boolean> {
    if (this.v7 !== null) return this.v7;
    // Ready only when the table (0007) and its slot column (0008) both exist.
    const r = await this.db.from("dsa_progress").select("problem_id,slot").limit(1);
    this.v7 = !r.error;
    return this.v7;
  }

  async listDsaProgress(): Promise<DsaRow[]> {
    if (!(await this.hasSchemaV7())) return [];
    type Row = { problem_id: string; day: string; result: DsaResult | null; minutes: number | null; skipped: boolean; slot: DsaSlot | null; created_at: string };
    const rows = await fetchAll<Row>("load DSA progress", (a, b) =>
      this.db
        .from("dsa_progress")
        .select("problem_id,day,result,minutes,skipped,slot,created_at")
        .eq("user_id", this.userId)
        .order("created_at")
        .order("id")
        .range(a, b),
    );
    return rows.map((r) => ({ problemId: r.problem_id, day: r.day, result: r.result, minutes: r.minutes, skipped: r.skipped, slot: r.slot, at: r.created_at }));
  }

  private async writeDsa(row: { problemId: string; day: string; result: DsaResult | null; minutes: number | null; skipped: boolean; slot: DsaSlot | null }): Promise<DsaWriteResult> {
    if (!(await this.hasSchemaV7())) {
      return { ok: false, code: "not_ready", error: "Run migrations 0007_dsa_progress.sql and 0008_dsa_holiday.sql to save DSA results." };
    }
    const r = await this.db
      .from("dsa_progress")
      .insert({ user_id: this.userId, problem_id: row.problemId, day: row.day, result: row.result, minutes: row.minutes, skipped: row.skipped, slot: row.slot })
      .select("created_at")
      .single();
    if (r.error) {
      if (r.error.code === UNIQUE_VIOLATION) {
        return row.skipped
          ? { ok: false, code: "skip_used", error: "You already skipped a problem today." }
          : { ok: false, code: "duplicate", error: "That problem already has a result today." };
      }
      return { ok: false, code: r.error.code === "23514" ? "invalid" : "failed", error: r.error.message };
    }
    return { ok: true, row: { ...row, at: r.data.created_at as string } };
  }

  async logDsaResult(input: { problemId: string; day: Day; result: DsaResult; minutes: number; slot: DsaSlot }): Promise<DsaWriteResult> {
    const ok = z
      .object({
        problemId: z.string().regex(/^dsa-\d{1,4}$/),
        day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        result: z.enum(DSA_RESULTS),
        minutes: z.number().int().max(DSA_MAX_MINUTES),
        slot: z.enum(DSA_SLOTS),
      })
      .safeParse(input);
    if (!ok.success) return { ok: false, code: "invalid", error: ok.error.issues[0]?.message ?? "Invalid result" };
    const min = MIN_MINUTES_FOR[ok.data.result];
    if (ok.data.minutes < min) return { ok: false, code: "invalid", error: `Work for at least ${min} minutes first` };
    if (ok.data.result === "memory" && ok.data.slot === "new") return { ok: false, code: "invalid", error: "A new problem cannot be redone from memory." };
    return this.writeDsa({ ...ok.data, skipped: false });
  }

  async skipDsaProblem(input: { problemId: string; day: Day }): Promise<DsaWriteResult> {
    const ok = z.object({ problemId: z.string().regex(/^dsa-\d{1,4}$/), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).safeParse(input);
    if (!ok.success) return { ok: false, code: "invalid", error: "Invalid problem" };
    return this.writeDsa({ ...ok.data, result: null, minutes: null, skipped: true, slot: null });
  }

  async getJournalLock(): Promise<{ pin: PinRecord | null }> {
    // Asks the database for the PIN record alone, not the rest of the settings and not the entries.
    const r = await this.db.from("clean_streak").select("pin:data->pin").eq("user_id", this.userId).maybeSingle();
    fail("check journal lock", r.error);
    const pin = pinRecordSchema.safeParse((r.data as { pin?: unknown } | null)?.pin);
    return { pin: pin.success ? pin.data : null };
  }
  async setJournalPin(pin: PinRecord): Promise<void> {
    const cur = await this.db.from("clean_streak").select("data").eq("user_id", this.userId).maybeSingle();
    fail("set journal pin", cur.error);
    await this.saveJournalData({ ...parseJournalData(cur.data?.data), pin: pinRecordSchema.parse(pin) });
  }
  async exportJournal(): Promise<JournalExport> {
    const j = (await this.journalForBackup()) ?? { why: "", startDay: null, best: 0, entries: [] };
    return { version: 1, exportedAt: new Date().toISOString(), journal: j };
  }
  async getJournal(): Promise<JournalState> {
    const [d, e] = await Promise.all([
      this.db.from("clean_streak").select("data").eq("user_id", this.userId).maybeSingle(),
      fetchAll<{ id: string; occurred_at: string; tags: unknown }>("load journal", (a, b) =>
        this.db.from("relapse_log").select("id,occurred_at,tags").eq("user_id", this.userId).order("occurred_at").order("id").range(a, b),
      ),
    ]);
    fail("load journal", d.error);
    return {
      data: parseJournalData(d.data?.data),
      entries: e.map((r) => ({ id: r.id, occurredAt: r.occurred_at, tags: parseTags(r.tags) })),
    };
  }
  async saveJournalData(data: JournalData): Promise<void> {
    const clean = parseJournalData(data);
    fail("save journal", (await this.db.from("clean_streak").upsert({ user_id: this.userId, data: clean }, { onConflict: "user_id" })).error);
  }
  async addJournalEntry(input: { occurredAt: string; tags: EntryTags }): Promise<JournalEntry> {
    const tags = entryTagsSchema.parse(input.tags);
    const r = await this.db.from("relapse_log").insert({ user_id: this.userId, occurred_at: input.occurredAt, tags }).select("id,occurred_at").single();
    fail("save journal entry", r.error);
    return { id: r.data!.id as string, occurredAt: r.data!.occurred_at as string, tags };
  }
  async deleteJournalEntry(id: string): Promise<void> {
    fail("remove journal entry", (await this.db.from("relapse_log").delete().eq("user_id", this.userId).eq("id", id)).error);
  }
  async confirmPassword(password: string): Promise<boolean> {
    const u = await this.db.auth.getUser();
    const email = u.data.user?.email;
    if (!email || !password) return false;
    return !(await this.db.auth.signInWithPassword({ email, password })).error;
  }
  /** False until migration 0006 is run. XP still works, the PR count just is not stored. */
  private async hasXpDetail(): Promise<boolean> {
    if (this.v6 !== null) return this.v6;
    const r = await this.db.from("xp_events").select("detail").limit(1);
    this.v6 = !r.error;
    return this.v6;
  }

  constructor(
    private readonly db: SupabaseClient,
    private readonly userId: string,
  ) {}

  async hasSchemaV5(): Promise<boolean> {
    if (this.v5 !== null) return this.v5;
    const [marks, players] = await Promise.all([
      this.db.from("watch_marks").select("mark_key").limit(1),
      this.db.from("players").select("last_checked_day").limit(1),
    ]);
    this.v5 = !marks.error && !players.error;
    return this.v5;
  }

  async loadPlayer(): Promise<PlayerState> {
    const uid = this.userId;
    const [p, s, st, r] = await Promise.all([
      this.db.from("players").select("level,xp").eq("user_id", uid).maybeSingle(),
      this.db.from("stats").select("stat,value").eq("user_id", uid),
      this.db
        .from("streaks")
        .select("current,best,last_complete_day,forgive_available")
        .eq("user_id", uid)
        .maybeSingle(),
      this.db.from("rest_tokens").select("month_key,tokens_left,days").eq("user_id", uid).maybeSingle(),
    ]);
    fail("load player", p.error);
    fail("load stats", s.error);
    fail("load streak", st.error);
    fail("load rest tokens", r.error);

    const player = createPlayer();
    if (await this.hasSchemaV5()) {
      const c = await this.db.from("players").select("last_checked_day").eq("user_id", uid).maybeSingle();
      fail("load last checked day", c.error);
      player.lastCheckedDay = c.data?.last_checked_day ?? null;
    }
    if (p.data) {
      player.level = p.data.level;
      player.xp = p.data.xp;
    }
    for (const row of s.data ?? []) {
      if ((STAT_KEYS as readonly string[]).includes(row.stat)) player.stats[row.stat as StatKey] = row.value;
    }
    if (st.data) {
      player.streak = {
        current: st.data.current,
        best: st.data.best,
        lastCompleteDay: st.data.last_complete_day,
        forgiveAvailable: st.data.forgive_available,
      };
    }
    if (r.data) {
      player.rest = { tokensLeft: r.data.tokens_left, monthKey: r.data.month_key, days: r.data.days ?? [] };
    }
    return player;
  }

  async savePlayer(player: PlayerState): Promise<void> {
    const uid = this.userId;
    const results = await Promise.all([
      this.db.from("players").upsert({
        user_id: uid,
        level: player.level,
        xp: player.xp,
        updated_at: new Date().toISOString(),
        ...((await this.hasSchemaV5()) ? { last_checked_day: player.lastCheckedDay } : {}),
      }),
      this.db.from("stats").upsert(
        STAT_KEYS.map((stat) => ({ user_id: uid, stat, value: player.stats[stat] })),
        { onConflict: "user_id,stat" },
      ),
      this.db.from("streaks").upsert({
        user_id: uid,
        current: player.streak.current,
        best: player.streak.best,
        last_complete_day: player.streak.lastCompleteDay,
        forgive_available: player.streak.forgiveAvailable,
      }),
      this.db.from("rest_tokens").upsert({
        user_id: uid,
        month_key: player.rest.monthKey,
        tokens_left: player.rest.tokensLeft,
        days: player.rest.days,
      }),
    ]);
    for (const r of results) fail("save player", r.error);
  }

  async ensureDailyQuests(
    day: Day,
    level: number,
    opts: { penalty?: boolean; gymRest?: boolean } = {},
  ): Promise<StoredQuest[]> {
    const rows = generateDailyQuests(day, level, opts).map((q) => ({
      user_id: this.userId,
      day: q.day,
      slug: q.slug,
      title: q.title,
      stat: q.stat,
      xp: q.xp,
      required: q.required,
      proof_type: q.proofType,
      params: q.params,
    }));
    // ignoreDuplicates keeps existing rows untouched, so calling this on every
    // app open never duplicates a quest or rewrites a scaled target.
    const ins = await this.db
      .from("quests")
      .upsert(rows, { onConflict: "user_id,day,slug", ignoreDuplicates: true });
    fail("create daily quests", ins.error);
    return this.listQuests(day);
  }

  private async listQuests(day: Day): Promise<StoredQuest[]> {
    const q = await this.db
      .from("quests")
      .select("id,day,slug,title,stat,xp,required,proof_type,params")
      .eq("user_id", this.userId)
      .eq("day", day);
    fail("load quests", q.error);
    const order = KNOWN_SLUGS;
    // Ignore rows for quests that no longer exist (for example the removed "clean" quest).
    const rows = ((q.data ?? []) as QuestRow[]).filter((r) => order.includes(r.slug));
    const done = await this.completedAtByQuest(rows.map((r) => r.id));
    return rows
      .map((r) => toStored(r, done.get(r.id) ?? null))
      .sort((a, b) => order.indexOf(a.slug) - order.indexOf(b.slug));
  }

  private async completedAtByQuest(ids: string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const c = await this.db
      .from("quest_completions")
      .select("quest_id,completed_at")
      .eq("user_id", this.userId)
      .in("quest_id", ids);
    fail("load completions", c.error);
    return new Map((c.data ?? []).map((r) => [r.quest_id as string, r.completed_at as string]));
  }

  async completeQuest(questId: string, proof: unknown, day: Day): Promise<CompleteResult> {
    const q = await this.db
      .from("quests")
      .select("id,day,slug,title,stat,xp,required,proof_type,params")
      .eq("id", questId)
      .eq("user_id", this.userId)
      .maybeSingle();
    if (q.error) return { ok: false, error: q.error.message };
    if (!q.data) return { ok: false, error: "Quest not found" };
    const quest = q.data as QuestRow;

    // Server-side-of-the-client check: never trust the form alone.
    const checked = validateProof(quest.proof_type, quest.params, proof);
    if (!checked.ok) return { ok: false, error: checked.error };

    // Work out the XP BEFORE recording the completion, so a workout is never compared with itself
    // when looking for personal records.
    // The result is stored in the XP event below and is never worked out again.
    let xp: number;
    let detail: Record<string, unknown> = {};
    if (checked.proof.type === "workout_log") {
      const prior = workoutHistory(await this.listCompletions());
      const w = workoutXp(quest.xp, Number(quest.params.target) || 0, checked.proof, prior);
      xp = w.xp;
      detail = { prs: w.prs.length, volume: w.volume, prNames: w.prs.map((p) => p.name) };
    } else {
      xp = xpForProof(quest.xp, checked.proof);
    }

    // 1. The unique(quest_id) constraint makes this the single gate for XP.
    const comp = await this.db
      .from("quest_completions")
      .insert({ user_id: this.userId, quest_id: questId, proof: checked.proof });
    if (comp.error) {
      if (comp.error.code === UNIQUE_VIOLATION) return { ok: true, alreadyDone: true, xpAwarded: 0 };
      return { ok: false, error: comp.error.message };
    }

    // 2. History row. A duplicate here means a previous attempt already wrote it.
    const ev = await this.db.from("xp_events").insert({
      user_id: this.userId,
      day,
      amount: xp,
      reason: "quest",
      quest_id: questId,
      ...((await this.hasXpDetail()) ? { detail } : {}),
    });
    if (ev.error && ev.error.code !== UNIQUE_VIOLATION) return { ok: false, error: ev.error.message };

    return { ok: true, alreadyDone: false, xpAwarded: xp };
  }

  async questsInRange(from: Day, to: Day): Promise<StoredQuest[]> {
    const rows = (
      await fetchAll<QuestRow>("load quests", (a, b) =>
        this.db
          .from("quests")
          .select("id,day,slug,title,stat,xp,required,proof_type,params")
          .eq("user_id", this.userId)
          .gte("day", from)
          .lte("day", to)
          .order("id")
          .range(a, b),
      )
    ).filter((r) => KNOWN_SLUGS.includes(r.slug));
    const done = await this.completedAtByQuest(rows.map((r) => r.id));
    return rows.map((r) => toStored(r, done.get(r.id) ?? null));
  }

  async xpEventsInRange(from: Day, to: Day) {
    return fetchAll<{ day: Day; amount: number; reason: string }>("load xp events", (a, b) =>
      this.db
        .from("xp_events")
        .select("day,amount,reason")
        .eq("user_id", this.userId)
        .gte("day", from)
        .lte("day", to)
        .order("id")
        .range(a, b),
    );
  }

  async recordPenalty(day: Day, xpLost: number): Promise<boolean> {
    const r = await this.db
      .from("xp_events")
      .insert({ user_id: this.userId, day, amount: -Math.abs(Math.floor(xpLost)), reason: "penalty" });
    if (r.error) {
      if (r.error.code === UNIQUE_VIOLATION) return false;
      throw new Error(`record penalty: ${r.error.message}`);
    }
    return true;
  }

  async listWatched(): Promise<string[]> {
    if (!(await this.hasSchemaV5())) return [];
    const rows = await fetchAll<{ mark_key: string }>("load watched marks", (a, b) =>
      this.db.from("watch_marks").select("mark_key").eq("user_id", this.userId).order("mark_key").range(a, b),
    );
    return rows.map((r) => r.mark_key);
  }

  async setWatched(markKey: string, watched: boolean): Promise<void> {
    if (!MARK_KEY.test(markKey)) throw new Error("Invalid watched mark");
    if (!(await this.hasSchemaV5())) throw new Error("Run migration 0005 to save watched marks");
    const r = watched
      ? await this.db
          .from("watch_marks")
          .upsert({ user_id: this.userId, mark_key: markKey }, { onConflict: "user_id,mark_key", ignoreDuplicates: true })
      : await this.db.from("watch_marks").delete().eq("user_id", this.userId).eq("mark_key", markKey);
    fail("save watched mark", r.error);
  }

  async getReview(weekStart: Day): Promise<Record<string, unknown> | null> {
    const r = await this.db
      .from("weekly_reviews")
      .select("data")
      .eq("user_id", this.userId)
      .eq("week_start", weekStart)
      .maybeSingle();
    fail("load weekly review", r.error);
    return (r.data?.data as Record<string, unknown> | undefined) ?? null;
  }

  async saveReview(weekStart: Day, data: Record<string, unknown>): Promise<void> {
    const r = await this.db
      .from("weekly_reviews")
      .upsert({ user_id: this.userId, week_start: weekStart, data }, { onConflict: "user_id,week_start" });
    fail("save weekly review", r.error);
  }

  async getRoutine(): Promise<Routine | null> {
    const r = await this.db
      .from("routines")
      .select("id,name,data")
      .eq("user_id", this.userId)
      .order("id")
      .limit(1)
      .maybeSingle();
    fail("load routine", r.error);
    if (!r.data) return null;
    const parsed = routineSchema.safeParse({ ...(r.data.data as object), id: r.data.id, name: r.data.name });
    return parsed.success ? parsed.data : null;
  }

  async saveRoutine(routine: Routine): Promise<void> {
    const checked = routineSchema.safeParse(routine);
    if (!checked.success) throw new Error(`Routine is not valid: ${checked.error.issues[0]?.message}`);
    if (!z.uuid().safeParse(routine.id).success) throw new Error("Routine id must be a UUID");
    const { id, name, ...data } = checked.data;
    // One routine per user: remove any other, then upsert this one.
    fail("replace routine", (await this.db.from("routines").delete().eq("user_id", this.userId).neq("id", id)).error);
    fail("save routine", (await this.db.from("routines").upsert({ id, user_id: this.userId, name, data }, { onConflict: "id" })).error);
  }

  async listCompletions(): Promise<CompletionRecord[]> {
    type Row = { proof: unknown; quests: { day: string; slug: string } | { day: string; slug: string }[] | null };
    const rows = await fetchAll<Row>("load progress", (a, b) =>
      this.db
        .from("quest_completions")
        .select("proof,quests(day,slug)")
        .eq("user_id", this.userId)
        .order("id")
        .range(a, b),
    );
    const out: CompletionRecord[] = [];
    for (const r of rows) {
      const quest = Array.isArray(r.quests) ? r.quests[0] : r.quests;
      const proof = proofSchema.safeParse(r.proof);
      if (quest && proof.success) out.push({ slug: quest.slug, day: quest.day, proof: proof.data });
    }
    return out;
  }

  /** The main backup. It leaves the Journal out: that has its own export, with its own warning. */
  async exportAll(): Promise<ExportFile> {
    return this.buildExport(false);
  }
  private async buildExport(includeJournal: boolean): Promise<ExportFile> {
    const uid = this.userId;
    const [player, questRows, compRows, eventRows, reviewRows] = await Promise.all([
      this.loadPlayer(),
      fetchAll<QuestRow>("export quests", (a, b) =>
        this.db
          .from("quests")
          .select("id,day,slug,title,stat,xp,required,proof_type,params")
          .eq("user_id", uid)
          .order("id")
          .range(a, b),
      ),
      fetchAll<{ quest_id: string; completed_at: string; proof: unknown }>("export completions", (a, b) =>
        this.db.from("quest_completions").select("quest_id,completed_at,proof").eq("user_id", uid).order("id").range(a, b),
      ),
      fetchAll<{ day: string; amount: number; reason: string; quest_id: string | null; detail?: Record<string, unknown> }>(
        "export xp events",
        async (a, b) =>
          this.db
            .from("xp_events")
            .select((await this.hasXpDetail()) ? "day,amount,reason,quest_id,detail" : "day,amount,reason,quest_id")
            .eq("user_id", uid)
            // In the order they were earned. The id is random, so it is only the tie-breaker.
            .order("created_at")
            .order("id")
            .range(a, b) as unknown as PromiseLike<{
            data: { day: string; amount: number; reason: string; quest_id: string | null; detail?: Record<string, unknown> }[] | null;
            error: { message: string } | null;
          }>,
      ),
      fetchAll<{ week_start: string; data: Record<string, unknown> }>("export reviews", (a, b) =>
        this.db.from("weekly_reviews").select("week_start,data").eq("user_id", uid).order("id").range(a, b),
      ),
    ]);

    const rows = questRows;
    const slugById = new Map(rows.map((r) => [r.id, r.slug]));
    const compById = new Map(compRows.map((c) => [c.quest_id, c]));

    return {
      version: EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      player,
      quests: rows
        .sort((a, b) => (a.day + a.slug).localeCompare(b.day + b.slug))
        .map((r) => ({
          day: r.day,
          slug: r.slug,
          title: r.title,
          stat: r.stat,
          xp: r.xp,
          required: r.required,
          proofType: r.proof_type,
          params: r.params,
          completedAt: compById.get(r.id)?.completed_at ?? null,
          proof: compById.get(r.id)?.proof ?? null,
        })),
      xpEvents: eventRows.map((e) => ({
        day: e.day,
        amount: e.amount,
        reason: e.reason,
        questSlug: e.quest_id ? (slugById.get(e.quest_id) ?? null) : null,
        detail: e.detail ?? {},
      })),
      weeklyReviews: reviewRows.map((w) => ({ weekStart: w.week_start, data: w.data })),
      dsaProgress: (await this.listDsaProgress()).map(({ problemId, day, result, minutes, skipped, slot }) => ({ problemId, day, result, minutes, skipped, slot: slot ?? null })),
      journal: includeJournal ? await this.journalForBackup() : null,
      routine: await this.getRoutine(),
      watched: await this.listWatched(),
    };
  }

  /** The Journal as it goes into a backup: no PIN, and null when it was never used. */
  private async journalForBackup(): Promise<ExportFile["journal"]> {
    const j = await this.getJournal();
    if (j.data.startDay === null && j.data.why === "" && j.entries.length === 0) return null;
    return { why: j.data.why, startDay: j.data.startDay, best: j.data.best, entries: j.entries.map((e) => ({ occurredAt: e.occurredAt, tags: e.tags })) };
  }
  async importAll(file: ExportFile): Promise<void> {
    // Validate everything first. Nothing is touched if the file is bad.
    const checked = checkImport(file);
    if (!checked.ok) throw new Error(`Import rejected: ${checked.error}`);

    // Keep a copy so a failure halfway can put the old data back.
    // The safety copy includes the Journal only when the import is going to replace it.
    const backup = await this.buildExport(checked.file.journal !== null);
    try {
      await this.wipe(checked.file.journal !== null);
      await this.write(checked.file);
    } catch (err) {
      try {
        await this.wipe(backup.journal !== null);
        await this.write(backup);
      } catch {
        throw new Error(
          `Import failed and the automatic restore also failed. Original error: ${(err as Error).message}`,
        );
      }
      throw new Error(`Import failed, your previous data was restored: ${(err as Error).message}`);
    }
  }

  async startFresh(): Promise<void> {
    await this.wipe(false);
    // lastCheckedDay is empty, so the first load counts from yesterday: no missed days, no penalty.
    await this.savePlayer(createPlayer());
  }
  private async wipe(includeJournal: boolean): Promise<void> {
    const uid = this.userId;
    // Deleting quests cascades to completions.
    const tables = [
      "xp_events",
      "quests",
      "weekly_reviews",
      ...((await this.hasSchemaV5()) ? ["watch_marks"] : []),
      ...((await this.hasSchemaV7()) ? ["dsa_progress"] : []),
      // Only when the backup has a Journal. The Journal's settings row stays, so the PIN is not lost.
      ...(includeJournal ? ["relapse_log"] : []),
    ];
    for (const table of tables) {
      const r = await this.db.from(table).delete().eq("user_id", uid);
      fail(`clear ${table}`, r.error);
    }
  }

  private async write(file: ExportFile): Promise<void> {
    const uid = this.userId;
    if (file.quests.length === 0) {
      await this.savePlayer(file.player);
      return this.writeRest(file, new Map());
    }
    const ins = await this.db
      .from("quests")
      .insert(
        file.quests.map((q) => ({
          user_id: uid,
          day: q.day,
          slug: q.slug,
          title: q.title,
          stat: q.stat,
          xp: q.xp,
          required: q.required,
          proof_type: q.proofType,
          params: q.params,
        })),
      )
      .select("id,day,slug");
    fail("restore quests", ins.error);
    const idByKey = new Map((ins.data ?? []).map((r) => [`${r.day}/${r.slug}`, r.id as string]));
    await this.writeRest(file, idByKey);
    await this.savePlayer(file.player);
  }

  private async writeRest(file: ExportFile, idByKey: Map<string, string>): Promise<void> {
    const uid = this.userId;

    const completions = file.quests
      .filter((q) => q.completedAt)
      .map((q) => ({
        user_id: uid,
        quest_id: idByKey.get(`${q.day}/${q.slug}`),
        completed_at: q.completedAt,
        proof: q.proof,
      }));
    if (completions.length) fail("restore completions", (await this.db.from("quest_completions").insert(completions)).error);

    const hasDetail = await this.hasXpDetail();
    // Each event gets its own timestamp, so the backup's order survives the restore (see the DSA rows below).
    const eventBase = Date.now() - file.xpEvents.length;
    const events = file.xpEvents.map((e, i) => ({
      user_id: uid,
      created_at: new Date(eventBase + i).toISOString(),
      day: e.day,
      amount: e.amount,
      reason: e.reason,
      quest_id: e.questSlug ? (idByKey.get(`${e.day}/${e.questSlug}`) ?? null) : null,
      ...(hasDetail ? { detail: e.detail } : {}),
    }));
    if (events.length) fail("restore xp events", (await this.db.from("xp_events").insert(events)).error);

    const reviews = file.weeklyReviews.map((w) => ({ user_id: uid, week_start: w.weekStart, data: w.data }));
    if (reviews.length) fail("restore reviews", (await this.db.from("weekly_reviews").insert(reviews)).error);

    if (file.routine) await this.saveRoutine(file.routine);

    if (file.dsaProgress.length > 0 && (await this.hasSchemaV7())) {
      // A backup lists rows in the order they were saved. Give each its own timestamp so that order survives the restore
      // (rows inserted together would otherwise tie, and results are shown in the order they were logged).
      const base = Date.now() - file.dsaProgress.length;
      const rows = file.dsaProgress.map((r, i) => ({ user_id: uid, problem_id: r.problemId, day: r.day, result: r.result, minutes: r.minutes, skipped: r.skipped, slot: r.slot, created_at: new Date(base + i).toISOString() }));
      fail("restore DSA progress", (await this.db.from("dsa_progress").insert(rows)).error);
    }

    if (file.journal) {
      const current = (await this.getJournal()).data;
      await this.saveJournalData({ why: file.journal.why, startDay: file.journal.startDay, best: file.journal.best, pin: current.pin });
      if (file.journal.entries.length > 0) {
        fail(
          "restore journal",
          (await this.db.from("relapse_log").insert(file.journal.entries.map((e) => ({ user_id: uid, occurred_at: e.occurredAt, tags: e.tags })))).error,
        );
      }
    }
    if (file.watched.length > 0 && (await this.hasSchemaV5())) {
      const marks = file.watched.map((mark_key) => ({ user_id: uid, mark_key }));
      fail("restore watched marks", (await this.db.from("watch_marks").insert(marks)).error);
    }
  }
}

/** An entry with unreadable tags still counts as an entry. */
function parseTags(raw: unknown): EntryTags {
  const r = entryTagsSchema.safeParse(raw);
  return r.success ? r.data : { streak: 0 };
}
function toStored(r: QuestRow, completedAt: string | null): StoredQuest {
  return {
    id: r.id,
    day: r.day,
    slug: r.slug,
    title: r.title,
    stat: r.stat,
    xp: r.xp,
    required: r.required,
    proofType: r.proof_type,
    params: r.params,
    completedAt,
  };
}
