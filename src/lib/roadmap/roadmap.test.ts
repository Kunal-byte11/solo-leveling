import { describe, expect, it } from "vitest";
import {
  AI_ROADMAP,
  DSA_ROADMAP,
  deriveProgress,
  findItem,
  nextAiTopic,
  nextDsaProblems,
  roadmapSchema,
  stageProgress,
  type CompletionRecord,
  type Progress,
} from "./index";

const empty = (): Progress => deriveProgress([]);
const problemRecord = (day: string, ...ids: string[]): CompletionRecord => ({
  slug: "dsa",
  day,
  proof: {
    type: "problem_log",
    taughtTeddy: false,
    problems: ids.map((problemId) => ({ problemId, title: problemId, approach: "x".repeat(12), hintLevel: 1 })),
  },
});
const topicRecord = (day: string, topicId: string, topicDone = true): CompletionRecord => ({
  slug: "ai",
  day,
  proof: { type: "focus_session", minutes: 60, summary: "s".repeat(40), topicId, topicDone, taughtTeddy: false },
});

describe("roadmap data", () => {
  const allDsa = DSA_ROADMAP.stages.flatMap((s) => s.topics).flatMap((t) => t.items);
  const allAi = AI_ROADMAP.stages.flatMap((s) => s.topics);

  it("parses against the schema", () => {
    expect(roadmapSchema.safeParse(DSA_ROADMAP).success).toBe(true);
    expect(roadmapSchema.safeParse(AI_ROADMAP).success).toBe(true);
  });
  it("keeps all 267 DSA items exactly once", () => {
    expect(allDsa).toHaveLength(267);
    expect(new Set(allDsa.map((i) => i.id)).size).toBe(267);
  });
  it("keeps all 70 tracker AI topics and adds 10 from the tutor notes", () => {
    expect(allAi.filter((t) => t.source === "tracker")).toHaveLength(70);
    expect(allAi.filter((t) => t.source === "tutor")).toHaveLength(10);
    expect(new Set(allAi.map((t) => t.id)).size).toBe(allAi.length);
  });
  it("follows the tracker's own section order, with Strings moved to the end", () => {
    const ids = DSA_ROADMAP.stages.map((s) => s.id);
    // Tracker sections 1 to 17 in order, except section 5 (Strings), which the tracker says to do last.
    expect(ids).toEqual(["sec-1", "sec-2", "sec-3", "sec-4", "sec-6", "sec-7", "sec-8", "sec-9", "sec-10", "sec-11", "sec-12", "sec-13", "sec-14", "sec-15", "sec-16", "sec-17", "sec-5"]);
    expect(DSA_ROADMAP.stages.at(-1)?.title).toBe("Strings");
  });
  it("follows the tutor's AI phases, with LLM APIs before RAG before agents before evals", () => {
    const ids = AI_ROADMAP.stages.map((s) => s.id);
    expect(ids.indexOf("p2-llm-apis")).toBeLessThan(ids.indexOf("p3-rag"));
    expect(ids.indexOf("p3-rag")).toBeLessThan(ids.indexOf("p5-agents"));
    expect(ids.indexOf("p5-agents")).toBeLessThan(ids.indexOf("p6-evals"));
    expect(ids.at(-1)).toBe("p9-fde");
  });
  it("marks theory items so they never count as problems to solve", () => {
    expect(allDsa.filter((i) => i.kind === "theory").length).toBeGreaterThan(5);
  });
});

