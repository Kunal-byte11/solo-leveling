import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Track } from "@/lib/music/library";

const T = (id: string, size = 3_000_000): Track => ({ id, name: `Song ${id}`, type: "audio/mpeg", size, addedAt: id.charCodeAt(0) });
let tracks: Track[];
let skipped: { name: string; why: string }[];
vi.mock("@/lib/music/library", () => ({
  listTracks: vi.fn(async () => [...tracks]),
  getBlob: vi.fn(async () => new Blob(["x"])),
  removeTrack: vi.fn(async (id: string) => {
    tracks = tracks.filter((t) => t.id !== id);
  }),
  addTracks: vi.fn(async (files: File[]) => {
    const added = files.filter((f) => f.name.endsWith(".mp3")).map((f) => T(f.name[0]));
    tracks = [...tracks, ...added];
    return { added, skipped };
  }),
}));

import { resetMusicForTests, getMusicState, loadMusic, playTrack } from "@/lib/music/player";
import { MusicBar } from "./MusicBar";
import { MusicView } from "./MusicView";

beforeEach(() => {
  window.localStorage.clear();
  tracks = [T("a"), T("b")];
  skipped = [];
  resetMusicForTests();
  document.documentElement.removeAttribute("data-mini-player");
  vi.stubGlobal(
    "Audio",
    class {
      paused = true;
      volume = 1;
      currentTime = 0;
      duration = 100;
      src = "";
      h: Record<string, (() => void)[]> = {};
      addEventListener(n: string, f: () => void) {
        (this.h[n] ??= []).push(f);
      }
      removeAttribute() {}
      async play() {
        this.paused = false;
        this.h.play?.forEach((f) => f());
      }
      pause() {
        this.paused = true;
        this.h.pause?.forEach((f) => f());
      }
    },
  );
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

describe("MusicBar", () => {
  it("floating bar is hidden until a track is loaded, then shows and sets data-mini-player", async () => {
    render(<MusicBar variant="floating" />);
    await waitFor(() => expect(getMusicState().ready).toBe(true));
    expect(screen.queryByTestId("music-bar-floating")).toBeNull();
    expect(document.documentElement.hasAttribute("data-mini-player")).toBe(false);
    await playTrack("a");
    expect(await screen.findByTestId("music-bar-floating")).toBeInTheDocument();
    expect(screen.getByTestId("music-title")).toHaveTextContent("Song a");
    expect(document.documentElement.hasAttribute("data-mini-player")).toBe(true);
  });
  it("removes data-mini-player when it unmounts", async () => {
    const { unmount } = render(<MusicBar variant="floating" />);
    await playTrack("a");
    await screen.findByTestId("music-bar-floating");
    unmount();
    expect(document.documentElement.hasAttribute("data-mini-player")).toBe(false);
  });
  it("every button is 44px and labelled", async () => {
    render(<MusicBar variant="floating" />);
    await playTrack("a");
    for (const n of ["Previous track", "Pause", "Next track"]) expect(await screen.findByRole("button", { name: n })).toHaveClass("h-11", "w-11");
  });
  it("inline bar shows when there are tracks, even before anything plays", async () => {
    await loadMusic();
    render(<MusicBar variant="inline" />);
    expect(screen.getByTestId("music-bar-inline")).toHaveTextContent("2 tracks");
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    await waitFor(() => expect(screen.getByTestId("music-title")).toHaveTextContent("Song a"));
  });
  it("inline bar is hidden with no music", async () => {
    tracks = [];
    await loadMusic();
    render(<MusicBar variant="inline" />);
    expect(screen.queryByTestId("music-bar-inline")).toBeNull();
  });
});

describe("MusicView", () => {
  it("shows the empty state", async () => {
    tracks = [];
    render(<MusicView />);
    expect(await screen.findByText(/No music yet/)).toBeInTheDocument();
  });
  it("lists the tracks and plays one", async () => {
    render(<MusicView />);
    fireEvent.click(await screen.findByRole("button", { name: "Play Song b" }));
    await waitFor(() => expect(getMusicState().currentId).toBe("b"));
    expect(await screen.findByRole("button", { name: "Pause Song b" })).toBeInTheDocument();
  });
  it("adds files and reports why others were skipped", async () => {
    skipped = [{ name: "notes.txt", why: "not an audio file" }];
    const { container } = render(<MusicView />);
    await screen.findByText("Song a");
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "c.mp3"), new File(["x"], "notes.txt")] } });
    expect(await screen.findByText("Added 1 track.")).toBeInTheDocument();
    expect(screen.getByText("notes.txt: not an audio file")).toBeInTheDocument();
    expect(await screen.findByText("Song c")).toBeInTheDocument();
  });
  it("removes a track only after confirming", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<MusicView />);
    const remove = await screen.findByRole("button", { name: "Remove Song a" });
    fireEvent.click(remove);
    expect(screen.getByText("Song a")).toBeInTheDocument();
    fireEvent.click(remove);
    await waitFor(() => expect(screen.queryByText("Song a")).toBeNull());
    expect(confirm).toHaveBeenCalledTimes(2);
  });
  it("changes volume, shuffle and repeat, and remembers them", async () => {
    render(<MusicView />);
    const volume = (await screen.findByText(/Volume 50%/)).closest("label")!.querySelector("input")!;
    fireEvent.change(volume, { target: { value: "30" } });
    expect(await screen.findByText("Volume 30%")).toBeInTheDocument();
    expect(window.localStorage.getItem("music-volume")).toBe("0.3");
    fireEvent.click(screen.getByLabelText("Shuffle"));
    expect(window.localStorage.getItem("music-shuffle")).toBe("1");
    const repeat = screen.getByRole("button", { name: /Repeat/ });
    expect(repeat).toHaveTextContent("Repeat: off");
    fireEvent.click(repeat);
    expect(repeat).toHaveTextContent("Repeat: all");
    fireEvent.click(repeat);
    expect(repeat).toHaveTextContent("Repeat: one");
  });
  it("every button is at least 44px tall", async () => {
    render(<MusicView />);
    for (const b of await screen.findAllByRole("button", { name: /^(Play|Remove) Song/ })) expect(b).toHaveClass("h-11");
  });
});
