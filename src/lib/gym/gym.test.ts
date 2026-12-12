import { describe, expect, it } from "vitest";
import {
  BODY_PARTS,
  DISPLAY_NAMES,
  PER_SIDE,
  EXERCISES,
  getExercise,
  isBodyweight,
  loadInstructions,
  searchExercises,
} from "./catalogue";
import { defaultIncrement, isRestDay, newRoutineExercise, routineSchema, sessionForDay } from "./routine";
import { STARTERS, blankRoutine, starterRoutine } from "./starters";
import { parseDraft, draftKey } from "./draft";
import { startingWeightKg } from "./start";
import { SWAPS, swapsFor } from "./swaps";
import {
  detectPrs,
  e1rm,
  personalBests,
  resultsFor,
  roundToStep,
  suggestNext,
  totalSets,
  weeklyMuscles,
  workoutHistory,
  workoutXp,
  type SessionResult,
  type WorkoutRecord,
} from "./progress";
import type { RoutineExercise } from "./routine";
import type { CompletionRecord } from "@/lib/roadmap/pick";
import { validateProof } from "@/lib/quests/proof";
import { generateDailyQuests } from "@/lib/quests/templates";
import { xpForProof } from "@/lib/quests/xp";

const set = (reps: number, weightKg: number) => ({ reps, weightKg });
const sess = (day: string, ...sets: [number, number][]): SessionResult => ({ day, sets: sets.map(([r, w]) => set(r, w)) });
const rx = (over: Partial<RoutineExercise> = {}): RoutineExercise => ({
  exerciseId: "0025", sets: 3, repMin: 6, repMax: 10, restSec: 120, incrementKg: 2.5, stepKg: 2.5, progression: "double", ...over,
});

describe("catalogue", () => {
  it("has 1324 unique exercises, all with text only (no media fields)", () => {
    expect(EXERCISES).toHaveLength(1324);
    expect(new Set(EXERCISES.map((e) => e.id)).size).toBe(1324);
    expect(Object.keys(EXERCISES[0]).sort()).toEqual(["bodyPart", "equipment", "id", "name", "secondary", "target"]);
  });
  it("repaired the mis-decoded degree sign in names", () => {
    expect(EXERCISES.filter((e) => /[^\x20-\x7e]/.test(e.name)).every((e) => !/в/.test(e.name))).toBe(true);
    expect(getExercise("0739")?.name).toBe("sled 45° leg press");
  });
  it("finds an exercise by id, and nothing for an unknown id", () => {
    expect(getExercise("0025")?.name).toBe("barbell bench press");
    expect(getExercise("9999")).toBeUndefined();
  });
  it("searches by every word, in the shown name or the dataset's own name, and puts the closest name first", () => {
    const r = searchExercises({ text: "bench press" });
    const text = (e: (typeof r)[number]) => `${e.name} ${e.catalogueName ?? ""} ${e.target} ${e.equipment}`;
    expect(r.every((e) => /bench/.test(text(e)) && /press/.test(text(e)))).toBe(true);
    expect(r.some((e) => e.id === "0314")).toBe(true); // "dumbbell incline press" is found by its dataset name
    expect(searchExercises({ text: "barbell bench press" })[0].id).toBe("0025");
  });
  it("filters by body part and equipment, and respects the limit", () => {
    const r = searchExercises({ bodyPart: "chest", equipment: "cable", limit: 5 });
    expect(r).toHaveLength(5);
    expect(r.every((e) => e.bodyPart === "chest" && e.equipment === "cable")).toBe(true);
    expect(searchExercises({ text: "zzzz-no-such" })).toEqual([]);
    expect(BODY_PARTS).toContain("chest");
  });
  it("loads written instructions lazily", async () => {
    const steps = await loadInstructions("0025");
    expect(steps.length).toBeGreaterThan(2);
    expect(await loadInstructions("9999")).toEqual([]);
  });
  it("treats only 'body weight' equipment as bodyweight", () => {
    expect(isBodyweight(getExercise("0652"))).toBe(true);
    expect(isBodyweight(getExercise("0025"))).toBe(false);
    expect(isBodyweight(undefined)).toBe(false);
  });
});

