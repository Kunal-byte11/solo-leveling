import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { QuestsView } from "./QuestsView";
import { TrackerView } from "./TrackerView";
import { renderWithPlayer as render } from "@/test/render";
import { AI_ROADMAP, allVideos, chapterMark, videoMark } from "@/lib/roadmap";

const py = allVideos(AI_ROADMAP).find((v) => v.label === "Python full course")!;
const card = (slug: string) => screen.getAllByRole("button").filter((b) => b.hasAttribute("data-state"))[["dsa", "ai"].indexOf(slug)];
const watchLink = () => screen.getByRole("link", { name: /Watch next/ });

const loops = py.chapters.find((c) => c.title.startsWith("Loops concept"))!;
const forLoop = py.chapters.find((c) => c.title.startsWith("For loop"))!;

describe("AI quest card", () => {
  it("shows the topic, and the chapter for THAT topic with its length and a timestamp link", () => {
    render(<QuestsView />);
    expect(screen.getByText(/Topic: Loops, functions, lists & dicts/)).toBeInTheDocument();
    const a = watchLink();
    expect(a).toHaveTextContent("Watch next: Python full course · Loops concept in Python · 34 min (from 2:16:14)");
    expect(a).not.toHaveTextContent("Introduction");
    expect(a).toHaveAttribute("href", `https://www.youtube.com/watch?v=${py.youtubeId}&t=${loops.t}s`);
  });

  it("opens in a new tab without leaking the opener", () => {
    render(<QuestsView />);
    expect(watchLink()).toHaveAttribute("target", "_blank");
    expect(watchLink()).toHaveAttribute("rel", expect.stringMatching(/noopener/));
    expect(watchLink()).toHaveAttribute("rel", expect.stringMatching(/noreferrer/));
  });

  it("is 13px and uses the bright text colour, not the muted one", () => {
    render(<QuestsView />);
    expect(watchLink().className).toContain("text-[13px]");
    expect(watchLink().className).toContain("text-foreground");
    expect(watchLink().className).not.toContain("text-muted");
  });

  it("moves to the next matching chapter after one is marked", () => {
    render(<QuestsView />, { watched: [chapterMark(py, loops)] });
    expect(watchLink()).toHaveTextContent("For loop questions & practice · 50 min (from 2:50:19)");
    expect(watchLink()).toHaveAttribute("href", expect.stringContaining(`&t=${forLoop.t}s`));
  });

  it("skips chapters that do not belong to the topic, even when they come earlier in the video", () => {
    render(<QuestsView />, { watched: [chapterMark(py, loops)] });
    // The video's first chapters (Introduction, Python history ...) are not about loops, functions, lists or dicts.
    expect(watchLink()).not.toHaveTextContent(/Introduction|history|Installation/);
  });

  it("says so, with no link, once every chapter for the topic is marked", () => {
    const all = py.chapters.filter((c) => c.topics.includes("1-python-basics")).map((c) => chapterMark(py, c));
    render(<QuestsView />, { watched: all });
    expect(screen.queryByRole("link", { name: /Watch next/ })).not.toBeInTheDocument();
    expect(screen.getByText(/marked every video chapter for this topic/)).toBeInTheDocument();
  });

  it("appears on the AI card only, and the same link sits inside the AI proof dialog", () => {
    render(<QuestsView />);
    expect(screen.getAllByRole("link", { name: /Watch next/ })).toHaveLength(1);
    fireEvent.click(card("ai"));
    const inDialog = within(screen.getByRole("dialog")).getByRole("link", { name: /Watch next/ });
    expect(inDialog).toHaveAttribute("target", "_blank");
    expect(inDialog.className).toContain("text-[13px]");
  });

  it("keeps timer plus summary as the proof", () => {
    render(<QuestsView />);
    fireEvent.click(card("ai"));
    const d = within(screen.getByRole("dialog"));
    expect(d.getByLabelText("Elapsed time")).toBeInTheDocument();
    expect(d.getByLabelText(/what did you learn/i)).toBeInTheDocument();
    expect(d.getByRole("button", { name: "Submit proof" })).toBeDisabled();
  });
});

