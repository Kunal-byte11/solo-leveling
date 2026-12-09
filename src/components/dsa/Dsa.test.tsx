import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlayerProvider } from "../PlayerProvider";
import { QuestsView } from "../QuestsView";
import { TrackerView } from "../TrackerView";
import { FakeStorage } from "@/test/fake-storage";
import { createPlayer } from "@/lib/engine";
import type { DsaRow } from "@/lib/dsa/attempts";
import { DSA_DAILY_RESULTS, DSA_MIN_MINUTES, DSA_SHORT_MIN_MINUTES, type DsaResult, type DsaSlot } from "@/lib/dsa/config";
import { dsaView } from "@/lib/dsa/state";
import { problemLink } from "@/lib/dsa/links";
import { nextUnsolved, orderedProblems } from "@/lib/dsa/order";
import { dsaTimerKey } from "@/lib/dsa/timer";
import { DSA_ROADMAP, findItem } from "@/lib/roadmap";

const TODAY = "2026-03-11";
const YESTERDAY = "2026-03-10";
const ids = (n: number, solved: string[] = []) => nextUnsolved(DSA_ROADMAP, new Set(solved), new Map(), n).map((p) => p.item.id);
const titleOf = (id: string) => findItem(DSA_ROADMAP, id)!.item.title;
const row = (problemId: string, day: string, result: DsaRow["result"] = "alone", slot?: DsaSlot): DsaRow => ({ problemId, day, result, minutes: 12, skipped: false, ...(slot ? { slot } : {}) });

function store(over: { rows?: DsaRow[]; v7?: boolean } = {}) {
  vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
  const s = new FakeStorage({ ...createPlayer(), lastCheckedDay: YESTERDAY });
  s.dsaRows = over.rows ?? [];
  s.v7 = over.v7 ?? true;
  return s;
}
const mount = (s: FakeStorage, extra: React.ReactNode = null) =>
  render(
    <PlayerProvider storage={s}>
      <QuestsView />
      {extra}
    </PlayerProvider>,
  );
const cards = () => screen.getAllByRole("button").filter((b) => b.hasAttribute("data-state"));
const dsaCard = () => cards()[0];
const redoCard = () => cards()[5];
const dialog = () => screen.getByRole("dialog");
const timerOf = (id: string) => JSON.parse(window.localStorage.getItem(dsaTimerKey(id)) ?? "null");
/** Saves a timer as if the problem had been opened and worked on for `minutes`. */
const work = (id: string, minutes: number, opened = true) =>
  window.localStorage.setItem(dsaTimerKey(id), JSON.stringify({ accumulatedMs: minutes * 60_000, startedAt: null, opened }));
