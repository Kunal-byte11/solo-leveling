import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { QuestsView } from "./QuestsView";
import { makeQuests, renderWithPlayer as render } from "@/test/render";
import { starterRoutine } from "@/lib/gym/starters";

const cards = () => screen.getAllByRole("button").filter((b) => b.hasAttribute("data-state"));
const states = () => cards().map((b) => b.getAttribute("data-state"));
const CORE = ["dsa", "ai", "english", "run", "gym"];
const card = (slug: string) => cards()[["dsa", "ai", "english", "run", "gym", "redo"].indexOf(slug)];
const change = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const dialog = () => screen.getByRole("dialog");
beforeEach(() => window.localStorage.clear());

describe("quest list", () => {
  it("accents only the first undone core quest and shows 6 quests", () => {
    render(<QuestsView />);
    expect(states()).toEqual(["next", "todo", "todo", "todo", "todo", "todo"]);
  });

  it("keeps the gate closed until every core quest is done, ignoring the bonus quest", () => {
    render(<QuestsView />, { quests: makeQuests(CORE.slice(1)) });
    expect(screen.getByRole("status")).toHaveAttribute("data-open", "false");
  });

  it("does not let a finished quest be opened again", () => {
    render(<QuestsView />, { quests: makeQuests(["dsa"]) });
    expect(card("dsa")).toBeDisabled();
  });

  it("points the DSA and AI quests at the first roadmap items", () => {
    render(<QuestsView />);
    expect(within(card("dsa").closest("li")!).getByRole("link", { name: /Open problem/ })).toBeInTheDocument();
    expect(within(card("ai")).getByText(/^Topic: /)).toBeInTheDocument();
  });
});

