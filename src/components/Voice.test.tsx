import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPlayer, xpToNext } from "@/lib/engine";
import { DAILY_KEY, resetOverlayState } from "@/lib/overlay-state";
import { VOICE_KEY, linesFor, lineUrl, resetVoiceForTests, setVoiceEnabled } from "@/lib/voice/play";
import { FakeStorage } from "@/test/fake-storage";
import { makeQuests } from "@/test/render";
import { DailyQuestPopup } from "./DailyQuestPopup";
import { WAIT_KEY, WaitItOut } from "./journal/WaitItOut";
import { LevelUpOverlay } from "./LevelUpOverlay";
import { PenaltyScreen } from "./PenaltyScreen";
import { PlayerProvider } from "./PlayerProvider";
import { SettingsView } from "./SettingsView";
import { StatusView } from "./StatusView";

let played: string[];
beforeEach(() => {
  played = [];
  window.localStorage.clear();
  resetOverlayState();
  resetVoiceForTests();
  vi.stubGlobal(
    "Audio",
    class {
      src: string;
      constructor(src: string) {
        this.src = src;
      }
      play() {
        played.push(this.src);
        return Promise.resolve();
      }
      pause() {}
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const on = () => setVoiceEnabled(true);
/** The files one moment may say. */
const urlsFor = (moment: "daily" | "levelup" | "rankup" | "penalty" | "timesup") => linesFor(moment).map(lineUrl);
const sayOne = (moment: "daily" | "levelup" | "rankup" | "penalty" | "timesup") => {
  expect(played).toHaveLength(1);
  expect(urlsFor(moment)).toContain(played[0]);
};

describe("the voice says its line at each moment, when it is on", () => {
  it("daily quest popup: 'Daily quest has arrived'", () => {
    on();
    render(
      <PlayerProvider initialQuests={makeQuests()} initialDay="2026-03-10">
        <DailyQuestPopup />
      </PlayerProvider>,
    );
    sayOne("daily");
  });
  it("level-up", () => {
    on();
    render(
      <PlayerProvider initial={createPlayer()}>
        <StatusView />
        <LevelUpOverlay />
      </PlayerProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "+400 XP" }));
    sayOne("levelup");
  });
  it("rank-up says 'Rank up', not 'Level up'", () => {
    on();
    render(
      <PlayerProvider initial={{ ...createPlayer(), level: 9, xp: xpToNext(9) - 5 }}>
        <StatusView />
        <LevelUpOverlay />
      </PlayerProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "+25 XP" }));
    sayOne("rankup");
  });
  it("penalty screen: once, when it opens", async () => {
    on();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-10T12:00:00"));
    const s = new FakeStorage({ ...createPlayer(), xp: 200, lastCheckedDay: "2026-03-08" });
    s.seedDay("2026-03-09", 3);
    render(
      <PlayerProvider storage={s}>
        <PenaltyScreen />
      </PlayerProvider>,
    );
    await screen.findByTestId("penalty-screen");
    await waitFor(() => expect(played).toHaveLength(1));
    sayOne("penalty");
  });
  it("wait-it-out: 'Time's up' when the timer ends, and not before", async () => {
    on();
    window.localStorage.setItem(WAIT_KEY, String(Date.now() + 700));
    render(<WaitItOut why="my reason" onClose={() => {}} />);
    expect(played).toEqual([]);
    await waitFor(() => expect(played).toHaveLength(1), { timeout: 3000 });
    sayOne("timesup");
  });
});

describe("the voice is silent when it is off, which is how it starts", () => {
  it("none of the five moments makes a sound", async () => {
    expect(window.localStorage.getItem(VOICE_KEY)).toBeNull();
    render(
      <PlayerProvider initial={createPlayer()} initialQuests={makeQuests()} initialDay="2026-03-10">
        <StatusView />
        <LevelUpOverlay />
        <DailyQuestPopup />
      </PlayerProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "+400 XP" }));
    window.localStorage.setItem(WAIT_KEY, String(Date.now() - 1000));
    render(<WaitItOut why="x" onClose={() => {}} />);
    await screen.findAllByRole("dialog");
    expect(played).toEqual([]);
  });
});

describe("the Voice switch in Settings", () => {
  const mount = () =>
    render(
      <PlayerProvider initial={createPlayer()}>
        <SettingsView />
      </PlayerProvider>,
    );
  it("is off at first, and has a 28px checkbox", () => {
    mount();
    const box = screen.getByLabelText("Voice announcements") as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(box.className).toMatch(/\bh-7\b/);
    expect(box.className).toMatch(/\bw-7\b/);
  });
  it("turns on and off, and remembers", () => {
    mount();
    fireEvent.click(screen.getByLabelText("Voice announcements"));
    expect((screen.getByLabelText("Voice announcements") as HTMLInputElement).checked).toBe(true);
    expect(window.localStorage.getItem(VOICE_KEY)).toBe("1");
    fireEvent.click(screen.getByLabelText("Voice announcements"));
    expect(window.localStorage.getItem(VOICE_KEY)).toBe("0");
  });
  it("plays a sample even while it is off, so you can hear it before turning it on", () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Play a sample" }));
    sayOne("daily");
  });
  it("says what it does, and that phones may stay silent until a tap", () => {
    mount();
    const panel = screen.getByRole("heading", { name: "Voice" }).closest("section")!;
    expect(panel).toHaveTextContent("daily quests arrive");
    expect(panel).toHaveTextContent("tapped the page");
  });
});

describe("the daily popup remembers the day even though sound was off", () => {
  it("does not say the line again on a reload the same day", () => {
    on();
    window.localStorage.setItem(DAILY_KEY, "2026-03-10");
    render(
      <PlayerProvider initialQuests={makeQuests()} initialDay="2026-03-10">
        <DailyQuestPopup />
      </PlayerProvider>,
    );
    expect(played).toEqual([]);
  });
});
