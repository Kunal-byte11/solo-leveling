import { describe, expect, it } from "vitest";
import { EMPTY_TIMER, elapsedMinutes, elapsedMs, parseTimer, pauseTimer, startTimer } from "./timer";

const MIN = 60_000;

describe("focus timer", () => {
  it("starts at zero and does not move until started", () => {
    expect(elapsedMs(EMPTY_TIMER, 1_000_000)).toBe(0);
  });
  it("counts time while running", () => {
    const t = startTimer(EMPTY_TIMER, 1000);
    expect(elapsedMinutes(t, 1000 + 61 * MIN)).toBe(61);
  });
  it("rounds minutes down so 59 minutes 59 seconds is not 60", () => {
    const t = startTimer(EMPTY_TIMER, 0);
    expect(elapsedMinutes(t, 60 * MIN - 1000)).toBe(59);
  });
  it("pausing freezes the time and resuming continues from it", () => {
    let t = startTimer(EMPTY_TIMER, 0);
    t = pauseTimer(t, 10 * MIN);
    expect(elapsedMinutes(t, 500 * MIN)).toBe(10);
    t = startTimer(t, 100 * MIN);
    expect(elapsedMinutes(t, 105 * MIN)).toBe(15);
  });
  it("starting twice does not reset the start time", () => {
    const t = startTimer(EMPTY_TIMER, 0);
    expect(startTimer(t, 5 * MIN)).toBe(t);
  });
  it("never goes backwards if the clock is set earlier", () => {
    const t = startTimer(EMPTY_TIMER, 10_000);
    expect(elapsedMs(t, 5_000)).toBe(0);
  });
  it("restores saved state and survives garbage", () => {
    const saved = JSON.stringify({ accumulatedMs: 120_000, startedAt: 5 });
    expect(parseTimer(saved)).toEqual({ accumulatedMs: 120_000, startedAt: 5 });
    for (const bad of [null, "", "{", "[]", '{"accumulatedMs":"x"}', '{"accumulatedMs":-5}']) {
      const t = parseTimer(bad);
      expect(t.accumulatedMs).toBeGreaterThanOrEqual(0);
      expect(t.startedAt).toBeNull();
    }
  });
});

import { extendRest, restLeftMs, startRest } from "./timer";

describe("rest timer", () => {
  it("counts down to zero from the deadline and never goes negative", () => {
    const r = startRest(90, 1000);
    expect(restLeftMs(r, 1000)).toBe(90_000);
    expect(restLeftMs(r, 1000 + 30_000)).toBe(60_000);
    expect(restLeftMs(r, 1000 + 500_000)).toBe(0);
  });
  it("is not affected by when you look at it, only by the clock", () => {
    const r = startRest(60, 0);
    expect(restLeftMs(r, 59_999)).toBe(1);
  });
  it("extends by adding time to the deadline and the total", () => {
    const r = extendRest(startRest(60, 0), 15);
    expect(restLeftMs(r, 0)).toBe(75_000);
    expect(r.total).toBe(75_000);
  });
});