describe("routines and starters", () => {
  it("both starters are valid and use only exercises that exist", () => {
    for (const kind of ["ppl", "5x5"] as const) {
      const r = starterRoutine(kind, "r1");
      expect(routineSchema.safeParse(r).success, kind).toBe(true);
      for (const s of r.sessions) for (const e of s.exercises) expect(getExercise(e.exerciseId), `${kind}/${e.exerciseId}`).toBeDefined();
      expect(STARTERS[kind].label.length).toBeGreaterThan(3);
    }
  });
  it("PPL trains six days with Sunday off, 5x5 trains Monday, Wednesday and Friday", () => {
    expect(starterRoutine("ppl", "r").schedule).toEqual(["push", "pull", "legs", "push", "pull", "legs", null]);
    expect(starterRoutine("5x5", "r").schedule).toEqual(["a", null, "b", null, "a", null, null]);
  });
  it("5x5 uses linear progression on five sets of five, PPL uses rep ranges", () => {
    const five = starterRoutine("5x5", "r").sessions[0].exercises[0];
    expect([five.sets, five.repMin, five.repMax, five.progression]).toEqual([5, 5, 5, "linear"]);
    const ppl = starterRoutine("ppl", "r").sessions[0].exercises[0];
    expect(ppl.repMax).toBeGreaterThan(ppl.repMin);
    expect(ppl.progression).toBe("double");
  });
  it("finds today's session by weekday and reports rest days", () => {
    const r = starterRoutine("ppl", "r");
    expect(sessionForDay(r, "2026-03-09")?.id).toBe("push"); // Monday
    expect(sessionForDay(r, "2026-03-11")?.id).toBe("legs"); // Wednesday
    expect(sessionForDay(r, "2026-03-15")).toBeNull(); // Sunday
    expect(isRestDay(r, "2026-03-15")).toBe(true);
    expect(isRestDay(r, "2026-03-09")).toBe(false);
    expect(isRestDay(null, "2026-03-15")).toBe(false);
  });
  it("rejects bad routines: unknown session, bad rep range, wrong schedule length", () => {
    const ok = starterRoutine("5x5", "r");
    expect(routineSchema.safeParse({ ...ok, schedule: ["zzz", null, null, null, null, null, null] }).success).toBe(false);
    expect(routineSchema.safeParse({ ...ok, schedule: [null] }).success).toBe(false);
    const bad = structuredClone(ok);
    bad.sessions[0].exercises[0].repMax = 3;
    expect(routineSchema.safeParse(bad).success).toBe(false);
    bad.sessions[0].exercises[0].repMax = 5;
    bad.sessions[0].exercises[0].sets = 0;
    expect(routineSchema.safeParse(bad).success).toBe(false);
    expect(routineSchema.safeParse({ ...ok, sessions: [...ok.sessions, ok.sessions[0]] }).success).toBe(false);
  });
  it("a blank routine is valid, and new exercises get sensible defaults", () => {
    expect(routineSchema.safeParse(blankRoutine("r")).success).toBe(true);
    expect(defaultIncrement("body weight")).toBe(0);
    expect(defaultIncrement("dumbbell")).toBe(2);
    expect(defaultIncrement("barbell")).toBe(2.5);
    expect(newRoutineExercise({ id: "0652", equipment: "body weight" })).toMatchObject({ incrementKg: 0, sets: 3 });
  });
});

describe("e1rm", () => {
  it("is the weight itself for a single, and the Epley estimate above that", () => {
    expect(e1rm(100, 1)).toBe(100);
    expect(e1rm(100, 5)).toBeCloseTo(116.67, 1);
  });
  it("caps reps at 12 so very high reps cannot inflate it, and ignores bodyweight sets", () => {
    expect(e1rm(50, 30)).toBe(e1rm(50, 12));
    expect(e1rm(0, 10)).toBe(0);
    expect(e1rm(60, 0)).toBe(0);
  });
});

describe("suggestNext (double progression, 3 x 6-10, +2.5 kg)", () => {
  it("suggests a conservative starting weight the first time, and says it is only a start", () => {
    const s = suggestNext(rx(), []);
    expect(s).toMatchObject({ weightKg: 20, reps: 6, last: null, starting: true, short: "Start 20 kg" });
    expect(s.reason).toMatch(/empty bar \(20 kg\)/);
  });
  it("adds weight and restarts the range once every set hits the top", () => {
    const s = suggestNext(rx(), [sess("2026-03-02", [10, 60], [10, 60], [10, 60])]);
    expect(s).toMatchObject({ weightKg: 62.5, reps: 6 });
    expect(s.reason).toMatch(/Add 2.5 kg/);
  });
  it("never adds weight when reps were missed, it adds a rep instead", () => {
    const s = suggestNext(rx(), [sess("2026-03-02", [9, 60], [8, 60], [8, 60])]);
    expect(s).toMatchObject({ weightKg: 60, reps: 9 });
  });
  it("does not go above the top of the range", () => {
    const s = suggestNext(rx(), [sess("2026-03-02", [10, 60], [10, 60], [9, 60])]);
    expect(s.weightKg).toBe(60);
    expect(s.reps).toBe(10);
  });
  it("one bad session is not a stall: same weight at the bottom of the range", () => {
    const s = suggestNext(rx(), [sess("2026-03-02", [6, 60], [5, 60], [4, 60])]);
    expect(s).toMatchObject({ weightKg: 60, reps: 6 });
  });
  it("deloads about 10% after missing the minimum twice at the same weight, to a loadable weight", () => {
    const s = suggestNext(rx(), [sess("2026-03-02", [5, 60], [5, 60], [4, 60]), sess("2026-03-05", [5, 60], [4, 60], [4, 60])]);
    expect(s.weightKg).toBe(55); // 54 kg is not loadable with 2.5 kg steps
    expect(s.reason).toMatch(/Deload about 10%/);
  });
  it("does not deload when the weight changed in between", () => {
    const s = suggestNext(rx(), [sess("2026-03-02", [5, 57.5], [5, 57.5], [4, 57.5]), sess("2026-03-05", [5, 60], [4, 60], [4, 60])]);
    expect(s.weightKg).toBe(60);
  });
  it("ignores lighter warm-up sets and judges the top weight", () => {
    const s = suggestNext(rx(), [sess("2026-03-02", [10, 20], [10, 40], [10, 60], [10, 60], [10, 60])]);
    expect(s.weightKg).toBe(62.5);
  });
  it("needs a full set count at the top weight before adding load", () => {
    const s = suggestNext(rx(), [sess("2026-03-02", [10, 60], [10, 60])]); // only 2 of 3 sets
    expect(s.weightKg).toBe(60);
  });
  it("rounds a deload to a weight the plates can make", () => {
    const s = suggestNext(rx(), [sess("2026-03-02", [4, 42.5], [4, 42.5], [4, 42.5]), sess("2026-03-05", [4, 42.5], [4, 42.5], [4, 42.5])]);
    expect(s.weightKg).toBe(37.5); // 38.25 -> nearest multiple of 2.5
    expect(s.weightKg! % 2.5).toBe(0);
  });
  it("describes the last session", () => {
    expect(suggestNext(rx(), [sess("2026-03-02", [8, 60], [8, 60], [7, 60])]).last).toBe("60 kg × 8, 8, 7");
  });
});

