import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithPlayer as render } from "@/test/render";
import { StatusView } from "./StatusView";
import { createPlayer } from "@/lib/engine";

describe("StatusView", () => {
  it("shows the five stat codes with their starting value", () => {
    render(<StatusView />);
    for (const code of ["INT", "STR", "END", "LNG", "DIS"]) {
      expect(screen.getByText(code)).toBeInTheDocument();
    }
  });

  it("adds XP from the debug button without levelling below the threshold", () => {
    render(<StatusView />);
    fireEvent.click(screen.getByRole("button", { name: "+25 XP" }));
    expect(screen.getByText("25 / 100 XP")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Experience" })).toHaveAttribute(
      "aria-valuenow",
      "25",
    );
  });

  it("levels up at the threshold and carries the remainder", () => {
    render(<StatusView />);
    fireEvent.click(screen.getByRole("button", { name: "+100 XP" }));
    fireEvent.click(screen.getByRole("button", { name: "+25 XP" }));
    expect(screen.getByText("25 / 283 XP")).toBeInTheDocument();
  });

  it("raises INT with each award and restores everything on reset", () => {
    render(<StatusView />);
    fireEvent.click(screen.getByRole("button", { name: "+25 XP" }));
    const int = screen.getByText("INT").closest("div")!;
    expect(within(int).getByText("11")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(screen.getByText("0 / 100 XP")).toBeInTheDocument();
  });
});
describe("rank colour", () => {
  it("marks the rank letter with its rank, so the theme can colour it", () => {
    render(<StatusView />);
    const badge = screen.getByLabelText("Rank E");
    expect(badge).toHaveAttribute("data-rank", "E");
  });
  it("gives the rank badge a thin accent border, not a border in the rank colour", () => {
    render(<StatusView />);
    const badge = screen.getByLabelText("Rank E");
    expect(badge.className).toMatch(/\bborder\b/);
    expect(badge.className).toMatch(/\bborder-glow\b/);
    expect(badge.className).not.toMatch(/border-(2|4|8)\b/);
  });
});
describe("Hunter card", () => {
  const badge = () => screen.getByLabelText("Rank E");
  it("has a large rank letter, 140px on desktop and scaled down on mobile, in its rank colour", () => {
    render(<StatusView />);
    expect(badge()).toHaveAttribute("data-rank", "E");
    expect(badge().className).toMatch(/text-\[96px\]/);
    expect(badge().className).toMatch(/sm:text-\[140px\]/);
    expect(within(badge()).getByText("E")).toBeInTheDocument();
  });
  it("puts a faint SVG emblem behind the letter", () => {
    render(<StatusView />);
    const emblem = within(badge()).getByTestId("rank-emblem");
    expect(emblem.tagName.toLowerCase()).toBe("svg");
    expect(emblem).toHaveAttribute("aria-hidden", "true");
    expect(emblem.getAttribute("class")).toMatch(/opacity-\[0\.1\d*\]/);
    expect(emblem.getAttribute("class")).toMatch(/text-glow/);
    // behind: it comes before the letter in the badge, and the letter is positioned above it
    expect(emblem.compareDocumentPosition(within(badge()).getByText("E")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("shows the level in 60 to 70px numerals", () => {
    render(<StatusView />);
    const n = screen.getByTestId("level-numerals");
    expect(n).toHaveTextContent("01");
    expect(n.className).toMatch(/text-\[60px\]/);
    expect(n.className).toMatch(/sm:text-\[68px\]/);
  });
  it("has the segmented XP bar with 14px blocks", () => {
    render(<StatusView />);
    const blocks = [...screen.getByRole("progressbar", { name: "Experience" }).children];
    expect(blocks).toHaveLength(10);
    expect(blocks.every((b) => /h-\[14px\]/.test(b.className))).toBe(true);
  });
  it("has five equal stat rows in order, with codes", () => {
    render(<StatusView />);
    const rows = within(screen.getByRole("list", { name: "Stats" })).getAllByRole("listitem");
    expect(rows).toHaveLength(5);
    expect(rows.map((r) => r.querySelector("span")!.textContent)).toEqual(["INT", "STR", "END", "LNG", "DIS"]);
    expect(rows.every((r) => /\bh-16\b/.test(r.className))).toBe(true);
  });
  it("uses gold only for the single highest stat, and for none when they tie", () => {
    render(<StatusView />);
    const golds = () => screen.getAllByRole("listitem").filter((r) => r.dataset.top === "true").map((r) => r.dataset.stat);
    expect(golds()).toEqual([]); // all start equal
    fireEvent.click(screen.getByRole("button", { name: "+25 XP" })); // +1 INT
    expect(golds()).toEqual(["int"]);
    expect(screen.getByTestId("stat-value-int").className).toMatch(/text-gold/);
    expect(screen.getByTestId("stat-value-str").className).not.toMatch(/text-gold/);
  });
  it("keeps the streak and rest-token panel", () => {
    render(<StatusView />);
    const panel = screen.getByRole("heading", { name: "Streak" }).closest("section")!;
    for (const label of ["Current", "Best", "Rest tokens"]) expect(within(panel).getByText(label)).toBeInTheDocument();
    expect(within(panel).getByText("Rest tokens").nextElementSibling).toHaveTextContent(String(createPlayer().rest.tokensLeft));
  });
  it("has one glow: the rank letter's, and no accented panel or shadow class anywhere", () => {
    const { container } = render(<StatusView />);
    expect(container.querySelectorAll("[data-rank-glow]")).toHaveLength(1);
    expect(container.querySelectorAll('[data-accent="true"]')).toHaveLength(0);
    expect([...container.querySelectorAll("*")].filter((e) => /\bshadow-/.test(e.getAttribute("class") ?? ""))).toEqual([]);
  });
  it("uses your real numbers, and no invented name or title", () => {
    const { container } = render(<StatusView />);
    expect(container.textContent).toMatch(/0 \/ 100 XP/);
    expect(container.textContent).not.toMatch(/monarch|shadow|sung|jin-?woo|title:|name:/i);
  });
  it("has no text under 13px", () => {
    const { container } = render(<StatusView />);
    const small = [...container.querySelectorAll("*")].filter((e) => /\btext-(xs|\[(\d|1[0-2])px\])/.test(e.getAttribute("class") ?? ""));
    expect(small.map((e) => e.outerHTML.slice(0, 90))).toEqual([]);
  });
});
