import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPlayer } from "@/lib/engine";
import { resetOverlayState } from "@/lib/overlay-state";
import { FakeStorage } from "@/test/fake-storage";
import { PenaltyScreen } from "./PenaltyScreen";
import { PlayerProvider } from "./PlayerProvider";

vi.mock("framer-motion", async (orig) => ({ ...(await orig<typeof import("framer-motion")>()), useReducedMotion: () => true }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-03-10T12:00:00"));
  window.localStorage.clear();
  resetOverlayState();
});

describe("penalty screen with reduced motion", () => {
  it("does not pulse: the red edge stays at one steady level", async () => {
    const s = new FakeStorage({ ...createPlayer(), xp: 200, lastCheckedDay: "2026-03-08" });
    s.seedDay("2026-03-09", 3);
    render(
      <PlayerProvider storage={s}>
        <PenaltyScreen />
      </PlayerProvider>,
    );
    const pulse = await screen.findByTestId("penalty-pulse");
    const first = getComputedStyle(pulse).opacity;
    await new Promise((r) => setTimeout(r, 600));
    expect(getComputedStyle(pulse).opacity).toBe(first);
    expect(first).toBe("0.5");
  });
});
