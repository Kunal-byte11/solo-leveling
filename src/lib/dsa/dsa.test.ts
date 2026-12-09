import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildAttempts,
  canSkipToday,
  isRedoAttempt,
  legacyAttempts,
  redoQueue,
  skipMap,
  skipsUsedToday,
  todaysResults,
  type Attempt,
  type DsaRow,
} from "./attempts";
import {
  DSA_DAILY_MEMORY,
  DSA_DAILY_NEW,
  DSA_DAILY_REDO,
  DSA_DAILY_RESULTS,
  DSA_MAX_MINUTES,
  DSA_MIN_MINUTES,
  DSA_RESULTS,
  DSA_SHORT_MIN_MINUTES,
  DSA_SLOTS,
  HINT_LEVEL_FOR_RESULT,
  MIN_MINUTES_FOR,
  REDO_AFTER_DAYS,
  RESULT_LABEL,
  RESULT_XP_FACTOR,
  SKIPS_PER_DAY,
  resultForHintLevel,
} from "./config";
import { problemLink } from "./links";
import { difficultyRank, nextUnsolved, orderedProblems } from "./order";
import { dsaProof, dsaView } from "./state";
import { generateDailyQuests } from "@/lib/quests/templates";
import { proofSchema, validateProof } from "@/lib/quests/proof";
import { DSA_ROADMAP, deriveProgress, findItem, nextDsaProblems, type CompletionRecord } from "@/lib/roadmap";

const root = path.resolve(import.meta.dirname, "../../..");
const all = DSA_ROADMAP.stages.flatMap((s) => s.topics).flatMap((t) => t.items);
const practice = all.filter((i) => i.kind === "practice");
const row = (problemId: string, day: string, result: DsaRow["result"] = "alone", minutes = 12, at?: string): DsaRow => ({ problemId, day, result, minutes, skipped: false, at });
const skip = (problemId: string, day: string): DsaRow => ({ problemId, day, result: null, minutes: null, skipped: true });
const ids = (n = 1, skips: DsaRow[] = [], solved: string[] = []) =>
  nextUnsolved(DSA_ROADMAP, new Set(solved), skipMap(skips), n).map((p) => p.item.id);

