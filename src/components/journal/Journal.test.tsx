import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JournalView } from "./JournalView";
import { SettingsView } from "../SettingsView";
import { PlayerProvider } from "../PlayerProvider";
import { NAV_ITEMS } from "../nav-items";
import { metadata } from "@/app/settings/journal/page";
import { FakeStorage } from "@/test/fake-storage";
import { createPlayer } from "@/lib/engine";
import { hashPin } from "@/lib/journal/pin";
import { EMPTY_JOURNAL, type JournalData, type JournalEntry } from "@/lib/journal/schema";
import { WAIT_KEY } from "./WaitItOut";
import { RELOCK_AFTER_HIDDEN_SECONDS, WAIT_VIBRATION_MS } from "@/lib/journal/config";

const NOW = "2026-03-11T12:00:00";
const TODAY = "2026-03-11";
const PIN = "4821";
let lowCost: Awaited<ReturnType<typeof hashPin>>;

function store(over: { data?: Partial<JournalData>; entries?: JournalEntry[] } = {}) {
  const s = new FakeStorage({ ...createPlayer(), lastCheckedDay: "2026-03-10" });
  // A PIN is required, so every Journal has one unless a test says otherwise (pin: null).
  s.journal = { data: { ...EMPTY_JOURNAL, pin: lowCost, ...over.data }, entries: over.entries ?? [] };
  return s;
}
const mount = (s: FakeStorage, ui: React.ReactNode = <JournalView />) => render(<PlayerProvider storage={s}>{ui}</PlayerProvider>);
/** Opens the page and types the PIN, the way a person does. */
async function openJournal(s: FakeStorage) {
  const r = mount(s);
  type(await screen.findByLabelText("PIN"), PIN);
  fireEvent.click(screen.getByRole("button", { name: "Open" }));
  if (s.journal.data.startDay) await screen.findByTestId("day-count");
  return r;
}
const started = (daysAgo: number, extra: Partial<JournalData> = {}): Partial<JournalData> => {
  const d = new Date(`${TODAY}T12:00:00`);
  d.setDate(d.getDate() - daysAgo);
  return { startDay: d.toLocaleDateString("en-CA"), why: "For my family and my focus", ...extra };
};
const entry = (id: string, at: string, tags: Partial<JournalEntry["tags"]> = {}): JournalEntry => ({ id, occurredAt: at, tags: { streak: 3, ...tags } });
const five = () => ["2026-03-01T01:00:00", "2026-03-02T02:00:00", "2026-03-03T14:00:00", "2026-03-04T20:00:00", "2026-03-05T23:00:00"].map((t, i) => entry(`e${i}`, new Date(t).toISOString()));
const day = () => screen.findByTestId("day-count");
const type = (el: HTMLElement, v: string) => fireEvent.change(el, { target: { value: v } });
const hide = (state: "hidden" | "visible") => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  fireEvent(document, new Event("visibilitychange"));
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  window.localStorage.clear();
  lowCost = await hashPin(PIN, 1000);
});
afterEach(() => vi.useRealTimers());