describe("suggestNext (linear 5 x 5, +2.5 kg)", () => {
  const five = rx({ sets: 5, repMin: 5, repMax: 5, progression: "linear" });
  it("adds weight only when all five sets of five are done", () => {
    expect(suggestNext(five, [sess("2026-03-02", [5, 80], [5, 80], [5, 80], [5, 80], [5, 80])]).weightKg).toBe(82.5);
    const miss = suggestNext(five, [sess("2026-03-02", [5, 80], [5, 80], [5, 80], [5, 80], [4, 80])]);
    expect(miss.weightKg).toBe(80);
    expect(miss.reason).toMatch(/Same weight again/);
  });
  it("deloads after failing twice at the same weight", () => {
    const f = sess("2026-03-02", [5, 80], [5, 80], [4, 80], [3, 80], [3, 80]);
    const s = suggestNext(five, [f, { ...f, day: "2026-03-04" }]);
    expect(s.weightKg).toBe(72.5); // 72 kg is not loadable, nearest 2.5 kg step
  });
});

describe("suggestNext (bodyweight)", () => {
  const pull = rx({ exerciseId: "0652", incrementKg: 0, repMin: 5, repMax: 10 });
  it("keeps the weight at zero and asks for more reps until the top of the range", () => {
    expect(suggestNext(pull, [sess("2026-03-02", [7, 0], [6, 0], [6, 0])])).toMatchObject({ weightKg: 0, reps: 7 });
  });
  it("at the top of the range it suggests a harder variation, not a made-up weight", () => {
    const s = suggestNext(pull, [sess("2026-03-02", [10, 0], [10, 0], [10, 0])]);
    expect(s.weightKg).toBe(0);
    expect(s.reason).toMatch(/harder variation/);
  });
});

describe("personal records", () => {
  const prior: WorkoutRecord[] = [
    { day: "2026-03-02", exercises: [{ exerciseId: "0025", name: "barbell bench press", sets: [set(8, 60), set(8, 60)] }] },
    { day: "2026-03-02", exercises: [{ exerciseId: "0652", name: "pull-up", sets: [set(6, 0), set(5, 0)] }] },
  ];
  it("flags a heavier estimated 1RM", () => {
    const prs = detectPrs(prior, [{ exerciseId: "0025", name: "barbell bench press", sets: [set(8, 62.5)] }]);
    expect(prs).toHaveLength(1);
    expect(prs[0]).toMatchObject({ kind: "e1rm", name: "barbell bench press" });
    expect(prs[0].value).toBeGreaterThan(prs[0].previous);
  });
  it("counts more reps at the same weight as a record", () => {
    expect(detectPrs(prior, [{ exerciseId: "0025", name: "x", sets: [set(9, 60)] }])).toHaveLength(1);
  });
  it("is not fooled by lower numbers or a tie", () => {
    expect(detectPrs(prior, [{ exerciseId: "0025", name: "x", sets: [set(8, 60)] }])).toEqual([]);
    expect(detectPrs(prior, [{ exerciseId: "0025", name: "x", sets: [set(7, 60)] }])).toEqual([]);
  });
  it("the first time you log an exercise is a baseline, not a record", () => {
    expect(detectPrs(prior, [{ exerciseId: "0043", name: "squat", sets: [set(5, 100)] }])).toEqual([]);
    expect(detectPrs([], [{ exerciseId: "0025", name: "x", sets: [set(5, 100)] }])).toEqual([]);
  });
  it("bodyweight exercises compare reps", () => {
    const prs = detectPrs(prior, [{ exerciseId: "0652", name: "pull-up", sets: [set(7, 0)] }]);
    expect(prs[0]).toMatchObject({ kind: "reps", value: 7, previous: 6 });
  });
  it("gives one record per exercise even if several sets beat the old best", () => {
    expect(detectPrs(prior, [{ exerciseId: "0025", name: "x", sets: [set(8, 65), set(8, 70), set(8, 72.5)] }])).toHaveLength(1);
  });
  it("matches free-text exercises by name, ignoring case and spaces", () => {
    const p: WorkoutRecord[] = [{ day: "2026-03-02", exercises: [{ name: "Cable Fly", sets: [set(10, 20)] }] }];
    expect(detectPrs(p, [{ name: " cable fly ", sets: [set(10, 25)] }])).toHaveLength(1);
  });
  it("does not mix up a catalogue exercise with a free-text one of the same name", () => {
    expect(resultsFor(prior, "0025")).toHaveLength(1);
    expect(resultsFor(prior, undefined, "barbell bench press")).toHaveLength(1);
    expect(resultsFor(prior, undefined, "other")).toEqual([]);
  });
});