describe("(1) the full problem list, preloaded from the tracker", () => {
  it("has all 255 practice problems, plus 12 theory items that are never served as problems", () => {
    expect(practice).toHaveLength(255);
    expect(all.filter((i) => i.kind === "theory")).toHaveLength(12);
    expect(orderedProblems(DSA_ROADMAP, new Map())).toHaveLength(255);
    expect(orderedProblems(DSA_ROADMAP, new Map()).every((p) => p.item.kind === "practice")).toBe(true);
  });
  it("gives every problem a topic, a stage and a link, so nothing ever has to be typed", () => {
    for (const p of orderedProblems(DSA_ROADMAP, new Map())) {
      expect(p.topic.title.length, p.item.id).toBeGreaterThan(0);
      expect(p.stage.title.length, p.item.id).toBeGreaterThan(0);
      expect(problemLink(p.item), p.item.id).not.toBeNull();
    }
  });
  it("serves problems in the tracker's order: its first problem first, and in file order within a subsection when difficulty ties", () => {
    const served = orderedProblems(DSA_ROADMAP, new Map());
    expect(served[0].stage.id).toBe("sec-1");
    expect(served[0].topic.title).toBe("Basic Maths Logic Buildup"); // 1.1 holds only theory, so 1.2 is first
    const indexInFile = new Map(all.map((i, n) => [i.id, n]));
    const sameTopic = (a: (typeof served)[number], b: (typeof served)[number]) => a.topic.id === b.topic.id;
    for (let n = 1; n < served.length; n++) {
      if (!sameTopic(served[n - 1], served[n])) continue;
      const [a, b] = [served[n - 1], served[n]];
      if (difficultyRank(a.item) === difficultyRank(b.item)) expect(indexInFile.get(b.item.id)!).toBeGreaterThan(indexInFile.get(a.item.id)!);
    }
  });
  it("keeps the tracker's section order: difficulty only reorders inside one subsection", () => {
    const served = orderedProblems(DSA_ROADMAP, new Map());
    const topicOrder = DSA_ROADMAP.stages.flatMap((s) => s.topics.map((t) => t.id));
    const seen = served.map((p) => topicOrder.indexOf(p.topic.id));
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
  });
  it("inside a subsection: Easy, then unrated, then Medium, then Hard (tracker order breaks ties)", () => {
    const p = (id: string, difficulty?: "easy" | "medium" | "hard" | "medium-hard") => ({ id, title: id, kind: "practice" as const, difficulty });
    const roadmap = {
      id: "t", title: "t", version: 1,
      stages: [{ id: "s", title: "s", topics: [
        { id: "t1", title: "t1", items: [p("h", "hard"), p("m", "medium"), p("u1"), p("e", "easy"), p("mh", "medium-hard"), p("u2")] },
        { id: "t2", title: "t2", items: [p("z", "easy")] },
      ] }],
    } as unknown as typeof DSA_ROADMAP;
    expect(orderedProblems(roadmap, new Map()).map((x) => x.item.id)).toEqual(["e", "u1", "u2", "m", "mh", "h", "z"]);
    // A skipped problem still goes to the end of its own subsection, after the Hard ones.
    expect(orderedProblems(roadmap, new Map([["e", "2026-03-10"]])).map((x) => x.item.id)).toEqual(["u1", "u2", "m", "mh", "h", "e", "z"]);
  });
  it("on today's data this changes nothing yet, because difficulty comes from the subsection label and every problem in a subsection shares it", () => {
    for (const topic of DSA_ROADMAP.stages.flatMap((s) => s.topics)) {
      expect(new Set(topic.items.filter((i) => i.kind === "practice").map((i) => i.difficulty ?? "unrated")).size, topic.title).toBeLessThanOrEqual(1);
    }
  });
});
describe("(7) Strings is last, set by one constant", () => {
  const stages = DSA_ROADMAP.stages;
  it("is the very last stage, with all ten of its problems", () => {
    expect(stages.at(-1)).toMatchObject({ id: "sec-5", title: "Strings" });
    expect(stages.at(-1)!.topics.flatMap((t) => t.items)).toHaveLength(10);
    expect(stages.at(-1)!.note).toMatch(/Strings last/);
  });
  it("has no Strings topic anywhere else, and every other section keeps its tracker order", () => {
    expect(stages.slice(0, -1).flatMap((s) => s.topics).some((t) => t.group === "Strings")).toBe(false);
    expect(stages.slice(0, -1).map((s) => Number(s.id.slice(4)))).toEqual([1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
  });
  it("is served after every other problem, whatever else is done", () => {
    const order = orderedProblems(DSA_ROADMAP, new Map());
    const firstStrings = order.findIndex((p) => p.stage.id === "sec-5");
    expect(order.slice(firstStrings).every((p) => p.stage.id === "sec-5")).toBe(true);
    expect(order.slice(firstStrings)).toHaveLength(10 - all.filter((i) => i.kind === "theory" && stages.at(-1)!.topics.some((t) => t.items.includes(i))).length);
  });
  it("is decided by exactly one constant in the converter, which says so", () => {
    const src = readFileSync(path.join(root, "scripts/convert-roadmaps.mjs"), "utf8");
    expect(src.match(/const STRINGS_LAST = (true|false);/g)).toEqual(["const STRINGS_LAST = true;"]);
    expect(src.match(/STRINGS_LAST/g)!.length).toBeGreaterThanOrEqual(3); // declared, used for the move, used for the note
    expect(src).toMatch(/please do at last/i);
  });
});

describe("(1) difficulty comes only from the subsection labels", () => {
  const fromLabel = (label: string) =>
    /medium\s*\/\s*hard/i.test(label) ? "medium-hard" : /\beasy\b/i.test(label) ? "easy" : /\bmedium\b/i.test(label) ? "medium" : /\bhard\b/i.test(label) ? "hard" : undefined;
  it("matches the words in each topic's label, for every problem, and nothing else", () => {
    for (const t of DSA_ROADMAP.stages.flatMap((s) => s.topics)) {
      for (const i of t.items) expect(i.difficulty, `${i.id} in "${t.title}"`).toBe(fromLabel(t.title));
    }
  });
  it("rates only the labelled subsections: 21 easy, 38 medium, 4 hard, 4 medium/hard, and leaves 188 unrated", () => {
    const count = (d: string | undefined) => practice.filter((i) => i.difficulty === d).length;
    expect([count("easy"), count("medium"), count("hard"), count("medium-hard"), count(undefined)]).toEqual([21, 38, 4, 4, 188]);
  });
  it("leaves learning subsections unrated", () => {
    for (const t of DSA_ROADMAP.stages.flatMap((s) => s.topics).filter((x) => /^(Learn|Introduction|Time and Space|Basic Maths|Hashing)/.test(x.title))) {
      expect(t.items.every((i) => i.difficulty === undefined), t.title).toBe(true);
    }
  });
  it("keeps 'Medium/Hard' as itself and does not guess one of the two", () => {
    expect(DSA_ROADMAP.stages.flatMap((s) => s.topics).find((t) => /Medium\/Hard/.test(t.title))!.items.every((i) => i.difficulty === "medium-hard")).toBe(true);
  });
  it("never asks LeetCode for anything at runtime", () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
    const source = walk(path.join(root, "src")).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f) && !f.includes("/data/"));
    expect(source.length).toBeGreaterThan(50);
    for (const f of source) {
      const text = readFileSync(f, "utf8");
      expect(/leetcode\.com\/(graphql|api)|graphql.*leetcode|leetcode.*graphql/i.test(text), f).toBe(false);
    }
  });
});