describe("proof dialog", () => {
  it("opens with the quest's form and closes on Escape", () => {
    render(<QuestsView />);
    fireEvent.click(card("dsa"));
    expect(within(dialog()).getByRole("heading", { name: /DSA: solve and log 5 problems/ })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("requires the Duolingo box and the words for the English quest", async () => {
    render(<QuestsView />);
    fireEvent.click(card("english"));
    const d = within(dialog());
    d.getAllByLabelText("New word or phrase").forEach((el, i) => change(el, `resilient${i}`));
    d.getAllByLabelText(/your own sentence/i).forEach((el) => change(el, "She stayed resilient after the setback."));
    fireEvent.click(d.getByRole("button", { name: "Submit proof" }));
    expect(await d.findByRole("alert")).toHaveTextContent("Finish your Duolingo lesson first");

    fireEvent.click(d.getByLabelText(/finished my Duolingo lesson/i));
    fireEvent.click(d.getByRole("button", { name: "Submit proof" }));
    await waitFor(() => expect(states()[2]).toBe("done"));
  });

  it("rejects a run below the target distance, then accepts one at it", async () => {
    render(<QuestsView />);
    fireEvent.click(card("run"));
    const d = within(dialog());
    change(d.getByLabelText("Distance (km)"), "1.2");
    change(d.getByLabelText("Time (minutes)"), "9");
    fireEvent.click(d.getByRole("button", { name: "Submit proof" }));
    expect(await d.findByRole("alert")).toHaveTextContent("Run at least 2 km");
    change(d.getByLabelText("Distance (km)"), "2.1");
    fireEvent.click(d.getByRole("button", { name: "Submit proof" }));
    await waitFor(() => expect(states()[3]).toBe("done"));
  });

  it("completes the gym quest from a guided workout, with volume XP for the extra sets", async () => {
    // Tuesday is the Pull session in the starter plan: 6 exercises, 17 sets in total.
    render(<QuestsView />, { routine: starterRoutine("ppl", "r") });
    fireEvent.click(card("gym"));
    const d = within(dialog());
    expect(d.getByRole("combobox", { name: "Session" })).toHaveValue("pull");
    // Every first-time lift already has a starting weight, so just work through it one exercise at a time.
    for (let i = 0; i < 6; i++) {
      for (const b of d.getAllByRole("button", { name: /set \d+ done$/ })) fireEvent.click(b);
      if (i < 5) fireEvent.click(d.getByRole("button", { name: /Next/ }));
    }
    expect(d.getByTestId("set-count")).toHaveTextContent(/exercise 6\/6 · 17\/17 sets/i);
    fireEvent.click(d.getByRole("button", { name: "Finish workout" }));
    await waitFor(() => expect(states()[4]).toBe("done"));
    // 45 base + 9 for the 9 sets beyond the minimum of 8. A first workout has no records to beat.
    expect(screen.getByText("54 / 100 XP")).toBeInTheDocument();
  });

  it("refuses a workout below the minimum sets and keeps the quest open", async () => {
    render(<QuestsView />, { routine: starterRoutine("ppl", "r") });
    fireEvent.click(card("gym"));
    const d = within(dialog());
    fireEvent.click(d.getAllByRole("button", { name: /set \d+ done$/ })[0]);
    fireEvent.click(d.getByRole("button", { name: "Finish workout" }));
    expect(await d.findByRole("alert")).toHaveTextContent("Log at least 8 sets");
    expect(states()[4]).not.toBe("done");
  });
});

describe("focus session (AI quest)", () => {
  const summary = "Studied how embeddings map text to vectors and compared cosine similarity.";

  it("cannot be submitted until the timer reaches the target, even with a good summary", () => {
    render(<QuestsView />);
    fireEvent.click(card("ai"));
    const d = within(dialog());
    change(d.getByLabelText(/what did you learn/i), summary);
    expect(d.getByRole("button", { name: "Submit proof" })).toBeDisabled();
    expect(d.getByText(/60 min to go/)).toBeInTheDocument();
  });

  it("cannot be submitted with a short summary even when the time is done", () => {
    const quests = makeQuests();
    window.localStorage.setItem(`focus-timer:${quests[1].id}`, JSON.stringify({ accumulatedMs: 61 * 60_000, startedAt: null }));
    render(<QuestsView />, { quests });
    fireEvent.click(card("ai"));
    const d = within(dialog());
    expect(d.getByText("Target reached")).toBeInTheDocument();
    change(d.getByLabelText(/what did you learn/i), "too short");
    expect(d.getByRole("button", { name: "Submit proof" })).toBeDisabled();
  });

  it("completes with the timed minutes, and marks the topic done when asked", async () => {
    const quests = makeQuests();
    window.localStorage.setItem(`focus-timer:${quests[1].id}`, JSON.stringify({ accumulatedMs: 61 * 60_000, startedAt: null }));
    render(<QuestsView />, { quests });
    fireEvent.click(card("ai"));
    const d = within(dialog());
    change(d.getByLabelText(/what did you learn/i), summary);
    fireEvent.click(d.getByLabelText("I finished this topic"));
    fireEvent.click(d.getByRole("button", { name: "Submit proof" }));
    await waitFor(() => expect(states()[1]).toBe("done"));
    expect(window.localStorage.getItem(`focus-timer:${quests[1].id}`)).toBeNull();
  });
});

describe("redo quest", () => {
  it("is locked while nothing is due (the full redo flow is in Dsa.test.tsx)", () => {
    render(<QuestsView />);
    expect(card("redo")).toBeDisabled();
    expect(within(card("redo")).getByText(/Nothing due yet/)).toBeInTheDocument();
  });
});
describe("the DSA quest shows how many of the day's problems are logged", () => {
  const today = "2026-03-10";
  const logged = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ problemId: `dsa-${30 + i}`, day: today, result: "alone" as const, minutes: 12, skipped: false, slot: "new" as const }));
  const count = () => within(card("dsa")).getByTestId("quest-count");
  it("says 0/5 at the start, and the title says 5 problems", () => {
    render(<QuestsView />);
    expect(count()).toHaveTextContent("0/5 logged");
    expect(within(card("dsa")).getByText("DSA: solve and log 5 problems")).toBeInTheDocument();
  });
  it("counts up with each saved result", () => {
    for (const n of [1, 3, 4]) {
      const { unmount } = render(<QuestsView />, { dsaRows: logged(n) });
      expect(count()).toHaveTextContent(`${n}/5 logged`);
      unmount();
    }
  });
  it("shows 5 even for a quest created earlier today with the old target of 2", () => {
    const quests = makeQuests().map((q) => (q.slug === "dsa" ? { ...q, title: "DSA: solve and log 2 problems", params: { ...q.params, target: 2 } } : q));
    render(<QuestsView />, { quests, dsaRows: logged(2) });
    expect(count()).toHaveTextContent("2/5 logged");
    expect(within(card("dsa")).getByText("DSA: solve and log 5 problems")).toBeInTheDocument();
    fireEvent.click(card("dsa"));
    expect(within(dialog()).getByRole("heading", { name: /DSA: solve and log 5 problems/ })).toBeInTheDocument();
  });
  it("does not count the redo bonus quest's results, and shows no count on the other quests", () => {
    render(<QuestsView />, { dsaRows: [{ ...logged(1)[0], slot: "bonus" as const }] });
    expect(count()).toHaveTextContent("0/5 logged");
    expect(screen.getAllByTestId("quest-count")).toHaveLength(1);
  });
  it("leaves a finished quest as it was recorded, with no count", () => {
    const quests = makeQuests(["dsa"]).map((q) => (q.slug === "dsa" ? { ...q, title: "DSA: solve and log 2 problems" } : q));
    render(<QuestsView />, { quests });
    expect(within(card("dsa")).getByText("DSA: solve and log 2 problems")).toBeInTheDocument();
    expect(within(card("dsa")).queryByTestId("quest-count")).not.toBeInTheDocument();
  });
});
describe("the rank badge on the Quests screen", () => {
  it("shows the rank letter in its rank colour with a thin accent border", () => {
    render(<QuestsView />);
    const badge = screen.getByLabelText("Rank E");
    expect(badge).toHaveAttribute("data-rank", "E");
    expect(badge.className).toMatch(/\bborder\b/);
    expect(badge.className).toMatch(/\bborder-glow\b/);
  });
});
describe("quest card labels", () => {
  it("shows the Bonus label at 13px", () => {
    render(<QuestsView />);
    const label = within(card("redo")).getByTestId("quest-badge");
    expect(label).toHaveTextContent("Bonus");
    expect(label.className).toMatch(/text-\[13px\]/);
  });
});