describe("workout history from finished quests", () => {
  const rec = (slug: string, day: string, proof: CompletionRecord["proof"]): CompletionRecord => ({ slug, day, proof });
  const w = (day: string) => rec("gym", day, { type: "workout_log", exercises: [{ exerciseId: "0025", name: "barbell bench press", sets: [set(5, 60)] }] });
  it("keeps gym workouts only, oldest first", () => {
    const h = workoutHistory([w("2026-03-05"), rec("run", "2026-03-04", { type: "run_entry", km: 3, minutes: 20 }), w("2026-03-02")]);
    expect(h.map((x) => x.day)).toEqual(["2026-03-02", "2026-03-05"]);
  });
});

describe("weekly muscle summary", () => {
  const h: WorkoutRecord[] = [
    { day: "2026-03-09", exercises: [{ exerciseId: "0025", name: "bench", sets: [set(8, 60), set(8, 60), set(8, 60)] }] },
    { day: "2026-03-02", exercises: [{ exerciseId: "0025", name: "bench", sets: [set(8, 60)] }] }, // last week
  ];
  it("counts primary sets fully and secondary sets at half, for the week only", () => {
    const m = weeklyMuscles(h, "2026-03-09", "2026-03-15");
    const chest = m.find((x) => x.muscle === "pectorals")!;
    expect(chest.direct).toBe(3);
    const tri = m.find((x) => x.muscle === "triceps");
    expect(tri?.indirect).toBe(1.5);
    expect(m[0].muscle).toBe("pectorals");
  });
  it("lists no muscles for a week with no workouts, and skips free-text exercises it cannot place", () => {
    expect(weeklyMuscles(h, "2026-03-16", "2026-03-22")).toEqual([]);
    expect(weeklyMuscles([{ day: "2026-03-09", exercises: [{ name: "mystery", sets: [set(5, 5)] }] }], "2026-03-09", "2026-03-15")).toEqual([]);
  });
});

