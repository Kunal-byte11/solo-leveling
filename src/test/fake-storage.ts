import { addDays, createPlayer, type Day, type PlayerState } from "@/lib/engine";
import { generateDailyQuests } from "@/lib/quests/templates";
import { validateProof } from "@/lib/quests/proof";
import { xpForProof } from "@/lib/quests/xp";
import { workoutHistory, workoutXp } from "@/lib/gym/progress";
import type { Routine } from "@/lib/gym/routine";
import { EMPTY_JOURNAL, type EntryTags, type JournalData, type JournalEntry, type JournalState, type PinRecord } from "@/lib/journal/schema";
import type { DsaRow } from "@/lib/dsa/attempts";
import { MIN_MINUTES_FOR, type DsaResult, type DsaSlot } from "@/lib/dsa/config";
import type { CompletionRecord } from "@/lib/roadmap/pick";
import type { CompleteResult, DsaWriteResult, ExportFile, GameStorage, StoredQuest } from "@/lib/storage/types";

/** In-memory GameStorage for tests. It mirrors the rules the real one gets from the database. */
export class FakeStorage implements GameStorage {
  player: PlayerState = createPlayer();
  quests: StoredQuest[] = [];
  completions: { questId: string; proof: unknown; day: Day }[] = [];
  events: { day: Day; amount: number; reason: string; detail?: Record<string, unknown> }[] = [];
  watched = new Set<string>();
  reviews = new Map<string, Record<string, unknown>>();
  v5 = true;
  v7 = true;
  dsaRows: DsaRow[] = [];
  journal: { data: JournalData; entries: JournalEntry[] } = { data: { ...EMPTY_JOURNAL }, entries: [] };
  /** The password confirmPassword accepts. */
  password = "correct-password";
  /** Set to make the next journal write fail. */
  failJournalWrites = false;
  private seq = 0;
  routine: Routine | null = null;
  ensureCalls: { day: Day; opts: { penalty?: boolean; gymRest?: boolean } }[] = [];
  penaltyCalls: { day: Day; xpLost: number }[] = [];

  constructor(init: Partial<PlayerState> = {}) {
    this.player = { ...createPlayer(), ...init };
  }

  /** Adds past quests for a day, with `done` of the required ones completed. */
  seedDay(day: Day, done: number, level = 1, opts: { gymRest?: boolean } = {}) {
    const qs = generateDailyQuests(day, level, opts);
    qs.forEach((q, i) => {
      const id = `seed-${day}-${q.slug}`;
      const finished = q.required && i < done;
      this.quests.push({ ...q, id, completedAt: finished ? `${day}T10:00:00Z` : null });
    });
  }

  async loadPlayer() { return structuredClone(this.player); }
  async savePlayer(p: PlayerState) { this.player = structuredClone(p); }
  async hasSchemaV5() { return this.v5; }

  async hasSchemaV7() { return this.v7; }
  async listDsaProgress() { return this.dsaRows.map((r) => ({ ...r })); }
  private stamp() { return new Date(Date.UTC(2026, 0, 1, 0, 0, this.seq++)).toISOString(); }
  /** The same rules the dsa_progress table enforces. */
  async logDsaResult(i: { problemId: string; day: Day; result: DsaResult; minutes: number; slot: DsaSlot }): Promise<DsaWriteResult> {
    if (!this.v7) return { ok: false, code: "not_ready", error: "Run migrations 0007_dsa_progress.sql and 0008_dsa_holiday.sql to save DSA results." };
    if (i.minutes < MIN_MINUTES_FOR[i.result]) return { ok: false, code: "invalid", error: `Work for at least ${MIN_MINUTES_FOR[i.result]} minutes first` };
    if (i.result === "memory" && i.slot === "new") return { ok: false, code: "invalid", error: "A new problem cannot be redone from memory." };
    if (this.dsaRows.some((r) => !r.skipped && r.problemId === i.problemId && r.day === i.day)) {
      return { ok: false, code: "duplicate", error: "That problem already has a result today." };
    }
    const row: DsaRow = { ...i, skipped: false, at: this.stamp() };
    this.dsaRows.push(row);
    return { ok: true, row };
  }
  async skipDsaProblem(i: { problemId: string; day: Day }): Promise<DsaWriteResult> {
    if (!this.v7) return { ok: false, code: "not_ready", error: "Run migrations 0007_dsa_progress.sql and 0008_dsa_holiday.sql to save DSA results." };
    if (this.dsaRows.some((r) => r.skipped && r.day === i.day)) return { ok: false, code: "skip_used", error: "You already skipped a problem today." };
    const row: DsaRow = { problemId: i.problemId, day: i.day, result: null, minutes: null, skipped: true, at: this.stamp() };
    this.dsaRows.push(row);
    return { ok: true, row };
  }

