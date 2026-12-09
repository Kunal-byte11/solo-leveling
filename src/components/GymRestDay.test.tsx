import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState, type ReactNode } from "react";
import { PlayerProvider, usePlayer } from "./PlayerProvider";
import { QuestsView } from "./QuestsView";
import { FakeStorage } from "@/test/fake-storage";
import { validProofFor } from "@/test/proofs";
import { createPlayer, buildWeekReview, type PlayerState } from "@/lib/engine";
import { starterRoutine } from "@/lib/gym/starters";
import { CORE_SLUGS, generateDailyQuests } from "@/lib/quests/templates";

// Sunday is the rest day in the starter Push / Pull / Legs plan. Monday is Push.
const SUN = "2026-03-15";
const MON = "2026-03-16";
const REST_UUID = "11111111-1111-4111-8111-111111111111";

/** Buttons that finish a quest with valid proof, so a test does not depend on filling forms. */
function Driver() {
  const { quests, completeQuest, player } = usePlayer();
  const [last, setLast] = useState("none");
  return (
    <div>
      {quests.map((q) => (
        <button
          key={q.id}
          data-testid={`do-${q.slug}`}
          onClick={() => void completeQuest(q.id, validProofFor(q)).then((r) => setLast(`${q.slug}: ${JSON.stringify(r)}`))}
        >
          do {q.slug}
        </button>
      ))}
      <output data-testid="last">{last}</output>
      <output data-testid="streak">{player.streak.current}</output>
      <output data-testid="best">{player.streak.best}</output>
      <output data-testid="dis">{player.stats.dis}</output>
      <output data-testid="str">{player.stats.str}</output>
      <output data-testid="tokens">{player.rest.tokensLeft}</output>
      <output data-testid="restdays">{player.rest.days.length}</output>
    </div>
  );
}

function mount(storage: FakeStorage, extra: ReactNode = null) {
  return render(
    <PlayerProvider storage={storage}>
      <QuestsView />
      <Driver />
      {extra}
    </PlayerProvider>,
  );
}