describe("gym proof and XP", () => {
  const ex = (name: string, n: number, id?: string) => ({ exerciseId: id, name, sets: Array.from({ length: n }, () => set(8, 40)) });
  const proof = (...exs: ReturnType<typeof ex>[]) => ({ type: "workout_log" as const, exercises: exs });

  it("the gym quest is done by logging what you trained, with no minimum time", () => {
    const gym = generateDailyQuests("2026-03-09", 1).find((q) => q.slug === "gym")!;
    expect(gym.params).toEqual({ target: 0, unit: "workout" });
    expect(gym.proofType).toBe("gym_session");
    expect(gym.title).toBe("Gym: log today's workout");
    expect(gym.required).toBe(true);
  });
  it("a simple gym log needs only a description, minutes are optional, and it pays the flat XP", () => {
    const quest = { proofType: "gym_session" as const, params: { target: 0, unit: "workout" } };
    const ok = validateProof(quest.proofType, quest.params, { type: "gym_session", trained: "Back and biceps", note: "felt strong" });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(xpForProof(45, ok.proof)).toBe(45);
    expect(validateProof(quest.proofType, quest.params, { type: "gym_session", trained: "Legs", minutes: 5 }).ok).toBe(true);
    expect(validateProof(quest.proofType, quest.params, { type: "gym_session", trained: "", minutes: 40 }).ok).toBe(false);
    expect(validateProof(quest.proofType, quest.params, { type: "gym_session", trained: "Legs", minutes: 0 }).ok).toBe(false);
    expect(validateProof(quest.proofType, quest.params, { type: "gym_session", trained: "Legs", note: "x".repeat(501) }).ok).toBe(false);
  });
  it("a gym quest made before the simple log accepts it too", () => {
    const old = { proofType: "workout_log" as const, params: { target: 8, unit: "sets" } };
    expect(validateProof(old.proofType, old.params, { type: "gym_session", trained: "Legs" }).ok).toBe(true);
  });
  it("on a routine rest day the gym quest becomes optional and never gates the day", () => {
    const gym = generateDailyQuests("2026-03-15", 1, { gymRest: true }).find((q) => q.slug === "gym")!;
    expect(gym.required).toBe(false);
    expect(gym.title).toBe("Gym: rest day (optional workout)");
    expect(generateDailyQuests("2026-03-15", 1, { gymRest: true }).filter((q) => q.required)).toHaveLength(4);
  });
  it("rejects a single set, too few sets, and one exercise only", () => {
    const params = { target: 8 };
    expect(validateProof("workout_log", params, proof(ex("squat", 1)))).toEqual({ ok: false, error: "Log at least 8 sets" });
    expect(validateProof("workout_log", params, proof(ex("squat", 4), ex("bench", 3)))).toEqual({ ok: false, error: "Log at least 8 sets" });
    expect(validateProof("workout_log", params, proof(ex("squat", 9)))).toEqual({ ok: false, error: "Log at least 2 exercises" });
    expect(validateProof("workout_log", params, proof(ex("squat", 4), ex("bench", 4))).ok).toBe(true);
  });
  it("older quests that asked for one set still validate", () => {
    expect(validateProof("workout_log", { target: 1 }, proof(ex("squat", 1))).ok).toBe(true);
  });
  it("keeps the catalogue id and session id in the stored proof", () => {
    const r = validateProof("workout_log", { target: 8 }, { ...proof(ex("barbell bench press", 4, "0025"), ex("row", 4, "0027")), sessionId: "push" });
    expect(r.ok && r.proof.type === "workout_log" && r.proof.sessionId).toBe("push");
    expect(r.ok && r.proof.type === "workout_log" && r.proof.exercises[0].exerciseId).toBe("0025");
  });
  it("rejects zero reps, negative weight and a malformed exercise id", () => {
    const bad = (e: unknown) => validateProof("workout_log", { target: 1 }, { type: "workout_log", exercises: [e] }).ok;
    expect(bad({ name: "a", sets: [{ reps: 0, weightKg: 10 }] })).toBe(false);
    expect(bad({ name: "a", sets: [{ reps: 5, weightKg: -1 }] })).toBe(false);
    expect(bad({ exerciseId: "bench", name: "a", sets: [{ reps: 5, weightKg: 10 }] })).toBe(false);
  });

  it("base XP at the minimum with no records", () => {
    expect(xpForProof(45, proof(ex("a", 4), ex("b", 4)), { minSets: 8 })).toBe(45);
  });
  it("adds 1 XP per extra set, capped at +10", () => {
    expect(workoutXp(45, 8, proof(ex("a", 6), ex("b", 6)), []).volume).toBe(4);
    expect(workoutXp(45, 8, proof(ex("a", 30), ex("b", 30)), []).volume).toBe(10);
  });
  it("adds 5 XP per personal record, capped at +15, so a workout is worth at most base + 25", () => {
    const prior: WorkoutRecord[] = ["0025", "0027", "0043", "0032"].map((id) => ({ day: "2026-03-01", exercises: [{ exerciseId: id, name: id, sets: [set(5, 20)] }] }));
    const heavy = (id: string) => ({ exerciseId: id, name: id, sets: Array.from({ length: 10 }, () => set(5, 100)) });
    const one = workoutXp(45, 8, proof(heavy("0025"), ex("b", 1)), prior);
    expect(one.prBonus).toBe(5);
    const four = workoutXp(45, 8, proof(heavy("0025"), heavy("0027"), heavy("0043"), heavy("0032")), prior);
    expect(four.prs).toHaveLength(4);
    expect(four.prBonus).toBe(15);
    expect(four.xp).toBe(45 + 10 + 15);
  });
  it("a first-ever workout has no records to beat", () => {
    expect(workoutXp(45, 8, proof(ex("a", 5, "0025"), ex("b", 5, "0027")), []).prs).toEqual([]);
  });
  it("totalSets counts every set", () => {
    expect(totalSets(proof(ex("a", 3), ex("b", 4)).exercises)).toBe(7);
  });
});


