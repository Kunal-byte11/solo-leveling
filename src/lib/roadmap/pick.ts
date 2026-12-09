import { isResultRow, skipMap, type DsaRow } from "@/lib/dsa/attempts";
import { nextUnsolved } from "@/lib/dsa/order";
import { daysBetween, type Day } from "@/lib/engine/dates";
import type { Proof } from "@/lib/quests/proof";
import type { Item, Roadmap, Stage, Topic } from "./schema";

/** A finished quest's proof, with the quest it belonged to. */
export type CompletionRecord = { slug: string; day: Day; proof: Proof };

export type Progress = {
  /** Roadmap item ids logged in any problem log. */
  solved: Set<string>;
  /** Last day each item was solved or redone. */
  lastAttempt: Map<string, Day>;
  /** AI topics finished in a focus session. */
  doneTopics: Set<string>;
  /** Problems skipped, with the latest day each was skipped. They go to the end of their topic. */
  skips: Map<string, Day>;
};

/** Progress from finished quests, plus saved DSA results and skips. */
export function deriveProgress(records: CompletionRecord[], dsaRows: readonly DsaRow[] = []): Progress {
  const solved = new Set<string>();
  const lastAttempt = new Map<string, Day>();
  const doneTopics = new Set<string>();
  for (const r of records) {
    if (r.proof.type === "problem_log") {
      for (const p of r.proof.problems) {
        if (!p.problemId) continue;
        solved.add(p.problemId);
        const prev = lastAttempt.get(p.problemId);
        if (!prev || daysBetween(prev, r.day) > 0) lastAttempt.set(p.problemId, r.day);
      }
    } else if (r.proof.type === "focus_session" && r.proof.topicDone && r.proof.topicId) {
      doneTopics.add(r.proof.topicId);
    }
  }
  for (const r of dsaRows) {
    if (!isResultRow(r)) continue;
    solved.add(r.problemId);
    const prev = lastAttempt.get(r.problemId);
    if (!prev || daysBetween(prev, r.day) > 0) lastAttempt.set(r.problemId, r.day);
  }
  return { solved, lastAttempt, doneTopics, skips: skipMap(dsaRows) };
}

export type Located<T> = T & { stage: Stage; topic: Topic };

export type DsaSuggestion = {
  /** Unsolved practice problems, in tutor order, up to the requested count. */
  problems: Located<{ item: Item }>[];
  /** Theory items (videos, reading) in the first topic that has work left. */
  theory: Item[];
};

/** The next problems to solve, in the tracker's order, with a skipped problem at the end of its topic. */
export function nextDsaProblems(roadmap: Roadmap, progress: Progress, count: number): DsaSuggestion {
  const problems = nextUnsolved(roadmap, progress.solved, progress.skips, count);
  const theory = problems[0] ? problems[0].topic.items.filter((i) => i.kind === "theory") : [];
  return { problems, theory };
}

const PRIORITY_ORDER = { must: 0, often: 1, bonus: 2 } as const;

/**
 * The next AI topic. Inside a stage the order is must, then often, keeping the
 * file order within each. Bonus topics are left until every stage is finished.
 */
export function nextAiTopic(roadmap: Roadmap, progress: Progress): { stage: Stage; topic: Topic } | null {
  const bonus: { stage: Stage; topic: Topic }[] = [];
  for (const stage of roadmap.stages) {
    const open = stage.topics.filter((t) => !progress.doneTopics.has(t.id));
    const core = open
      .filter((t) => (t.priority ?? "must") !== "bonus")
      .map((t, i) => ({ t, i }))
      .sort((a, b) => PRIORITY_ORDER[a.t.priority ?? "must"] - PRIORITY_ORDER[b.t.priority ?? "must"] || a.i - b.i);
    if (core.length > 0) return { stage, topic: core[0].t };
    for (const t of open) bonus.push({ stage, topic: t });
  }
  return bonus[0] ?? null;
}

export function findItem(roadmap: Roadmap, id: string): Located<{ item: Item }> | null {
  for (const stage of roadmap.stages) {
    for (const topic of stage.topics) {
      const item = topic.items.find((i) => i.id === id);
      if (item) return { item, stage, topic };
    }
  }
  return null;
}

export type StageProgress = { stage: Stage; done: number; total: number };

/** Per-stage counts. DSA counts practice problems solved, AI counts topics finished. */
export function stageProgress(roadmap: Roadmap, progress: Progress): StageProgress[] {
  return roadmap.stages.map((stage) => {
    let done = 0;
    let total = 0;
    for (const topic of stage.topics) {
      if (topic.items.length === 0) {
        total += 1;
        if (progress.doneTopics.has(topic.id)) done += 1;
      } else {
        for (const item of topic.items) {
          if (item.kind !== "practice") continue;
          total += 1;
          if (progress.solved.has(item.id)) done += 1;
        }
      }
    }
    return { stage, done, total };
  });
}
