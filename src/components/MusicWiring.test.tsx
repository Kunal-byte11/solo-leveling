import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Track } from "@/lib/music/library";
import { createPlayer } from "@/lib/engine";
import { starterRoutine } from "@/lib/gym/starters";
import { isDucked, resetDuckForTests } from "@/lib/music/duck";
import { loadMusic, resetMusicForTests } from "@/lib/music/player";
import { playVoice, resetVoiceForTests, setVoiceEnabled } from "@/lib/voice/play";
import { GymQuestForm } from "./proof/GymQuestForm";
import { WaitItOut } from "./journal/WaitItOut";
import { PlayerProvider } from "./PlayerProvider";
import { SettingsView } from "./SettingsView";

let tracks: Track[] = [];
vi.mock("@/lib/music/library", () => ({
  listTracks: vi.fn(async () => [...tracks]),
  getBlob: vi.fn(async () => null),
  removeTrack: vi.fn(),
  addTracks: vi.fn(),
}));

const track: Track = { id: "a", name: "Song a", type: "audio/mpeg", size: 1, addedAt: 1 };
beforeEach(() => {
  window.localStorage.clear();
  tracks = [];
  resetMusicForTests();
  resetDuckForTests();
});

describe("Music is wired into the app", () => {
  it("Settings links to the Music page", () => {
    render(
      <PlayerProvider initial={createPlayer()}>
        <SettingsView />
      </PlayerProvider>,
    );
    expect(document.querySelector('a[href="/settings/music"]')).not.toBeNull();
  });
  it("the gym workout has the inline player when you have music", async () => {
    tracks = [track];
    await loadMusic();
    render(<GymQuestForm draftKey="gym-draft:m" minSets={8} routine={starterRoutine("ppl", "r")} day="2026-03-09" history={[]} onSubmit={async () => null} />);
    expect(screen.getByTestId("music-bar-inline")).toBeInTheDocument();
  });
  it("wait-it-out has the inline player when you have music", async () => {
    tracks = [track];
    await loadMusic();
    render(<WaitItOut why="x" onClose={() => {}} />);
    expect(await screen.findByTestId("music-bar-inline")).toBeInTheDocument();
  });
  it("neither shows a player when you have no music", async () => {
    await loadMusic();
    render(<WaitItOut why="x" onClose={() => {}} />);
    await screen.findAllByRole("dialog");
    expect(screen.queryByTestId("music-bar-inline")).toBeNull();
  });
});

describe("the voice turns the music down", () => {
  it("ducks while a line plays and lets go when it ends", async () => {
    resetVoiceForTests();
    const h: Record<string, (() => void)[]> = {};
    vi.stubGlobal(
      "Audio",
      class {
        addEventListener(n: string, f: () => void) {
          (h[n] ??= []).push(f);
        }
        play() {
          return Promise.resolve();
        }
        pause() {}
      },
    );
    setVoiceEnabled(true);
    await playVoice("daily", { force: true });
    expect(isDucked()).toBe(true);
    h.ended.forEach((f) => f());
    await waitFor(() => expect(isDucked()).toBe(false));
    vi.unstubAllGlobals();
  });
});