describe("loadable weights", () => {
  const top = (w: number) => [sess("2026-03-02", [10, w], [10, w], [10, w])];
  const hit = (ex: RoutineExercise, w: number) => suggestNext(ex, top(w)).weightKg!;

  it("roundToStep snaps to the nearest multiple and removes float noise", () => {
    expect(roundToStep(54, 2.5)).toBe(55);
    expect(roundToStep(53.7, 2.5)).toBe(52.5); // 1.2 away, versus 1.3 from 55
    expect(roundToStep(53.8, 2.5)).toBe(55);
    expect(roundToStep(51.2, 2.5)).toBe(50);
    expect(roundToStep(18.9, 2)).toBe(18);
    expect(roundToStep(0.1 + 0.2, 0.1)).toBe(0.3);
    expect(roundToStep(60, 0)).toBe(60); // no step known: half a kilo
  });
  it("every suggested weight is a multiple of the step, whatever the starting weight", () => {
    for (const step of [2, 2.5, 4]) {
      for (const w of [20, 22, 37.5, 40, 61, 80]) {
        const ex = rx({ stepKg: step, incrementKg: step });
        const up = hit(ex, w);
        expect(up).toBeGreaterThan(w);
        expect((up / step) % 1).toBeCloseTo(0, 6);
      }
    }
  });
  it("adds the increment: a dumbbell exercise goes up 2 kg, a barbell 2.5 kg", () => {
    expect(hit(rx({ incrementKg: 2, stepKg: 2 }), 20)).toBe(22);
    expect(hit(rx({ incrementKg: 2.5, stepKg: 2.5 }), 60)).toBe(62.5);
  });
  it("uses the per-exercise increment, so editing it changes the suggestion", () => {
    expect(hit(rx({ incrementKg: 5 }), 100)).toBe(105);
    expect(hit(rx({ incrementKg: 1.25, stepKg: 1.25 }), 100)).toBe(101.25);
  });
  it("an increment smaller than the step still moves up one whole step, never stalls", () => {
    expect(hit(rx({ incrementKg: 1, stepKg: 2.5 }), 60)).toBe(62.5);
  });
  it("a deload is always lighter than before, even when rounding would land on the same weight", () => {
    const two = (w: number) => [sess("2026-03-02", [3, w], [3, w], [3, w]), sess("2026-03-05", [3, w], [3, w], [3, w])];
    const d = suggestNext(rx({ stepKg: 5, incrementKg: 5 }), two(7.5)).weightKg!;
    expect(d).toBeLessThan(7.5);
    expect(suggestNext(rx({ stepKg: 2, incrementKg: 2 }), two(20)).weightKg).toBe(18);
    expect(suggestNext(rx({ stepKg: 4, incrementKg: 4 }), two(24)).weightKg).toBe(20); // 21.6 -> 20
  });
  it("a deload never goes below zero", () => {
    const two = [sess("2026-03-02", [3, 2], [3, 2], [3, 2]), sess("2026-03-05", [3, 2], [3, 2], [3, 2])];
    expect(suggestNext(rx({ stepKg: 5 }), two).weightKg).toBeGreaterThanOrEqual(0);
  });
  it("keeps your own weight when it is not changing, even if it is not a multiple", () => {
    const s = suggestNext(rx(), [sess("2026-03-02", [9, 61], [8, 61], [8, 61])]);
    expect(s.weightKg).toBe(61);
  });
});

describe("starter plans use only barbell, dumbbell and bodyweight", () => {
  const all = (kind: "ppl" | "5x5") => starterRoutine(kind, "r").sessions.flatMap((s) => s.exercises.map((e) => ({ s: s.id, e, info: getExercise(e.exerciseId)! })));
  it("has no machines, cables or bands in either plan", () => {
    for (const kind of ["ppl", "5x5"] as const) {
      for (const { info } of all(kind)) expect(["barbell", "dumbbell", "body weight"], `${kind}: ${info.name}`).toContain(info.equipment);
      expect(all(kind).every(({ info }) => !/machine|cable|lever|sled|band/.test(info.equipment + info.name))).toBe(true);
    }
  });
  it("Push: bench, incline, press, lateral raise, and a dumbbell overhead triceps extension instead of the cable pushdown", () => {
    const push = starterRoutine("ppl", "r").sessions[0].exercises.map((e) => e.exerciseId);
    expect(push).toEqual(["0025", "0314", "0091", "0334", "0430"]);
    expect(getExercise("0430")?.name).toBe("dumbbell overhead triceps extension");
    expect(push).not.toContain("0201");
  });
  it("Pull: row, pull-up, dumbbell one-arm row, dumbbell rear delt fly, curls. No pulldown or cable row", () => {
    const pull = starterRoutine("ppl", "r").sessions[1].exercises.map((e) => e.exerciseId);
    expect(pull).toEqual(["0027", "0652", "0292", "0378", "0294", "0313"]);
    expect(getExercise("0652")?.name).toBe("pull-up");
    expect(getExercise("0292")?.name).toBe("dumbbell one-arm row");
    expect(getExercise("0378")?.name).toBe("dumbbell rear delt fly");
    for (const gone of ["2330", "0861", "0203"]) expect(pull).not.toContain(gone);
  });
  it("Legs: squat, RDL, dumbbell Bulgarian split squat, barbell hip thrust, dumbbell standing calf raise", () => {
    const legs = starterRoutine("ppl", "r").sessions[2].exercises.map((e) => e.exerciseId);
    expect(legs).toEqual(["0043", "0085", "0410", "3562", "0417"]);
    expect(getExercise("0410")?.name).toBe("dumbbell bulgarian split squat");
    expect(getExercise("3562")?.name).toBe("barbell hip thrust");
    expect(getExercise("0417")?.name).toBe("dumbbell standing calf raise");
    for (const gone of ["0739", "0586", "0605"]) expect(legs).not.toContain(gone);
  });
  it("every dumbbell exercise goes up 2 kg at a time, every barbell one 2.5 kg", () => {
    for (const kind of ["ppl", "5x5"] as const) {
      for (const { e, info } of all(kind)) {
        if (info.equipment === "dumbbell") expect([e.incrementKg, e.stepKg], info.name).toEqual([2, 2]);
        if (info.equipment === "barbell") expect(e.stepKg, info.name).toBe(2.5);
        if (info.equipment === "body weight") expect(e.incrementKg, info.name).toBe(0);
      }
    }
  });
  it("renamed exercises are the same movement: the dataset name stays searchable", () => {
    expect(searchExercises({ text: "glute bridge two legs on bench" }).some((e) => e.id === "3562")).toBe(true);
    expect(searchExercises({ text: "hip thrust" })[0].id).toBe("3562");
    expect(searchExercises({ text: "bulgarian" })[0].id).toBe("0410");
    expect(searchExercises({ text: "single leg split squat" }).some((e) => e.id === "0410")).toBe(true);
    for (const [id, name] of Object.entries(DISPLAY_NAMES)) {
      expect(getExercise(id)?.name).toBe(name);
      expect(getExercise(id)?.catalogueName).toBeTruthy();
    }
  });
});

