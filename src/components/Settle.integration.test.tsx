import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { PlayerProvider } from "./PlayerProvider";
import { QuestsView } from "./QuestsView";
import { TrackerView } from "./TrackerView";
import { FakeStorage } from "@/test/fake-storage";
import { createPlayer, addDays } from "@/lib/engine";

const TODAY = "2026-03-10";
const wrap = (storage: FakeStorage, ui: ReactNode) => render(<PlayerProvider storage={storage}>{ui}</PlayerProvider>);
const cards = () => screen.getAllByRole("button").filter((b) => b.hasAttribute("data-state"));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
  window.localStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe("opening the app", () => {
  it("on the very first open charges nothing, and sets the marker to yesterday", async () => {
    const s = new FakeStorage();
    wrap(s, <QuestsView />);
    await waitFor(() => expect(cards()).toHaveLength(6));
    expect(s.player.lastCheckedDay).toBe(addDays(TODAY, -1));
    expect(s.penaltyCalls).toEqual([]);
    expect(screen.queryByText("[ Penalty ]")).not.toBeInTheDocument();
    expect(cards()[0]).toHaveTextContent("DSA");
  });

  it("charges missed days, adds a penalty quest at the top, and shows a notice", async () => {
    const s = new FakeStorage({ ...createPlayer(), level: 3, xp: 200, lastCheckedDay: "2026-03-06" });
    s.seedDay("2026-03-07", 5);
    s.seedDay("2026-03-08", 3);
    // 2026-03-09 has no quests at all: the app was never opened.
    wrap(s, <QuestsView />);
    await waitFor(() => expect(screen.getByText("[ Penalty ]")).toBeInTheDocument());

    // 03-07 done fully: free. 03-08: 2 missed = 30. 03-09: nothing opened = 5 missed = capped 45.
    expect(s.penaltyCalls.map((c) => [c.day, c.xpLost])).toEqual([["2026-03-08", 30], ["2026-03-09", 45]]);
    expect(s.player.xp).toBe(200 - 75);
    expect(s.player.level).toBe(3);
    expect(screen.getByRole("alert")).toHaveTextContent(/missed 2 days\. 75 XP was taken/);

    const list = cards();
    expect(list).toHaveLength(7);
    expect(list[0]).toHaveTextContent("Penalty: 25 minute focus session");
    expect(list[0]).toHaveAttribute("data-state", "next");
    expect(list[0]).toHaveTextContent("+0 XP");
  });

  it("does not charge the same days again on the next open, or on a second device", async () => {
    const s = new FakeStorage({ ...createPlayer(), xp: 200, lastCheckedDay: "2026-03-07" });
    const first = wrap(s, <QuestsView />);
    await waitFor(() => expect(screen.getByText("[ Penalty ]")).toBeInTheDocument());
    const xpAfter = s.player.xp;
    expect(s.penaltyCalls).toHaveLength(2);
    first.unmount();

    wrap(s, <QuestsView />);
    await waitFor(() => expect(cards()).toHaveLength(7));
    expect(s.penaltyCalls).toHaveLength(2);
    expect(s.player.xp).toBe(xpAfter);
    expect(screen.queryByText("[ Penalty ]")).not.toBeInTheDocument();
    expect(cards()[0]).toHaveTextContent("Penalty:"); // the quest stays until it is done
  });

  it("treats a day another device already charged as settled", async () => {
    const s = new FakeStorage({ ...createPlayer(), xp: 100, lastCheckedDay: "2026-03-07" });
    s.events.push({ day: "2026-03-08", amount: -45, reason: "penalty" });
    wrap(s, <QuestsView />);
    await waitFor(() => expect(screen.getByText("[ Penalty ]")).toBeInTheDocument());
    expect(s.penaltyCalls.map((c) => c.day)).toEqual(["2026-03-09"]);
    expect(s.player.xp).toBe(55);
  });

  it("can be dismissed, and a completed day leaves no penalty quest", async () => {
    const s = new FakeStorage({ ...createPlayer(), xp: 100, lastCheckedDay: "2026-03-08" });
    s.seedDay("2026-03-09", 5);
    wrap(s, <QuestsView />);
    await waitFor(() => expect(cards()).toHaveLength(6));
    expect(screen.queryByText("[ Penalty ]")).not.toBeInTheDocument();
    expect(cards().some((c) => /Penalty:/.test(c.textContent ?? ""))).toBe(false);
  });

  it("dismisses the penalty notice", async () => {
    const s = new FakeStorage({ ...createPlayer(), xp: 100, lastCheckedDay: "2026-03-08" });
    wrap(s, <QuestsView />);
    const notice = await screen.findByText("[ Penalty ]");
    fireEvent.click(within(notice.closest("[role=alert]") as HTMLElement).getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText("[ Penalty ]")).not.toBeInTheDocument();
  });
});

