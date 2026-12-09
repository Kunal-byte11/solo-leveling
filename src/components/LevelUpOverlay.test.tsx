import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithPlayer as render } from "@/test/render";
import { LevelUpOverlay } from "./LevelUpOverlay";
import { StatusView } from "./StatusView";

function setup() {
  render(
    <>
      <StatusView />
      <LevelUpOverlay />
    </>,
  );
}

describe("level-up overlay", () => {
  it("does not appear for +25 XP", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "+25 XP" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("fires on +400 XP and reports level 3", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "+400 XP" }));
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Level Up");
    expect(alert).toHaveTextContent("Level 3");
  });

  it("closes when clicked", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "+100 XP" }));
    fireEvent.click(screen.getByRole("alert"));
    expect(await screen.findByRole("button", { name: "+25 XP" })).toBeInTheDocument();
  });
});
