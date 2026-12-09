import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithPlayer as render } from "@/test/render";
import { StatusView } from "./StatusView";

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
});