describe("swap list", () => {
  it("falls back to dumbbells when the rack or bench is busy", () => {
    expect(swapsFor("0043").map((e) => e.name)).toEqual(["dumbbell goblet squat"]);
    expect(swapsFor("0025").map((e) => e.name)).toEqual(["dumbbell bench press"]);
  });
  it("offers the band-assisted pull-up for the pull-up", () => {
    expect(swapsFor("0652").map((e) => e.id)).toEqual(["0970"]);
    expect(getExercise("0970")?.name).toBe("band assisted pull-up");
  });
  it("only points at exercises that exist, and has nothing for an unknown id", () => {
    for (const [from, to] of Object.entries(SWAPS)) {
      expect(getExercise(from), from).toBeDefined();
      for (const id of to) expect(getExercise(id), id).toBeDefined();
    }
    expect(swapsFor("9999")).toEqual([]);
    expect(swapsFor(undefined)).toEqual([]);
  });
});

describe("personal bests", () => {
  const h: WorkoutRecord[] = [
    { day: "2026-03-02", exercises: [{ exerciseId: "0025", name: "bench", sets: [set(5, 60), set(5, 70)] }, { exerciseId: "0652", name: "pull-up", sets: [set(6, 0)] }] },
    { day: "2026-03-09", exercises: [{ exerciseId: "0025", name: "bench", sets: [set(5, 65)] }, { exerciseId: "0652", name: "pull-up", sets: [set(8, 0)] }] },
  ];
  it("keeps the best set per exercise: heaviest estimated 1RM, or most reps for bodyweight", () => {
    const b = personalBests(h);
    expect(b.find((x) => x.exerciseId === "0025")).toMatchObject({ label: "70 kg × 5", day: "2026-03-02" });
    expect(b.find((x) => x.exerciseId === "0652")).toMatchObject({ label: "8 reps", day: "2026-03-09" });
  });
  it("lists the most recent first and respects the limit", () => {
    expect(personalBests(h)[0].exerciseId).toBe("0652");
    expect(personalBests(h, 1)).toHaveLength(1);
    expect(personalBests([])).toEqual([]);
  });
});

describe("workout draft", () => {
  const good = { v: 1, sessionId: "push", rest: null, blocks: [{ key: "k", exerciseId: "0025", name: "bench", restSec: 90, stepKg: 2.5, suggestion: null, sets: [{ reps: "8", weight: "60", done: true }] }] };
  it("reads back a saved draft", () => {
    expect(parseDraft(JSON.stringify(good))?.blocks[0].sets[0]).toEqual({ reps: "8", weight: "60", done: true });
  });
  it("ignores nothing, garbage, other versions and tampered data", () => {
    for (const bad of [null, "", "{", "[]", JSON.stringify({ ...good, v: 2 }), JSON.stringify({ ...good, blocks: [{ ...good.blocks[0], restSec: 5 }] }), JSON.stringify({ ...good, blocks: [{ ...good.blocks[0], exerciseId: "bench" }] })]) {
      expect(parseDraft(bad as string | null)).toBeNull();
    }
  });
  it("is keyed by quest, so two days never share a draft", () => {
    expect(draftKey("a")).not.toBe(draftKey("b"));
  });
});


