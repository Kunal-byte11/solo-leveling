import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Checkbox } from "./ui";
import { QuestCard } from "../QuestCard";
import { makeQuests } from "@/test/render";

describe("quest checkboxes are 28px", () => {
  it("the tick box in a quest's form is 28px square, and still toggles", () => {
    const onChange = vi.fn();
    render(<Checkbox label="I finished my Duolingo lesson today" checked={false} onChange={onChange} />);
    const box = screen.getByLabelText("I finished my Duolingo lesson today");
    expect(box.className).toMatch(/\bh-7\b/); // 7 x 0.25rem = 28px
    expect(box.className).toMatch(/\bw-7\b/);
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledWith(true);
  });
  it("the quest card's own tick box is 28px square, for every state", () => {
    for (const state of ["todo", "next", "done"] as const) {
      const { container, unmount } = render(<ul><QuestCard quest={makeQuests()[0]} index={0} state={state} onSelect={() => {}} /></ul>);
      const mark = container.querySelector("button > span[aria-hidden]") as HTMLElement;
      expect(mark.className, state).toMatch(/\bh-7\b/);
      expect(mark.className, state).toMatch(/\bw-7\b/);
      unmount();
    }
  });
});