describe("the name: nothing on screen says what it tracks", () => {
  it("is called Journal in Settings, under a neutral description, and is not in the nav", () => {
    expect(NAV_ITEMS.map((n) => n.label)).not.toContain("Journal");
    expect(NAV_ITEMS.map((n) => n.href)).not.toContain("/settings/journal");
    render(<PlayerProvider storage={store()}><SettingsView /></PlayerProvider>);
    const panel = screen.getByRole("heading", { name: "Journal" }).closest("section")!;
    expect(within(panel).getByRole("link", { name: "Open" })).toHaveAttribute("href", "/settings/journal");
    expect(panel.textContent).not.toMatch(/streak|clean|relapse|urge|addict|sober|habit/i);
  });
  it("has the plain title Journal for the page and the tab, with no count in it", async () => {
    expect(metadata.title).toBe("Journal");
    mount(store({ data: started(12) }));
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(/^Journal$/);
  });
  it("uses neutral words on every screen, including after a reset", async () => {
    await openJournal(store({ data: started(12) }));
    fireEvent.click(screen.getByRole("button", { name: "Reset count" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, reset" }));
    await screen.findByTestId("reset-message");
    expect(document.body.textContent).not.toMatch(/relapse|clean|fail|sober|addict|porn|streak|slip|shame|urge/i);
  });
});

describe("first time: a PIN is required, then the reason and start day", () => {
  const blank = () => store({ data: { pin: null } });
  const choosePin = async (pin = PIN, again = pin) => {
    type(await screen.findByLabelText("New PIN"), pin);
    type(screen.getByLabelText("New PIN again"), again);
    fireEvent.click(screen.getByRole("button", { name: "Save PIN" }));
  };
  it("asks for a PIN first, with no skip option", async () => {
    mount(blank());
    expect(await screen.findByRole("heading", { name: "Set a PIN" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /not now|skip|later|no pin/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toContain("Save PIN");
  });
  it("shows nothing else, and reads none of the content, until a PIN is chosen", async () => {
    const s = blank();
    mount(s);
    await screen.findByRole("heading", { name: "Set a PIN" });
    expect(screen.queryByLabelText(/^Why I started/)).not.toBeInTheDocument();
    expect(screen.queryByTestId("day-count")).not.toBeInTheDocument();
    expect(s.journalReads.full).toBe(0);
  });
  it("then asks for the reason and start day, and saves today as the start", async () => {
    const s = blank();
    mount(s);
    await choosePin();
    type(await screen.findByLabelText(/^Why I started/), "  To feel in control  ");
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(await day()).toHaveTextContent("Day 0");
    expect(s.journal.data).toMatchObject({ why: "To feel in control", startDay: TODAY, best: 0 });
    expect(s.journal.data.pin).not.toBeNull();
  }, 20_000);
  it("lets the start day be earlier, but not in the future", async () => {
    mount(blank());
    await choosePin();
    const date = await screen.findByLabelText("Start day");
    expect(date).toHaveAttribute("max", TODAY);
    type(date, "2026-03-20");
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/future/);
    type(date, "2026-03-01");
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(await day()).toHaveTextContent("Day 10");
  }, 20_000);
  it("saves a salted hash, never the PIN", async () => {
    const s = blank();
    mount(s);
    await choosePin();
    await screen.findByLabelText(/^Why I started/);
    const pin = s.journal.data.pin!;
    expect(pin.salt.length).toBeGreaterThan(8);
    expect(pin.hash.length).toBeGreaterThan(8);
    expect(pin.iterations).toBeGreaterThanOrEqual(100_000);
    expect(JSON.stringify(s.journal)).not.toContain(PIN);
  }, 20_000);
  it("refuses a PIN that is too short, or that does not match, and stays on the PIN screen", async () => {
    const s = blank();
    mount(s);
    await choosePin("12");
    expect(await screen.findByRole("alert")).toHaveTextContent(/4 to 6 digits/);
    type(screen.getByLabelText("New PIN"), "1234");
    type(screen.getByLabelText("New PIN again"), "1235");
    fireEvent.click(screen.getByRole("button", { name: "Save PIN" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/do not match/);
    expect(s.journal.data.pin).toBeNull();
    expect(screen.queryByLabelText(/^Why I started/)).not.toBeInTheDocument();
  });
  it("is explicit that a PIN is a screen lock, not encryption", async () => {
    mount(blank());
    expect(await screen.findByText(/screen lock, not encryption/)).toBeInTheDocument();
  });
  it("an older Journal that was set up without a PIN must get one before anything is shown, and keeps its entries", async () => {
    const s = store({ data: { ...started(12), pin: null }, entries: five() });
    mount(s);
    await screen.findByRole("heading", { name: "Set a PIN" });
    expect(document.body.textContent).not.toMatch(/Day \d|For my family|Best:/);
    expect(s.journalReads.full).toBe(0);
    await choosePin();
    expect(await day()).toHaveTextContent("Day 12");
    expect(s.journal.entries).toHaveLength(5);
    expect(s.journal.data).toMatchObject({ why: "For my family and my focus", startDay: started(12).startDay });
    expect(s.journal.data.pin).not.toBeNull();
  }, 20_000);
});

describe("the PIN screen", () => {
  const locked = (extra: Parameters<typeof store>[0] = {}) => store({ data: started(12), ...extra });
  const pinBox = () => screen.getByLabelText("PIN");
  const enter = async (pin = PIN) => {
    type(await screen.findByLabelText("PIN"), pin);
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
  };
  it("shows only the PIN box until it is right: no count, reason or entries", async () => {
    mount(locked());
    await screen.findByLabelText("Enter PIN");
    expect(document.body.textContent).not.toMatch(/Day \d|For my family|Best:/);
    expect(screen.queryByTestId("day-count")).not.toBeInTheDocument();
  });
  it("opens with the right PIN", async () => {
    mount(locked());
    await enter();
    expect(await day()).toHaveTextContent("Day 12");
  });
  it("stays closed on a wrong PIN, and says so without hinting", async () => {
    mount(locked());
    await enter("9999");
    expect(await screen.findByRole("alert")).toHaveTextContent("That PIN is not right.");
    expect(screen.queryByTestId("day-count")).not.toBeInTheDocument();
    expect((pinBox() as HTMLInputElement).value).toBe("");
  });
  it("only takes digits and hides them", async () => {
    mount(locked());
    const box = await screen.findByLabelText("PIN");
    expect(box).toHaveAttribute("type", "password");
    expect(box).toHaveAttribute("inputmode", "numeric");
    type(box, "12ab34");
    expect((box as HTMLInputElement).value).toBe("1234");
  });
  it("pauses after five wrong tries in a row", async () => {
    mount(locked());
    for (let i = 0; i < 5; i++) {
      await enter("9999");
      // Wait until the PIN has been checked, so the next try is not typed while the last one is still being worked out.
      await waitFor(() => expect(screen.getByLabelText("Enter PIN")).toHaveAttribute("aria-busy", "false"));
    }
    expect(await screen.findByRole("alert")).toHaveTextContent(/Too many tries. Wait \d+ seconds/);
    type(pinBox(), PIN);
    expect(screen.getByRole("button", { name: "Open" })).toBeDisabled();
  });

  describe("the content is read only after the PIN, and dropped when the page locks", () => {
    it("reads the PIN record first, and not the reason, start day or entries", async () => {
      const s = locked({ entries: five() });
      mount(s);
      await screen.findByLabelText("Enter PIN");
      expect(s.journalReads).toEqual({ lock: 1, full: 0 });
    });
    it("still has read none of the content after wrong PINs", async () => {
      const s = locked({ entries: five() });
      mount(s);
      await enter("9999");
      await screen.findByRole("alert");
      expect(s.journalReads.full).toBe(0);
    });
    it("reads the content once, when the right PIN is entered", async () => {
      const s = locked({ entries: five() });
      await openJournal(s);
      expect(s.journalReads).toEqual({ lock: 1, full: 1 });
    });
    it("shows nothing while the content is on its way", async () => {
      const s = locked();
      let release!: () => void;
      s.journalGate = new Promise<void>((r) => (release = r));
      mount(s);
      await enter();
      await screen.findByText("Loading...");
      expect(document.body.textContent).not.toMatch(/Day \d|For my family/);
      release();
      expect(await day()).toHaveTextContent("Day 12");
    });
    it("drops the content when the page locks, and reads it again only after the PIN is entered again", async () => {
      const s = locked({ entries: five() });
      await openJournal(s);
      expect(screen.getByTestId("insights")).toBeInTheDocument();
      hide("hidden");
      act(() => void vi.setSystemTime(new Date(Date.now() + 130_000)));
      hide("visible");
      await screen.findByLabelText("Enter PIN");
      expect(document.body.textContent).not.toMatch(/Day \d|For my family|Best:|entries/);
      expect(screen.queryByTestId("insights")).not.toBeInTheDocument();
      // Entering the PIN again fetches it afresh: held back, nothing old is shown while it loads.
      let release!: () => void;
      s.journalGate = new Promise<void>((r) => (release = r));
      await enter();
      await screen.findByText("Loading...");
      expect(document.body.textContent).not.toMatch(/Day \d|For my family|Best:/);
      await waitFor(() => expect(s.journalReads.full).toBe(2));
      release();
      expect(await day()).toHaveTextContent("Day 12");
    });
  });

  describe("locks again after two minutes in the background", () => {
    const away = (seconds: number) => {
      hide("hidden");
      act(() => void vi.setSystemTime(new Date(Date.now() + seconds * 1000)));
      hide("visible");
    };
    it("is two minutes", () => {
      expect(RELOCK_AFTER_HIDDEN_SECONDS).toBe(120);
    });
    it("stays open for a short time away, and for 1 minute 59", async () => {
      await openJournal(locked());
      away(10);
      expect(screen.getByTestId("day-count")).toBeInTheDocument();
      away(119);
      expect(screen.getByTestId("day-count")).toBeInTheDocument();
    });
    it("locks at two minutes", async () => {
      await openJournal(locked());
      away(120);
      expect(await screen.findByLabelText("Enter PIN")).toBeInTheDocument();
      expect(screen.queryByTestId("day-count")).not.toBeInTheDocument();
    });
    it("locks after a long time away, and the PIN opens it again", async () => {
      await openJournal(locked());
      away(3600);
      await enter();
      expect(await day()).toHaveTextContent("Day 12");
    });
    it("locks even while a wait-it-out timer is running, and the timer is there again after the PIN", async () => {
      window.localStorage.setItem(WAIT_KEY, String(Date.now() + 30 * 60_000));
      await openJournal(locked());
      expect(await screen.findByRole("dialog", { name: "Wait it out" })).toBeInTheDocument();
      away(130);
      await screen.findByLabelText("Enter PIN");
      expect(screen.queryByRole("dialog", { name: "Wait it out" })).not.toBeInTheDocument();
      expect(screen.queryByTestId("why-large")).not.toBeInTheDocument();
      await enter();
      expect(await screen.findByRole("dialog", { name: "Wait it out" })).toBeInTheDocument();
    });
  });

  describe("forgot PIN", () => {
    it("needs the account password, then a new PIN must be chosen (there is no way to have none), and entries are kept", async () => {
      const s = locked({ entries: five() });
      mount(s);
      fireEvent.click(await screen.findByRole("button", { name: "Forgot PIN" }));
      type(screen.getByLabelText("Account password"), "wrong");
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(/not your account password/);
      expect(s.journalReads.full).toBe(0);
      type(screen.getByLabelText("Account password"), s.password);
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      expect(await screen.findByRole("heading", { name: "Choose a new PIN" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /not now|skip|later/i })).not.toBeInTheDocument();
      expect(screen.queryByTestId("day-count")).not.toBeInTheDocument();
      const before = s.journal.data.pin;
      type(screen.getByLabelText("New PIN"), "7305");
      type(screen.getByLabelText("New PIN again"), "7305");
      fireEvent.click(screen.getByRole("button", { name: "Save PIN" }));
      expect(await day()).toHaveTextContent("Day 12");
      expect(s.journal.data.pin).not.toBeNull();
      expect(s.journal.data.pin).not.toEqual(before);
      expect(s.journal.entries).toHaveLength(5);
    }, 20_000);
  });

  describe("changing the PIN", () => {
    it("needs the current PIN, and there is no button that removes the PIN", async () => {
      const s = locked();
      await openJournal(s);
      expect(screen.queryByRole("button", { name: /remove pin/i })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Change PIN" }));
      type(screen.getByLabelText("Current PIN"), "0000");
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("That PIN is not right.");
      const before = s.journal.data.pin;
      type(screen.getByLabelText("Current PIN"), PIN);
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      type(await screen.findByLabelText("New PIN"), "7305");
      type(screen.getByLabelText("New PIN again"), "7305");
      fireEvent.click(screen.getByRole("button", { name: "Save new PIN" }));
      await waitFor(() => expect(s.journal.data.pin).not.toEqual(before));
      expect(s.journal.data.pin).not.toBeNull();
      expect(screen.queryByRole("button", { name: /not now|skip/i })).not.toBeInTheDocument();
    }, 20_000);
  });
});

describe("the count", () => {
  it("shows the day and the best, and the start day", async () => {
    await openJournal(store({ data: started(12, { best: 30 }) }));
    expect(await day()).toHaveTextContent("Day 12");
    expect(screen.getByTestId("best-count")).toHaveTextContent("Best: 30 days");
    expect(screen.getByTestId("best-count")).toHaveTextContent("Started 2026-02-27");
  });
  it("lets the start day be edited, and the count follows", async () => {
    const s = store({ data: started(12) });
    await openJournal(s);
    await day();
    fireEvent.click(screen.getByRole("button", { name: "Edit start day" }));
    type(screen.getByLabelText("Start day"), "2026-03-06");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByTestId("day-count")).toHaveTextContent("Day 5"));
    expect(s.journal.data.startDay).toBe("2026-03-06");
    expect(s.journal.data.pin).toEqual(lowCost); // editing the start day leaves the PIN alone
  });
  it("refuses a future start day when editing", async () => {
    const s = store({ data: started(12) });
    await openJournal(s);
    await day();
    fireEvent.click(screen.getByRole("button", { name: "Edit start day" }));
    type(screen.getByLabelText("Start day"), "2026-04-01");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/future/);
    expect(s.journal.data.startDay).toBe(started(12).startDay);
  });
  it("lets the reason be edited too", async () => {
    const s = store({ data: started(3) });
    await openJournal(s);
    await day();
    fireEvent.click(screen.getByRole("button", { name: "Edit start day" }));
    type(screen.getByLabelText(/^Why I started/), "A new reason");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(s.journal.data.why).toBe("A new reason"));
  });
});

describe("reset: a confirm step, then a few minutes to undo", () => {
  it("does nothing on the first tap: it asks first", async () => {
    const s = store({ data: started(12) });
    await openJournal(s);
    await day();
    fireEvent.click(screen.getByRole("button", { name: "Reset count" }));
    expect(screen.getByRole("region", { name: "Confirm reset" })).toHaveTextContent("Reset the count to Day 0?");
    expect(s.journal.entries).toHaveLength(0);
    expect(s.journal.data.startDay).toBe(started(12).startDay);
    expect(screen.getByTestId("day-count")).toHaveTextContent("Day 12");
  });
  it("cancel leaves everything as it was", async () => {
    const s = store({ data: started(12) });
    await openJournal(s);
    await day();
    fireEvent.click(screen.getByRole("button", { name: "Reset count" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Reset count" })).toBeInTheDocument();
    expect(s.journal.entries).toHaveLength(0);
  });
  it("confirming logs an entry with the chosen details, restarts today, and keeps the old count as the best", async () => {
    const s = store({ data: started(12, { best: 4 }) });
    await openJournal(s);
    await day();
    fireEvent.click(screen.getByRole("button", { name: "Reset count" }));
    type(screen.getByLabelText("Mood"), "tired");
    type(screen.getByLabelText("Trigger"), "late at night");
    fireEvent.click(screen.getByRole("button", { name: "Yes, reset" }));
    await waitFor(() => expect(screen.getByTestId("day-count")).toHaveTextContent("Day 0"));
    expect(s.journal.data).toMatchObject({ startDay: TODAY, best: 12 });
    expect(s.journal.entries).toHaveLength(1);
    expect(s.journal.entries[0].tags).toMatchObject({ mood: "tired", trigger: "late at night", streak: 12 });
    expect(s.journal.entries[0].tags.place).toBeUndefined();
  });
  it("then says the best so far and 'Day 0 starts now', in neutral words", async () => {
    await openJournal(store({ data: started(12) }));
    await day();
    fireEvent.click(screen.getByRole("button", { name: "Reset count" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, reset" }));
    const msg = await screen.findByTestId("reset-message");
    expect(msg).toHaveTextContent("Your best so far is 12 days.");
    expect(msg).toHaveTextContent("Day 0 starts now.");
  });
  it("can be undone, which puts the old count back and removes the entry", async () => {
    const s = store({ data: started(12, { best: 4 }) });
    await openJournal(s);
    await day();
    fireEvent.click(screen.getByRole("button", { name: "Reset count" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, reset" }));
    await screen.findByTestId("undo-left");
    expect(screen.getByTestId("undo-left")).toHaveTextContent("05:00 left to undo");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(screen.getByTestId("day-count")).toHaveTextContent("Day 12"));
    expect(s.journal.entries).toHaveLength(0);
    expect(s.journal.data).toMatchObject({ startDay: started(12).startDay, best: 4 });
    expect(screen.queryByTestId("reset-message")).not.toBeInTheDocument();
  });
  it("the undo goes away after five minutes", async () => {
    const s = store({ data: started(12) });
    await openJournal(s);
    await day();
    fireEvent.click(screen.getByRole("button", { name: "Reset count" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, reset" }));
    await screen.findByRole("button", { name: "Undo" });
    await act(async () => {
      vi.setSystemTime(new Date("2026-03-11T12:05:01"));
      await new Promise((r) => setTimeout(r, 1200));
    });
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
    expect(s.journal.entries).toHaveLength(1);
  });
  it("an entry made earlier, then reloaded inside the window, can still be undone", async () => {
    const s = store({
      data: { ...started(0), best: 12 },
      entries: [entry("r1", new Date("2026-03-11T11:58:00").toISOString(), { streak: 12, before: { start: "2026-02-27", best: 4 } })],
    });
    await openJournal(s);
    await screen.findByRole("button", { name: "Undo" });
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(s.journal.data).toMatchObject({ startDay: "2026-02-27", best: 4 }));
  });
  it("shows an error and changes nothing when saving fails", async () => {
    const s = store({ data: started(12) });
    s.failJournalWrites = true;
    await openJournal(s);
    await day();
    fireEvent.click(screen.getByRole("button", { name: "Reset count" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, reset" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save the Journal");
    expect(s.journal.entries).toHaveLength(0);
    expect(screen.getByTestId("day-count")).toHaveTextContent("Day 12");
  });
  it("touches no XP, level, gate, quest, penalty or streak", async () => {
    const s = store({ data: started(12) });
    await openJournal(s);
    await day();
    await waitFor(() => expect(s.quests.length).toBeGreaterThan(0)); // the app has finished its own start-up work
    const questsBefore = s.quests.length;
    const before = JSON.stringify(s.player);
    fireEvent.click(screen.getByRole("button", { name: "Reset count" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, reset" }));
    await screen.findByTestId("reset-message");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(screen.getByTestId("day-count")).toHaveTextContent("Day 12"));
    expect(JSON.stringify(s.player)).toBe(before);
    expect(s.events).toEqual([]);
    expect(s.completions).toEqual([]);
    expect(s.penaltyCalls).toEqual([]);
    expect(s.quests.every((q) => q.completedAt === null)).toBe(true);
    expect(s.quests).toHaveLength(questsBefore);
  });
});

describe("patterns appear only from five entries", () => {
  it("shows a short note below five, with the count so far", async () => {
    await openJournal(store({ data: started(12), entries: five().slice(0, 4) }));
    expect(await screen.findByTestId("insights-locked")).toHaveTextContent("Patterns appear after 5 entries (4 so far).");
    expect(screen.queryByTestId("insights")).not.toBeInTheDocument();
  });
  it("shows them at five", async () => {
    await openJournal(store({ data: started(12), entries: five() }));
    const panel = await screen.findByTestId("insights");
    expect(panel).toHaveTextContent("5 entries");
    expect(panel).toHaveTextContent("Time of day");
    expect(panel).toHaveTextContent("Day of week");
    expect(screen.queryByTestId("insights-locked")).not.toBeInTheDocument();
  });
});

describe("badges at 7, 30 and 90 days, with no XP", () => {
  const earned = () => within(screen.getByRole("list", { name: "Badges" })).getAllByRole("listitem").map((li) => li.getAttribute("data-earned"));
  it("shows none on day 3, and says how far each is", async () => {
    await openJournal(store({ data: started(3) }));
    await day();
    expect(earned()).toEqual(["false", "false", "false"]);
    expect(screen.getByRole("list", { name: "Badges" })).toHaveTextContent("4 to go");
  });
  it("earns 7, then 30, then 90, by the best count", async () => {
    for (const [days, want] of [[7, ["true", "false", "false"]], [31, ["true", "true", "false"]], [95, ["true", "true", "true"]]] as const) {
      const { unmount } = await openJournal(store({ data: started(days) }));
      await day();
      expect(earned(), `${days} days`).toEqual(want);
      unmount();
    }
  });
  it("keeps a badge after a reset, because the best count stays", async () => {
    await openJournal(store({ data: started(2, { best: 35 }) }));
    await day();
    expect(earned()).toEqual(["true", "true", "false"]);
  });
  it("mentions no XP", async () => {
    await openJournal(store({ data: started(95) }));
    await day();
    expect(screen.getByRole("list", { name: "Badges" }).textContent).not.toMatch(/xp/i);
  });
});

describe("wait it out", () => {
  const vibrate = vi.fn();
  beforeEach(() => {
    vibrate.mockClear();
    Object.defineProperty(navigator, "vibrate", { configurable: true, value: vibrate });
  });
  const open = async () => {
    await openJournal(store({ data: started(12) }));
    await day();
    fireEvent.click(screen.getByRole("button", { name: "Wait it out" }));
    return screen.findByRole("dialog", { name: "Wait it out" });
  };
  it("shows the reason in large type, the choices of 10 to 15 minutes, and a short prompt", async () => {
    const d = await open();
    expect(within(d).getByTestId("why-large")).toHaveTextContent("For my family and my focus");
    expect(within(d).getByTestId("why-large").className).toMatch(/text-3xl/);
    expect(within(d).getAllByRole("button").map((b) => b.textContent)).toEqual(["10 min", "12 min", "15 min", "Close"]);
    expect(within(d).getByTestId("wait-prompt").textContent!.length).toBeLessThan(400);
  });
  it("starts a countdown of the chosen length", async () => {
    const d = await open();
    fireEvent.click(within(d).getByRole("button", { name: "15 min" }));
    expect(within(d).getByRole("timer")).toHaveTextContent("15:00");
    expect(Number(window.localStorage.getItem(WAIT_KEY))).toBe(Date.now() + 15 * 60_000);
  });
  it("counts down from the clock", async () => {
    const d = await open();
    fireEvent.click(within(d).getByRole("button", { name: "10 min" }));
    await act(async () => {
      vi.setSystemTime(new Date("2026-03-11T12:04:00"));
      await new Promise((r) => setTimeout(r, 700));
    });
    expect(within(d).getByRole("timer")).toHaveTextContent("06:00");
    expect(vibrate).not.toHaveBeenCalled();
  });
  describe("at the end of the time", () => {
    const finish = async (d: HTMLElement) => {
      fireEvent.click(within(d).getByRole("button", { name: "10 min" }));
      await act(async () => {
        vi.setSystemTime(new Date("2026-03-11T12:10:30"));
        await new Promise((r) => setTimeout(r, 700));
      });
    };
    it("shows a clear TIME'S UP message on screen, in large type, with a Done button", async () => {
      const d = await open();
      await finish(d);
      const over = within(d).getByTestId("wait-over");
      expect(over).toHaveTextContent("Time's up");
      expect(over).toHaveTextContent("You waited it out.");
      expect(over).toHaveAttribute("role", "status");
      expect(over.querySelector("p")!.className).toMatch(/text-5xl/);
      expect(within(d).queryByRole("timer")).not.toBeInTheDocument();
      expect(within(d).getByRole("button", { name: "Done" })).toBeInTheDocument();
    });
    it("makes the phone vibrate, once, in the set pattern", async () => {
      const d = await open();
      await finish(d);
      expect(vibrate).toHaveBeenCalledTimes(1);
      expect(vibrate).toHaveBeenCalledWith([...WAIT_VIBRATION_MS]);
      await act(async () => {
        vi.setSystemTime(new Date("2026-03-11T12:20:00"));
        await new Promise((r) => setTimeout(r, 700));
      });
      expect(vibrate).toHaveBeenCalledTimes(1); // not again on later ticks
    });
    it("does not vibrate if the wait is closed before the end", async () => {
      const d = await open();
      fireEvent.click(within(d).getByRole("button", { name: "10 min" }));
      fireEvent.keyDown(window, { key: "Escape" });
      await act(async () => {
        vi.setSystemTime(new Date("2026-03-11T12:11:00"));
        await new Promise((r) => setTimeout(r, 700));
      });
      expect(vibrate).not.toHaveBeenCalled();
    });
    it("still works on a phone that cannot vibrate: the message shows and nothing breaks", async () => {
      Object.defineProperty(navigator, "vibrate", { configurable: true, value: undefined });
      const d = await open();
      await finish(d);
      expect(within(d).getByTestId("wait-over")).toHaveTextContent("Time's up");
    });
    it("Done closes it and forgets the timer", async () => {
      const d = await open();
      await finish(d);
      fireEvent.click(within(d).getByRole("button", { name: "Done" }));
      expect(screen.queryByRole("dialog", { name: "Wait it out" })).not.toBeInTheDocument();
      expect(window.localStorage.getItem(WAIT_KEY)).toBeNull();
    });
  });
  it("can be closed at any time, with Escape too, and forgets the timer", async () => {
    const d = await open();
    fireEvent.click(within(d).getByRole("button", { name: "10 min" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Wait it out" })).not.toBeInTheDocument();
    expect(window.localStorage.getItem(WAIT_KEY)).toBeNull();
  });
  it("comes back after a reload while the time is running", async () => {
    window.localStorage.setItem(WAIT_KEY, String(Date.now() + 8 * 60_000));
    await openJournal(store({ data: started(12) }));
    const d = await screen.findByRole("dialog", { name: "Wait it out" });
    expect(within(d).getByRole("timer")).toHaveTextContent("08:00");
  });
  it("if it ran out while the phone was locked, shows TIME'S UP when the PIN is entered (and vibrates)", async () => {
    window.localStorage.setItem(WAIT_KEY, String(Date.now() - 5 * 60_000));
    await openJournal(store({ data: started(12) }));
    const d = await screen.findByRole("dialog", { name: "Wait it out" });
    expect(within(d).getByTestId("wait-over")).toHaveTextContent("Time's up");
    expect(vibrate).toHaveBeenCalledTimes(1);
  });
  it("forgets a wait that ended more than an hour ago", async () => {
    window.localStorage.setItem(WAIT_KEY, String(Date.now() - 61 * 60_000));
    await openJournal(store({ data: started(12) }));
    expect(screen.queryByRole("dialog", { name: "Wait it out" })).not.toBeInTheDocument();
  });
  it("tapping Wait it out after an old, unclosed one starts a fresh wait instead of showing the old message", async () => {
    window.localStorage.setItem(WAIT_KEY, String(Date.now() - 5 * 60_000));
    await openJournal(store({ data: started(12) }));
    fireEvent.click(await within(await screen.findByRole("dialog", { name: "Wait it out" })).findByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Wait it out" })).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Wait it out" }));
    const d = await screen.findByRole("dialog", { name: "Wait it out" });
    expect(within(d).getByRole("button", { name: "10 min" })).toBeInTheDocument();
  });
  it("waits behind the PIN after a reload", async () => {
    window.localStorage.setItem(WAIT_KEY, String(Date.now() + 8 * 60_000));
    mount(store({ data: started(12) }));
    await screen.findByLabelText("Enter PIN");
    expect(screen.queryByTestId("why-large")).not.toBeInTheDocument();
  });
  it("is gentle when there is no reason saved yet", async () => {
    await openJournal(store({ data: { ...started(12), why: "" } }));
    fireEvent.click(screen.getByRole("button", { name: "Wait it out" }));
    expect(await screen.findByTestId("why-large")).toHaveTextContent("Add your reason");
  });
});

describe("exporting the Journal on its own", () => {
  let blobs: Blob[];
  beforeEach(() => {
    blobs = [];
    URL.createObjectURL = vi.fn((b: Blob | MediaSource) => (blobs.push(b as Blob), "blob:test"));
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());
  const readBlob = (b: Blob) => new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsText(b); });
  it("has an Export journal button, and the main backup in Settings says the Journal is not in it", async () => {
    await openJournal(store({ data: started(12) }));
    expect(screen.getByRole("button", { name: "Export journal" })).toBeInTheDocument();
    const { unmount } = render(<PlayerProvider storage={store()}><SettingsView /></PlayerProvider>);
    expect(screen.getByText(/The Journal is not in it/)).toBeInTheDocument();
    unmount();
  });
  it("shows a clear warning first, and downloads nothing until it is accepted", async () => {
    const s = store({ data: started(12), entries: five() });
    await openJournal(s);
    fireEvent.click(screen.getByRole("button", { name: "Export journal" }));
    const warning = screen.getByTestId("export-warning");
    expect(warning).toHaveTextContent("Warning.");
    expect(warning).toHaveTextContent("plain text");
    expect(warning).toHaveTextContent("The PIN does not protect it");
    expect(warning).toHaveTextContent("Anyone who gets the file can read it");
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
  });
  it("Cancel downloads nothing", async () => {
    await openJournal(store({ data: started(12), entries: five() }));
    fireEvent.click(screen.getByRole("button", { name: "Export journal" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByTestId("export-warning")).not.toBeInTheDocument();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
  it("downloads the reason, start day and every entry, and never the PIN", async () => {
    const s = store({ data: started(12, { best: 4 }), entries: five() });
    await openJournal(s);
    fireEvent.click(screen.getByRole("button", { name: "Export journal" }));
    fireEvent.click(screen.getByRole("button", { name: "Download anyway" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Exported 5 entries.");
    expect(blobs).toHaveLength(1);
    const text = await readBlob(blobs[0]);
    const file = JSON.parse(text);
    expect(file.journal).toMatchObject({ why: "For my family and my focus", startDay: started(12).startDay, best: 4 });
    expect(file.journal.entries).toHaveLength(5);
    expect(text).not.toContain(s.journal.data.pin!.hash);
    expect(text).not.toContain("salt");
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1);
  });
  it("is only offered after the PIN: while locked there is no export button", async () => {
    mount(store({ data: started(12) }));
    await screen.findByLabelText("Enter PIN");
    expect(screen.queryByRole("button", { name: "Export journal" })).not.toBeInTheDocument();
  });
  it("says so when the export fails", async () => {
    const s = store({ data: started(12) });
    await openJournal(s);
    s.exportJournal = async () => { throw new Error("Network down"); };
    fireEvent.click(screen.getByRole("button", { name: "Export journal" }));
    fireEvent.click(screen.getByRole("button", { name: "Download anyway" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Network down");
  });
});
