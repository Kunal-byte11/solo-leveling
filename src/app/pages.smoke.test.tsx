import { screen } from "@testing-library/react";
import { renderWithPlayer as render } from "@/test/render";
import { describe, expect, it, vi } from "vitest";
import QuestsPage from "./page";
import StatusPage from "./status/page";
import TrackerPage from "./tracker/page";
import ReviewPage from "./review/page";
import SettingsPage from "./settings/page";
import LoginPage from "./login/page";
import { BottomNav } from "@/components/BottomNav";
import { NAV_ITEMS } from "@/components/nav-items";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

describe("page shells", () => {
  it("quest page lists today's six quests", () => {
    render(<QuestsPage />);
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
  });

  it("login page shows the form without a signup option", () => {
    render(<LoginPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Player Login" })).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.queryByText(/sign up|create account|register/i)).not.toBeInTheDocument();
  });

  it.each([
    ["Status", StatusPage],
    ["Tracker", TrackerPage],
    ["Weekly Review", ReviewPage],
    ["Settings", SettingsPage],
  ])("%s page renders its heading", (name, Page) => {
    render(<Page />);
    expect(screen.getByRole("heading", { level: 1, name })).toBeInTheDocument();
  });
});

describe("BottomNav", () => {
  it("shows every route and marks the current one", () => {
    render(<BottomNav />);
    expect(screen.getAllByRole("link")).toHaveLength(NAV_ITEMS.length);
    expect(screen.getByRole("link", { name: "Quests" })).toHaveAttribute("aria-current", "page");
  });
});