describe("(6) problems that fall back to a video or article link are flagged", () => {
  it("finds exactly seven, all heap problems and one Dijkstra, each falling back to a video", () => {
    const flagged = practice.filter((i) => problemLink(i)?.fallback);
    expect(flagged.map((i) => i.id)).toEqual(["dsa-177", "dsa-178", "dsa-179", "dsa-180", "dsa-181", "dsa-182", "dsa-218"]);
    expect(flagged.every((i) => problemLink(i)!.kind === "video")).toBe(true);
    expect(practice.filter((i) => !problemLink(i)!.fallback)).toHaveLength(248);
  });
  it("prefers the problem's own page, then a video, then an article", () => {
    const u = "https://leetcode.com/problems/two-sum/";
    const v = "https://youtu.be/abcdefghijk";
    const a = "https://example.com/article";
    expect(problemLink({ url: u, videoUrl: v, articleUrl: a })).toEqual({ href: u, kind: "problem", fallback: false });
    expect(problemLink({ videoUrl: v, articleUrl: a })).toEqual({ href: v, kind: "video", fallback: true });
    expect(problemLink({ articleUrl: a })).toEqual({ href: a, kind: "article", fallback: true });
    expect(problemLink({})).toBeNull();
  });
  it("no problem is left without any link, so the Open problem button always has somewhere to go", () => {
    expect(practice.filter((i) => problemLink(i) === null)).toEqual([]);
  });
});

