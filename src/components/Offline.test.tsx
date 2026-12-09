import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PlayerProvider } from "./PlayerProvider";
import { QuestsView } from "./QuestsView";
import { StatusView } from "./StatusView";

const offline = "You appear to be offline. Your quests and progress are stored online, so they need a connection.";

describe("when the server cannot be reached", () => {
  it("tells you on the Quests page instead of showing an empty list", () => {
    render(<PlayerProvider connectionError={offline}><QuestsView /></PlayerProvider>);
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load your data: You appear to be offline");
  });

  it("does not show the demo XP buttons, which would change nothing real", () => {
    render(<PlayerProvider connectionError={offline}><StatusView /></PlayerProvider>);
    expect(screen.queryByRole("button", { name: "+400 XP" })).not.toBeInTheDocument();
  });

  it("still shows the demo controls when simply signed out of a demo", () => {
    render(<PlayerProvider><StatusView /></PlayerProvider>);
    expect(screen.getByRole("button", { name: "+400 XP" })).toBeInTheDocument();
  });
});