  /** How many times each Journal read was made, so a test can check the content is not read before the PIN. */
  journalReads = { lock: 0, full: 0 };
  /** Set to a promise to make the full Journal read wait. */
  journalGate: Promise<void> | null = null;
  async getJournalLock() { this.journalReads.lock++; return { pin: structuredClone(this.journal.data.pin) }; }
  async setJournalPin(pin: PinRecord) {
    if (this.failJournalWrites) throw new Error("Could not save the Journal");
    this.journal.data = { ...this.journal.data, pin: structuredClone(pin) };
  }
  async exportJournal() {
    const { why, startDay, best } = this.journal.data;
    return { version: 1 as const, exportedAt: "2026-03-11T12:00:00.000Z", journal: { why, startDay, best, entries: this.journal.entries.map((e) => ({ occurredAt: e.occurredAt, tags: structuredClone(e.tags) })) } };
  }
  async getJournal(): Promise<JournalState> {
    this.journalReads.full++;
    if (this.journalGate) await this.journalGate;
    return structuredClone(this.journal);
  }
  async saveJournalData(data: JournalData) {
    if (this.failJournalWrites) throw new Error("Could not save the Journal");
    this.journal.data = structuredClone(data);
  }
  async addJournalEntry(i: { occurredAt: string; tags: EntryTags }): Promise<JournalEntry> {
    const e: JournalEntry = { id: `entry-${this.seq++}`, occurredAt: i.occurredAt, tags: structuredClone(i.tags) };
    this.journal.entries.push(e);
    return structuredClone(e);
  }
  async deleteJournalEntry(id: string) { this.journal.entries = this.journal.entries.filter((e) => e.id !== id); }
  async confirmPassword(password: string) { return password === this.password; }
  async getRoutine() { return this.routine ? structuredClone(this.routine) : null; }
  async saveRoutine(r: Routine) { this.routine = structuredClone(r); }

  async ensureDailyQuests(day: Day, level: number, opts: { penalty?: boolean; gymRest?: boolean } = {}) {
    this.ensureCalls.push({ day, opts });
    for (const q of generateDailyQuests(day, level, opts)) {
      if (!this.quests.some((x) => x.day === day && x.slug === q.slug)) {
        this.quests.push({ ...q, id: `id-${day}-${q.slug}`, completedAt: null });
      }
    }
    return this.quests.filter((q) => q.day === day);
  }

  async questsInRange(from: Day, to: Day) { return this.quests.filter((q) => q.day >= from && q.day <= to); }
  async xpEventsInRange(from: Day, to: Day) { return this.events.filter((e) => e.day >= from && e.day <= to); }

  async recordPenalty(day: Day, xpLost: number) {
    this.penaltyCalls.push({ day, xpLost });
    if (this.events.some((e) => e.day === day && e.reason === "penalty")) return false;
    this.events.push({ day, amount: -xpLost, reason: "penalty" });
    return true;
  }

  async completeQuest(questId: string, proof: unknown, day: Day): Promise<CompleteResult> {
    const q = this.quests.find((x) => x.id === questId);
    if (!q) return { ok: false, error: "Quest not found" };
    const c = validateProof(q.proofType, q.params, proof);
    if (!c.ok) return { ok: false, error: c.error };
    if (this.completions.some((x) => x.questId === questId)) return { ok: true, alreadyDone: true, xpAwarded: 0 };
    let xp: number;
    let detail: Record<string, unknown> = {};
    if (c.proof.type === "workout_log") {
      const w = workoutXp(q.xp, Number(q.params.target) || 0, c.proof, workoutHistory(await this.listCompletions()));
      xp = w.xp;
      detail = { prs: w.prs.length, volume: w.volume };
    } else {
      xp = xpForProof(q.xp, c.proof);
    }
    this.completions.push({ questId, proof: c.proof, day });
    q.completedAt = `${day}T10:00:00Z`;
    this.events.push({ day, amount: xp, reason: "quest", detail });
    return { ok: true, alreadyDone: false, xpAwarded: xp };
  }

  async listCompletions(): Promise<CompletionRecord[]> {
    return this.completions.flatMap((c) => {
      const q = this.quests.find((x) => x.id === c.questId);
      return q ? [{ slug: q.slug, day: c.day, proof: c.proof as CompletionRecord["proof"] }] : [];
    });
  }

  async listWatched() { return this.v5 ? [...this.watched] : []; }
  async setWatched(key: string, on: boolean) {
    if (!this.v5) throw new Error("Run migration 0005 to save watched marks");
    if (on) this.watched.add(key); else this.watched.delete(key);
  }

  async getReview(weekStart: Day) { return this.reviews.get(weekStart) ?? null; }
  async saveReview(weekStart: Day, data: Record<string, unknown>) { this.reviews.set(weekStart, data); }

  async exportAll(): Promise<ExportFile> { throw new Error("not needed in tests"); }
  async importAll(): Promise<void> { throw new Error("not needed in tests"); }
  async startFresh(): Promise<void> {
    this.quests = [];
    this.completions = [];
    this.events = [];
    this.dsaRows = [];
    this.player = createPlayer();
  }
}

export { addDays };