function store(day: string, over: Partial<PlayerState> = {}) {
  vi.setSystemTime(new Date(`${day}T12:00:00`));
  const s = new FakeStorage({ ...createPlayer(), level: 1, xp: 0, lastCheckedDay: addDay(day, -1), ...over });
  s.routine = starterRoutine("ppl", REST_UUID);
  return s;
}
const addDay = (d: string, n: number) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + n)).toISOString().slice(0, 10);
const cards = () => screen.getAllByRole("button").filter((b) => b.hasAttribute("data-state"));
const finish = async (slug: string) => {
  fireEvent.click(screen.getByTestId(`do-${slug}`));
  // If it never completes, say what completeQuest answered instead of timing out silently.
  await Promise.race([
    waitFor(() => expect(screen.getByTestId("last")).not.toHaveTextContent("none")),
    new Promise((r) => setTimeout(r, 4000)),
  ]);
  const answer = screen.getByTestId("last").textContent ?? "";
  if (/"ok":false/.test(answer)) throw new Error(`completeQuest refused: ${answer}`);
  await waitFor(() => expect(cards().find((c) => c.textContent?.includes(slug === "ai" ? "AI:" : slug === "english" ? "English:" : slug === "run" ? "Running:" : slug === "dsa" ? "DSA:" : "Gym:"))).toHaveAttribute("data-state", "done"));
};
const FOUR = ["dsa", "ai", "english", "run"];
// <output> elements are role "status" too, so find the Gate banner by its own attribute.
const gate = () => screen.getAllByRole("status").find((e) => e.hasAttribute("data-open"))!;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  window.localStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe("on a rest day in the routine", () => {
  it("creates the gym quest as optional, and as required on a training day", async () => {
    const rest = store(SUN);
    mount(rest);
    await waitFor(() => expect(cards()).toHaveLength(6));
    expect(rest.ensureCalls[0].opts.gymRest).toBe(true);
    const gym = rest.quests.find((q) => q.slug === "gym")!;
    expect(gym).toMatchObject({ required: false, title: "Gym: rest day (optional workout)" });
    expect(within(cards()[4]).getByText("Optional")).toBeInTheDocument();
    expect(within(cards()[4]).queryByText("Bonus")).not.toBeInTheDocument();
  });
  it("a training day's gym quest is required, with no Optional tag", async () => {
    const day = store(MON);
    mount(day);
    await waitFor(() => expect(cards()).toHaveLength(6));
    expect(day.ensureCalls[0].opts.gymRest).toBe(false);
    expect(day.quests.find((q) => q.slug === "gym")?.required).toBe(true);
    expect(within(cards()[4]).queryByText("Optional")).not.toBeInTheDocument();
  });
  it("no routine means no rest day: the gym quest stays required", async () => {
    const s = store(SUN);
    s.routine = null;
    mount(s);
    await waitFor(() => expect(cards()).toHaveLength(6));
    expect(s.ensureCalls[0].opts.gymRest).toBe(false);
    expect(s.quests.find((q) => q.slug === "gym")?.required).toBe(true);
  });

  describe("TODAY and the Gate", () => {
    it("counts the four required quests only, so TODAY reads x/4, and the gym quest never changes it", async () => {
      mount(store(SUN));
      await waitFor(() => expect(cards()).toHaveLength(6));
      expect(screen.getByText("0/4")).toBeInTheDocument();
      expect(gate()).toHaveAttribute("data-open", "false");
      for (const slug of FOUR) await finish(slug);
      expect(screen.getByText("4/4")).toBeInTheDocument();
      await finish("gym");
      expect(screen.getByText("4/4")).toBeInTheDocument(); // still 4/4, not 5/4
      expect(screen.queryByText(/5\/4|5\/5/)).not.toBeInTheDocument();
    });
    it("opens the Gate once the four required quests are done, with the gym quest untouched", async () => {
      mount(store(SUN));
      await waitFor(() => expect(cards()).toHaveLength(6));
      for (const slug of FOUR) await finish(slug);
      expect(gate()).toHaveAttribute("data-open", "true");
      expect(gate()).toHaveTextContent(/Gate open/);
      expect(cards()[4]).toHaveAttribute("data-state", "todo");
    });
    it("doing the gym quest alone does not open the Gate", async () => {
      mount(store(SUN));
      await waitFor(() => expect(cards()).toHaveLength(6));
      await finish("gym");
      expect(gate()).toHaveAttribute("data-open", "false");
      expect(screen.getByText("0/4")).toBeInTheDocument();
    });
    it("never marks the optional gym quest as the next one to do", async () => {
      mount(store(SUN));
      await waitFor(() => expect(cards()).toHaveLength(6));
      for (const slug of FOUR) await finish(slug);
      expect(cards().filter((c) => c.getAttribute("data-state") === "next")).toHaveLength(0);
    });
    it("on a training day the gym quest does count: TODAY reads x/5", async () => {
      mount(store(MON));
      await waitFor(() => expect(cards()).toHaveLength(6));
      expect(screen.getByText("0/5")).toBeInTheDocument();
    });
  });

  describe("streaks", () => {
    const streak3 = { streak: { current: 3, best: 3, lastCompleteDay: "2026-03-14", forgiveAvailable: true } };
    it("the four required quests advance the streak, even though the gym quest is not done", async () => {
      const s = store(SUN, streak3);
      mount(s);
      await waitFor(() => expect(cards()).toHaveLength(6));
      for (const slug of FOUR) await finish(slug);
      await waitFor(() => expect(screen.getByTestId("streak")).toHaveTextContent("4"));
      expect(s.player.streak).toMatchObject({ current: 4, best: 4, lastCompleteDay: SUN, forgiveAvailable: true });
    });
    it("doing the gym quest afterwards neither adds a day nor adds Discipline", async () => {
      const s = store(SUN, streak3);
      mount(s);
      await waitFor(() => expect(cards()).toHaveLength(6));
      for (const slug of FOUR) await finish(slug);
      const dis = screen.getByTestId("dis").textContent;
      await finish("gym");
      expect(screen.getByTestId("streak")).toHaveTextContent("4");
      expect(screen.getByTestId("dis")).toHaveTextContent(dis!);
      expect(screen.getByTestId("str")).toHaveTextContent("11"); // the gym quest still trains Strength
    });
    it("the gym quest alone does not touch the streak", async () => {
      const s = store(SUN, streak3);
      mount(s);
      await waitFor(() => expect(cards()).toHaveLength(6));
      await finish("gym");
      expect(screen.getByTestId("streak")).toHaveTextContent("3");
      expect(s.player.streak.lastCompleteDay).toBe("2026-03-14");
    });
    it("skipping the optional gym quest on a rest day does not break the run, so the next day continues it", async () => {
      const s = store(SUN, streak3);
      mount(s);
      await waitFor(() => expect(cards()).toHaveLength(6));
      for (const slug of FOUR) await finish(slug);
      expect(s.player.streak.current).toBe(4);
      // Next morning: yesterday is settled, nothing is charged, and the run carries on.
      vi.setSystemTime(new Date(`${MON}T09:00:00`));
      const next = new FakeStorage(s.player);
      next.routine = s.routine;
      next.quests = [...s.quests];
      next.events = [...s.events];
      next.completions = [...s.completions];
      mount(next);
      await waitFor(() => expect(next.ensureCalls.length).toBeGreaterThan(0));
      expect(next.penaltyCalls).toEqual([]);
      expect(next.player.streak.current).toBe(4);
    });
  });

  describe("penalties", () => {
    it("charges nothing for a rest day when the four required quests were done and the gym quest was not", async () => {
      const s = store(MON, { xp: 100, lastCheckedDay: "2026-03-14" });
      s.seedDay(SUN, 4, 1, { gymRest: true });
      mount(s);
      await waitFor(() => expect(cards().length).toBeGreaterThan(0));
      expect(s.penaltyCalls).toEqual([]);
      expect(s.player.xp).toBe(100);
      expect(screen.queryByText("[ Penalty ]")).not.toBeInTheDocument();
    });
    it("charges only for the required quests that were missed, never for the optional gym quest", async () => {
      const s = store(MON, { xp: 100, lastCheckedDay: "2026-03-14" });
      s.seedDay(SUN, 3, 1, { gymRest: true }); // 3 of the 4 required done, gym untouched
      mount(s);
      await screen.findByText("[ Penalty ]");
      expect(s.penaltyCalls).toEqual([{ day: SUN, xpLost: 15 }]); // one missed quest, not two
      expect(s.player.xp).toBe(85);
    });
    it("a rest day with nothing done is charged for the four required quests, capped, not five", async () => {
      const s = store(MON, { xp: 100, lastCheckedDay: "2026-03-14" });
      s.seedDay(SUN, 0, 1, { gymRest: true });
      mount(s);
      await screen.findByText("[ Penalty ]");
      expect(s.penaltyCalls).toEqual([{ day: SUN, xpLost: 45 }]); // 4 x 15 = 60, capped at 45
    });
    it("does not charge for a rest day for being optional alone: the same day on a training day would", async () => {
      const train = store("2026-03-17", { xp: 100, lastCheckedDay: "2026-03-15" });
      train.seedDay(MON, 4, 1); // Monday is a training day: gym required and missed
      mount(train);
      await screen.findByText("[ Penalty ]");
      expect(train.penaltyCalls).toEqual([{ day: MON, xpLost: 15 }]);
    });
  });

  describe("rest tokens", () => {
    it("are not used up by a routine rest day, and the day is not recorded as a token day", async () => {
      const s = store(SUN);
      mount(s);
      await waitFor(() => expect(cards()).toHaveLength(6));
      expect(screen.getByTestId("tokens")).toHaveTextContent("2");
      for (const slug of FOUR) await finish(slug);
      await finish("gym");
      expect(screen.getByTestId("tokens")).toHaveTextContent("2");
      expect(screen.getByTestId("restdays")).toHaveTextContent("0");
      expect(s.player.rest).toMatchObject({ tokensLeft: 2, days: [] });
    });
    it("the Gate is not the token banner: a routine rest day is not a token rest day", async () => {
      mount(store(SUN));
      await waitFor(() => expect(cards()).toHaveLength(6));
      expect(gate()).not.toHaveTextContent(/Rest day\. No penalty/);
      expect(screen.getByText(/2 left this month/)).toBeInTheDocument();
    });
    it("a token can still be spent on a routine rest day, and costs exactly one", async () => {
      const s = store(SUN);
      mount(s);
      await waitFor(() => expect(cards()).toHaveLength(6));
      fireEvent.click(screen.getByRole("button", { name: "Use a rest token" }));
      await waitFor(() => expect(screen.getByTestId("tokens")).toHaveTextContent("1"));
      expect(s.player.rest.days).toEqual([SUN]);
    });
  });
});