describe("nextDsaProblems", () => {
  it("starts with the first practice problems and offers that topic's theory", () => {
    const s = nextDsaProblems(DSA_ROADMAP, empty(), 2);
    expect(s.problems).toHaveLength(2);
    expect(s.problems.every((p) => p.item.kind === "practice")).toBe(true);
    expect(s.problems[0].stage.id).toBe("sec-1"); // the tracker's first section
    expect(s.theory.every((t) => t.kind === "theory")).toBe(true);
  });
  it("skips solved problems and moves on", () => {
    const first = nextDsaProblems(DSA_ROADMAP, empty(), 2).problems.map((p) => p.item.id);
    const next = nextDsaProblems(DSA_ROADMAP, deriveProgress([problemRecord("2026-03-02", ...first)]), 2);
    expect(next.problems.map((p) => p.item.id)).not.toEqual(first);
    expect(next.problems.some((p) => first.includes(p.item.id))).toBe(false);
  });
  it("crosses into the next topic when one has fewer problems left than requested", () => {
    const s = nextDsaProblems(DSA_ROADMAP, empty(), 30);
    expect(new Set(s.problems.map((p) => p.topic.id)).size).toBeGreaterThan(1);
  });
  it("returns nothing once everything is solved", () => {
    const ids = DSA_ROADMAP.stages.flatMap((s) => s.topics).flatMap((t) => t.items).map((i) => i.id);
    expect(nextDsaProblems(DSA_ROADMAP, deriveProgress([problemRecord("2026-03-02", ...ids)]), 2).problems).toEqual([]);
  });
});

describe("nextAiTopic", () => {
  it("starts in phase 1 with a must topic", () => {
    const n = nextAiTopic(AI_ROADMAP, empty())!;
    expect(n.stage.id).toBe("p1-foundations");
    expect(n.topic.priority).toBe("must");
  });
  it("does mark a topic done only when topicDone is set", () => {
    const first = nextAiTopic(AI_ROADMAP, empty())!.topic.id;
    expect(nextAiTopic(AI_ROADMAP, deriveProgress([topicRecord("2026-03-02", first, false)]))!.topic.id).toBe(first);
    expect(nextAiTopic(AI_ROADMAP, deriveProgress([topicRecord("2026-03-02", first, true)]))!.topic.id).not.toBe(first);
  });
  it("finishes a stage's must topics before its often topics, and leaves bonus for last", () => {
    const stage = AI_ROADMAP.stages[0];
    const must = stage.topics.filter((t) => t.priority === "must").map((t) => t.id);
    const progress = deriveProgress(must.map((id) => topicRecord("2026-03-02", id)));
    const n = nextAiTopic(AI_ROADMAP, progress)!;
    expect(n.stage.id).toBe(stage.id);
    expect(n.topic.priority).toBe("often");

    const allButBonus = AI_ROADMAP.stages.flatMap((s) => s.topics).filter((t) => t.priority !== "bonus");
    const late = nextAiTopic(AI_ROADMAP, deriveProgress(allButBonus.map((t) => topicRecord("2026-03-02", t.id))))!;
    expect(late.topic.priority).toBe("bonus");
  });
  it("returns null when every topic is done", () => {
    const all = AI_ROADMAP.stages.flatMap((s) => s.topics).map((t) => topicRecord("2026-03-02", t.id));
    expect(nextAiTopic(AI_ROADMAP, deriveProgress(all))).toBeNull();
  });
});

describe("progress helpers", () => {
  it("counts solved practice problems and finished topics per stage", () => {
    const first = nextDsaProblems(DSA_ROADMAP, empty(), 3).problems.map((p) => p.item.id);
    const dsa = stageProgress(DSA_ROADMAP, deriveProgress([problemRecord("2026-03-02", ...first)]));
    expect(dsa[0].done).toBe(3);
    expect(dsa[0].total).toBeGreaterThan(3);
    const ai = stageProgress(AI_ROADMAP, deriveProgress([topicRecord("2026-03-02", "1-python-basics")]));
    expect(ai[0].done).toBe(1);
  });
  it("ignores problems logged without a roadmap id", () => {
    const rec: CompletionRecord = {
      slug: "dsa",
      day: "2026-03-02",
      proof: { type: "problem_log", taughtTeddy: false, problems: [{ title: "Custom", approach: "x".repeat(12), hintLevel: 2 }] },
    };
    expect(deriveProgress([rec]).solved.size).toBe(0);
  });
  it("finds an item with its topic and stage", () => {
    const found = findItem(DSA_ROADMAP, "dsa-3")!;
    expect(found.item.id).toBe("dsa-3");
    expect(found.stage.id).toBeTruthy();
    expect(findItem(DSA_ROADMAP, "nope")).toBeNull();
  });
});