describe("(6 of the request) Skip moves a problem to the end of its own topic", () => {
  const first = ids(1)[0];
  const topicOf = (id: string) => orderedProblems(DSA_ROADMAP, new Map()).find((p) => p.item.id === id)!.topic;
  const inTopic = (id: string, skips: DsaRow[]) => orderedProblems(DSA_ROADMAP, skipMap(skips)).filter((p) => p.topic.id === topicOf(id).id).map((p) => p.item.id);

  it("puts the skipped problem last in its topic, and serves the next one", () => {
    const before = inTopic(first, []);
    const after = inTopic(first, [skip(first, "2026-03-10")]);
    expect(after.at(-1)).toBe(first);
    expect(after.slice(0, -1)).toEqual(before.slice(1));
    expect(ids(1, [skip(first, "2026-03-10")])[0]).toBe(before[1]);
  });
  it("does not move anything outside that topic", () => {
    const full = (skips: DsaRow[]) => orderedProblems(DSA_ROADMAP, skipMap(skips)).filter((p) => p.topic.id !== topicOf(first).id).map((p) => p.item.id);
    expect(full([skip(first, "2026-03-10")])).toEqual(full([]));
  });
  it("puts a problem skipped earlier ahead of one skipped later, within the topic", () => {
    const [a, b] = inTopic(first, []);
    const order = inTopic(first, [skip(a, "2026-03-10"), skip(b, "2026-03-11")]);
    expect(order.slice(-2)).toEqual([a, b]);
    const swapped = inTopic(first, [skip(a, "2026-03-12"), skip(b, "2026-03-11")]);
    expect(swapped.slice(-2)).toEqual([b, a]);
  });
  it("a problem skipped again goes behind the others skipped before it", () => {
    const [a, b] = inTopic(first, []);
    expect(inTopic(first, [skip(a, "2026-03-10"), skip(b, "2026-03-11"), skip(a, "2026-03-12")]).slice(-2)).toEqual([b, a]);
  });
  it("is served again once the rest of its topic is solved", () => {
    const topic = inTopic(first, [skip(first, "2026-03-10")]);
    expect(ids(1, [skip(first, "2026-03-10")], topic.slice(0, -1))[0]).toBe(first);
  });
  it("does not serve a skipped problem that was later solved", () => {
    expect(ids(500, [skip(first, "2026-03-10")], [first])).not.toContain(first);
  });
  it("allows one skip per day, and a new day allows another", () => {
    const rows = [skip("dsa-10", "2026-03-10")];
    expect(SKIPS_PER_DAY).toBe(1);
    expect(skipsUsedToday(rows, "2026-03-10")).toBe(1);
    expect(canSkipToday(rows, "2026-03-10")).toBe(false);
    expect(canSkipToday(rows, "2026-03-11")).toBe(true);
    expect(canSkipToday([row("dsa-10", "2026-03-10")], "2026-03-10")).toBe(true); // a result is not a skip
  });
});

describe("old completions keep working", () => {
  const rec = (day: string, ...problems: object[]): CompletionRecord => ({
    slug: "dsa",
    day,
    proof: proofSchema.parse({ type: "problem_log", problems }),
  });
  const old = (problemId: string | undefined, hintLevel: number) => ({ problemId, title: "Old problem", approach: "Typed in the earlier form.", hintLevel });

  it("an old typed log parses, exactly as before", () => {
    const p = proofSchema.parse({ type: "problem_log", taughtTeddy: true, problems: [{ problemId: "dsa-3", title: "Count Digits", link: "https://example.com/x", approach: "Divide by ten in a loop.", hintLevel: 2 }] });
    expect(p.type === "problem_log" && p.problems[0]).toMatchObject({ approach: "Divide by ten in a loop.", hintLevel: 2 });
    expect(p.type === "problem_log" && p.problems[0].result).toBeUndefined();
  });
  it("an old entry still needs its approach text, so a half-empty one is not accepted", () => {
    expect(proofSchema.safeParse({ type: "problem_log", problems: [{ title: "Two Sum", hintLevel: 1 }] }).success).toBe(false);
    expect(proofSchema.safeParse({ type: "problem_log", problems: [{ title: "Two Sum", hintLevel: 1, approach: "short" }] }).success).toBe(false);
  });
  it("counts as solved, so it is not served again", () => {
    const solved = deriveProgress([rec("2026-03-02", old("dsa-3", 1))]).solved;
    expect(solved.has("dsa-3")).toBe(true);
    expect(nextDsaProblems(DSA_ROADMAP, deriveProgress([rec("2026-03-02", old("dsa-3", 1))]), 255).problems.map((p) => p.item.id)).not.toContain("dsa-3");
  });
  it("maps the old hint levels onto the three results: 1 alone, 2 to 4 hints, 5 saw the solution", () => {
    expect([1, 2, 3, 4, 5].map(resultForHintLevel)).toEqual(["alone", "hints", "hints", "hints", "solution"]);
    const a = legacyAttempts([rec("2026-03-02", old("dsa-1", 1), old("dsa-2", 4), old("dsa-3", 5), old(undefined, 1))]);
    expect(a.map((x) => [x.problemId, x.result])).toEqual([["dsa-1", "alone"], ["dsa-2", "hints"], ["dsa-3", "solution"]]);
  });
  it("an old 'saw the full solution' goes into the redo queue after seven days", () => {
    const a = buildAttempts([], [rec("2026-03-02", old("dsa-3", 5))]);
    expect(redoQueue(a, "2026-03-08").due).toEqual([]);
    expect(redoQueue(a, "2026-03-09").due.map((x) => x.problemId)).toEqual(["dsa-3"]);
  });
  it("entries from the new form are not counted twice (their rows already are)", () => {
    const tapped: CompletionRecord = { slug: "dsa", day: "2026-03-10", proof: dsaProof(DSA_ROADMAP, [{ problemId: "dsa-5", day: "2026-03-10", result: "alone", minutes: 12 }]) };
    expect(legacyAttempts([tapped])).toEqual([]);
    expect(buildAttempts([row("dsa-5", "2026-03-10")], [tapped])).toHaveLength(1);
  });
  it("an old redo-bonus completion also counts", () => {
    const r: CompletionRecord = { slug: "redo", day: "2026-03-05", proof: proofSchema.parse({ type: "problem_log", problems: [old("dsa-9", 1)] }) };
    expect(legacyAttempts([r])).toHaveLength(1);
  });
});

