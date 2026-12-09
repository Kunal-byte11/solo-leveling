import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithPlayer as render } from "@/test/render";
import { StatusSummary } from "./StatusSummary";

describe("StatusSummary", () => {
  it("shows a Today bar and no duplicate rank or streak", () => {
    render(<StatusSummary done={0} total={5} />);
    expect(screen.getByRole("progressbar", { name: "Today's quests" })).toHaveAttribute(
      "aria-valuenow",
      "0",
    );
    expect(screen.getByText("0/5")).toBeInTheDocument();
    expect(screen.queryByText(/^rank$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^streak$/i)).not.toBeInTheDocument();
  });
});