describe("rest tokens", () => {
  it("spends a token, shows a rest-day banner, and the day is not charged later", async () => {
    const s = new FakeStorage({ ...createPlayer(), xp: 100, lastCheckedDay: "2026-03-09" });
    wrap(s, <QuestsView />);
    await waitFor(() => expect(cards()).toHaveLength(6));
    expect(screen.getByText(/2 left this month/)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveAttribute("data-open", "false");

    fireEvent.click(screen.getByRole("button", { name: "Use a rest token" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/Rest day\. No penalty today/));
    expect(s.player.rest.tokensLeft).toBe(1);
    expect(s.player.rest.days).toContain(TODAY);
    expect(screen.queryByRole("button", { name: "Use a rest token" })).not.toBeInTheDocument();

    // Tomorrow, with today's quests untouched, nothing is charged.
    vi.setSystemTime(new Date("2026-03-11T12:00:00"));
    const again = wrap(s, <QuestsView />);
    await waitFor(() => expect(again.container.querySelectorAll("[data-state]").length).toBeGreaterThan(0));
    expect(s.penaltyCalls).toEqual([]);
  });

  it("refuses when no tokens are left", async () => {
    const s = new FakeStorage({ ...createPlayer(), lastCheckedDay: "2026-03-09" });
    s.player.rest = { tokensLeft: 0, monthKey: "2026-03", days: [] };
    wrap(s, <QuestsView />);
    await waitFor(() => expect(cards()).toHaveLength(6));
    expect(screen.getByRole("button", { name: "Use a rest token" })).toBeDisabled();
  });
});

describe("before migration 0005", () => {
  it("skips penalties, shows a notice and does not break the app", async () => {
    const s = new FakeStorage({ ...createPlayer(), xp: 100, lastCheckedDay: "2026-03-01" });
    s.v5 = false;
    wrap(s, <QuestsView />);
    await waitFor(() => expect(cards()).toHaveLength(6));
    expect(s.penaltyCalls).toEqual([]);
    expect(s.player.xp).toBe(100);
    expect(screen.getByText(/Migration 0005 has not been run/)).toBeInTheDocument();
  });

  it("tells you in the Tracker, and refuses to mark a video instead of pretending to save", async () => {
    const s = new FakeStorage();
    s.v5 = false;
    wrap(s, <TrackerView />);
    await screen.findByText(/Migration 0005 has not been run, so marks cannot be saved/);
    await act(async () => {
      fireEvent.click(screen.getByRole("checkbox", { name: 'Mark "Python full course" as watched' }));
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(/Run migration 0005/);
    expect(screen.getByRole("checkbox", { name: 'Mark "Python full course" as watched' })).not.toBeChecked();
  });
});

describe("watched marks with storage", () => {
  it("saves a mark, and reloads it on the next open", async () => {
    const s = new FakeStorage();
    const first = wrap(s, <TrackerView />);
    const box = await screen.findByRole("checkbox", { name: 'Mark "Python full course" as watched' });
    fireEvent.click(box);
    await waitFor(() => expect(s.watched.size).toBe(1));
    first.unmount();
    wrap(s, <TrackerView />);
    await waitFor(() => expect(screen.getByRole("checkbox", { name: 'Mark "Python full course" as watched' })).toBeChecked());
  });
});