describe("(7) the redo queue: 'Saw the solution' comes back after seven days", () => {
  const A = (problemId: string, day: string, result: Attempt["result"] = "solution", at?: string): Attempt => ({ problemId, day, result, minutes: 12, at });

  it("waits seven days: not due after six, due on the seventh", () => {
    expect(REDO_AFTER_DAYS).toBe(7);
    const a = [A("dsa-3", "2026-03-02")];
    expect(redoQueue(a, "2026-03-08")).toMatchObject({ due: [], waiting: [{ problemId: "dsa-3", dueOn: "2026-03-09" }] });
    expect(redoQueue(a, "2026-03-09").due).toEqual([{ problemId: "dsa-3", since: "2026-03-02", dueOn: "2026-03-09" }]);
    expect(redoQueue(a, "2026-04-20").due).toHaveLength(1); // and it stays due until redone
  });
  it("only 'Saw the solution' enters it, not 'Solved alone' or 'Solved with hints'", () => {
    const a = [A("dsa-1", "2026-03-01", "alone"), A("dsa-2", "2026-03-01", "hints"), A("dsa-3", "2026-03-01", "solution")];
    expect(redoQueue(a, "2026-03-30").due.map((x) => x.problemId)).toEqual(["dsa-3"]);
  });
  it("is served oldest first", () => {
    const a = [A("dsa-9", "2026-03-03"), A("dsa-20", "2026-03-01"), A("dsa-4", "2026-03-01")];
    expect(redoQueue(a, "2026-03-30").due.map((x) => x.problemId)).toEqual(["dsa-4", "dsa-20", "dsa-9"]);
  });
  it("leaves the queue once redone with any other result", () => {
    for (const result of ["alone", "hints"] as const) {
      const a = [A("dsa-3", "2026-03-02"), A("dsa-3", "2026-03-10", result)];
      const q = redoQueue(a, "2026-03-30");
      expect([...q.due, ...q.waiting]).toEqual([]);
    }
  });
  it("starts the wait again if you see the solution a second time", () => {
    const a = [A("dsa-3", "2026-03-02"), A("dsa-3", "2026-03-10")];
    expect(redoQueue(a, "2026-03-16").due).toEqual([]);
    expect(redoQueue(a, "2026-03-17").due.map((x) => x.problemId)).toEqual(["dsa-3"]);
  });
  it("does not look at attempts in the future", () => {
    expect(redoQueue([A("dsa-3", "2026-03-20")], "2026-03-10")).toEqual({ due: [], waiting: [] });
  });
  it("splits today's results: first attempts feed the DSA quest, redo attempts feed the redo quest", () => {
    const a = [A("dsa-3", "2026-03-02"), A("dsa-3", "2026-03-10", "hints"), A("dsa-8", "2026-03-10", "alone"), A("dsa-9", "2026-03-10", "alone")];
    expect(isRedoAttempt(a[1], a)).toBe(true);
    expect(isRedoAttempt(a[2], a)).toBe(false);
    expect(todaysResults(a, "2026-03-10", "dsa").map((x) => x.problemId)).toEqual(["dsa-8", "dsa-9"]);
    expect(todaysResults(a, "2026-03-10", "redo").map((x) => x.problemId)).toEqual(["dsa-3"]);
  });
  it("keeps today's results in the order they were saved", () => {
    const rows = [row("dsa-8", "2026-03-10", "alone", 12, "2026-03-10T09:00:02Z"), row("dsa-7", "2026-03-10", "alone", 12, "2026-03-10T09:00:01Z")];
    expect(todaysResults(buildAttempts(rows, []), "2026-03-10", "dsa").map((x) => x.problemId)).toEqual(["dsa-7", "dsa-8"]);
  });
});

