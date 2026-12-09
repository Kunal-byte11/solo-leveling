import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GymQuestForm } from "./GymQuestForm";
import { starterRoutine } from "@/lib/gym/starters";
import type { CompletionRecord } from "@/lib/roadmap/pick";

const PPL = starterRoutine("ppl", "r");
const MON = "2026-03-09"; // push: 5 exercises, 15 sets
const TUE = "2026-03-10"; // pull: 6 exercises, 17 sets
const WED = "2026-03-11"; // legs: 5 exercises, 16 sets
const SUN = "2026-03-15"; // rest

const past = (sets: [number, number][], id = "0025", name = "barbell bench press", day = "2026-03-02"): CompletionRecord => ({
  slug: "gym",
  day,
  proof: { type: "workout_log", sessionId: "push", exercises: [{ exerciseId: id, name, sets: sets.map(([reps, weightKg]) => ({ reps, weightKg })) }] },
});
const BENCH_LAST = past([[8, 60], [8, 60], [8, 60]]);

function setup(over: Partial<Parameters<typeof GymQuestForm>[0]> = {}) {
  const onSubmit = vi.fn<(proof: unknown) => Promise<string | null>>().mockResolvedValue(null);
  const view = render(<GymQuestForm draftKey="gym-draft:test" minSets={8} routine={PPL} day={MON} history={[]} onSubmit={onSubmit} {...over} />);
  return { onSubmit, ...view };
}
const input = (name: string) => screen.getByLabelText(name) as HTMLInputElement;
const tick = (name: string, n: number) => fireEvent.click(screen.getByRole("button", { name: `${name} set ${n} done` }));
const title = () => screen.getByRole("heading", { level: 3 }).textContent;
const rows = () => screen.queryAllByRole("group").filter((g) => /set \d+$/.test(g.getAttribute("aria-label") ?? ""));
const next = () => fireEvent.click(screen.getByRole("button", { name: /Next/ }));
const prev = () => fireEvent.click(screen.getByRole("button", { name: /Previous/ }));
const goTo = (name: string) => {
  for (let i = 0; i < 12 && title() !== name; i++) next();
  expect(title()).toBe(name);
};
const strip = () => screen.getByTestId("progress-strip").textContent;

beforeEach(() => {
  window.localStorage.clear();
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "wakeLock");
});