describe("the weekly review", () => {
  const q = (day: string, slug: string, required: boolean, completed: boolean) => ({ day, slug, required, completed });
  const week = ["2026-03-09", "2026-03-10", "2026-03-11", "2026-03-12", "2026-03-13", "2026-03-14"];

  it("leaves the optional rest-day gym quest out of the goals, so it never shows as slipped", () => {
    // Monday to Saturday: everything done. Sunday (rest day): the four required done, the optional gym quest not.
    const quests = [
      ...week.flatMap((d) => generateDailyQuests(d, 1).map((x) => q(d, x.slug, x.required, x.required))),
      ...generateDailyQuests(SUN, 1, { gymRest: true }).map((x) => q(SUN, x.slug, x.required, x.required)),
    ];
    const r = buildWeekReview("2026-03-09", MON, quests, [], [], CORE_SLUGS);
    const sunday = r.days.find((d) => d.day === SUN)!;
    expect(sunday).toMatchObject({ complete: true, missed: false, required: 4 });
    expect(r.completeDays).toBe(7);
    expect(r.goals.find((g) => g.slug === "gym")).toEqual({ slug: "gym", done: 6, total: 6 }); // six training days, not seven
    expect(r.goals.find((g) => g.slug === "dsa")).toEqual({ slug: "dsa", done: 7, total: 7 });
    expect(r.slipped).toEqual([]);
  });
  it("a missed gym quest on a TRAINING day does show as slipped", () => {
    const quests = generateDailyQuests("2026-03-09", 1).map((x) => q("2026-03-09", x.slug, x.required, x.required && x.slug !== "gym"));
    const r = buildWeekReview("2026-03-09", "2026-03-10", quests, [], [], CORE_SLUGS);
    expect(r.slipped).toEqual([{ slug: "gym", missed: 1 }]);
  });
});