describe("the view the screens read", () => {
  const today = "2026-03-10";
  it("starts on the first problem with nothing logged", () => {
    const v = dsaView(DSA_ROADMAP, [], [], today);
    expect(v.current?.item.id).toBe(ids(1)[0]);
    expect(v).toMatchObject({ redoDue: 0, redoCurrent: null, todaysDsa: [], todaysRedo: [], canSkip: true });
  });
  it("moves on to the next unsolved problem as soon as a result is saved, and counts it for today", () => {
    const [a, b] = ids(2);
    const v = dsaView(DSA_ROADMAP, [], [row(a, today)], today);
    expect(v.current?.item.id).toBe(b);
    expect(v.todaysDsa.map((x) => x.problemId)).toEqual([a]);
  });
  it("offers the oldest due redo problem, separate from today's first attempts", () => {
    const rows = [row("dsa-30", "2026-03-01", "solution"), row("dsa-31", "2026-03-02", "solution"), row("dsa-32", "2026-03-08", "solution")];
    const v = dsaView(DSA_ROADMAP, [], rows, today);
    expect(v.redoDue).toBe(2);
    expect(v.redoCurrent?.item.id).toBe("dsa-30");
    expect(v.redoWaiting.map((x) => x.problemId)).toEqual(["dsa-32"]);
  });
  it("reports that the skip is used", () => {
    expect(dsaView(DSA_ROADMAP, [], [skip("dsa-30", today)], today).canSkip).toBe(false);
  });
});

describe("(3, 8) the proof is built from saved results, with nothing typed", () => {
  const results: Attempt[] = [
    { problemId: "dsa-30", day: "2026-03-10", result: "alone", minutes: 14 },
    { problemId: "dsa-177", day: "2026-03-10", result: "solution", minutes: 31 },
  ];
  const proof = dsaProof(DSA_ROADMAP, results);
  it("carries the problem id, title, link, result, minutes and the matching hint level", () => {
    expect(proof.problems).toHaveLength(2);
    expect(proof.problems[0]).toMatchObject({ problemId: "dsa-30", result: "alone", minutes: 14, hintLevel: 1 });
    expect(proof.problems[0].title).toBe(findItem(DSA_ROADMAP, "dsa-30")!.item.title);
    expect(proof.problems[0].link).toBe(findItem(DSA_ROADMAP, "dsa-30")!.item.url);
    expect(proof.problems[1]).toMatchObject({ result: "solution", hintLevel: 5 });
    expect(proof.problems[1].link).toBe(findItem(DSA_ROADMAP, "dsa-177")!.item.videoUrl); // the fallback link
  });
  it("has no typed text at all", () => {
    expect(proof.problems.every((p) => p.approach === undefined)).toBe(true);
    expect(JSON.stringify(proof)).not.toMatch(/approach/);
  });
  it("passes the quest's check", () => {
    expect(validateProof("problem_log", { target: 2 }, proof).ok).toBe(true);
  });
});

