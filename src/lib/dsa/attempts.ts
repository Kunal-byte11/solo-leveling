import { addDays, daysBetween, type Day } from "@/lib/engine/dates";
import type { CompletionRecord } from "@/lib/roadmap/pick";
import { DSA_RESULTS, REDO_AFTER_DAYS, SKIPS_PER_DAY, resultForHintLevel, type DsaResult, type DsaSlot } from "./config";

/** One row of the dsa_progress table. A skip has no result and no minutes. */
export type DsaRow = {
  problemId: string;
  day: Day;
  result: DsaResult | null;
  minutes: number | null;
  skipped: boolean;
  /** What kind of result it was. Rows saved before migration 0008 have none (see slotOf). */
  slot?: DsaSlot | null;
  /** When it was saved, to keep results in the order they were logged. */
  at?: string;
};

/** A problem you worked on: a saved result, or an entry from an older completion. */
export type Attempt = { problemId: string; day: Day; result: DsaResult; minutes: number | null; slot?: DsaSlot | null; at?: string };

export const isResultRow = (r: DsaRow): r is DsaRow & { result: DsaResult; minutes: number } =>
  !r.skipped && r.result !== null && (DSA_RESULTS as readonly string[]).includes(r.result);

/**
 * Attempts recorded by the old text form: completed quests whose problem entries carry no `result`.
 * Entries from the new form are skipped here because their rows are already in dsa_progress.
 */
export function legacyAttempts(records: readonly CompletionRecord[]): Attempt[] {
  const out: Attempt[] = [];
  for (const r of records) {
    if (r.proof.type !== "problem_log") continue;
    for (const p of r.proof.problems) {
      if (!p.problemId || p.result !== undefined) continue;
      out.push({ problemId: p.problemId, day: r.day, result: resultForHintLevel(p.hintLevel), minutes: null });
    }
  }
  return out;
}

/** Every attempt, oldest day first. Two attempts at one problem on one day count once, the saved row winning. */
export function buildAttempts(rows: readonly DsaRow[], records: readonly CompletionRecord[]): Attempt[] {
  const byKey = new Map<string, Attempt>();
  for (const a of legacyAttempts(records)) byKey.set(`${a.problemId}|${a.day}`, a);
  for (const r of rows) {
    if (isResultRow(r)) byKey.set(`${r.problemId}|${r.day}`, { problemId: r.problemId, day: r.day, result: r.result, minutes: r.minutes, slot: r.slot ?? null, at: r.at });
  }
  return [...byKey.values()].sort((a, b) => daysBetween(b.day, a.day) || (a.at ?? "").localeCompare(b.at ?? ""));
}

/** For each skipped problem, the most recent day it was skipped. */
export function skipMap(rows: readonly DsaRow[]): Map<string, Day> {
  const m = new Map<string, Day>();
  for (const r of rows) {
    if (!r.skipped) continue;
    const prev = m.get(r.problemId);
    if (!prev || daysBetween(prev, r.day) > 0) m.set(r.problemId, r.day);
  }
  return m;
}

export const skipsUsedToday = (rows: readonly DsaRow[], today: Day): number => rows.filter((r) => r.skipped && r.day === today).length;
export const canSkipToday = (rows: readonly DsaRow[], today: Day): boolean => skipsUsedToday(rows, today) < SKIPS_PER_DAY;

/** A redo attempt is one made after an earlier day's attempt at the same problem. */
export const isRedoAttempt = (a: Attempt, all: readonly Attempt[]): boolean =>
  all.some((x) => x.problemId === a.problemId && daysBetween(x.day, a.day) > 0);

/**
 * What kind of result an attempt was. Saved rows say so. For older rows (no slot) a first attempt was a "new"
 * problem and a later attempt at the same problem was a redo BONUS quest result.
 */
export const slotOf = (a: Attempt, all: readonly Attempt[]): DsaSlot => a.slot ?? (isRedoAttempt(a, all) ? "bonus" : "new");
/**
 * Today's results for one quest, in the order they were logged. The daily DSA quest counts every result except
 * the redo bonus quest's, which counts only its own.
 */
export function todaysResults(attempts: readonly Attempt[], today: Day, kind: "dsa" | "redo"): Attempt[] {
  return attempts.filter((a) => a.day === today && (slotOf(a, attempts) === "bonus") === (kind === "redo"));
}
export type RedoItem = {
  problemId: string;
  /** The day you saw the solution. */
  since: Day;
  /** The first day it can come back. */
  dueOn: Day;
};

const idNumber = (id: string) => Number(id.replace(/\D/g, "")) || 0;

/**
 * Problems whose latest attempt was "Saw the solution". They come back REDO_AFTER_DAYS later:
 * `due` today or earlier (oldest first), `waiting` for later. Redoing one with any other result removes it.
 * Seeing the solution again starts the wait again.
 */
export function redoQueue(attempts: readonly Attempt[], today: Day): { due: RedoItem[]; waiting: RedoItem[] } {
  const latest = new Map<string, Attempt>();
  for (const a of attempts) {
    const cur = latest.get(a.problemId);
    if (!cur || daysBetween(cur.day, a.day) > 0 || (a.day === cur.day && (a.at ?? "") >= (cur.at ?? ""))) latest.set(a.problemId, a);
  }
  const items: RedoItem[] = [...latest.values()]
    .filter((a) => a.result === "solution" && daysBetween(a.day, today) >= 0)
    .map((a) => ({ problemId: a.problemId, since: a.day, dueOn: addDays(a.day, REDO_AFTER_DAYS) }))
    .sort((a, b) => daysBetween(b.since, a.since) || idNumber(a.problemId) - idNumber(b.problemId));
  return {
    due: items.filter((i) => daysBetween(i.dueOn, today) >= 0),
    waiting: items.filter((i) => daysBetween(i.dueOn, today) < 0),
  };
}
