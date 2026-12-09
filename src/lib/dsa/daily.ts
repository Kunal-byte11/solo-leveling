import { daysBetween, type Day } from "@/lib/engine/dates";
import { findItem } from "@/lib/roadmap/pick";
import type { Roadmap } from "@/lib/roadmap/schema";
import { slotOf, type Attempt } from "./attempts";
import {
  DSA_DAILY_MEMORY,
  DSA_DAILY_NEW,
  DSA_DAILY_REDO,
  DSA_DAILY_RESULTS,
  NEW_RESULTS,
  DSA_RESULTS,
  REDO_WINDOW_DAYS,
  type DsaResult,
  type DsaSlot,
} from "./config";
import { difficultyRank, nextUnsolved, type LocatedProblem } from "./order";

/** What a slot asks for. A redo or memory slot with nothing to redo becomes a "new" slot (`fallback`). */
export type SlotKind = "new" | "redo-recent" | "redo-window" | "memory";

export type PlanSlot = {
  kind: SlotKind;
  /** The problem to work on. Null only when the whole list is finished. */
  problem: LocatedProblem | null;
  /** The saved result, once logged. */
  done: Attempt | null;
  /** True when this slot wanted a redo but nothing was left to redo, so it serves a new problem. */
  fallback: boolean;
  /** Short name for the strip above the problem. */
  label: string;
  /** The result buttons offered. */
  results: readonly DsaResult[];
  /** What to save with the result. A fallback is saved as "new". */
  record: Exclude<DsaSlot, "bonus">;
};

const LABEL: Record<SlotKind, string> = {
  new: "New problem",
  "redo-recent": "Redo from yesterday", // replaced by the real day when it was not yesterday
  "redo-window": `Redo from ${REDO_WINDOW_DAYS.from} to ${REDO_WINDOW_DAYS.to} days ago`,
  memory: "From memory: hardest of yesterday", // replaced by the real day when it was not yesterday
};
const idNumber = (id: string) => Number(id.replace(/\D/g, "")) || 0;
/** How much help the last attempt needed. Redo prefers the problems that needed the most. */
const struggle = (r: DsaResult): number => (r === "solution" ? 2 : r === "hints" ? 1 : 0);

function slot(kind: SlotKind, problem: LocatedProblem | null, fallback: boolean, done: Attempt | null, label?: string): PlanSlot {
  const redoLike = (kind === "redo-recent" || kind === "redo-window" || kind === "memory") && !fallback;
  const shownKind: SlotKind = fallback ? "new" : kind;
  return {
    kind: shownKind,
    problem,
    done,
    fallback,
    label: fallback ? "New problem: nothing to redo" : (label ?? LABEL[kind]),
    results: redoLike ? DSA_RESULTS : NEW_RESULTS,
    record: shownKind === "memory" ? "memory" : shownKind === "new" ? "new" : "redo",
  };
}

/**
 * Today's problems for the daily DSA quest, in the order they are shown. Done slots come first, then the ones
 * still to do: DSA_DAILY_NEW new problems, DSA_DAILY_REDO redo problems (the first from the most recent day you
 * logged problems, which is yesterday unless you took a break; the rest from REDO_WINDOW_DAYS ago), and
 * DSA_DAILY_MEMORY "from memory" problems (the hardest from that same most recent day).
 * A redo or memory slot with nothing to pick becomes a new problem. Any slot can be done in any order.
 *
 * Only results saved BEFORE today decide what comes back, so the plan does not shuffle as you log results.
 * `solved` is every problem with a saved result (today's included).
 */
