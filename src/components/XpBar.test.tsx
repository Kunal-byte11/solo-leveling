import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { XpBar } from "./XpBar";

const blocks = () => [...screen.getByRole("progressbar").children] as HTMLElement[];

describe("XpBar", () => {
  it("has ten blocks, filled in proportion to the XP", () => {
    render(<XpBar xp={35} xpToNext={100} />);
    expect(blocks()).toHaveLength(10);
    expect(blocks().filter((b) => b.dataset.filled === "true")).toHaveLength(3);
  });
  it("draws an empty block as an outline in the border colour, not the dim line colour", () => {
    render(<XpBar xp={0} xpToNext={100} />);
    for (const b of blocks()) {
      expect(b.className).toMatch(/\bborder\b/);
      expect(b.className).toMatch(/border-border/);
      expect(b.className).not.toMatch(/bg-line|border-line/);
    }
  });
  it("keeps every block 14px tall, filled or empty", () => {
    render(<XpBar xp={50} xpToNext={100} />);
    for (const b of blocks()) expect(b.className).toMatch(/h-\[14px\]/);
  });
  it("fills the first blocks with the accent", () => {
    render(<XpBar xp={20} xpToNext={100} />);
    expect(blocks()[0].className).toMatch(/bg-glow/);
    expect(blocks()[2].className).not.toMatch(/bg-glow/);
  });
  it("never overfills", () => {
    render(<XpBar xp={500} xpToNext={100} />);
    expect(blocks().filter((b) => b.dataset.filled === "true")).toHaveLength(10);
  });
});
