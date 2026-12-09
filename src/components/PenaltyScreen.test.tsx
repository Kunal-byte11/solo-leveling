import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPlayer } from "@/lib/engine";
import { resetOverlayState } from "@/lib/overlay-state";
import { FakeStorage } from "@/test/fake-storage";
import { DailyQuestPopup } from "./DailyQuestPopup";
import { PenaltyScreen } from "./PenaltyScreen";
import { PlayerProvider } from "./PlayerProvider";

const TODAY = "2026-03-10";
function missedDays(xp = 200) {
  const s = new FakeStorage({ ...createPlayer(), level: 3, xp, lastCheckedDay: "2026-03-06" });
  s.seedDay("2026-03-07", 5);
  s.seedDay("2026-03-08", 3);
  return s; // 03-08 costs 30, 03-09 (never opened) costs 45
}
const mount = (s: FakeStorage, extra: React.ReactNode = null) =>
  render(
    <PlayerProvider storage={s}>
      <PenaltyScreen />
      {extra}
    </PlayerProvider>,
  );
const screenEl = () => screen.findByTestId("penalty-screen");
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
  window.localStorage.clear();
  resetOverlayState();
});
afterEach(() => vi.useRealTimers());

describe("penalty screen", () => {
  it("does not appear when nothing was missed", async () => {
    mount(new FakeStorage());
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId("penalty-screen")).not.toBeInTheDocument();
  });
  it("says WARNING, and what really happened: the days, the XP taken, and the penalty quest", async () => {
    mount(missedDays());
    const p = await screenEl();
    expect(within(p).getByRole("heading")).toHaveTextContent("[ WARNING ] PENALTY QUEST ISSUED");
    expect(p).toHaveTextContent("You missed 2 days.");
    expect(within(p).getByTestId("penalty-xp")).toHaveTextContent("-75");
    expect(p).toHaveTextContent("XP lost");
    expect(within(p).getByTestId("penalty-quest")).toHaveTextContent("Penalty: 25 minute focus session on what you missed");
    expect(p).toHaveTextContent("Your level did not change.");
  });
  it("uses the real numbers: one missed day, and only the XP that was really taken", async () => {
    const s = new FakeStorage({ ...createPlayer(), xp: 200, lastCheckedDay: "2026-03-08" });
    s.seedDay("2026-03-09", 3);
    mount(s);
    const p = await screenEl();
    expect(p).toHaveTextContent("You missed 1 day.");
    expect(within(p).getByTestId("penalty-xp")).toHaveTextContent("-30");
  });
  it("says so plainly when there was no XP to take, with no big number", async () => {
    mount(missedDays(0));
    const p = await screenEl();
    expect(within(p).getByTestId("penalty-xp")).toHaveTextContent("You had no XP to lose.");
    expect(within(p).getByTestId("penalty-xp").className).not.toMatch(/text-\[(72|56|44|36|28)px\]/);
  });
  it("promises nothing the app cannot enforce", async () => {
    mount(missedDays());
    const p = await screenEl();
    expect(p.textContent).not.toMatch(/lock|block|restrict|ban|social|phone|screen time|grounded|forbid|disable|cannot use/i);
  });
  it("closes with one tap anywhere, and the penalty quest stays", async () => {
    const s = missedDays();
    mount(s);
    fireEvent.click(await screenEl());
    await waitFor(() => expect(screen.queryByTestId("penalty-screen")).not.toBeInTheDocument());
    expect(s.quests.some((q) => q.slug === "penalty" && q.day === TODAY)).toBe(true);
  });
  it("closes with the Dismiss button too", async () => {
    mount(missedDays());
    await screenEl();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(screen.queryByTestId("penalty-screen")).not.toBeInTheDocument());
  });
  it("does not block the app: it is not a modal, and nothing else is disabled behind it", async () => {
    mount(missedDays(), <button type="button">Something in the app</button>);
    const p = await screenEl();
    expect(p).not.toHaveAttribute("aria-modal");
    expect(p).toHaveAttribute("role", "alert");
    expect(screen.getByRole("button", { name: "Something in the app" })).toBeEnabled();
    expect(document.querySelector("[inert]")).toBeNull();
  });
  it("has one glow, the slow pulse, and no text under 13px", async () => {
    mount(missedDays());
    const p = await screenEl();
    expect(within(p).getAllByTestId("penalty-pulse")).toHaveLength(1);
    expect([...p.querySelectorAll("*")].filter((e) => /\bshadow-/.test(e.getAttribute("class") ?? ""))).toHaveLength(1);
    expect(p.querySelectorAll(".glow-text, [data-rank-glow], [data-accent='true']")).toHaveLength(0);
    const small = [...p.querySelectorAll("*")].filter((e) => /\btext-(xs|\[(\d|1[0-2])px\])/.test(e.getAttribute("class") ?? ""));
    expect(small.map((e) => e.outerHTML.slice(0, 80))).toEqual([]);
  });
  it("keeps the XP number on one line", async () => {
    mount(missedDays());
    const p = await screenEl();
    expect(within(p).getByTestId("penalty-xp").className).toMatch(/whitespace-nowrap/);
  });
});

describe("with the daily quest popup", () => {
  it("shows the penalty first, then the daily quests once it is dismissed", async () => {
    mount(missedDays(), <DailyQuestPopup />);
    await screenEl();
    expect(screen.queryByRole("dialog", { name: "Daily quest" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(await screen.findByRole("dialog", { name: "Daily quest" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Today's quests" })).toHaveTextContent("Penalty: 25 minute focus session");
  });
});