describe("the starter plan matches the written plan, row by row", () => {
  // [exercise id, sets, min reps, max reps, rest in seconds]
  const PLAN: Record<string, [string, number, number, number, number][]> = {
    push: [["0025", 3, 6, 10, 150], ["0314", 3, 8, 12, 120], ["0091", 3, 6, 10, 120], ["0334", 3, 12, 15, 60], ["0430", 3, 10, 15, 60]],
    pull: [["0027", 3, 6, 10, 150], ["0652", 3, 6, 10, 120], ["0292", 3, 8, 12, 90], ["0378", 3, 12, 15, 60], ["0294", 3, 8, 12, 60], ["0313", 2, 10, 12, 60]],
    legs: [["0043", 3, 5, 8, 180], ["0085", 3, 8, 10, 120], ["0410", 3, 8, 12, 120], ["3562", 3, 8, 12, 90], ["0417", 4, 10, 15, 60]],
  };
  const routine = starterRoutine("ppl", "r");
  it("has the same sessions, in the same order, with the same exercises, sets, reps and rest", () => {
    for (const [id, rows] of Object.entries(PLAN)) {
      const s = routine.sessions.find((x) => x.id === id)!;
      expect(s.exercises.map((e) => [e.exerciseId, e.sets, e.repMin, e.repMax, e.restSec]), id).toEqual(rows);
    }
  });
  it("trains Monday to Saturday as Push, Pull, Legs, Push, Pull, Legs and rests on Sunday", () => {
    expect(routine.schedule).toEqual(["push", "pull", "legs", "push", "pull", "legs", null]);
  });
  it("uses the names in the plan", () => {
    const names = (id: string) => routine.sessions.find((s) => s.id === id)!.exercises.map((e) => getExercise(e.exerciseId)!.name);
    expect(names("push")).toEqual(["barbell bench press", "dumbbell incline press", "barbell seated overhead press", "dumbbell lateral raise", "dumbbell overhead triceps extension"]);
    expect(names("pull")).toEqual(["barbell bent over row", "pull-up", "dumbbell one-arm row", "dumbbell rear delt fly", "dumbbell biceps curl", "dumbbell hammer curl"]);
    expect(names("legs")).toEqual(["barbell full squat", "barbell romanian deadlift", "dumbbell bulgarian split squat", "barbell hip thrust", "dumbbell standing calf raise"]);
  });
  it("adds 2.5 kg to barbell lifts and 2 kg to dumbbell lifts, and drops about 10% after two stalls", () => {
    for (const e of routine.sessions.flatMap((s) => s.exercises)) {
      const eq = getExercise(e.exerciseId)!.equipment;
      if (eq === "barbell") expect(e.incrementKg).toBe(2.5);
      if (eq === "dumbbell") expect(e.incrementKg).toBe(2);
    }
    const bench = routine.sessions[0].exercises[0];
    const two = [sess("2026-03-02", [4, 80], [4, 80], [4, 80]), sess("2026-03-05", [4, 80], [4, 80], [4, 80])];
    expect(suggestNext(bench, two).weightKg).toBe(72.5); // 80 -> about 72, on a 2.5 kg step
    expect(suggestNext(bench, [sess("2026-03-02", [8, 80], [8, 80], [7, 80])]).weightKg).toBe(80); // missed reps: same weight
  });
  it("marks the split squat as per leg", () => {
    expect(PER_SIDE["0410"]).toMatch(/per leg/i);
    expect(PER_SIDE["0025"]).toBeUndefined();
  });
});


describe("starting weights when there is no history", () => {
  const first = (id: string, over: Partial<RoutineExercise> = {}) => suggestNext(rx({ exerciseId: id, ...over }), []);
  it("is the empty bar for barbell lifts, and a lighter bar for an EZ bar", () => {
    for (const id of ["0025", "0043", "0027", "0091", "0085", "3562", "0032"]) expect(first(id).weightKg, id).toBe(20);
    expect(getExercise("0031")?.equipment).toBe("barbell");
    expect(startingWeightKg(getExercise("0031"))).toBe(20); // the plain barbell curl
    expect(getExercise("0445")?.equipment).toBe("ez barbell");
    expect(startingWeightKg(getExercise("0445"))).toBe(10); // an EZ bar is lighter than an Olympic bar
  });
  it("is 8 kg a hand for big dumbbell muscles and 4 kg for small ones", () => {
    expect(first("0314", { stepKg: 2 }).weightKg).toBe(8); // incline press, pectorals
    expect(first("0292", { stepKg: 2 }).weightKg).toBe(8); // one-arm row, upper back
    expect(first("0410", { stepKg: 2 }).weightKg).toBe(8); // split squat, quads
    expect(first("0417", { stepKg: 2 }).weightKg).toBe(8); // calf raise
    for (const id of ["0334", "0378", "0294", "0313", "0430"]) expect(first(id, { stepKg: 2 }).weightKg, id).toBe(4);
  });
  it("is zero for bodyweight moves", () => {
    expect(first("0652", { incrementKg: 0 })).toMatchObject({ weightKg: 0, short: "First time, bodyweight", starting: true });
  });
  it("suggests nothing for equipment with no sensible number, and says to start light", () => {
    const band = first("0970");
    expect(band.weightKg).toBeNull();
    expect(band.reason).toMatch(/Start light/);
  });
  it("is rounded to the exercise's loadable step", () => {
    expect(first("0334", { stepKg: 2.5 }).weightKg).toBe(5); // 4 kg is not loadable in 2.5 kg steps
    expect(first("0025", { stepKg: 2.5 }).weightKg! % 2.5).toBe(0);
  });
  it("covers every exercise in both starter plans with a number", () => {
    for (const kind of ["ppl", "5x5"] as const) {
      for (const e of starterRoutine(kind, "r").sessions.flatMap((s) => s.exercises)) {
        expect(suggestNext(e, []).weightKg, `${kind} ${e.exerciseId}`).not.toBeNull();
      }
    }
  });
  it("is dropped as soon as there is history", () => {
    expect(suggestNext(rx(), [sess("2026-03-02", [8, 60], [8, 60], [8, 60])]).starting).toBeUndefined();
  });
});
