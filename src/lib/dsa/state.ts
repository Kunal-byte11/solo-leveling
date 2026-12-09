import type { Day } from "@/lib/engine/dates";
import type { Proof } from "@/lib/quests/proof";
import { deriveProgress, findItem, type CompletionRecord, type Progress } from "@/lib/roadmap/pick";
import type { Roadmap } from "@/lib/roadmap/schema";
import { buildAttempts, canSkipToday, redoQueue, todaysResults, type Attempt, type DsaRow, type RedoItem } from "./attempts";
import { HINT_LEVEL_FOR_RESULT } from "./config";
import { dailyPlan, type PlanSlot } from "./daily";
import { problemLink } from "./links";
import type { LocatedProblem } from "./order";

export type DsaView = {
  progress: Progress;
  attempts: Attempt[];
  /** Today's problems for the daily quest: the ones already logged, then the ones still to do. */
  plan: PlanSlot[];
  /** The next problem still to do for the daily quest. Null when today's are all logged or the list is done. */
  current: LocatedProblem | null;
  /** The problem the redo quest is on: the oldest one due. Null when nothing is due. */
  redoCurrent: (LocatedProblem & { since: string }) | null;
  redoDue: number;
  redoWaiting: RedoItem[];
  /** Results logged today, by quest. */
  todaysDsa: Attempt[];
  todaysRedo: Attempt[];
  canSkip: boolean;
};

/** Everything the DSA screens need, worked out from saved results and finished quests. Pure. */
export function dsaView(roadmap: Roadmap, records: CompletionRecord[], rows: readonly DsaRow[], today: Day): DsaView {
  const progress = deriveProgress(records, rows);
  const attempts = buildAttempts(rows, records);
  const queue = redoQueue(attempts, today);
  const plan = dailyPlan(roadmap, attempts, progress.solved, progress.skips, today);
  const redoItem = queue.due.map((r) => ({ r, found: findItem(roadmap, r.problemId) })).find((x) => x.found !== null);
  return {
    progress,
    attempts,
    plan,
    current: plan.find((p) => !p.done && p.problem)?.problem ?? null,
    redoCurrent: redoItem?.found ? { ...redoItem.found, since: redoItem.r.since } : null,
    redoDue: queue.due.length,
    redoWaiting: queue.waiting,
    todaysDsa: todaysResults(attempts, today, "dsa"),
    todaysRedo: todaysResults(attempts, today, "redo"),
    canSkip: canSkipToday(rows, today),
  };
}

type ProblemLogProof = Extract<Proof, { type: "problem_log" }>;

/** The proof for a quest, built from results already saved, so nothing is typed. */
export function dsaProof(roadmap: Roadmap, results: readonly Attempt[]): ProblemLogProof {
  return {
    type: "problem_log",
    taughtTeddy: false,
    problems: results.map((a) => {
      const found = findItem(roadmap, a.problemId);
      return {
        problemId: a.problemId,
        title: found?.item.title ?? a.problemId,
        link: found ? problemLink(found.item)?.href : undefined,
        hintLevel: HINT_LEVEL_FOR_RESULT[a.result],
        result: a.result,
        minutes: a.minutes ?? 0,
      };
    }),
  };
}
