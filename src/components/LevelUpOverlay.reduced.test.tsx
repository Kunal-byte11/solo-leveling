import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPlayer } from "@/lib/engine";
import { LevelUpOverlay } from "./LevelUpOverlay";
import { PlayerProvider } from "./PlayerProvider";
import { StatusView } from "./StatusView";

// The person asked their device for less motion.
vi.mock("framer-motion", async (orig) => ({ ...(await orig<typeof import("framer-motion")>()), useReducedMotion: () => true }));

beforeEach(() => window.localStorage.clear());

describe("level-up screen with reduced motion", () => {
  function open() {
    render(
      <PlayerProvider initial={createPlayer()}>
        <StatusView />
        <LevelUpOverlay />
      </PlayerProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "+400 XP" }));
    return screen.getByRole("dialog");
  }
  it("drops the flash and the scale", () => {
    const d = open();
    expect(within(d).queryByTestId("overlay-flash")).not.toBeInTheDocument();
  });
  it("shows the final level at once instead of counting up", () => {
    const d = open();
    expect(within(d).getByTestId("overlay-level")).toHaveTextContent("03");
  });
  it("shows CONTINUE at once", async () => {
    open();
    expect(await screen.findByRole("button", { name: "Continue" })).toBeInTheDocument();
  });
});
