import { describe, expect, it } from "vitest";
import { formatCountdown, msUntilMidnight } from "./time";

describe("msUntilMidnight", () => {
  it("returns time to the next local midnight", () => {
    const now = new Date(2026, 0, 5, 23, 0, 0);
    expect(msUntilMidnight(now)).toBe(3600 * 1000);
  });
  it("is a full day just after midnight", () => {
    const now = new Date(2026, 0, 5, 0, 0, 0);
    expect(msUntilMidnight(now)).toBe(24 * 3600 * 1000);
  });
});

describe("formatCountdown", () => {
  it("pads to HH:MM:SS", () => {
    expect(formatCountdown(3661 * 1000)).toBe("01:01:01");
  });
  it("never goes negative", () => {
    expect(formatCountdown(-5000)).toBe("00:00:00");
  });
});
