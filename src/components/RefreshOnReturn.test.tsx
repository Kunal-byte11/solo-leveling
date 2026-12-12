import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPlayer } from "@/lib/engine";
import { FakeStorage } from "@/test/fake-storage";
import { validProofFor } from "@/test/proofs";
import { PlayerProvider, REFRESH_MIN_GAP_MS, usePlayer } from "./PlayerProvider";

function Done() {
  const { quests } = usePlayer();
  return <output data-testid="done">{quests.filter((q) => q.completedAt).map((q) => q.slug).join(",") || "none"}</output>;
}
const comeBack = () =>
  act(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
afterEach(() => vi.useRealTimers());

describe("coming back to the app reads the latest data", () => {
  it("a quest finished on another device shows as done after you return", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const s = new FakeStorage({ ...createPlayer() });
    render(
      <PlayerProvider storage={s}>
        <Done />
      </PlayerProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("done")).toHaveTextContent("none"));
    // The laptop finishes the run quest. This phone has not seen it yet.
    const quests = await s.ensureDailyQuests(s.quests[0].day, 1);
    const run = quests.find((q) => q.slug === "run")!;
    expect((await s.completeQuest(run.id, validProofFor(run), run.day)).ok).toBe(true);
    expect(screen.getByTestId("done")).toHaveTextContent("none");
    // Too soon after the first load: no extra request.
    comeBack();
    expect(screen.getByTestId("done")).toHaveTextContent("none");
    vi.setSystemTime(Date.now() + REFRESH_MIN_GAP_MS + 1);
    comeBack();
    await waitFor(() => expect(screen.getByTestId("done")).toHaveTextContent("run"));
  });
});
