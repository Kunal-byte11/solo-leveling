import { describe, expect, it } from "vitest";
import { CORE_SLUGS, KNOWN_SLUGS, generateDailyQuests } from "./templates";
import { validateProof } from "./proof";

describe("penalty quest", () => {
  const withPenalty = generateDailyQuests("2026-03-10", 1, { penalty: true });

  it("is added first, required, worth no XP, and only when asked for", () => {
    expect(withPenalty[0]).toMatchObject({ slug: "penalty", required: true, xp: 0, stat: "dis", proofType: "focus_session" });
    expect(generateDailyQuests("2026-03-10", 1).some((q) => q.slug === "penalty")).toBe(false);
    expect(withPenalty).toHaveLength(7);
  });

  it("is a fixed 25 minutes that does not grow with level", () => {
    const high = generateDailyQuests("2026-03-10", 60, { penalty: true })[0];
    expect(high.params.target).toBe(25);
    expect(withPenalty[0].title).toContain("25 minute");
  });

  it("needs the timer minutes and a real summary, like the AI quest", () => {
    const quest = withPenalty[0];
    const bad = validateProof("focus_session", quest.params, { type: "focus_session", minutes: 10, summary: "Reviewed the topics I skipped yesterday." });
    expect(bad).toEqual({ ok: false, error: "Focus for at least 25 minutes" });
    const ok = validateProof("focus_session", quest.params, { type: "focus_session", minutes: 25, summary: "Reviewed the topics I skipped yesterday." });
    expect(ok.ok).toBe(true);
  });

  it("is a known slug, and the core list stays the five goals", () => {
    expect(KNOWN_SLUGS).toContain("penalty");
    expect(CORE_SLUGS).toEqual(["dsa", "ai", "english", "run", "gym"]);
  });
});