export function dailyPlan(
  roadmap: Roadmap,
  attempts: readonly Attempt[],
  solved: ReadonlySet<string>,
  skips: ReadonlyMap<string, Day>,
  today: Day,
): PlanSlot[] {
  const todays = attempts.filter((a) => a.day === today && slotOf(a, attempts) !== "bonus");
  const loggedToday = new Set(todays.map((a) => a.problemId));
  const located = (id: string) => {
    const f = findItem(roadmap, id);
    return f ? ({ item: f.item, stage: f.stage, topic: f.topic } satisfies LocatedProblem) : null;
  };

  // The latest attempt at each problem before today.
  const before = new Map<string, Attempt>();
  for (const a of attempts) {
    if (daysBetween(a.day, today) <= 0) continue;
    const cur = before.get(a.problemId);
    if (!cur || daysBetween(cur.day, a.day) > 0 || (a.day === cur.day && (a.at ?? "") >= (cur.at ?? ""))) before.set(a.problemId, a);
  }
  const ago = (a: Attempt) => daysBetween(a.day, today);
  const free = [...before.values()].filter((a) => !loggedToday.has(a.problemId) && located(a.problemId));

  // Slots already logged today.
  const loggedMemory = todays.filter((a) => a.slot === "memory").length;
  const loggedRedo = todays.filter((a) => a.slot === "redo");
  const loggedNew = todays.length - loggedMemory - loggedRedo.length;
  // The most recent day with logged problems, decided from everything before today so it does not move as you log.
  const recentDay = [...before.values()].reduce<Day | null>((m, a) => (m === null || daysBetween(m, a.day) > 0 ? a.day : m), null);
  const doneRecent = loggedRedo.filter((a) => {
    const prev = before.get(a.problemId);
    return prev !== undefined && prev.day === recentDay;
  }).length;

  const remaining = Math.max(0, DSA_DAILY_RESULTS - todays.length);
  const pendingMemory = Math.max(0, DSA_DAILY_MEMORY - loggedMemory);
  const pendingRedoTotal = Math.max(0, DSA_DAILY_REDO - loggedRedo.length);
  const pendingRecent = DSA_DAILY_REDO >= 1 && doneRecent === 0 && pendingRedoTotal > 0 ? 1 : 0;
  const pendingWindow = pendingRedoTotal - pendingRecent;
  const pendingNew = Math.max(0, DSA_DAILY_NEW - loggedNew);

  // Picks. Memory and redo slot 1 both draw from the most recent day. Memory takes its hardest problem first, then redo slot 1 picks from what is left.
  const taken = new Set<string>();
  const recentDayAttempts = free.filter((a) => recentDay !== null && a.day === recentDay);
  const hardest = (a: Attempt) => {
    const f = located(a.problemId)!;
    return difficultyRank(f.item);
  };
  const memoryPicks = [...recentDayAttempts]
    .sort((a, b) => hardest(b) - hardest(a) || struggle(b.result) - struggle(a.result) || idNumber(a.problemId) - idNumber(b.problemId))
    .slice(0, pendingMemory);
  memoryPicks.forEach((a) => taken.add(a.problemId));
  const recentPicks = free
    .filter((a) => recentDay !== null && a.day === recentDay && !taken.has(a.problemId))
    .sort((a, b) => struggle(b.result) - struggle(a.result) || idNumber(a.problemId) - idNumber(b.problemId))
    .slice(0, pendingRecent);
  recentPicks.forEach((a) => taken.add(a.problemId));
  const windowPicks = free
    .filter((a) => ago(a) >= REDO_WINDOW_DAYS.from && ago(a) <= REDO_WINDOW_DAYS.to && !taken.has(a.problemId))
    .sort((a, b) => struggle(b.result) - struggle(a.result) || ago(b) - ago(a) || idNumber(a.problemId) - idNumber(b.problemId))
    .slice(0, pendingWindow);

  const wanted: { kind: SlotKind; pick: Attempt | null }[] = [
    ...Array.from({ length: pendingNew }, () => ({ kind: "new" as const, pick: null })),
    ...Array.from({ length: pendingRecent }, (_, i) => ({ kind: "redo-recent" as const, pick: recentPicks[i] ?? null })),
    ...Array.from({ length: pendingWindow }, (_, i) => ({ kind: "redo-window" as const, pick: windowPicks[i] ?? null })),
    ...Array.from({ length: pendingMemory }, (_, i) => ({ kind: "memory" as const, pick: memoryPicks[i] ?? null })),
  ].slice(0, remaining);

  const needNew = wanted.filter((w) => w.kind === "new" || w.pick === null || !located(w.pick.problemId)).length;
  const fresh = nextUnsolved(roadmap, solved, skips, needNew);
  let f = 0;
  const pending = wanted.map((w): PlanSlot => {
    if (w.kind !== "new" && w.pick && located(w.pick.problemId)) {
      const when = ago(w.pick);
      const label =
        when === 1 ? undefined : w.kind === "redo-recent" ? `Redo from ${when} days ago` : w.kind === "memory" ? `From memory: hardest of ${when} days ago` : undefined;
      return slot(w.kind, located(w.pick.problemId), false, null, label);
    }
    return slot(w.kind, fresh[f++] ?? null, w.kind !== "new", null);
  });

  const doneSlots = todays.map((a): PlanSlot => {
    const kind: SlotKind = a.slot === "memory" ? "memory" : a.slot === "redo" ? "redo-recent" : "new";
    return slot(kind, located(a.problemId), false, a);
  });
  return [...doneSlots, ...pending];
}

/** The single problem of the redo BONUS quest: a problem that came due after seeing its solution. */
export function bonusSlot(problem: LocatedProblem | null): PlanSlot {
  return { kind: "redo-recent", problem, done: null, fallback: false, label: "Redo bonus", results: DSA_RESULTS, record: "redo" };
}
