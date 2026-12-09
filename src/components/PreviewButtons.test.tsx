import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPlayer } from "@/lib/engine";
import { DAILY_KEY, resetOverlayState } from "@/lib/overlay-state";
import { PENALTY_XP_PER_MISSED_QUEST } from "@/lib/engine/config";
import { makeQuests } from "@/test/render";
import { FakeStorage } from "@/test/fake-storage";
import { DailyQuestPopup } from "./DailyQuestPopup";
import { LevelUpOverlay } from "./LevelUpOverlay";
import { PenaltyScreen } from "./PenaltyScreen";
import { PlayerProvider } from "./PlayerProvider";
import { PreviewButtons } from "./PreviewButtons";
import { SettingsView } from "./SettingsView";

const mount = (player = createPlayer(), ui: React.ReactNode = <PreviewButtons />) =>
  render(
    <PlayerProvider initial={player} initialQuests={makeQuests()} initialDay="2026-03-10">
      {ui}
      <DailyQuestPopup />
      <LevelUpOverlay />
      <PenaltyScreen />
    </PlayerProvider>,
  );
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem(DAILY_KEY, "2026-03-10"); // today's real popup was already seen, so only previews open
  resetOverlayState();
});
afterEach(() => vi.unstubAllEnvs());

describe("preview buttons (development only)", () => {
  it("has a button for each: daily quest popup, level-up, rank-up and penalty screen", () => {
    mount();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Daily quest popup", "Level-up", "Rank-up", "Penalty screen"]);
  });
  it("is off in production: nothing is rendered, not even the panel, and Settings has no Preview", () => {
    vi.stubEnv("NODE_ENV", "production");
    const { container } = render(<PreviewButtons />);
    expect(container).toBeEmptyDOMElement();
    mount(createPlayer(), <SettingsView />);
    expect(screen.queryByText(/Preview \(development only\)/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Rank-up" })).not.toBeInTheDocument();
  });
  it("is in Settings during development", () => {
    mount(createPlayer(), <SettingsView />);
    expect(screen.getByRole("heading", { name: "Preview (development only)" })).toBeInTheDocument();
  });

  it("shows the daily quest popup with your real quests, even if today's was already seen, and saves nothing", async () => {
    mount();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    press("Daily quest popup");
    const d = screen.getByRole("dialog", { name: "Daily quest" });
    expect(d).toHaveTextContent("Preview (development only)");
    expect(within(d).getAllByRole("listitem")).toHaveLength(makeQuests().length);
    fireEvent.click(within(d).getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(window.localStorage.getItem(DAILY_KEY)).toBe("2026-03-10");
  });
  it("shows the level-up screen for your current level, and Continue closes it without saving anything", async () => {
    const player = { ...createPlayer(), level: 4 };
    mount(player);
    press("Level-up");
    const d = screen.getByRole("dialog", { name: "Level Up" });
    expect(d).toHaveTextContent("Preview (development only)");
    await waitFor(() => expect(within(d).getByTestId("overlay-level")).toHaveTextContent("04"));
    expect(window.localStorage.getItem("level-baseline")).toBe(JSON.stringify({ level: 4, stats: player.stats }));
    fireEvent.click(await within(d).findByRole("button", { name: "Continue" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(window.localStorage.getItem("level-baseline")).toBe(JSON.stringify({ level: 4, stats: player.stats }));
  });
  it("shows the rank-up screen with the next rank's letter in its colour", async () => {
    mount();
    press("Rank-up");
    const d = screen.getByRole("dialog", { name: "Rank Up" });
    expect(within(d).getByTestId("overlay-rank-badge")).toHaveAttribute("data-rank", "D");
    expect(within(d).getByTestId("overlay-level")).toBeInTheDocument();
    fireEvent.click(await within(d).findByRole("button", { name: "Continue" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
  it("shows the penalty screen with the game's own numbers, and one tap closes it", async () => {
    mount();
    press("Penalty screen");
    const p = screen.getByTestId("penalty-screen");
    expect(p).toHaveTextContent("Preview (development only)");
    expect(within(p).getByTestId("penalty-xp")).toHaveTextContent(`-${PENALTY_XP_PER_MISSED_QUEST}`);
    expect(within(p).getByTestId("penalty-quest")).toHaveTextContent("Penalty: 25 minute focus session");
    fireEvent.click(p);
    await waitFor(() => expect(screen.queryByTestId("penalty-screen")).not.toBeInTheDocument());
  });
  it("changes no game data: storage is not written to by any preview", async () => {
    const s = new FakeStorage({ ...createPlayer(), level: 4, xp: 33, lastCheckedDay: "2026-03-09" });
    render(
      <PlayerProvider storage={s}>
        <PreviewButtons />
        <DailyQuestPopup />
        <LevelUpOverlay />
        <PenaltyScreen />
      </PlayerProvider>,
    );
    await waitFor(() => expect(s.quests.length).toBeGreaterThan(0));
    window.localStorage.setItem(DAILY_KEY, "2026-03-10");
    const snapshot = () => JSON.stringify({ player: s.player, events: s.events, completions: s.completions, quests: s.quests, penalties: s.penaltyCalls, dsa: s.dsaRows });
    const before = snapshot();
    for (const name of ["Daily quest popup", "Level-up", "Rank-up", "Penalty screen"]) {
      press(name);
      await new Promise((r) => setTimeout(r, 30));
      fireEvent.keyDown(window, { key: "Escape" });
      const p = document.querySelector("[data-testid=penalty-screen]");
      if (p) fireEvent.click(p);
    }
    expect(snapshot()).toBe(before);
  });
});
