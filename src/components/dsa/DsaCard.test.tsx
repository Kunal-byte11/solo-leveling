import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { problemLink } from "@/lib/dsa/links";
import { nextUnsolved } from "@/lib/dsa/order";
import { DSA_ROADMAP } from "@/lib/roadmap";
import { renderWithPlayer as render } from "@/test/render";
import { QuestsView } from "../QuestsView";

const cards = () => screen.getAllByRole("button").filter((b) => b.hasAttribute("data-state"));
const dsaLine = () => within(cards()[0].closest("li")!);
beforeEach(() => window.localStorage.clear());

describe("the DSA card", () => {
  it("links to the first problem on the list, in a new tab, as a 44px button", () => {
    render(<QuestsView />);
    const first = nextUnsolved(DSA_ROADMAP, new Set(), new Map(), 1)[0];
    const a = dsaLine().getByRole("link", { name: /Open problem/ });
    expect(a).toHaveAttribute("href", problemLink(first.item)!.href);
    expect(a).toHaveAttribute("target", "_blank");
    expect(a.className).toMatch(/min-h-\[44px\]/);
  });
  it("has no timer and no unlock times", () => {
    render(<QuestsView />);
    expect(screen.queryByTestId("dsa-card-timer")).toBeNull();
    expect(screen.queryByTestId("dsa-card-thresholds")).toBeNull();
    expect(screen.queryByText(/\d+:00/)).toBeNull();
  });
});