describe("(1) each set is one row: set number, KG stepper, REPS stepper, 48 px done button", () => {
  it("lays every row out in that order, with the done button last", () => {
    setup();
    const row = rows()[0];
    const kids = [...row.querySelectorAll("span, input, button")].filter((e) => !e.closest("button") || e.tagName === "BUTTON");
    const order = kids.map((e) => (e.tagName === "SPAN" ? "number" : e.getAttribute("aria-label")?.replace("barbell bench press set 1 ", "")));
    const iNum = order.indexOf("number");
    const iKg = order.indexOf("weight");
    const iReps = order.indexOf("reps");
    const iDone = order.indexOf("done");
    expect(iNum).toBeLessThan(iKg);
    expect(iKg).toBeLessThan(iReps);
    expect(iReps).toBeLessThan(iDone);
    expect(within(row).getByText("1")).toBeInTheDocument();
  });
  it("is 64 px tall and the done button is 48 px, with a check", () => {
    setup();
    expect(rows()[0].className).toMatch(/\bh-16\b/);
    const done = screen.getByRole("button", { name: "barbell bench press set 1 done" });
    expect(done.className).toMatch(/\bh-12\b/);
    expect(done.className).toMatch(/\bw-12\b/);
    expect(done).toHaveTextContent("✓");
  });
  it("has the +/- buttons big enough for a thumb (44 x 48)", () => {
    setup();
    const plus = screen.getByRole("button", { name: "Increase barbell bench press set 1 weight" });
    expect(plus.className).toMatch(/\bh-12\b/);
    expect(plus.className).toMatch(/\bw-11\b/);
  });
  it("+ and − change the weight by the exercise's step and the reps by one, never below zero", () => {
    setup({ history: [BENCH_LAST] });
    fireEvent.click(screen.getByRole("button", { name: "Increase barbell bench press set 1 weight" }));
    expect(input("barbell bench press set 1 weight").value).toBe("62.5");
    fireEvent.click(screen.getByRole("button", { name: "Decrease barbell bench press set 1 reps" }));
    expect(input("barbell bench press set 1 reps").value).toBe("8");
    fireEvent.change(input("barbell bench press set 2 weight"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Decrease barbell bench press set 2 weight" }));
    expect(input("barbell bench press set 2 weight").value).toBe("0");
  });
  it("steps a dumbbell exercise by 2 kg", () => {
    setup({ history: [past([[8, 20]], "0314", "dumbbell incline press")] });
    next();
    fireEvent.click(screen.getByRole("button", { name: "Increase dumbbell incline press set 1 weight" }));
    expect(input("dumbbell incline press set 1 weight").value).toBe("22");
  });
});

describe("(2) the done button starts the rest timer and dims the row; only the current set glows", () => {
  it("marks the first set as current and gives only it the accent border and glow", () => {
    setup();
    const [a, b, c] = rows();
    expect([a, b, c].map((r) => r.getAttribute("data-current"))).toEqual(["true", "false", "false"]);
    expect(a.className).toMatch(/border-glow/);
    expect(a.className).toMatch(/shadow-\[/);
    for (const r of [b, c]) {
      expect(r.className).not.toMatch(/border-glow/);
      expect(r.className).not.toMatch(/shadow-\[/);
    }
    expect(rows().filter((r) => /shadow-\[/.test(r.className))).toHaveLength(1);
  });
  it("ticking a set dims it, drops its glow, and moves the accent to the next set", () => {
    setup();
    tick("barbell bench press", 1);
    const [a, b, c] = rows();
    expect(a.getAttribute("data-done")).toBe("true");
    expect(a.className).toMatch(/opacity-50/);
    expect(a.className).not.toMatch(/border-glow|shadow-\[/);
    expect(b.getAttribute("data-current")).toBe("true");
    expect(b.className).toMatch(/shadow-\[/);
    expect(c.getAttribute("data-current")).toBe("false");
    expect(rows().filter((r) => /shadow-\[/.test(r.className))).toHaveLength(1);
  });
  it("moves on past a set skipped out of order, and glows nothing once every set is done", () => {
    setup();
    tick("barbell bench press", 2); // out of order: set 1 is still the current one
    expect(rows().map((r) => r.getAttribute("data-current"))).toEqual(["true", "false", "false"]);
    tick("barbell bench press", 1);
    expect(rows().map((r) => r.getAttribute("data-current"))).toEqual(["false", "false", "true"]);
    tick("barbell bench press", 3);
    expect(rows().every((r) => r.getAttribute("data-current") === "false")).toBe(true);
    expect(rows().filter((r) => /shadow-\[/.test(r.className))).toHaveLength(0);
  });
  it("ticking starts the rest timer with that exercise's rest, and un-ticking undoes the dimming", () => {
    setup();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    tick("barbell bench press", 1);
    expect(screen.getByRole("timer", { name: "Rest timer" })).toHaveTextContent(/00:02:(29|30)/); // bench: 150 s
    tick("barbell bench press", 1);
    expect(rows()[0].getAttribute("data-done")).toBe("false");
    expect(rows()[0].className).not.toMatch(/opacity-50/);
  });
  it("uses each exercise's own rest, not the first one's", () => {
    setup();
    goTo("dumbbell lateral raise");
    tick("dumbbell lateral raise", 1);
    expect(screen.getByRole("timer")).toHaveTextContent(/00:00:(59|60)|00:01:00/); // 60 s
  });
});

describe("(3) the exercise name is a heading, with its target and rest below", () => {
  it("shows the name as an uppercase Rajdhani heading of about 22 px", () => {
    setup();
    const h = screen.getByRole("heading", { level: 3, name: "barbell bench press" });
    expect(h.className).toMatch(/font-display/);
    expect(h.className).toMatch(/uppercase/);
    expect(h.className).toMatch(/text-\[22px\]/);
  });
  it("shows sets × reps and the rest time on the line under it", () => {
    setup();
    expect(screen.getByTestId("target-line")).toHaveTextContent("3 × 6-10 · Rest 2:30");
    goTo("dumbbell lateral raise");
    expect(screen.getByTestId("target-line")).toHaveTextContent("3 × 12-15 · Rest 1:00");
  });
  it("shows a single rep number for a fixed-rep exercise, and says when reps are per leg", () => {
    setup({ routine: starterRoutine("5x5", "r"), day: MON });
    expect(screen.getByTestId("target-line")).toHaveTextContent("5 × 5 · Rest 3:00");
    expect(screen.getByTestId("target-line")).not.toHaveTextContent("per leg");
  });
  it("says reps are per leg on the Bulgarian split squat, and only there", () => {
    setup({ day: WED });
    expect(screen.getByTestId("target-line")).not.toHaveTextContent("per leg");
    goTo("dumbbell bulgarian split squat");
    expect(screen.getByTestId("target-line")).toHaveTextContent("3 × 8-12 · per leg · Rest 2:00");
  });
});

describe("(4) one exercise at a time, with a progress strip and Previous / Next", () => {
  it("shows only the current exercise's sets", () => {
    setup();
    expect(rows()).toHaveLength(3);
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(1);
    expect(screen.queryByLabelText("dumbbell incline press set 1 weight")).not.toBeInTheDocument();
  });
  it("shows EXERCISE n/total and sets done/planned in the strip", () => {
    setup();
    expect(strip()).toMatch(/exercise 1\/5 · 0\/15 sets/i);
    tick("barbell bench press", 1);
    tick("barbell bench press", 2);
    expect(strip()).toMatch(/exercise 1\/5 · 2\/15 sets/i);
    next();
    expect(strip()).toMatch(/exercise 2\/5 · 2\/15 sets/i);
  });
  it("Previous is off on the first exercise and Next is off on the last", () => {
    setup();
    expect(screen.getByRole("button", { name: /Previous/ })).toBeDisabled();
    for (let i = 0; i < 4; i++) next();
    expect(title()).toBe("dumbbell overhead triceps extension");
    expect(screen.getByRole("button", { name: /Next/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Previous/ })).toBeEnabled();
  });
  it("keeps what you entered when you go back and forth", () => {
    setup();
    fireEvent.change(input("barbell bench press set 1 reps"), { target: { value: "7" } });
    tick("barbell bench press", 1);
    next();
    prev();
    expect(input("barbell bench press set 1 reps").value).toBe("7");
    expect(rows()[0].getAttribute("data-done")).toBe("true");
  });
  it("highlights Next once the exercise is complete", () => {
    setup();
    // "hover:border-glow" is on every button, so look for the standalone class.
    const accent = /(^|\s)border-glow(\s|$)/;
    expect(screen.getByRole("button", { name: /Next/ }).className).not.toMatch(accent);
    for (const n of [1, 2, 3]) tick("barbell bench press", n);
    expect(screen.getByRole("button", { name: /Next/ }).className).toMatch(accent);
  });
  it("counts the sets of every exercise in the strip, including sets you add", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Add set" }));
    expect(strip()).toMatch(/0\/16 sets/i);
  });
  it("starts a session on Tuesday with six exercises and 17 sets", () => {
    setup({ day: TUE });
    expect(strip()).toMatch(/exercise 1\/6 · 0\/17 sets/i);
  });
});

describe("(5) the sticky bottom bar: rest countdown, +15 s, Skip and Finish", () => {
  const bar = () => screen.getByTestId("workout-bar");
  it("is pinned to the bottom, and holds Finish all the time", () => {
    setup();
    expect(bar().className).toMatch(/sticky/);
    expect(bar().className).toMatch(/bottom-0/);
    expect(within(bar()).getByRole("button", { name: "Finish workout" })).toHaveTextContent("Finish");
  });
  it("is quiet before the first rest: no countdown, no +15 s, no Skip", () => {
    setup();
    expect(within(bar()).queryByRole("timer")).not.toBeInTheDocument();
    expect(within(bar()).queryByRole("button", { name: "+15 s" })).not.toBeInTheDocument();
    expect(within(bar()).queryByRole("button", { name: "Skip" })).not.toBeInTheDocument();
    expect(screen.getByTestId("bar-idle")).toHaveTextContent("Min 8 sets");
  });
  it("shows the countdown with +15 s and Skip after a set is ticked, and they work", () => {
    setup();
    tick("barbell bench press", 1);
    const timer = within(bar()).getByRole("timer", { name: "Rest timer" });
    expect(timer).toHaveTextContent(/00:02:(29|30)/);
    fireEvent.click(within(bar()).getByRole("button", { name: "+15 s" }));
    expect(timer).toHaveTextContent(/00:02:(44|45)/);
    fireEvent.click(within(bar()).getByRole("button", { name: "Skip" }));
    expect(within(bar()).queryByRole("timer")).not.toBeInTheDocument();
    expect(within(bar()).getByRole("button", { name: "Finish workout" })).toBeInTheDocument();
  });
  it("stays on screen while you move between exercises", () => {
    setup();
    tick("barbell bench press", 1);
    next();
    expect(within(bar()).getByRole("timer")).toBeInTheDocument();
  });
  it("shows an error from Finish in the bar, where you can see it", async () => {
    const { onSubmit } = setup();
    onSubmit.mockResolvedValue("Log at least 8 sets");
    tick("barbell bench press", 1);
    fireEvent.click(screen.getByRole("button", { name: "Finish workout" }));
    expect(await within(bar()).findByRole("alert")).toHaveTextContent("Log at least 8 sets");
  });
  it("says Ready to finish once the minimum is reached", () => {
    setup({ minSets: 3 });
    for (const n of [1, 2, 3]) tick("barbell bench press", n);
    fireEvent.click(within(bar()).getByRole("button", { name: "Skip" }));
    expect(screen.getByTestId("bar-idle")).toHaveTextContent("Ready to finish");
  });
  it("shows the time left from the clock after the screen was locked, and 'Rest over' when it ran out", () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(new Date("2026-03-09T10:00:00"));
    setup();
    tick("barbell bench press", 1);
    expect(screen.getByRole("timer")).toHaveTextContent("00:02:30");
    vi.setSystemTime(new Date("2026-03-09T10:01:40"));
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(screen.getByRole("timer")).toHaveTextContent("00:00:50");
    vi.setSystemTime(new Date("2026-03-09T10:05:00"));
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(screen.getByRole("timer")).toHaveTextContent("Rest over");
    expect(within(bar()).getByRole("button", { name: "Close" })).toBeInTheDocument();
    vi.useRealTimers();
  });
  it("is still running after a reload with the time that is left, and gone if it already ended", () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(new Date("2026-03-09T10:00:00"));
    setup().unmount();
    // (nothing was ticked yet) tick, reload one minute later
    const first = setup();
    tick("barbell bench press", 1);
    first.unmount();
    vi.setSystemTime(new Date("2026-03-09T10:01:00"));
    const second = setup();
    expect(screen.getByRole("timer")).toHaveTextContent("00:01:30");
    second.unmount();
    vi.setSystemTime(new Date("2026-03-09T11:00:00"));
    setup();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    vi.useRealTimers();
  });
});

describe("(6) notes are one line, and the warm-up tip is a collapsed hint", () => {
  it("shows one line under the target: last time and what to do", () => {
    setup({ history: [BENCH_LAST] });
    const note = screen.getByTestId("one-line-note");
    expect(note).toHaveTextContent("Last 60 kg × 8, 8, 8 · Add a rep");
    expect(note.className).toMatch(/truncate/);
    expect(note.textContent).not.toMatch(/\.\s/); // one short line, not sentences
  });
  it("keeps the long reason out of the way, in the collapsed tips", () => {
    setup({ history: [BENCH_LAST] });
    expect(screen.getByTestId("why-note")).toHaveTextContent("Same weight, add a rep.");
    expect((screen.getByTestId("why-note").closest("details") as HTMLDetailsElement).open).toBe(false);
  });
  it("puts the warm-up tip in a hint that starts closed", () => {
    setup();
    const tip = screen.getByTestId("warmup-note");
    expect(tip).toHaveTextContent(/2 lighter sets before your first heavy lift/);
    expect(tip).toHaveTextContent(/only your working sets count/);
    const details = tip.closest("details") as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(within(details).getByText("Tips")).toBeInTheDocument();
  });
  it("shows no warm-up panel or saved-on-device paragraph outside the hint", () => {
    setup();
    const outside = [...document.querySelectorAll("p")].filter((p) => !p.closest("details"));
    expect(outside.some((p) => /warm up/i.test(p.textContent ?? ""))).toBe(false);
    expect(outside.some((p) => /saved on this device/i.test(p.textContent ?? ""))).toBe(false);
  });
  it("keeps the per-leg note on the target line, not as a separate sentence", () => {
    setup({ day: WED });
    goTo("dumbbell bulgarian split squat");
    expect(screen.queryByText("Reps are per leg.")).not.toBeInTheDocument();
  });
  it("says a rest day, and no routine, in one short line each", () => {
    const a = setup({ day: SUN });
    expect(screen.getByText("Rest day in your routine. Training is optional.")).toBeInTheDocument();
    a.unmount();
    setup({ routine: null });
    expect(screen.getByText(/No routine yet\. Free workout\./)).toBeInTheDocument();
  });
});

describe("(7) the REPS, KG and Set labels are 13 px and bright", () => {
  it("uses 13 px text in the foreground colour, not the muted one", () => {
    setup();
    for (const label of ["Set", "Kg", "Reps"]) {
      const el = screen.getByText(label);
      expect(el.parentElement!.className).toMatch(/text-\[13px\]/);
      expect(el.parentElement!.className).toMatch(/text-foreground/);
      expect(el.parentElement!.className).not.toMatch(/text-muted/);
    }
  });
  it("labels dumbbell weights as per hand (Kg each), and barbell weights plainly", () => {
    setup();
    expect(screen.getByText("Kg")).toBeInTheDocument();
    goTo("dumbbell incline press");
    expect(screen.getByText("Kg each")).toBeInTheDocument();
    expect(screen.queryByText("Kg")).not.toBeInTheDocument();
  });
  it("uses 13 px for the strip and the target line too", () => {
    setup();
    expect(screen.getByTestId("set-count").className).toMatch(/text-\[13px\]/);
    expect(screen.getByTestId("target-line").className).toMatch(/text-\[13px\]/);
  });
});

describe("(8) the set counter counts the sets in the workout, not the quest minimum", () => {
  it("Legs shows 0/16 sets, even when the quest still carries an old minimum of 1", () => {
    setup({ day: WED, minSets: 1 });
    expect(strip()).toMatch(/exercise 1\/5 · 0\/16 sets/i);
    expect(strip()).not.toMatch(/\/1 sets/);
  });
  it("shows the same 0/16 when the minimum is 8", () => {
    setup({ day: WED, minSets: 8 });
    expect(strip()).toMatch(/0\/16 sets/i);
  });
  it("counts ticked sets across exercises: 4 of 16", () => {
    setup({ day: WED });
    for (const n of [1, 2, 3]) tick("barbell full squat", n);
    next();
    tick("barbell romanian deadlift", 1);
    expect(strip()).toMatch(/exercise 2\/5 · 4\/16 sets/i);
  });
  it("the minimum shows only in the bar, as 'Min n sets'", () => {
    setup({ day: WED, minSets: 8 });
    expect(screen.getByTestId("bar-idle")).toHaveTextContent("Min 8 sets");
  });
});

describe("(9) a suggested starting weight when there is no history", () => {
  it("starts a barbell lift on the empty bar, 20 kg", () => {
    setup();
    expect(input("barbell bench press set 1 weight").value).toBe("20");
    expect(screen.getByTestId("one-line-note")).toHaveTextContent("Start 20 kg");
    expect(screen.getByTestId("why-note")).toHaveTextContent(/empty bar \(20 kg\)/);
  });
  it("starts dumbbell lifts light: 8 kg each for a big muscle, 4 kg each for a small one", () => {
    setup();
    goTo("dumbbell incline press");
    expect(input("dumbbell incline press set 1 weight").value).toBe("8");
    goTo("dumbbell lateral raise");
    expect(input("dumbbell lateral raise set 1 weight").value).toBe("4");
    goTo("dumbbell overhead triceps extension");
    expect(input("dumbbell overhead triceps extension set 1 weight").value).toBe("4");
  });
  it("starts bodyweight moves at 0 kg, and says so", () => {
    setup({ day: TUE });
    goTo("pull-up");
    expect(input("pull-up set 1 weight").value).toBe("0");
    expect(screen.getByTestId("one-line-note")).toHaveTextContent("First time, bodyweight");
  });
  it("fills the reps with the bottom of the range, and every set the same", () => {
    setup();
    expect([1, 2, 3].map((n) => input(`barbell bench press set ${n} weight`).value)).toEqual(["20", "20", "20"]);
    expect([1, 2, 3].map((n) => input(`barbell bench press set ${n} reps`).value)).toEqual(["6", "6", "6"]);
  });
  it("every exercise in both starter plans opens with a weight filled in, never an empty box", () => {
    for (const [kind, day] of [["ppl", MON], ["ppl", TUE], ["ppl", WED], ["5x5", MON], ["5x5", "2026-03-11"]] as const) {
      window.localStorage.clear(); // a draft saved by the previous round must not leak into this one
      const { unmount } = setup({ routine: starterRoutine(kind, "r"), day });
      const total = Number(strip()!.match(/exercise 1\/(\d+)/i)![1]);
      for (let i = 0; i < total; i++) {
        for (const r of rows()) expect((within(r).getAllByRole("textbox")[0] as HTMLInputElement).value, `${kind} ${day} ${title()}`).not.toBe("");
        if (i < total - 1) next();
      }
      unmount();
    }
  });
  it("is a multiple of the exercise's loadable step", () => {
    setup();
    expect(Number(input("barbell bench press set 1 weight").value) % 2.5).toBe(0);
    goTo("dumbbell incline press");
    expect(Number(input("dumbbell incline press set 1 weight").value) % 2).toBe(0);
  });
  it("is replaced by what you did last time as soon as there is history", () => {
    setup({ history: [BENCH_LAST] });
    expect(input("barbell bench press set 1 weight").value).toBe("60");
    expect(screen.getByTestId("one-line-note")).not.toHaveTextContent("Start 20 kg");
  });
});

describe("same as last time, swap and add", () => {
  it("pre-fills the weight and reps from last time, with a one-line note", () => {
    setup({ history: [BENCH_LAST] });
    expect(input("barbell bench press set 1 weight").value).toBe("60");
    expect(input("barbell bench press set 1 reps").value).toBe("9");
  });
  it("adds weight, to a loadable number, once the top of the range was hit", () => {
    setup({ history: [past([[10, 60], [10, 60], [10, 60]])] });
    expect(input("barbell bench press set 1 weight").value).toBe("62.5");
    expect(screen.getByTestId("one-line-note")).toHaveTextContent("Add 2.5 kg");
  });
  it("copies last session's sets exactly, including a different number of sets", () => {
    setup({ history: [past([[8, 60], [8, 60], [7, 57.5], [6, 55]])] });
    expect(rows()).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Same as last time" }));
    expect(rows()).toHaveLength(4);
    expect(input("barbell bench press set 3 reps").value).toBe("7");
    expect(input("barbell bench press set 3 weight").value).toBe("57.5");
    expect(input("barbell bench press set 4 weight").value).toBe("55");
  });
  it("undoes ticks and edits for that exercise only", () => {
    setup({ history: [BENCH_LAST] });
    fireEvent.change(input("barbell bench press set 1 reps"), { target: { value: "3" } });
    tick("barbell bench press", 1);
    fireEvent.click(screen.getByRole("button", { name: "Same as last time" }));
    expect(input("barbell bench press set 1 reps").value).toBe("8");
    expect(rows()[0].getAttribute("data-done")).toBe("false");
  });
  it("is off when you have never done the exercise", () => {
    setup();
    expect(screen.getByRole("button", { name: "Same as last time" })).toBeDisabled();
  });
  it("offers a dumbbell goblet squat for the barbell squat, keeping the set count", () => {
    setup({ day: WED });
    fireEvent.click(screen.getByRole("button", { name: "Swap" }));
    expect(screen.getByText(/Rack busy\? Do this instead/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Swap to dumbbell goblet squat" }));
    expect(title()).toBe("dumbbell goblet squat");
    expect(rows()).toHaveLength(3);
    expect(input("dumbbell goblet squat set 1 weight").value).toBe("8"); // quads, dumbbell: light start
  });
  it("offers a dumbbell bench press for the barbell bench press, using that lift's own history", () => {
    setup({ history: [past([[12, 24], [12, 24], [12, 24]], "0289", "dumbbell bench press")] });
    fireEvent.click(screen.getByRole("button", { name: "Swap" }));
    fireEvent.click(screen.getByRole("button", { name: "Swap to dumbbell bench press" }));
    expect(input("dumbbell bench press set 1 weight").value).toBe("26");
  });
  it("offers the band-assisted pull-up for the pull-up", () => {
    setup({ day: TUE });
    goTo("pull-up");
    fireEvent.click(screen.getByRole("button", { name: "Swap" }));
    expect(screen.getByRole("button", { name: "Swap to band assisted pull-up" })).toBeInTheDocument();
  });
  it("lets you search for any other exercise", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Swap" }));
    fireEvent.click(screen.getByRole("button", { name: "Search another exercise" }));
    fireEvent.change(screen.getByLabelText("Search exercises"), { target: { value: "push-up" } });
    fireEvent.click(screen.getAllByRole("button", { name: /^Swap to .*push-up/i })[0]);
    expect(title()).not.toBe("barbell bench press");
  });
  it("asks before throwing away ticked sets", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    setup({ day: WED });
    tick("barbell full squat", 1);
    fireEvent.click(screen.getByRole("button", { name: "Swap" }));
    fireEvent.click(screen.getByRole("button", { name: "Swap to dumbbell goblet squat" }));
    expect(confirm).toHaveBeenCalled();
    expect(title()).toBe("barbell full squat");
  });
  it("adds an exercise and goes straight to it", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Add exercise" }));
    fireEvent.change(screen.getByLabelText("Search exercises"), { target: { value: "goblet" } });
    fireEvent.click(screen.getByRole("button", { name: "Add dumbbell goblet squat" }));
    expect(title()).toBe("dumbbell goblet squat");
    expect(strip()).toMatch(/exercise 6\/6 · 0\/18 sets/i);
  });
  it("removes the current exercise", () => {
    setup();
    next();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(strip()).toMatch(/exercise 1\/4 · 0\/12 sets/i);
    expect(title()).toBe("barbell bench press");
  });
});

describe("session", () => {
  it("opens today's session and lets you switch", () => {
    setup({ day: TUE });
    expect(screen.getByRole("combobox", { name: "Session" })).toHaveValue("pull");
    fireEvent.change(screen.getByRole("combobox", { name: "Session" }), { target: { value: "legs" } });
    expect(title()).toBe("barbell full squat");
    expect(strip()).toMatch(/exercise 1\/5 · 0\/16 sets/i);
  });
  it("starts a free workout on a rest day, with no exercises yet", () => {
    setup({ day: SUN });
    expect(screen.getByRole("combobox", { name: "Session" })).toHaveValue("free");
    expect(screen.getByText(/No exercises yet/)).toBeInTheDocument();
    expect(strip()).toMatch(/exercise 0\/0 · 0\/0 sets/i);
    expect(screen.getByRole("button", { name: /Previous/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Next/ })).toBeDisabled();
  });
});

describe("the workout in progress is kept on this device", () => {
  it("comes back exactly as left: values, ticks, extra sets, the exercise on screen and the session", () => {
    const first = setup({ history: [BENCH_LAST] });
    fireEvent.change(input("barbell bench press set 1 reps"), { target: { value: "7" } });
    tick("barbell bench press", 1);
    fireEvent.click(screen.getByRole("button", { name: "Add set" }));
    next();
    next();
    first.unmount();
    expect(window.localStorage.getItem("gym-draft:test")).toContain('"sessionId":"push"');

    const second = setup({ history: [BENCH_LAST] });
    expect(title()).toBe("barbell seated overhead press"); // the exercise on screen is remembered
    prev();
    prev();
    expect(input("barbell bench press set 1 reps").value).toBe("7");
    expect(rows()[0].getAttribute("data-done")).toBe("true");
    expect(rows()).toHaveLength(4);
    expect(strip()).toMatch(/1\/16 sets/i);
    expect(second.onSubmit).not.toHaveBeenCalled(); // nothing is sent until Finish
  });
  it("ignores a damaged draft and starts fresh", () => {
    window.localStorage.setItem("gym-draft:test", '{"v":1,"blocks":"nope"}');
    setup();
    expect(screen.getByRole("combobox", { name: "Session" })).toHaveValue("push");
  });
  it("still opens a draft saved by the earlier version of the screen", () => {
    window.localStorage.setItem(
      "gym-draft:test",
      JSON.stringify({
        v: 1,
        sessionId: "push",
        rest: null,
        blocks: [{ key: "k1", exerciseId: "0025", name: "barbell bench press", restSec: 150, stepKg: 2.5, suggestion: { weightKg: 60, reps: 9, reason: "Same weight, add a rep.", last: "60 kg × 8, 8, 8" }, sets: [{ reps: "9", weight: "60", done: true }, { reps: "9", weight: "60", done: false }] }],
      }),
    );
    setup();
    expect(title()).toBe("barbell bench press");
    expect(rows()).toHaveLength(2);
    expect(rows()[0].getAttribute("data-done")).toBe("true");
    expect(screen.getByTestId("target-line")).toHaveTextContent("2 sets · Rest 2:30"); // no stored plan, so it says what it has
  });
  it("keeps separate drafts for separate quests", () => {
    const a = setup({ draftKey: "gym-draft:a" });
    tick("barbell bench press", 1);
    a.unmount();
    setup({ draftKey: "gym-draft:b" });
    expect(rows()[0].getAttribute("data-done")).toBe("false");
  });
});

describe("Finish", () => {
  it("is off until a set is ticked", () => {
    setup();
    expect(screen.getByRole("button", { name: "Finish workout" })).toBeDisabled();
    tick("barbell bench press", 1);
    expect(screen.getByRole("button", { name: "Finish workout" })).toBeEnabled();
  });
  it("sends only the ticked sets, as numbers, with the session and catalogue ids", async () => {
    const { onSubmit } = setup({ history: [BENCH_LAST] });
    tick("barbell bench press", 1);
    tick("barbell bench press", 2);
    next();
    tick("dumbbell incline press", 1); // never done before: starts at 8 kg
    fireEvent.click(screen.getByRole("button", { name: "Finish workout" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toEqual({
      type: "workout_log",
      sessionId: "push",
      exercises: [
        { exerciseId: "0025", name: "barbell bench press", sets: [{ reps: 9, weightKg: 60 }, { reps: 9, weightKg: 60 }] },
        { exerciseId: "0314", name: "dumbbell incline press", sets: [{ reps: 8, weightKg: 8 }] },
      ],
    });
  });
  it("a free workout has no session id", async () => {
    const { onSubmit } = setup({ day: SUN });
    fireEvent.click(screen.getByRole("button", { name: "Add exercise" }));
    fireEvent.change(screen.getByLabelText("Search exercises"), { target: { value: "barbell bench press" } });
    fireEvent.click(screen.getByRole("button", { name: "Add barbell bench press" }));
    tick("barbell bench press", 1);
    fireEvent.click(screen.getByRole("button", { name: "Finish workout" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect((onSubmit.mock.calls[0][0] as { sessionId?: string }).sessionId).toBeUndefined();
  });
  it("clears the saved draft once accepted, and keeps it with the reason when refused", async () => {
    const { onSubmit } = setup();
    onSubmit.mockResolvedValueOnce("Log at least 8 sets");
    tick("barbell bench press", 1);
    fireEvent.click(screen.getByRole("button", { name: "Finish workout" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Log at least 8 sets");
    expect(window.localStorage.getItem("gym-draft:test")).not.toBeNull();
    expect(rows()[0].getAttribute("data-done")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Finish workout" }));
    await waitFor(() => expect(window.localStorage.getItem("gym-draft:test")).toBeNull());
  });
});

describe("personal records", () => {
  it("shows a badge while you log a set that beats your best, and not for a lower one", () => {
    setup({ history: [BENCH_LAST] });
    expect(screen.queryByTestId("pr-badge")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Increase barbell bench press set 1 weight" }));
    tick("barbell bench press", 1);
    expect(screen.getByTestId("pr-badge")).toHaveTextContent("New personal record");
    tick("barbell bench press", 1); // untick
    fireEvent.click(screen.getByRole("button", { name: "Decrease barbell bench press set 1 weight" }));
    fireEvent.click(screen.getByRole("button", { name: "Decrease barbell bench press set 1 weight" }));
    tick("barbell bench press", 1);
    expect(screen.queryByTestId("pr-badge")).not.toBeInTheDocument();
  });
});

describe("screen wake lock", () => {
  const sentinel = () => ({ release: vi.fn().mockResolvedValue(undefined), addEventListener: vi.fn() });
  const install = (request: unknown) => Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request } });

  it("keeps the screen on while the workout is open, and lets go when it closes", async () => {
    const s = sentinel();
    const request = vi.fn().mockResolvedValue(s);
    install(request);
    const { unmount } = setup();
    await waitFor(() => expect(screen.getByTestId("wake-state")).toHaveTextContent("Screen stays on"));
    expect(request).toHaveBeenCalledWith("screen");
    unmount();
    expect(s.release).toHaveBeenCalled();
  });
  it("asks again when you come back to the page, because browsers drop the lock when it is hidden", async () => {
    const request = vi.fn().mockResolvedValue(sentinel());
    install(request);
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    setup();
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  });
  it("does not ask while the page is hidden", async () => {
    const request = vi.fn().mockResolvedValue(sentinel());
    install(request);
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    setup();
    await act(async () => {});
    expect(request).not.toHaveBeenCalled();
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  });
  it("still works if the browser refuses the lock", async () => {
    install(vi.fn().mockRejectedValue(new Error("denied")));
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    setup();
    await act(async () => {});
    expect(screen.getByRole("button", { name: "Finish workout" })).toBeInTheDocument();
  });
  it("says so, inside the tips, when the browser cannot keep the screen on", () => {
    setup();
    expect(screen.getByTestId("wake-state")).toHaveTextContent(/cannot keep it on/);
  });
});