describe("(8) the proof rules for a new completion", () => {
  const tapped = (id: string, over: Record<string, unknown> = {}) => ({ problemId: id, title: "Two Sum", hintLevel: 1, result: "alone", minutes: 12, ...over });
  const log = (...problems: object[]) => ({ type: "problem_log", problems });
  const check = (p: unknown) => validateProof("problem_log", { target: 2 }, p);

  it("accepts two tapped results", () => {
    expect(check(log(tapped("dsa-1"), tapped("dsa-2", { result: "hints", hintLevel: 3 }))).ok).toBe(true);
  });
  it("requires 10 minutes for Solved alone and Solved with hints, and 5 for Saw the solution and Redid it from memory", () => {
    const mins = { alone: 10, hints: 10, solution: 5, memory: 5 };
    expect(MIN_MINUTES_FOR).toEqual(mins);
    for (const result of DSA_RESULTS) {
      const hintLevel = HINT_LEVEL_FOR_RESULT[result];
      const min = mins[result];
      expect(check(log(tapped("dsa-1", { result, hintLevel, minutes: min - 1 }), tapped("dsa-2"))), result).toEqual({ ok: false, error: `Work on each problem for at least ${min} minutes` });
      expect(check(log(tapped("dsa-1", { result, hintLevel, minutes: min }), tapped("dsa-2"))).ok, result).toBe(true);
    }
  });
  it("a result needs its minutes, and its hint level must match the result", () => {
    expect(check(log(tapped("dsa-1", { minutes: undefined }), tapped("dsa-2")))).toEqual({ ok: false, error: "Entry 1: A result needs the minutes worked" });
    expect(check(log(tapped("dsa-1", { result: "solution", hintLevel: 1 }), tapped("dsa-2")))).toEqual({ ok: false, error: "Entry 1: Hint level does not match the result" });
    expect(check(log(tapped("dsa-1", { result: "bogus" }), tapped("dsa-2"))).ok).toBe(false);
  });
  it("caps minutes so a timer left running cannot inflate them", () => {
    expect(check(log(tapped("dsa-1", { minutes: DSA_MAX_MINUTES + 1 }), tapped("dsa-2"))).ok).toBe(false);
    expect(check(log(tapped("dsa-1", { minutes: DSA_MAX_MINUTES }), tapped("dsa-2"))).ok).toBe(true);
  });
  it("refuses an old typed entry for a new completion, even though it is a valid old proof", () => {
    const typed = { problemId: "dsa-1", title: "Two Sum", approach: "Hash map of seen values.", hintLevel: 1 };
    expect(proofSchema.safeParse(log(typed, { ...typed, problemId: "dsa-2" })).success).toBe(true);
    expect(check(log(typed, { ...typed, problemId: "dsa-2" }))).toEqual({ ok: false, error: "Pick a result for each problem" });
  });
  it("refuses a result with no problem id, and the same problem twice", () => {
    expect(check(log(tapped("dsa-1", { problemId: undefined }), tapped("dsa-2"))).ok).toBe(false);
    expect(check(log(tapped("dsa-1"), tapped("dsa-1")))).toEqual({ ok: false, error: "Each problem can count once" });
  });
  it("still needs two problems", () => {
    expect(check(log(tapped("dsa-1")))).toEqual({ ok: false, error: "Log at least 2 problems" });
  });
});

