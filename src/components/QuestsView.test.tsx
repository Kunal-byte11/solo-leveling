import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { QuestsView } from "./QuestsView";
import { makeQuests, renderWithPlayer as render } from "@/test/render";

const cards = () => screen.getAllByRole("button").filter((b) => b.hasAttribute("data-state"));
const states = () => cards().map((b) => b.getAttribute("data-state"));
const CORE = ["dsa", "ai", "english", "run", "gym"];
const card = (slug: string) => cards()[["dsa", "ai", "english", "run", "gym", "redo"].indexOf(slug)];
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

describe("one tap marks a quest done", () => {
  it("has no dialog, form or timer: tapping the card finishes it, with the quest's XP", async () => {
    render(<QuestsView />);
    const xp = () => Number(screen.getByText(/^\d+ \/ \d+ XP$/).textContent!.split(" ")[0]);
    const before = xp();
    fireEvent.click(card("dsa"));
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(states()[0]).toBe("done"));
    expect(xp() - before).toBe(40);
  });
  it("works for every quest, in any order", async () => {
    render(<QuestsView />);
    for (const [i, slug] of ["gym", "run", "english", "ai", "dsa"].entries()) {
      fireEvent.click(card(slug));
      await waitFor(() => expect(card(slug)).toHaveAttribute("data-state", "done"));
      expect(states().filter((x) => x === "done")).toHaveLength(i + 1);
    }
    expect(screen.getByRole("status")).toHaveAttribute("data-open", "true");
  });
  it("says Tap when done on each open quest", () => {
    render(<QuestsView />, { quests: makeQuests(["dsa"]) });
    expect(within(card("ai")).getByText("Tap when done")).toBeInTheDocument();
    expect(within(card("dsa")).queryByText("Tap when done")).toBeNull();
  });
});

describe("redo quest", () => {
  it("is locked while nothing is due", () => {
    render(<QuestsView />);
    expect(card("redo")).toBeDisabled();
    expect(within(card("redo")).getByText(/Nothing due yet/)).toBeInTheDocument();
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
