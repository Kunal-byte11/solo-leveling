import { DSA_DAILY_RESULTS } from "@/lib/dsa/config";
import { describe, expect, it } from "vitest";
import { generateDailyQuests, TEMPLATES } from "./templates";
import { exportFileSchema } from "@/lib/storage/types";
import { createPlayer } from "@/lib/engine";
import { validateProof } from "./proof";

describe("generateDailyQuests", () => {
  const quests = generateDailyQuests("2026-03-02", 1);

  it("creates the five core quests plus one bonus quest, and no clean quest", () => {
    expect(quests.filter((q) => q.required).map((q) => q.slug)).toEqual([
      "dsa",
      "ai",
      "english",
      "run",
      "gym",
    ]);
    expect(quests.filter((q) => !q.required).map((q) => q.slug)).toEqual(["redo"]);
    expect(quests.some((q) => q.slug === "clean")).toBe(false);
  });

  it("has unique slugs so (user, day, slug) stays idempotent", () => {
    const slugs = TEMPLATES.map((t) => t.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("is deterministic for the same day and level", () => {
    expect(generateDailyQuests("2026-03-02", 7)).toEqual(generateDailyQuests("2026-03-02", 7));
  });

  it("scales targets gently with level and leaves gym and redo alone", () => {
    const l1 = Object.fromEntries(quests.map((q) => [q.slug, q.params.target]));
    const l11 = Object.fromEntries(
      generateDailyQuests("2026-03-02", 11).map((q) => [q.slug, q.params.target]),
    );
    expect(l1.ai).toBe(60);
    expect(l11.ai).toBe(72);
    expect(l1.dsa).toBe(DSA_DAILY_RESULTS);
    expect(l11.dsa).toBe(DSA_DAILY_RESULTS);
    expect(l1.gym).toBe(0);
    expect(l11.gym).toBe(0);
    expect(l11.redo).toBe(1);
  });

  it("puts the scaled number in the title", () => {
    expect(generateDailyQuests("2026-03-02", 11).find((q) => q.slug === "ai")?.title).toContain("72");
  });
});

describe("validateProof", () => {
  const goodProblem = { title: "Two Sum", approach: "Hash map of seen values", hintLevel: 1 };

  it("accepts a problem log that meets the target", () => {
    const tapped = (id: string) => ({ problemId: id, title: "Two Sum", hintLevel: 1, result: "alone", minutes: 12 });
    const r = validateProof("problem_log", { target: 2 }, { type: "problem_log", problems: [tapped("dsa-1"), tapped("dsa-2")] });
    expect(r.ok).toBe(true);
  });

  it("rejects too few problems", () => {
    const r = validateProof("problem_log", { target: 2 }, { type: "problem_log", problems: [goodProblem] });
    expect(r).toEqual({ ok: false, error: "Log at least 2 problems" });
  });

  it("rejects an empty or short summary", () => {
    const r = validateProof("focus_session", { target: 60 }, { type: "focus_session", minutes: 60, summary: "done" });
    expect(r.ok).toBe(false);
  });

  it("rejects too few focus minutes", () => {
    const r = validateProof("focus_session", { target: 60 }, {
      type: "focus_session",
      minutes: 30,
      summary: "Studied embeddings and cosine similarity in detail.",
    });
    expect(r).toEqual({ ok: false, error: "Focus for at least 60 minutes" });
  });

  it("rejects proof of the wrong type for the quest", () => {
    const r = validateProof("run_entry", { target: 2 }, { type: "word_log", duolingoDone: true, words: [{ word: "brave", sentence: "She was brave all day." }] });
    expect(r).toEqual({ ok: false, error: "Expected run_entry proof" });
  });

  it("accepts a plain tick for every quest, with no target to meet", () => {
    for (const t of ["problem_log", "focus_session", "word_log", "run_entry", "workout_log", "gym_session"] as const) {
      expect(validateProof(t, { target: 99 }, { type: "check" }), t).toEqual({ ok: true, proof: { type: "check" } });
    }
  });

  it("rejects an English log with the Duolingo box unchecked", () => {
    const r = validateProof("word_log", { target: 1 }, {
      type: "word_log",
      duolingoDone: false,
      words: [{ word: "ubiquitous", sentence: "Phones are ubiquitous today." }],
    });
    expect(r.ok).toBe(false);
  });

  it("rejects runs below the km target and negative values", () => {
    expect(validateProof("run_entry", { target: 2 }, { type: "run_entry", km: 1.5, minutes: 12 }).ok).toBe(false);
    expect(validateProof("run_entry", { target: 2 }, { type: "run_entry", km: -3, minutes: 12 }).ok).toBe(false);
  });

  it("rejects a workout with no sets", () => {
    const r = validateProof("workout_log", { target: 1 }, {
      type: "workout_log",
      exercises: [{ name: "Squat", sets: [] }],
    });
    expect(r.ok).toBe(false);
  });

  it("rejects the old placeholder proof, so a real account cannot be credited with it", () => {
    const fake = {
      type: "problem_log",
      problems: [{ title: "Debug problem 1", approach: "Placeholder approach for development.", hintLevel: 1 }],
    };
    expect(validateProof("problem_log", { target: 1 }, fake)).toEqual({
      ok: false,
      error: "Placeholder proof is not accepted",
    });
    const focus = { type: "focus_session", minutes: 60, summary: "Debug session: placeholder summary text." };
    expect(validateProof("focus_session", { target: 60 }, focus).ok).toBe(false);
  });

  it("gives readable messages that name the field and the entry", () => {
    const r = validateProof("problem_log", { target: 2 }, {
      type: "problem_log",
      problems: [goodProblem, { title: "Valid Anagram", approach: "short", hintLevel: 1 }],
    });
    expect(r).toEqual({ ok: false, error: "Entry 2: Approach needs at least 10 characters" });
    expect(validateProof("run_entry", { target: 2 }, { type: "run_entry", minutes: 10 })).toEqual({
      ok: false,
      error: "Enter the distance in km",
    });
    expect(validateProof("word_log", { target: 1 }, { type: "word_log", duolingoDone: false, words: [] })).toEqual({
      ok: false,
      error: "Finish your Duolingo lesson first",
    });
  });

  it("rejects unknown shapes instead of storing them", () => {
    expect(validateProof("check", {}, { type: "hack", payload: "x" }).ok).toBe(false);
    expect(validateProof("check", {}, null).ok).toBe(false);
  });
});

describe("export file schema", () => {
  const valid = {
    version: 1,
    exportedAt: "2026-03-02T10:00:00Z",
    player: createPlayer(),
    quests: [],
    xpEvents: [],
    weeklyReviews: [],
  };

  it("accepts a well-formed export", () => {
    expect(exportFileSchema.safeParse(valid).success).toBe(true);
  });
  it("rejects a wrong version, bad dates and impossible levels", () => {
    expect(exportFileSchema.safeParse({ ...valid, version: 2 }).success).toBe(false);
    expect(
      exportFileSchema.safeParse({ ...valid, player: { ...valid.player, level: 500 } }).success,
    ).toBe(false);
    expect(
      exportFileSchema.safeParse({
        ...valid,
        xpEvents: [{ day: "yesterday", amount: 5, reason: "quest", questSlug: null }],
      }).success,
    ).toBe(false);
  });
});