describe("the rules in one place", () => {
  it("has the four results, labelled as asked", () => {
    expect(DSA_RESULTS).toEqual(["alone", "hints", "solution", "memory"]);
    expect(RESULT_LABEL).toEqual({ alone: "Solved alone", hints: "Solved with hints", solution: "Saw the solution", memory: "Redid it from memory" });
  });
  it("pays 100%, 75%, 60% and 100%", () => {
    expect(RESULT_XP_FACTOR).toEqual({ alone: 1, hints: 0.75, solution: 0.6, memory: 1 });
  });
  it("stores each result as a hint level, so proofs keep their shape: 1, 3, 5, and 1 for memory", () => {
    expect(HINT_LEVEL_FOR_RESULT).toEqual({ alone: 1, hints: 3, solution: 5, memory: 1 });
  });
  it("sets the holiday quest to 5: 2 new, 2 redo and 1 from memory, as separate constants", () => {
    expect([DSA_DAILY_NEW, DSA_DAILY_REDO, DSA_DAILY_MEMORY]).toEqual([2, 2, 1]);
    expect(DSA_DAILY_RESULTS).toBe(5);
    expect(DSA_DAILY_RESULTS).toBe(DSA_DAILY_NEW + DSA_DAILY_REDO + DSA_DAILY_MEMORY);
  });
  it("uses the constant for the quest target at every level, so it never grows", () => {
    for (const level of [1, 6, 21, 41, 80]) expect(generateDailyQuests("2026-03-10", level).find((q) => q.slug === "dsa")!.params.target, `level ${level}`).toBe(DSA_DAILY_RESULTS);
  });
  it("keeps the two minimums as separate constants", () => {
    expect([DSA_MIN_MINUTES, DSA_SHORT_MIN_MINUTES]).toEqual([10, 5]);
  });
  it("makes the redo bonus quest one result", () => {
    expect(generateDailyQuests("2026-03-10", 30).find((q) => q.slug === "redo")!.params.target).toBe(1);
  });
});

describe("the database enforces the same rules (migrations 0007 and 0008)", () => {
  const sql7 = readFileSync(path.join(root, "supabase/migrations/0007_dsa_progress.sql"), "utf8");
  const sql8 = readFileSync(path.join(root, "supabase/migrations/0008_dsa_holiday.sql"), "utf8");
  it("0007 keeps its original ten-minute minimum and three results (0008 changes them, 0007 is never edited)", () => {
    expect(new Set([...sql7.matchAll(/minutes\s*>=\s*(\d+)/g)].map((x) => Number(x[1])))).toEqual(new Set([DSA_MIN_MINUTES]));
    const list = sql7.match(/result in \(([^)]*)\)/)![1].split(",").map((x) => x.trim().replace(/'/g, ""));
    expect(list).toEqual(["alone", "hints", "solution"]);
  });
  it("0008 uses the same minimums as the app: 5 for solution and memory, 10 for the rest", () => {
    const m = sql8.match(/minutes >= \(case when result in \(([^)]*)\) then (\d+) else (\d+) end\)/)!;
    const short = m[1].split(",").map((x) => x.trim().replace(/'/g, "")).sort();
    expect(short).toEqual(DSA_RESULTS.filter((r) => MIN_MINUTES_FOR[r] === DSA_SHORT_MIN_MINUTES).sort());
    expect(Number(m[2])).toBe(DSA_SHORT_MIN_MINUTES);
    expect(Number(m[3])).toBe(DSA_MIN_MINUTES);
  });
  it("0008 allows exactly the four results and the four slots", () => {
    const list = sql8.match(/result in \(([^)]*)\)/)![1].split(",").map((x) => x.trim().replace(/'/g, ""));
    expect(list).toEqual([...DSA_RESULTS]);
    const slots = sql8.match(/slot in \(([^)]*)\)/)![1].split(",").map((x) => x.trim().replace(/'/g, ""));
    expect(slots).toEqual([...DSA_SLOTS]);
  });
  it("has one table, with the columns asked for", () => {
    expect([...sql7.matchAll(/create table[^(]*public\.(\w+)/gi)].map((x) => x[1])).toEqual(["dsa_progress"]);
    for (const col of ["user_id", "problem_id", "day", "result", "minutes", "skipped"]) expect(sql7).toMatch(new RegExp(`\\b${col}\\b`));
    expect(sql8).not.toMatch(/create table/i);
  });
  it("has one result per problem per day and one skip per day as unique indexes", () => {
    expect(sql7).toMatch(/unique index[^;]*\(user_id, problem_id, day\) where not skipped/i);
    expect(sql7).toMatch(/unique index[^;]*\(user_id, day\) where skipped/i);
  });
  it("is mentioned only by 0007 and 0008", () => {
    const dir = path.join(root, "supabase/migrations");
    const mentioning = readdirSync(dir).filter((f) => /dsa_progress/.test(readFileSync(path.join(dir, f), "utf8")));
    expect(mentioning).toEqual(["0007_dsa_progress.sql", "0008_dsa_holiday.sql"]);
  });
});
