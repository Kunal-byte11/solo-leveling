import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DailyQuestPopup, HEADLINE } from "./DailyQuestPopup";
import { PlayerProvider } from "./PlayerProvider";
import { resetOverlayState } from "@/lib/overlay-state";
import { makeQuests } from "@/test/render";

vi.mock("framer-motion", async (orig) => ({ ...(await orig<typeof import("framer-motion")>()), useReducedMotion: () => true }));
beforeEach(() => {
  window.localStorage.clear();
  resetOverlayState();
});

describe("daily quest popup with reduced motion", () => {
  it("shows the whole headline at once and drops the flash", () => {
    render(
      <PlayerProvider initialQuests={makeQuests()} initialDay="2026-03-10">
        <DailyQuestPopup />
      </PlayerProvider>,
    );
    const d = screen.getByRole("dialog", { name: "Daily quest" });
    expect(within(d).getByTestId("daily-headline")).toHaveTextContent(HEADLINE);
    expect(within(d).queryByTestId("daily-flash")).not.toBeInTheDocument();
  });
});
