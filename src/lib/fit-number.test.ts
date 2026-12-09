import { describe, expect, it } from "vitest";
import { numberSizeClass, numberSizePx, widthEstimate } from "./fit-number";

describe("big numbers shrink so they never wrap", () => {
  it("gets smaller as the number gets longer, and never grows", () => {
    const sizes = Array.from({ length: 12 }, (_, i) => numberSizePx(i + 1));
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
    expect(sizes[0]).toBe(72);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(28);
  });
  it("keeps up to 12 digits inside a 280px box, at 390px wide", () => {
    for (let d = 1; d <= 12; d++) expect(widthEstimate(d), `${d} digits`).toBeLessThanOrEqual(280);
  });
  it("never goes below 13px", () => {
    expect(numberSizePx(99)).toBeGreaterThan(13);
  });
  it("gives a class Tailwind can see", () => {
    expect([1, 3, 4, 5, 6, 9].map(numberSizeClass)).toEqual(["text-[72px]", "text-[72px]", "text-[56px]", "text-[44px]", "text-[36px]", "text-[28px]"]);
  });
});
