import { describe, expect, it } from "vitest";
import { proofSchema, validateProof } from "./proof";
import { xpForProof } from "./xp";
import { dsaProof } from "@/lib/dsa/state";
import { DSA_ROADMAP } from "@/lib/roadmap";

// Old completions: typed in the earlier form, no `result`. They must keep paying exactly what they paid.
const problems = (...levels: number[]) =>
  levels.map((hintLevel, i) => ({ title: `Problem ${i}`, approach: "A real approach in words.", hintLevel }));
const log = (...levels: number[]) => proofSchema.parse({ type: "problem_log", problems: problems(...levels) });

describe("xpForProof: old typed entries (hint ladder 1 to 5)", () => {
  it("pays full XP when solved alone", () => {
    expect(xpForProof(40, log(1, 1))).toBe(40);
  });
  it("pays less as more help is needed", () => {
    expect(xpForProof(40, log(2, 2))).toBe(36);
    expect(xpForProof(40, log(3, 3))).toBe(30);
    expect(xpForProof(40, log(4, 4))).toBe(20);
    expect(xpForProof(40, log(5, 5))).toBe(10);
  });
  it("averages across problems", () => {
    expect(xpForProof(40, log(1, 5))).toBe(25);
  });
  it("never pays zero", () => {
    expect(xpForProof(1, log(5))).toBe(1);
  });
  it("pays full XP for every other proof type", () => {
    const run = validateProof("run_entry", { target: 2 }, { type: "run_entry", km: 3, minutes: 20 });
    if (!run.ok) throw new Error(run.error);
    expect(xpForProof(35, run.proof)).toBe(35);
  });
});

describe("xpForProof: tapped DSA results pay by result", () => {
  const tapped = (...results: ("alone" | "hints" | "solution" | "memory")[]) =>
    dsaProof(DSA_ROADMAP, results.map((result, i) => ({ problemId: `dsa-${i + 1}`, day: "2026-03-10", result, minutes: 12 })));
  it("pays 100% for Solved alone, 75% for Solved with hints, 60% for Saw the solution and 100% for Redid it from memory", () => {
    expect(xpForProof(40, tapped("alone", "alone"))).toBe(40);
    expect(xpForProof(40, tapped("hints", "hints"))).toBe(30);
    expect(xpForProof(40, tapped("solution", "solution"))).toBe(24);
    expect(xpForProof(40, tapped("memory", "memory"))).toBe(40);
  });
  it("averages different results", () => {
    expect(xpForProof(40, tapped("alone", "solution"))).toBe(32);
    expect(xpForProof(40, tapped("alone", "hints"))).toBe(35);
  });
  it("pays the holiday quest's five results as the average of the five", () => {
    // (1 + 1 + 0.75 + 0.6 + 1) / 5 = 0.87
    expect(xpForProof(100, tapped("alone", "alone", "hints", "solution", "memory"))).toBe(87);
  });
  it("matches the old ladder for Solved alone and Solved with hints, but Saw the solution now pays 60% instead of 25%", () => {
    expect(xpForProof(40, tapped("alone", "alone"))).toBe(xpForProof(40, log(1, 1)));
    expect(xpForProof(40, tapped("hints", "hints"))).toBe(xpForProof(40, log(3, 3)));
    expect(xpForProof(40, tapped("solution", "solution"))).toBe(24);
    expect(xpForProof(40, log(5, 5))).toBe(10); // an old typed entry keeps the old ladder
  });
});