const result = (label: RegExp | string) => screen.getByRole("button", { name: typeof label === "string" ? new RegExp(`^${label}`) : label });
const loaded = async () => waitFor(() => expect(cards()).toHaveLength(6));
const openDsa = async () => {
  await loaded();
  fireEvent.click(dsaCard());
  await screen.findByRole("dialog");
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  window.localStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe("(2) the DSA quest card shows the problem, an Open problem link and a timer", () => {
  it("shows the current problem, with its topic", async () => {
    const [a] = ids(1);
    mount(store());
    await loaded();
    const li = dsaCard().closest("li")!;
    expect(li).toHaveTextContent(titleOf(a));
    expect(li).toHaveTextContent(findItem(DSA_ROADMAP, a)!.topic.title);
  });
  it("has an Open problem link that opens a new tab, safely", async () => {
    const [a] = ids(1);
    mount(store());
    await loaded();
    const link = within(dsaCard().closest("li")!).getByRole("link", { name: /Open problem/ });
    expect(link).toHaveAttribute("href", findItem(DSA_ROADMAP, a)!.item.url);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toMatch(/noopener/);
    expect(link.getAttribute("rel")).toMatch(/noreferrer/);
  });
  it("shows a timer that starts at zero out of ten minutes", async () => {
    mount(store());
    await loaded();
    expect(screen.getByTestId("dsa-card-timer")).toHaveTextContent("00:00:00");
  });
  it("opening the link from the card marks it opened and starts the timer", async () => {
    const [a] = ids(1);
    mount(store());
    await loaded();
    expect(timerOf(a)).toBeNull();
    fireEvent.click(within(dsaCard().closest("li")!).getByRole("link", { name: /Open problem/ }));
    expect(timerOf(a)).toMatchObject({ opened: true, startedAt: expect.any(Number) });
  });
  it("also counts a middle-click as opening it", async () => {
    const [a] = ids(1);
    mount(store());
    await loaded();
    fireEvent(within(dsaCard().closest("li")!).getByRole("link", { name: /Open problem/ }), new MouseEvent("auxclick", { bubbles: true, button: 1 }));
    expect(timerOf(a)?.opened).toBe(true);
  });
  it("disappears from the card once the quest is done", async () => {
    mount(store({ rows: ids(DSA_DAILY_RESULTS).map((id) => row(id, TODAY, "alone", "new")) }));
    await waitFor(() => expect(dsaCard()).toHaveAttribute("data-state", "done"));
    expect(screen.queryByTestId("dsa-card-line")).not.toBeInTheDocument();
  });
});

describe("(3) no text inputs: tap one result", () => {
  it("has no text box, text area or typed field anywhere in the DSA dialog", async () => {
    mount(store());
    await openDsa();
    expect(dialog().querySelectorAll("textarea")).toHaveLength(0);
    expect(dialog().querySelectorAll('input:not([type="checkbox"]):not([type="radio"])')).toHaveLength(0);
    expect(within(dialog()).queryAllByRole("textbox")).toHaveLength(0);
    expect(within(dialog()).queryAllByRole("checkbox")).toHaveLength(0);
  });
  it("offers exactly three result buttons, named as asked", async () => {
    mount(store());
    await openDsa();
    const group = within(dialog()).getByRole("group", { name: "How did it go?" });
    expect(within(group).getAllByRole("button").map((b) => b.textContent?.replace(/\d+% XP$/, ""))).toEqual(["Solved alone", "Solved with hints", "Saw the solution"]);
  });
  it("shows what each result is worth: 100%, 75% and 60%", async () => {
    mount(store());
    await openDsa();
    expect(result("Solved alone")).toHaveTextContent("100% XP");
    expect(result("Solved with hints")).toHaveTextContent("75% XP");
    expect(result("Saw the solution")).toHaveTextContent("60% XP");
  });
});

describe("(5) the result buttons wait for the link and the minimum time: 5 minutes for Saw the solution, 10 for the others", () => {
  const names = ["Solved alone", "Solved with hints", "Saw the solution"];
  const states = () => names.map((n) => result(n).hasAttribute("disabled"));
  it("are all disabled at the start", async () => {
    mount(store());
    await openDsa();
    expect(states()).toEqual([true, true, true]);
    expect(screen.getByTestId("gate-note")).toHaveTextContent("Open the problem to start the timer.");
  });
  it("stay disabled just under five minutes", async () => {
    const [a] = ids(1);
    work(a, DSA_SHORT_MIN_MINUTES - 1);
    mount(store());
    await openDsa();
    expect(states()).toEqual([true, true, true]);
    expect(screen.getByTestId("gate-note")).toHaveTextContent("Saw the solution unlocks in 01:00. Solved alone and Solved with hints unlock in 06:00.");
  });
  it("turns on only Saw the solution at five minutes", async () => {
    const [a] = ids(1);
    work(a, DSA_SHORT_MIN_MINUTES);
    mount(store());
    await openDsa();
    expect(states()).toEqual([true, true, false]);
    expect(screen.getByTestId("gate-note")).toHaveTextContent("Solved alone and Solved with hints unlock in 05:00.");
  });
  it("keeps Solved alone and Solved with hints off until ten minutes, however close", async () => {
    const [a] = ids(1);
    work(a, DSA_MIN_MINUTES - 1);
    mount(store());
    await openDsa();
    expect(states()).toEqual([true, true, false]);
    expect(screen.getByTestId("gate-note")).toHaveTextContent("Solved alone and Solved with hints unlock in 01:00.");
  });
  it("stay disabled when the time has run but the link was never opened", async () => {
    const [a] = ids(1);
    work(a, 30, false);
    mount(store());
    await openDsa();
    expect(states()).toEqual([true, true, true]);
    expect(screen.getByTestId("gate-note")).toHaveTextContent("Open the problem to start the timer.");
  });
  it("all three are on once it was opened and ten minutes are worked", async () => {
    const [a] = ids(1);
    work(a, DSA_MIN_MINUTES);
    mount(store());
    await openDsa();
    expect(states()).toEqual([false, false, false]);
    expect(screen.getByTestId("gate-note")).toHaveTextContent("Pick how it went.");
  });
  it("a disabled button saves nothing when clicked", async () => {
    const s = store();
    mount(s);
    await openDsa();
    fireEvent.click(result("Saw the solution"));
    expect(s.dsaRows).toEqual([]);
  });
  it("opening the link from the dialog starts the clock and shows the countdown", async () => {
    mount(store());
    await openDsa();
    fireEvent.click(within(dialog()).getByRole("link", { name: /Open problem/ }));
    expect(screen.getByTestId("gate-note")).toHaveTextContent(/Saw the solution unlocks in 05:00\./);
    expect(screen.getByTestId("gate-note")).toHaveTextContent(/Solved alone and Solved with hints unlock in 10:00\./);
    expect(states()).toEqual([true, true, true]);
  });
  it("is blocked at the database too: 10 minutes for alone and hints, 5 for solution and memory", async () => {
    const s = store();
    const log = (problemId: string, result: DsaResult, minutes: number, slot: DsaSlot = "redo") => s.logDsaResult({ problemId, day: TODAY, result, minutes, slot });
    expect((await log("dsa-30", "alone", DSA_MIN_MINUTES - 1)).ok).toBe(false);
    expect((await log("dsa-30", "hints", DSA_MIN_MINUTES - 1)).ok).toBe(false);
    expect((await log("dsa-30", "alone", DSA_MIN_MINUTES)).ok).toBe(true);
    expect((await log("dsa-31", "solution", DSA_SHORT_MIN_MINUTES - 1)).ok).toBe(false);
    expect((await log("dsa-31", "solution", DSA_SHORT_MIN_MINUTES)).ok).toBe(true);
    expect((await log("dsa-32", "memory", DSA_SHORT_MIN_MINUTES - 1)).ok).toBe(false);
    expect((await log("dsa-32", "memory", DSA_SHORT_MIN_MINUTES)).ok).toBe(true);
    expect((await log("dsa-33", "memory", 20, "new")).ok).toBe(false);
  });
});
describe("(4) the timer is built from clock times, so it survives a reload", () => {
  it("shows the time already worked after a reload, while it was running", async () => {
    const [a] = ids(1);
    const s = store(); // sets the clock first, so "now" below is the test's now
    window.localStorage.setItem(dsaTimerKey(a), JSON.stringify({ accumulatedMs: 60_000, startedAt: Date.now() - 4 * 60_000, opened: true }));
    mount(s);
    await loaded();
    expect(screen.getByTestId("dsa-card-timer")).toHaveTextContent("00:05:00"); // 1 minute banked + 4 running
  });
  it("keeps whether the link was opened", async () => {
    const [a] = ids(1);
    window.localStorage.setItem(dsaTimerKey(a), JSON.stringify({ accumulatedMs: 0, startedAt: null, opened: true }));
    mount(store());
    await openDsa();
    expect(screen.getByTestId("gate-note")).toHaveTextContent(/unlock in 10:00/);
  });
  it("counts the time the page was closed, because it is a start time and not a counter", async () => {
    const [a] = ids(1);
    const s = store();
    window.localStorage.setItem(dsaTimerKey(a), JSON.stringify({ accumulatedMs: 0, startedAt: Date.now() - 11 * 60_000, opened: true }));
    mount(s);
    await openDsa();
    expect(result("Solved alone")).toBeEnabled();
  });
  it("pauses and resumes without losing time", async () => {
    const [a] = ids(1);
    const s = store();
    window.localStorage.setItem(dsaTimerKey(a), JSON.stringify({ accumulatedMs: 0, startedAt: Date.now() - 3 * 60_000, opened: true }));
    mount(s);
    await openDsa();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Pause" }));
    expect(timerOf(a)).toMatchObject({ startedAt: null, accumulatedMs: 3 * 60_000, opened: true });
    fireEvent.click(within(dialog()).getByRole("button", { name: "Resume" }));
    expect(timerOf(a).startedAt).not.toBeNull();
    expect(timerOf(a).accumulatedMs).toBe(3 * 60_000);
  });
  it("starts a fresh timer for each problem, and clears it once the result is saved", async () => {
    const [a, b] = ids(2);
    work(a, 12);
    mount(store());
    await openDsa();
    fireEvent.click(result("Solved alone"));
    await waitFor(() => expect(timerOf(a)).toBeNull());
    expect(timerOf(b)).toBeNull();
  });
  it("ignores a damaged saved timer", async () => {
    const [a] = ids(1);
    window.localStorage.setItem(dsaTimerKey(a), "{not json");
    mount(store());
    await loaded();
    expect(screen.getByTestId("dsa-card-timer")).toHaveTextContent("00:00:00");
  });
});

describe("(3 of the notes) each result is saved at once; the fifth completes the quest", () => {
  const today = (n: number, result: DsaResult = "alone") => ids(n).map((id) => row(id, TODAY, result, "new"));
  it("saves the first result immediately, before anything else, and does not finish the quest", async () => {
    const [a] = ids(1);
    const s = store();
    work(a, 14);
    mount(s);
    await openDsa();
    expect(s.dsaRows).toEqual([]);
    fireEvent.click(result("Solved with hints"));
    await waitFor(() => expect(s.dsaRows).toHaveLength(1));
    expect(s.dsaRows[0]).toMatchObject({ problemId: a, day: TODAY, result: "hints", minutes: 14, skipped: false, slot: "new" });
    expect(dsaCard()).toHaveAttribute("data-state", "next");
    expect(s.completions).toHaveLength(0);
    expect(screen.getByTestId("just-logged")).toHaveTextContent("Solved with hints");
  });
  it("does not finish the quest at two results, or at four", async () => {
    for (const n of [2, 4]) {
      const s = store({ rows: today(n) });
      const { unmount } = mount(s);
      await loaded();
      expect(dsaCard()).toHaveAttribute("data-state", "next");
      expect(s.completions).toHaveLength(0);
      unmount();
    }
  });
  it("completes the quest when the fifth result is saved, with XP from the results, once", async () => {
    const five = ids(5);
    const s = store({ rows: today(4) });
    work(five[4], 15);
    mount(s);
    await openDsa();
    expect(screen.getByTestId("dsa-title")).toHaveTextContent(titleOf(five[4]));
    fireEvent.click(result("Solved with hints"));
    await waitFor(() => expect(dsaCard()).toHaveAttribute("data-state", "done"));
    expect(s.dsaRows.map((r) => [r.problemId, r.result])).toEqual([...five.slice(0, 4).map((id) => [id, "alone"]), [five[4], "hints"]]);
    expect(s.completions).toHaveLength(1);
    expect(s.events).toHaveLength(1);
    expect(s.events[0]).toMatchObject({ amount: 38, reason: "quest" }); // 40 x average(4 x 100%, 75%) = 38
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(); // the dialog closes itself
  });
  it("pays 40, 30 or 24 XP for five results of the same kind", async () => {
    for (const [label, key, want] of [["Solved alone", "alone", 40], ["Solved with hints", "hints", 30], ["Saw the solution", "solution", 24]] as const) {
      const five = ids(5);
      const s = store({ rows: today(4, key) });
      work(five[4], 12);
      const { unmount } = mount(s);
      await openDsa();
      fireEvent.click(result(label));
      await waitFor(() => expect(s.events).toHaveLength(1));
      expect(s.events[0].amount, label).toBe(want);
      unmount();
      window.localStorage.clear();
    }
  });
  it("stores the finished proof with five results and minutes and no typed text", async () => {
    const five = ids(5);
    const s = store({ rows: today(4) });
    work(five[4], 12);
    mount(s);
    await openDsa();
    fireEvent.click(result("Solved alone"));
    await waitFor(() => expect(s.completions).toHaveLength(1));
    const proof = s.completions[0].proof as { problems: Record<string, unknown>[] };
    expect(proof.problems.map((p) => p.problemId)).toEqual(five);
    expect(proof.problems.every((p) => p.result === "alone" && p.minutes !== undefined && p.approach === undefined)).toBe(true);
  });
  it("finishes a quest whose five results were saved earlier but never completed (for example, offline)", async () => {
    const s = store({ rows: today(5) });
    mount(s);
    await waitFor(() => expect(dsaCard()).toHaveAttribute("data-state", "done"));
    expect(s.completions).toHaveLength(1);
    expect(s.events).toHaveLength(1);
  });
  it("does not award the quest twice if the screen reloads afterwards", async () => {
    const s = store({ rows: today(5) });
    const first = mount(s);
    await waitFor(() => expect(s.completions).toHaveLength(1));
    first.unmount();
    mount(s);
    await loaded();
    expect(s.completions).toHaveLength(1);
    expect(s.events).toHaveLength(1);
  });
  it("the same problem cannot be logged twice on one day", async () => {
    const s = store();
    expect((await s.logDsaResult({ problemId: "dsa-30", day: TODAY, result: "alone", minutes: 12, slot: "new" })).ok).toBe(true);
    expect(await s.logDsaResult({ problemId: "dsa-30", day: TODAY, result: "hints", minutes: 12, slot: "new" })).toMatchObject({ ok: false, code: "duplicate" });
    expect(s.dsaRows).toHaveLength(1);
  });
  it("a refused result shows why, and the buttons stay usable", async () => {
    const [a] = ids(1);
    const s = store({ rows: [] });
    work(a, 12);
    mount(s);
    await openDsa();
    s.logDsaResult = async () => ({ ok: false, code: "failed", error: "Network down" });
    fireEvent.click(result("Solved alone"));
    expect(await within(dialog()).findByRole("alert")).toHaveTextContent("Network down");
    expect(result("Solved alone")).toBeEnabled();
  });
});
describe("(4) Next question serves the next unsolved problem, in order", () => {
  it("shows the saved result first, then the next problem in the tracker's order when tapped", async () => {
    const [a, b] = ids(2);
    work(a, 12);
    mount(store());
    await openDsa();
    expect(screen.getByTestId("dsa-title")).toHaveTextContent(titleOf(a));
    fireEvent.click(result("Solved alone"));
    await screen.findByTestId("just-logged");
    expect(screen.queryByTestId("dsa-title")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next question" }));
    expect(await screen.findByTestId("dsa-title")).toHaveTextContent(titleOf(b));
  });
  it("starts the next problem with a locked result row and a fresh timer", async () => {
    const [a] = ids(1);
    work(a, 12);
    mount(store());
    await openDsa();
    fireEvent.click(result("Solved alone"));
    fireEvent.click(await screen.findByRole("button", { name: "Next question" }));
    expect(await screen.findByTestId("gate-note")).toHaveTextContent("Open the problem to start the timer.");
    expect(result("Solved alone")).toBeDisabled();
    expect(screen.getByTestId("dsa-timer")).toHaveTextContent("00:00:00");
  });
  it("skips problems already solved, including ones from earlier days", async () => {
    const [a, b, c] = ids(3);
    mount(store({ rows: [row(a, YESTERDAY), row(b, YESTERDAY)] }));
    await openDsa();
    expect(screen.getByTestId("dsa-title")).toHaveTextContent(titleOf(c));
  });
  it("counts progress in the strip: problem 1/5, then 2/5", async () => {
    const [a] = ids(1);
    work(a, 12);
    mount(store());
    await openDsa();
    expect(screen.getByTestId("dsa-strip")).toHaveTextContent("Problem 1/5 · 0 logged today");
    fireEvent.click(result("Solved alone"));
    fireEvent.click(await screen.findByRole("button", { name: "Next question" }));
    expect(await screen.findByTestId("dsa-strip")).toHaveTextContent("Problem 2/5 · 1 logged today");
  });
  it("runs out of new problems when the whole list is done, and keeps offering redo problems", async () => {
    const all = orderedProblems(DSA_ROADMAP, new Map()).map((p) => row(p.item.id, "2026-01-05"));
    const rows = all;
    expect(dsaView(DSA_ROADMAP, [], rows, TODAY).plan.filter((p) => p.kind === "new" && p.problem)).toEqual([]);
    mount(store({ rows }));
    await openDsa();
    expect(screen.queryByRole("button", { name: "Skip this problem" })).not.toBeInTheDocument();
    expect(screen.getByTestId("slot-label")).toHaveTextContent(/^Redo from/);
  });
});
describe("(6) one Skip per day moves the problem to the end of its topic", () => {
  it("saves a skip, and serves the next problem in the same topic", async () => {
    const [a, b] = ids(2);
    const s = store();
    mount(s);
    await openDsa();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Skip this problem" }));
    await waitFor(() => expect(s.dsaRows).toHaveLength(1));
    expect(s.dsaRows[0]).toMatchObject({ problemId: a, day: TODAY, skipped: true, result: null, minutes: null });
    expect(await screen.findByTestId("dsa-title")).toHaveTextContent(titleOf(b));
  });
  it("the skipped problem is now the last in its topic", async () => {
    const [a] = ids(1);
    const s = store();
    mount(s);
    await openDsa();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Skip this problem" }));
    await waitFor(() => expect(s.dsaRows).toHaveLength(1));
    const topic = findItem(DSA_ROADMAP, a)!.topic.id;
    const order = orderedProblems(DSA_ROADMAP, new Map([[a, TODAY]])).filter((p) => p.topic.id === topic);
    expect(order.at(-1)?.item.id).toBe(a);
  });
  it("allows only one a day: the button turns off and says so", async () => {
    const s = store();
    mount(s);
    await openDsa();
    expect(screen.getByTestId("skip-note")).toHaveTextContent("1 per day");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Skip this problem" }));
    await waitFor(() => expect(within(dialog()).getByRole("button", { name: "Skip this problem" })).toBeDisabled());
    expect(screen.getByTestId("skip-note")).toHaveTextContent("Skip used today.");
  });
  it("refuses a second skip on the same day even if the button were bypassed", async () => {
    const s = store();
    expect((await s.skipDsaProblem({ problemId: "dsa-30", day: TODAY })).ok).toBe(true);
    expect(await s.skipDsaProblem({ problemId: "dsa-31", day: TODAY })).toMatchObject({ ok: false, code: "skip_used" });
    expect(s.dsaRows).toHaveLength(1);
  });
  it("allows a skip again the next day", async () => {
    const s = store({ rows: [{ problemId: "dsa-30", day: YESTERDAY, result: null, minutes: null, skipped: true }] });
    mount(s);
    await openDsa();
    expect(within(dialog()).getByRole("button", { name: "Skip this problem" })).toBeEnabled();
  });
  it("does not count a skip as a result, so it does not complete anything", async () => {
    const s = store();
    mount(s);
    await openDsa();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Skip this problem" }));
    await waitFor(() => expect(s.dsaRows).toHaveLength(1));
    expect(screen.getByTestId("dsa-strip")).toHaveTextContent("0 logged today");
    expect(s.completions).toHaveLength(0);
  });
  it("clears the skipped problem's timer", async () => {
    const [a] = ids(1);
    work(a, 5);
    mount(store());
    await openDsa();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Skip this problem" }));
    await waitFor(() => expect(timerOf(a)).toBeNull());
  });
});

describe("(7) 'Saw the solution' returns to the redo queue after seven days, and feeds the redo bonus quest", () => {
  const seen = (id: string, day: string) => row(id, day, "solution");

  it("keeps the redo quest locked until a problem is seven days old", async () => {
    mount(store({ rows: [seen("dsa-30", "2026-03-05")] })); // six days ago
    await loaded();
    expect(redoCard()).toBeDisabled();
    expect(redoCard()).toHaveTextContent("Nothing due yet");
    expect(redoCard()).toHaveTextContent("after 7 days");
  });
  it("unlocks it on the seventh day, showing which problem is due", async () => {
    mount(store({ rows: [seen("dsa-30", "2026-03-04")] }));
    await loaded();
    expect(redoCard()).toBeEnabled();
    expect(redoCard()).toHaveTextContent(`Due: ${titleOf("dsa-30")}`);
  });
  it("is never fed by a problem you solved alone or with hints", async () => {
    mount(store({ rows: [row("dsa-30", "2026-02-01", "alone"), row("dsa-31", "2026-02-01", "hints")] }));
    await loaded();
    expect(redoCard()).toBeDisabled();
  });
  it("one result completes the redo quest, and it does not count toward the daily DSA quest", async () => {
    const s = store({ rows: [seen("dsa-30", "2026-03-01")] });
    work("dsa-30", 12);
    mount(s);
    await loaded();
    fireEvent.click(redoCard());
    await screen.findByRole("dialog");
    expect(screen.getByTestId("dsa-title")).toHaveTextContent(titleOf("dsa-30"));
    expect(screen.queryByRole("button", { name: "Skip this problem" })).not.toBeInTheDocument();
    fireEvent.click(result("Solved alone"));
    await waitFor(() => expect(redoCard()).toHaveAttribute("data-state", "done"));
    expect(dsaCard()).not.toHaveAttribute("data-state", "done");
    expect(s.completions).toHaveLength(1);
    expect((s.completions[0].proof as { problems: { problemId: string }[] }).problems[0].problemId).toBe("dsa-30");
    expect(screen.getByTestId("dsa-card-line")).toBeInTheDocument(); // the DSA card still shows its problem
  });
  it("takes the problem out of the queue once redone, and the daily quest is still on its first problem", async () => {
    const s = store({ rows: [seen("dsa-30", "2026-03-01")] });
    work("dsa-30", 12);
    mount(s, <TrackerView />);
    await loaded();
    expect(screen.getByTestId("redo-queue")).toHaveTextContent("Redo queue: 1 due now, 0 waiting");
    fireEvent.click(redoCard());
    await screen.findByRole("dialog");
    fireEvent.click(result("Solved alone"));
    await waitFor(() => expect(screen.getByTestId("redo-queue")).toHaveTextContent("Redo queue: 0 due now, 0 waiting"));
  });
  it("sends it back for another seven days if you see the solution again", async () => {
    const s = store({ rows: [seen("dsa-30", "2026-03-01")] });
    work("dsa-30", 12);
    mount(s, <TrackerView />);
    await loaded();
    fireEvent.click(redoCard());
    await screen.findByRole("dialog");
    fireEvent.click(result("Saw the solution"));
    await waitFor(() => expect(s.completions).toHaveLength(1));
    await waitFor(() => expect(screen.getByTestId("redo-queue")).toHaveTextContent("Redo queue: 0 due now, 1 waiting"));
  });
  it("shows the waiting count on the Tracker", async () => {
    mount(store({ rows: [seen("dsa-30", "2026-03-01"), seen("dsa-31", "2026-03-09")] }), <TrackerView />);
    await loaded();
    expect(screen.getByTestId("redo-queue")).toHaveTextContent("Redo queue: 1 due now, 1 waiting");
  });
});

describe("(6 of the notes) problems that fall back to a video or article are flagged", () => {
  /** Rows marking every problem before `id` solved, so `id` becomes the current one. */
  const upTo = (id: string) => {
    const order = orderedProblems(DSA_ROADMAP, new Map()).map((p) => p.item.id);
    return order.slice(0, order.indexOf(id)).map((p) => row(p, "2026-01-05"));
  };
  it("flags it on the card, with what the link opens", async () => {
    mount(store({ rows: upTo("dsa-177") }));
    await loaded();
    expect(screen.getByTestId("dsa-card-fallback")).toHaveTextContent("No problem link. Opens a video.");
    const link = within(dsaCard().closest("li")!).getByRole("link", { name: /Open problem/ });
    expect(link).toHaveAttribute("href", findItem(DSA_ROADMAP, "dsa-177")!.item.videoUrl);
  });
  it("flags it in the dialog too", async () => {
    mount(store({ rows: upTo("dsa-177") }));
    await openDsa();
    expect(screen.getByTestId("fallback-flag")).toHaveTextContent("Opens a video");
  });
  it("shows no flag on a problem that has its own page", async () => {
    mount(store());
    await openDsa();
    expect(screen.queryByTestId("fallback-flag")).not.toBeInTheDocument();
    expect(problemLink(findItem(DSA_ROADMAP, ids(1)[0])!.item)!.fallback).toBe(false);
  });
});

describe("(1) the difficulty shows only where the label gave one", () => {
  const upTo = (id: string) => {
    const order = orderedProblems(DSA_ROADMAP, new Map()).map((p) => p.item.id);
    return order.slice(0, order.indexOf(id)).map((p) => row(p, "2026-01-05"));
  };
  it("shows nothing for an unrated problem", async () => {
    mount(store());
    await openDsa();
    expect(screen.queryByTestId("difficulty")).not.toBeInTheDocument();
  });
  it("shows Easy for a problem in an EASY subsection", async () => {
    const easy = DSA_ROADMAP.stages.flatMap((s) => s.topics).find((t) => t.title === "EASY")!.items.find((i) => i.kind === "practice")!;
    mount(store({ rows: upTo(easy.id) }));
    await openDsa();
    expect(screen.getByTestId("difficulty")).toHaveTextContent("Easy");
  });
});

describe("when migrations 0007 and 0008 have not been run", () => {
  it("says which files to run, and saves nothing", async () => {
    const [a] = ids(1);
    const s = store({ v7: false });
    work(a, 12);
    mount(s);
    await openDsa();
    expect(screen.getByText(/DSA results cannot be saved yet/)).toBeInTheDocument();
    expect(screen.getAllByText(/0008_dsa_holiday\.sql/, { selector: "p" }).length).toBeGreaterThanOrEqual(2); // the notice, and the note in the dialog
    expect(screen.getByTestId("gate-note")).toHaveTextContent("Run migrations 0007_dsa_progress.sql and 0008_dsa_holiday.sql to save DSA results.");
    for (const n of ["Solved alone", "Solved with hints", "Saw the solution"]) expect(result(n)).toBeDisabled();
    expect(s.dsaRows).toEqual([]);
  });
  it("leaves the rest of the app working", async () => {
    mount(store({ v7: false }));
    await loaded();
    expect(cards()).toHaveLength(6);
  });
});
describe("the holiday plan on screen: 2 new, 2 redo, 1 from memory", () => {
  const practice = DSA_ROADMAP.stages.flatMap((s) => s.topics).flatMap((t) => t.items).filter((i) => i.kind === "practice");
  const pick = (d: string | undefined) => practice.find((i) => i.difficulty === d)!.id;
  const [HARD, EASY, MED] = [pick("hard"), pick("easy"), pick("medium")];
  const UNRATED = pick(undefined);
  const DAY = { yesterday: "2026-03-10", four: "2026-03-07", eight: "2026-03-03" };
  const history = () => [
    row(HARD, DAY.yesterday, "alone", "new"),
    row(EASY, DAY.yesterday, "hints", "new"),
    row(UNRATED, DAY.yesterday, "alone", "new"),
    row(MED, DAY.four, "hints", "new"),
  ];
  const chips = () => within(screen.getByRole("group", { name: "Today's problems" })).getAllByRole("button");
  const resultNames = () => within(screen.getByRole("group", { name: "How did it go?" })).getAllByRole("button").map((b) => b.textContent?.replace(/\d+% XP$/, ""));
  const planOf = (rows: DsaRow[]) => dsaView(DSA_ROADMAP, [], rows, TODAY).plan;

  it("lists five problems to pick from, in any order", async () => {
    mount(store({ rows: history() }));
    await openDsa();
    expect(chips().map((c) => c.textContent)).toEqual([
      "1. New problem",
      "2. New problem",
      "3. Redo from yesterday",
      "4. Redo from 2 to 7 days ago",
      "5. From memory",
    ]);
    expect(chips()[0]).toHaveAttribute("aria-pressed", "true");
  });
  it("the memory slot is yesterday's hardest problem, offers four results, and has no skip", async () => {
    mount(store({ rows: history() }));
    await openDsa();
    fireEvent.click(chips()[4]);
    expect(screen.getByTestId("dsa-title")).toHaveTextContent(titleOf(HARD));
    expect(screen.getByTestId("slot-label")).toHaveTextContent("From memory: hardest of yesterday");
    expect(resultNames()).toEqual(["Solved alone", "Solved with hints", "Saw the solution", "Redid it from memory"]);
    expect(result("Redid it from memory")).toHaveTextContent("100% XP");
    expect(screen.queryByRole("button", { name: "Skip this problem" })).not.toBeInTheDocument();
  });
  it("a new problem offers three results, never 'from memory', and keeps its skip", async () => {
    mount(store({ rows: history() }));
    await openDsa();
    expect(resultNames()).toEqual(["Solved alone", "Solved with hints", "Saw the solution"]);
    expect(within(dialog()).getByRole("button", { name: "Skip this problem" })).toBeInTheDocument();
  });
  it("the redo slots are yesterday's problem that needed the most help, and one from 2 to 7 days ago", async () => {
    mount(store({ rows: history() }));
    await openDsa();
    fireEvent.click(chips()[2]);
    expect(screen.getByTestId("dsa-title")).toHaveTextContent(titleOf(EASY)); // hints beats solved alone
    fireEvent.click(chips()[3]);
    expect(screen.getByTestId("dsa-title")).toHaveTextContent(titleOf(MED));
  });
  it("saves 'Redid it from memory' after five minutes, as result memory in the memory slot", async () => {
    const s = store({ rows: history() });
    work(HARD, DSA_SHORT_MIN_MINUTES);
    mount(s);
    await openDsa();
    fireEvent.click(chips()[4]);
    expect(result("Redid it from memory")).toBeEnabled();
    expect(result("Solved alone")).toBeDisabled(); // ten minutes
    fireEvent.click(result("Redid it from memory"));
    await screen.findByTestId("just-logged");
    expect(screen.getByTestId("just-logged")).toHaveTextContent("Redid it from memory · 5 min · 100% XP");
    expect(s.dsaRows.at(-1)).toMatchObject({ problemId: HARD, day: TODAY, result: "memory", slot: "memory", minutes: 5 });
  });
  it("records a redo slot as redo, and a new problem as new", async () => {
    const s = store({ rows: history() });
    work(EASY, 12);
    mount(s);
    await openDsa();
    fireEvent.click(chips()[2]);
    fireEvent.click(result("Solved alone"));
    await waitFor(() => expect(s.dsaRows.at(-1)).toMatchObject({ problemId: EASY, slot: "redo", result: "alone" }));
  });
  it("after a result, Next question goes to the first problem still to do", async () => {
    const s = store({ rows: history() });
    work(HARD, 12);
    mount(s);
    await openDsa();
    const first = screen.getByTestId("dsa-title").textContent;
    fireEvent.click(chips()[4]); // memory first
    fireEvent.click(result("Solved alone"));
    fireEvent.click(await screen.findByRole("button", { name: "Next question" }));
    expect((await screen.findByTestId("dsa-title")).textContent).toBe(first);
    expect(screen.getByTestId("dsa-strip")).toHaveTextContent("Problem 2/5 · 1 logged today");
  });
  it("with nothing to redo, those slots serve new problems and say so, with three results and a skip", async () => {
    mount(store());
    await openDsa();
    fireEvent.click(chips()[2]);
    expect(screen.getByTestId("slot-label")).toHaveTextContent("New problem: nothing to redo");
    expect(screen.getByTestId("dsa-title")).toHaveTextContent(titleOf(ids(3)[2]));
    expect(resultNames()).toEqual(["Solved alone", "Solved with hints", "Saw the solution"]);
  });
  it("a fallback is saved as a new problem, so five of them still complete the day", async () => {
    const five = ids(5);
    const s = store({ rows: five.slice(0, 4).map((id) => row(id, TODAY, "alone", "new")) });
    work(five[4], 12);
    mount(s);
    await openDsa();
    fireEvent.click(result("Solved alone"));
    await waitFor(() => expect(dsaCard()).toHaveAttribute("data-state", "done"));
    expect(s.dsaRows.at(-1)).toMatchObject({ problemId: five[4], slot: "new" });
  });
  it("completes the quest on the fifth result of a full day: 2 new, 2 redo and 1 from memory", async () => {
    const plan = planOf(history());
    const slotRow = (n: number) => row(plan[n].problem!.item.id, TODAY, "alone", plan[n].record);
    const s = store({ rows: [...history(), slotRow(0), slotRow(1), slotRow(2), slotRow(3)] });
    work(HARD, 6);
    mount(s);
    await openDsa();
    expect(screen.getByTestId("dsa-title")).toHaveTextContent(titleOf(HARD));
    fireEvent.click(result("Redid it from memory"));
    await waitFor(() => expect(dsaCard()).toHaveAttribute("data-state", "done"));
    const proof = s.completions[0].proof as { problems: { problemId: string; result: string }[] };
    expect(proof.problems).toHaveLength(5);
    expect(proof.problems.map((p) => p.result)).toEqual(["alone", "alone", "alone", "alone", "memory"]);
    expect(new Set(proof.problems.map((p) => p.problemId)).size).toBe(5);
    expect(s.events[0].amount).toBe(40);
  });
  it("redo bonus results do not count toward the five, and offer all four results", async () => {
    const s = store({ rows: [row("dsa-30", "2026-03-01", "solution")] });
    work("dsa-30", 6);
    mount(s);
    await loaded();
    fireEvent.click(redoCard());
    await screen.findByRole("dialog");
    expect(resultNames()).toEqual(["Solved alone", "Solved with hints", "Saw the solution", "Redid it from memory"]);
    fireEvent.click(result("Redid it from memory"));
    await waitFor(() => expect(redoCard()).toHaveAttribute("data-state", "done"));
    expect(s.dsaRows.at(-1)).toMatchObject({ problemId: "dsa-30", slot: "bonus", result: "memory" });
    expect(dsaCard()).not.toHaveAttribute("data-state", "done");
  });
});
describe("the card's link buttons and timer", () => {
  it("makes Open problem and Learn this topic at least 44px tall, as bordered buttons", async () => {
    mount(store());
    await loaded();
    const line = within(dsaCard().closest("li")!);
    for (const name of [/Open problem/, /Learn this topic/]) {
      const a = line.getByRole("link", { name });
      expect(a.className, String(name)).toMatch(/min-h-\[44px\]/);
      expect(a.className, String(name)).toMatch(/\bborder\b/);
    }
  });
  it("puts the timer on its own line", async () => {
    mount(store());
    await loaded();
    const timer = within(dsaCard().closest("li")!).getByTestId("dsa-card-timer");
    expect(timer.className).toMatch(/\bbasis-full\b/);
    expect(timer.closest("a")).toBeNull();
  });
});
describe("both timer thresholds on the card", () => {
  const thresholds = () => [...screen.getByTestId("dsa-card-thresholds").children] as HTMLElement[];
  it("shows 5:00 for Saw the solution and Redid it from memory, and 10:00 for the other two", async () => {
    mount(store());
    await loaded();
    expect(thresholds().map((li) => li.textContent?.replace(/^[✓·]\s*/, ""))).toEqual([
      `${DSA_SHORT_MIN_MINUTES}:00 Saw the solution or Redid it from memory`,
      `${DSA_MIN_MINUTES}:00 Solved alone or Solved with hints`,
    ]);
  });
  it("starts with neither reached, and the timer on its own line above them", async () => {
    mount(store());
    await loaded();
    expect(thresholds().map((li) => li.dataset.reached)).toEqual(["false", "false"]);
    const line = screen.getByTestId("dsa-card-line");
    const order = [...line.children].map((c) => (c as HTMLElement).dataset.testid).filter(Boolean);
    expect(order.indexOf("dsa-card-timer")).toBeLessThan(order.indexOf("dsa-card-thresholds"));
  });
  it("ticks each one off as its time is worked: first 5, then 10", async () => {
    const [a] = ids(1);
    work(a, DSA_SHORT_MIN_MINUTES);
    mount(store());
    await loaded();
    expect(thresholds().map((li) => li.dataset.reached)).toEqual(["true", "false"]);
    expect(thresholds()[0].textContent).toMatch(/^✓/);
  });
  it("shows both reached after 10 minutes, and neither before the link was opened", async () => {
    const [a] = ids(1);
    work(a, DSA_MIN_MINUTES);
    const { unmount } = mount(store());
    await loaded();
    expect(thresholds().map((li) => li.dataset.reached)).toEqual(["true", "true"]);
    unmount();
    window.localStorage.clear();
    work(a, 30, false);
    mount(store());
    await loaded();
    expect(thresholds().map((li) => li.dataset.reached)).toEqual(["false", "false"]);
  });
});
describe("'Learn this topic' on the card", () => {
  const upTo = (id: string) => {
    const order = orderedProblems(DSA_ROADMAP, new Map()).map((p) => p.item.id);
    return order.slice(0, order.indexOf(id)).map((p) => row(p, "2026-01-05"));
  };
  it("links to the topic's own video, in a new tab", async () => {
    const [a] = ids(1);
    const topic = findItem(DSA_ROADMAP, a)!.topic;
    const video = topic.items.find((i) => i.kind === "theory" && i.videoUrl)!.videoUrl;
    mount(store());
    await loaded();
    const link = within(dsaCard().closest("li")!).getByRole("link", { name: /Learn this topic/ });
    expect(link).toHaveAttribute("href", video);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toMatch(/noopener/);
  });
  it("is left out when the topic has no video", async () => {
    const sorting = DSA_ROADMAP.stages.flatMap((s) => s.topics).find((t) => t.title === "Different types of Sorting")!;
    mount(store({ rows: upTo(sorting.items.find((i) => i.kind === "practice")!.id) }));
    await loaded();
    expect(screen.queryByTestId("learn-topic")).not.toBeInTheDocument();
    expect(screen.getByTestId("dsa-card-line")).toBeInTheDocument();
  });
});
