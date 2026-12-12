import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPlayer } from "@/lib/engine";
import { FakeStorage } from "@/test/fake-storage";
import { PlayerProvider } from "./PlayerProvider";
import { SettingsView } from "./SettingsView";

let s: FakeStorage;
let order: string[];
beforeEach(() => {
  order = [];
  s = new FakeStorage({ ...createPlayer(), level: 7, xp: 120, streak: { current: 9, best: 12, lastCompleteDay: "2026-03-10", forgiveAvailable: true } });
  s.exportAll = vi.fn(async () => {
    order.push("backup");
    return { quests: [] } as never;
  });
  const fresh = s.startFresh.bind(s);
  s.startFresh = vi.fn(async () => {
    order.push("wipe");
    await fresh();
  });
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  Object.defineProperty(window, "location", { configurable: true, value: { ...window.location, origin: "http://localhost", replace: vi.fn() } });
});
afterEach(() => vi.restoreAllMocks());
const mount = () =>
  render(
    <PlayerProvider storage={s}>
      <SettingsView />
    </PlayerProvider>,
  );
const press = async () => {
  mount();
  const b = await screen.findByRole("button", { name: "Start fresh" });
  await waitFor(() => expect(b).toBeEnabled());
  fireEvent.click(b);
};

describe("Start fresh", () => {
  it("does nothing unless you type START", async () => {
    vi.spyOn(window, "prompt").mockReturnValue("yes");
    await press();
    expect(await screen.findByText(/Nothing was changed/)).toBeInTheDocument();
    expect(order).toEqual([]);
    expect(s.player.level).toBe(7);
  });
  it("does nothing when you cancel", async () => {
    vi.spyOn(window, "prompt").mockReturnValue(null);
    await press();
    expect(order).toEqual([]);
  });
  it("downloads a backup first, then resets to level 1 with no streak, and goes home", async () => {
    vi.spyOn(window, "prompt").mockReturnValue("start");
    await press();
    await waitFor(() => expect(order).toEqual(["backup", "wipe"]));
    expect(s.player).toMatchObject({ level: 1, xp: 0, lastCheckedDay: null, streak: { current: 0, best: 0 } });
    expect(s.quests).toEqual([]);
    expect(window.location.replace).toHaveBeenCalled();
  });
  it("deletes nothing if the backup fails", async () => {
    vi.spyOn(window, "prompt").mockReturnValue("START");
    s.exportAll = vi.fn(async () => {
      throw new Error("offline");
    });
    await press();
    expect(await screen.findByText("offline")).toBeInTheDocument();
    expect(s.startFresh).not.toHaveBeenCalled();
    expect(s.player.level).toBe(7);
  });
});
