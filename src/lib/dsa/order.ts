import { daysBetween, type Day } from "@/lib/engine/dates";
import type { Item, Roadmap, Stage, Topic } from "@/lib/roadmap/schema";
import { DIFFICULTY_ORDER } from "./config";

/** Where a problem sits in the Easy, unrated, Medium, Hard order. */
export const difficultyRank = (item: Item): number => DIFFICULTY_ORDER[item.difficulty ?? "unrated"];

export type LocatedProblem = { item: Item; stage: Stage; topic: Topic };

/**
 * Every practice problem in the order they are served: the tracker's order, section by section and
 * subsection by subsection. Inside one subsection the order is Easy, unrated, Medium, Hard (the tracker's
 * own order breaks ties). A skipped problem moves to the end of ITS OWN topic. When several in one
 * topic were skipped, the one skipped earliest comes first. Theory items are never served as problems.
 */
export function orderedProblems(roadmap: Roadmap, skips: ReadonlyMap<string, Day>): LocatedProblem[] {
  const out: LocatedProblem[] = [];
  for (const stage of roadmap.stages) {
    for (const topic of stage.topics) {
      const practice = topic.items.map((item, index) => ({ item, index })).filter((x) => x.item.kind === "practice");
      const normal = practice.filter((x) => !skips.has(x.item.id)).sort((a, b) => difficultyRank(a.item) - difficultyRank(b.item) || a.index - b.index);
      const skipped = practice
        .filter((x) => skips.has(x.item.id))
        .sort((a, b) => daysBetween(skips.get(b.item.id)!, skips.get(a.item.id)!) || a.index - b.index);
      for (const x of [...normal, ...skipped]) out.push({ item: x.item, stage, topic });
    }
  }
  return out;
}

/** The next unsolved problems, in order. `exclude` hides ids (for example the one on screen). */
export function nextUnsolved(
  roadmap: Roadmap,
  solved: ReadonlySet<string>,
  skips: ReadonlyMap<string, Day>,
  count = 1,
  exclude: ReadonlySet<string> = new Set(),
): LocatedProblem[] {
  const out: LocatedProblem[] = [];
  for (const p of orderedProblems(roadmap, skips)) {
    if (solved.has(p.item.id) || exclude.has(p.item.id)) continue;
    out.push(p);
    if (out.length >= count) break;
  }
  return out;
}