describe("Tracker playlist", () => {
  it("lists every phase with its videos, roles, 'no video yet' entries and a checkpoint each", () => {
    const { container } = render(<TrackerView />);
    expect(container.querySelectorAll('[data-kind="video"]')).toHaveLength(22);
    expect(container.querySelectorAll('[data-kind="checkpoint"]')).toHaveLength(9);
    expect(screen.getAllByText("No video yet").length).toBeGreaterThanOrEqual(6);
    expect(screen.getByText(/Document parsing and chunking/)).toBeInTheDocument();
    expect(screen.getByText(/Hybrid search/)).toBeInTheDocument();
    expect(screen.getByText(/^Reranking$/)).toBeInTheDocument();
    expect(screen.getByText(/RAG evals, golden dataset/)).toBeInTheDocument();
    expect(screen.getByText(/Fine-tuning: LoRA/)).toBeInTheDocument();
    expect(screen.getByText(/Testing, logging, retries/)).toBeInTheDocument();
    const roles = [...container.querySelectorAll('[data-kind="video"]')].map((e) => e.getAttribute("data-role"));
    expect(roles.filter((r) => r === "optional")).toHaveLength(5);
    expect(roles.filter((r) => r === "skim")).toHaveLength(2);
  });

  it("builds video links from ids", () => {
    render(<TrackerView />);
    const link = screen.getByRole("link", { name: "Python full course" });
    expect(link).toHaveAttribute("href", `https://www.youtube.com/watch?v=${py.youtubeId}`);
    const chapters = screen.getAllByRole("link", { name: "0:00" });
    expect(chapters.length).toBeGreaterThan(5);
  });

  it("marks a video watched by hand and updates the progress", async () => {
    render(<TrackerView />);
    expect(screen.getByTestId("playlist-count")).toHaveTextContent("0 / 17 videos");
    fireEvent.click(screen.getByRole("checkbox", { name: 'Mark "Python full course" as watched' }));
    await waitFor(() => expect(screen.getByTestId("playlist-count")).toHaveTextContent("1 / 17 videos"));
    expect(screen.getByRole("checkbox", { name: 'Mark "Python full course" as watched' })).toBeChecked();
  });

  it("does not count a marked optional video", async () => {
    render(<TrackerView />);
    fireEvent.click(screen.getByRole("checkbox", { name: 'Mark "Kafka crash course (Node)" as watched' }));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: 'Mark "Kafka crash course (Node)" as watched' })).toBeChecked());
    expect(screen.getByTestId("playlist-count")).toHaveTextContent("0 / 17 videos");
  });

  it("marks single chapters, and a video with every chapter marked counts as watched", async () => {
    const short = allVideos(AI_ROADMAP).find((v) => v.label === "WebSockets vs polling vs SSE")!;
    render(<TrackerView />, { watched: short.chapters.slice(0, -1).map((c) => chapterMark(short, c)) });
    const box = screen.getByRole("checkbox", { name: `Mark "${short.label}" as watched` });
    expect(box).not.toBeChecked();
    const last = short.chapters.at(-1)!;
    // Chapter names like "Outro" repeat across videos, so look inside this video's row.
    const row = box.closest("li") as HTMLElement;
    fireEvent.click(within(row).getByRole("checkbox", { name: `Mark chapter "${last.title}" as watched` }));
    await waitFor(() => expect(box).toBeChecked());
  });

  it("unchecking a watched video clears it", async () => {
    render(<TrackerView />, { watched: [videoMark(py)] });
    const box = screen.getByRole("checkbox", { name: 'Mark "Python full course" as watched' });
    expect(box).toBeChecked();
    fireEvent.click(box);
    await waitFor(() => expect(box).not.toBeChecked());
  });

  it("has no embedded player and no watch-time tracking", () => {
    const { container } = render(<TrackerView />);
    expect(container.querySelector("iframe, video, embed")).toBeNull();
  });
});
