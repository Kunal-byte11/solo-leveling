import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BottomNav } from "./BottomNav";

vi.mock("next/navigation", () => ({ usePathname: () => "/status" }));

describe("BottomNav", () => {
  it("marks the current page, and has no Journal entry", () => {
    render(<BottomNav />);
    expect(screen.getByRole("link", { name: /Status/i })).toHaveAttribute("aria-current", "page");
    expect(screen.getAllByRole("link").map((l) => l.textContent?.trim())).not.toContain("Journal");
  });
  it("does not add a glow of its own, so a screen's one glow is its own (the rank letter, a pulse, a headline)", () => {
    const { container } = render(<BottomNav />);
    expect([...container.querySelectorAll("*")].filter((e) => /\bshadow-/.test(e.getAttribute("class") ?? ""))).toEqual([]);
  });
});
