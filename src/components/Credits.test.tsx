import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PlayerProvider } from "./PlayerProvider";
import { SettingsView } from "./SettingsView";
import { TrackerView } from "./TrackerView";
import credits from "@/data/gym/credits.json";

describe("Settings credits", () => {
  const mount = () => render(<PlayerProvider><SettingsView /></PlayerProvider>);

  it("credits the exercise data, links to the pinned source, and says no images are used", () => {
    mount();
    expect(screen.getByText("Credits")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "hasaneyldrm/exercises-dataset" });
    expect(link).toHaveAttribute("href", `https://github.com/hasaneyldrm/exercises-dataset/tree/${credits.commit}`);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
    expect(screen.getByText(/MIT licence/)).toBeInTheDocument();
    expect(screen.getByText(/ExerciseDB v1 by AscendAPI/)).toBeInTheDocument();
    expect(screen.getByText(/No exercise images or animations are used/)).toBeInTheDocument();
  });
  it("includes the full MIT licence text, which the licence requires to travel with the data", () => {
    mount();
    expect(credits.licence).toMatch(/^MIT License/);
    expect(credits.licence).toMatch(/Copyright \(c\) 2026 Hasan Emir/);
    expect(credits.licence).toMatch(/THE SOFTWARE IS PROVIDED "AS IS"/);
    expect(document.querySelector("details pre")?.textContent).toBe(credits.licence);
  });
  it("is pinned to one commit, so the credit points at exactly the data in use", () => {
    expect(credits.commit).toMatch(/^[0-9a-f]{40}$/);
  });
});

describe("Tracker", () => {
  it("links to the Gym page", () => {
    render(<PlayerProvider><TrackerView /></PlayerProvider>);
    expect(screen.getByRole("link", { name: /Routine, exercise list, weekly muscles and personal bests/ })).toHaveAttribute("href", "/tracker/gym");
  });
});
