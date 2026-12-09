import { fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { ReviewView } from "./ReviewView";
import { renderWithPlayer as render, makeQuests } from "@/test/render";

beforeEach(() => window.localStorage.clear());

describe("ReviewView (demo mode, today only)", () => {
  it("shows the week, done and slipped sections and both reminders", () => {
    render(<ReviewView />, { quests: makeQuests(["dsa", "ai"]) });
    expect(screen.getByRole("heading", { level: 1, name: "Weekly Review" })).toBeInTheDocument();
    expect(screen.getByText("Week of 2026-03-09")).toBeInTheDocument();
    expect(screen.getByText("Done")).toBeInTheDocument();
    expect(screen.getByText("Slipped")).toBeInTheDocument();
    expect(screen.getByText(/Next week's focus/)).toBeInTheDocument();
    expect(screen.getByText(/Open the app at least once a week/)).toBeInTheDocument();
    expect(screen.getByTestId("backup-reminder")).toHaveTextContent(/not exported a backup/i);
    expect(screen.getByRole("link", { name: /Export one in Settings/ })).toHaveAttribute("href", "/settings");
  });

  it("shows today as open, not missed, while it is still in progress", () => {
    render(<ReviewView />, { quests: makeQuests(["dsa"]) });
    const days = within(screen.getByRole("list", { name: "Days" })).getAllByRole("listitem");
    expect(days.at(-1)).toHaveAttribute("data-state", "open");
  });

  it("counts a finished day with nothing recorded as missed (the demo has no history before today)", () => {
    render(<ReviewView />, { quests: makeQuests(["dsa"]) });
    const days = within(screen.getByRole("list", { name: "Days" })).getAllByRole("listitem");
    expect(days[0]).toHaveAttribute("data-state", "missed");
    expect(screen.getByTestId("slipped")).toBeInTheDocument();
  });

  it("marks today complete once every required quest is done", () => {
    render(<ReviewView />, { quests: makeQuests(["dsa", "ai", "english", "run", "gym"]) });
    const days = within(screen.getByRole("list", { name: "Days" })).getAllByRole("listitem");
    expect(days.at(-1)).toHaveAttribute("data-state", "complete");
  });

  it("tells you when your last backup was", () => {
    window.localStorage.setItem("solo-last-export-day", "2026-03-01");
    render(<ReviewView />);
    expect(screen.getByTestId("backup-reminder")).toHaveTextContent("9 days ago");
  });

  it("points at the next DSA problem and the next AI video", () => {
    render(<ReviewView />);
    expect(screen.getByText(/Basic Maths Logic Buildup/)).toBeInTheDocument();
    expect(screen.getByText(/Python full course/)).toBeInTheDocument();
  });

  it("switches to last week", () => {
    render(<ReviewView />);
    fireEvent.click(screen.getByRole("button", { name: "Last week" }));
    expect(screen.getByText("Week of 2026-03-02")).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "Week" })).getByRole("button", { name: "Last week" })).toHaveAttribute("aria-pressed", "true");
  });
});
