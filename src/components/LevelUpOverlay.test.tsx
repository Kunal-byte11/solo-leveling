import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPlayer, xpToNext } from "@/lib/engine";
import { PlayerProvider } from "./PlayerProvider";
import { LevelUpOverlay } from "./LevelUpOverlay";
import { StatusView } from "./StatusView";

function setup(player = createPlayer()) {
  return render(
    <PlayerProvider initial={player}>
      <StatusView />
      <LevelUpOverlay />
    </PlayerProvider>,
  );
}
const overlay = () => screen.getByRole("dialog");
const gain = (label: string) => fireEvent.click(screen.getByRole("button", { name: label }));
const continueButton = () => screen.queryByRole("button", { name: "Continue" });
beforeEach(() => {
  window.localStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe("level-up screen", () => {
  it("does not appear for +25 XP", () => {
    setup();
    gain("+25 XP");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("opens on +400 XP with a dim, a flash and LEVEL UP", () => {
    setup();
    gain("+400 XP");
    expect(overlay()).toHaveAccessibleName("Level Up");
    expect(overlay().className).toMatch(/bg-background\/85/);
    expect(within(overlay()).getByTestId("overlay-flash").className).toMatch(/pointer-events-none/);
    expect(within(overlay()).queryByTestId("overlay-rank-badge")).not.toBeInTheDocument();
  });
  it("counts the new level up from the old one", async () => {
    setup();
    gain("+400 XP"); // level 1 to 3
    expect(within(overlay()).getByTestId("overlay-level")).toHaveTextContent("01");
    await waitFor(() => expect(within(overlay()).getByTestId("overlay-level")).toHaveTextContent("03"));
  });
  it("lists the stat that really went up since the last level, and only that", () => {
    setup();
    gain("+400 XP"); // +1 INT with the XP
    const items = within(screen.getByTestId("overlay-stats")).getAllByRole("listitem");
    expect(items.map((i) => i.textContent)).toEqual(["INT +1"]);
  });
  it("says there were none when nothing changed since the last level", () => {
    window.localStorage.setItem("level-baseline", JSON.stringify({ level: 1, stats: { int: 11, str: 10, end: 10, lng: 10, dis: 10 } }));
    setup();
    gain("+400 XP");
    expect(screen.getByTestId("overlay-stats")).toHaveTextContent("No stat changes since the last level.");
    expect(within(screen.getByTestId("overlay-stats")).queryAllByRole("listitem")).toHaveLength(0);
  });
  it("lists several stat changes with their real amounts", () => {
    window.localStorage.setItem("level-baseline", JSON.stringify({ level: 1, stats: { int: 8, str: 10, end: 7, lng: 10, dis: 10 } }));
    setup();
    gain("+400 XP");
    expect(within(screen.getByTestId("overlay-stats")).getAllByRole("listitem").map((i) => i.textContent)).toEqual(["INT +3", "END +3"]);
  });
  it("has no invented reward, multiplier or title", () => {
    setup();
    gain("+400 XP");
    expect(overlay().textContent).not.toMatch(/reward|bonus|multiplier|x\d|unlock|title|monarch|\+\d+ XP/i);
  });
  it("shows the rank letter in its colour on a plain level-up too", () => {
    setup();
    gain("+400 XP");
    expect(screen.getByTestId("overlay-rank")).toHaveAttribute("data-rank", "E");
  });
});

describe("the CONTINUE button", () => {
  it("is not there at first, and is there well within 3 seconds", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
    setup();
    gain("+400 XP");
    expect(continueButton()).not.toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(500));
    expect(continueButton()).not.toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(2500));
    expect(continueButton()).toBeInTheDocument();
  });
  it("stays until it is pressed: the screen does not close by itself", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
    setup();
    gain("+400 XP");
    act(() => void vi.advanceTimersByTime(30_000));
    expect(overlay()).toBeInTheDocument();
    expect(continueButton()).toBeInTheDocument();
  });
  it("closes the screen, and remembers the stats for next time", async () => {
    setup();
    gain("+400 XP");
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(), { timeout: 3000 });
    expect(JSON.parse(window.localStorage.getItem("level-baseline")!)).toMatchObject({ level: 3, stats: { int: 11 } });
  });
  it("only counts changes since the last level at the next one", async () => {
    setup();
    gain("+400 XP");
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(), { timeout: 3000 });
    for (let i = 0; i < 4 && !screen.queryByRole("dialog"); i++) gain("+400 XP"); // another level, +1 INT each time
    const rows = within(screen.getByTestId("overlay-stats")).getAllByRole("listitem").map((i) => i.textContent);
    expect(rows).toEqual([expect.stringMatching(/^INT \+[1-4]$/)]);
  });
});

describe("rank-up screen", () => {
  const nearRankUp = () => ({ ...createPlayer(), level: 9, xp: xpToNext(9) - 5 });
  it("shows RANK UP with the new rank letter in its rank colour", () => {
    setup(nearRankUp());
    gain("+25 XP");
    expect(overlay()).toHaveAccessibleName("Rank Up");
    const badge = within(overlay()).getByTestId("overlay-rank-badge");
    expect(badge).toHaveAttribute("data-rank", "D");
    expect(badge).toHaveTextContent("D");
    expect(within(overlay()).getByTestId("overlay-level")).toBeInTheDocument();
  });
});

describe("one glow, readable text", () => {
  it("level-up: the level number carries the only glow", () => {
    setup();
    gain("+400 XP");
    expect(overlay().querySelectorAll(".glow-text")).toHaveLength(1);
    expect(overlay().querySelectorAll("[data-rank-glow]")).toHaveLength(0);
    expect(overlay().querySelectorAll('[data-accent="true"]')).toHaveLength(0);
  });
  it("rank-up: the rank letter carries the only glow", () => {
    setup({ ...createPlayer(), level: 9, xp: xpToNext(9) - 5 });
    gain("+25 XP");
    expect(overlay().querySelectorAll("[data-rank-glow]")).toHaveLength(1);
    expect(overlay().querySelectorAll(".glow-text")).toHaveLength(0);
  });
  it("has no text under 13px", () => {
    setup();
    gain("+400 XP");
    const small = [...overlay().querySelectorAll("*")].filter((e) => /\btext-(xs|\[(\d|1[0-2])px\])/.test(e.getAttribute("class") ?? ""));
    expect(small.map((e) => e.outerHTML.slice(0, 80))).toEqual([]);
  });
});
