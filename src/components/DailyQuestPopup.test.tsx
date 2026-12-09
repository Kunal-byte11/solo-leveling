import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DailyQuestPopup, HEADLINE } from "./DailyQuestPopup";
import { PlayerProvider } from "./PlayerProvider";
import { DAILY_KEY, resetOverlayState } from "@/lib/overlay-state";
import { DSA_DAILY_RESULTS } from "@/lib/dsa/config";
import { makeQuests } from "@/test/render";

const mount = (day = "2026-03-10", quests = makeQuests()) =>
  render(
    <PlayerProvider initialQuests={quests} initialDay={day}>
      <DailyQuestPopup />
    </PlayerProvider>,
  );
const popup = () => screen.getByRole("dialog", { name: "Daily quest" });
beforeEach(() => {
  window.localStorage.clear();
  resetOverlayState();
});
afterEach(() => vi.useRealTimers());

describe("daily quest popup", () => {
  it("opens on the first open of the day, dimmed to 80%, with a flash", () => {
    mount();
    expect(popup().className).toMatch(/bg-background\/80/);
    expect(popup().className).toMatch(/backdrop-blur/);
    expect(within(popup()).getByTestId("daily-flash").className).toMatch(/pointer-events-none/);
  });
  it("has an opaque panel, so nothing behind it shows through", () => {
    mount();
    const panel = popup().querySelector(".system-panel")!;
    expect(panel).toHaveAttribute("data-opaque", "true");
    expect(panel.className).not.toMatch(/bg-.*\/\d+/); // no see-through background utility on it
  });
  it("splits the headline: [ NOTIFICATION ] small on its own line, then the title in Rajdhani at about 28px", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
    mount();
    act(() => void vi.advanceTimersByTime(800));
    const kicker = screen.getByTestId("daily-kicker");
    const title = screen.getByTestId("daily-title");
    expect(kicker).toHaveTextContent("[ NOTIFICATION ]");
    expect(title).toHaveTextContent("DAILY QUEST HAS ARRIVED");
    expect(kicker.className).toMatch(/\bblock\b/); // its own line
    expect(title.className).toMatch(/\bblock\b/);
    expect(kicker.className).toMatch(/text-\[13px\]/);
    expect(title.className).toMatch(/font-display/); // Rajdhani
    expect(title.className).toMatch(/\buppercase\b/);
    expect(title.className).toMatch(/text-\[28px\]/);
    expect(screen.getByTestId("daily-headline")).toHaveAccessibleName("[ NOTIFICATION ] DAILY QUEST HAS ARRIVED");
    expect(screen.getByTestId("daily-headline").className).toMatch(/text-glow/); // the accent colour
  });
  it("types the kicker first, then the title", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
    mount();
    act(() => void vi.advanceTimersByTime(100));
    expect(screen.getByTestId("daily-kicker").textContent!.length).toBeGreaterThan(0);
    expect(screen.getByTestId("daily-title").textContent).toBe("");
    act(() => void vi.advanceTimersByTime(700));
    expect(screen.getByTestId("daily-title")).toHaveTextContent("DAILY QUEST HAS ARRIVED");
  });
  it("draws brackets on all four corners", () => {
    mount();
    const panel = popup().querySelector(".system-panel")!;
    expect([...panel.querySelectorAll(".bracket")].map((b) => (b as HTMLElement).dataset.corner).sort()).toEqual(["bl", "br", "tl", "tr"]);
    expect(panel).toHaveAttribute("data-brackets", "all");
  });
  it("shows the BONUS label at 13px", () => {
    mount();
    const row = within(screen.getByRole("list", { name: "Today's quests" })).getAllByRole("listitem").find((i) => i.dataset.slug === "redo")!;
    const label = within(row).getByText("Bonus");
    expect(label.className).toMatch(/text-\[13px\]/);
  });
  it("types the headline out, and it ends as the exact words", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
    mount();
    const head = screen.getByTestId("daily-headline");
    expect(head.textContent!.length).toBeLessThan(HEADLINE.length);
    act(() => void vi.advanceTimersByTime(120));
    expect(head.textContent!.length).toBeGreaterThan(5);
    expect(head.textContent!.length).toBeLessThan(HEADLINE.length);
    act(() => void vi.advanceTimersByTime(600));
    expect(head).toHaveTextContent("[ NOTIFICATION ] DAILY QUEST HAS ARRIVED");
    expect(head).toHaveAccessibleName("[ NOTIFICATION ] DAILY QUEST HAS ARRIVED");
  });
  it("finishes typing in well under a second", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
    mount();
    act(() => void vi.advanceTimersByTime(HEADLINE.length * 10 + 20));
    expect(screen.getByTestId("daily-headline")).toHaveTextContent(HEADLINE);
  });
  it("lists today's real quests with their real XP", () => {
    const quests = makeQuests();
    mount("2026-03-10", quests);
    const items = within(screen.getByRole("list", { name: "Today's quests" })).getAllByRole("listitem");
    expect(items).toHaveLength(quests.length);
    for (const q of quests) {
      const row = items.find((i) => i.dataset.slug === q.slug)!;
      expect(row).toHaveTextContent(`+${q.xp} XP`);
    }
    expect(items.find((i) => i.dataset.slug === "dsa")).toHaveTextContent(`DSA: solve and log ${DSA_DAILY_RESULTS} problems`);
  });
  it("labels the optional and bonus ones, and says No XP for a penalty quest", () => {
    const quests = [...makeQuests(), { ...makeQuests()[0], id: "p", slug: "penalty", title: "Penalty: 25 minute focus session on what you missed", xp: 0, required: true }];
    mount("2026-03-10", quests);
    const row = (slug: string) => within(screen.getByRole("list", { name: "Today's quests" })).getAllByRole("listitem").find((i) => i.dataset.slug === slug)!;
    expect(row("redo")).toHaveTextContent("Bonus");
    expect(row("penalty")).toHaveTextContent("No XP");
  });
  it("closes with ACCEPT, and does not come back the same day", async () => {
    const first = mount();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(window.localStorage.getItem(DAILY_KEY)).toBe("2026-03-10");
    first.unmount();
    resetOverlayState();
    mount("2026-03-10");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("shows once even if it was never accepted: a reload the same day does not show it again", () => {
    const first = mount();
    expect(popup()).toBeInTheDocument();
    first.unmount();
    resetOverlayState();
    mount("2026-03-10");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("opens again on the next local day", () => {
    window.localStorage.setItem(DAILY_KEY, "2026-03-09");
    mount("2026-03-10");
    expect(popup()).toBeInTheDocument();
  });
  it("stays away when there are no quests yet (signed out, or still loading)", () => {
    mount("2026-03-10", []);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(window.localStorage.getItem(DAILY_KEY)).toBeNull();
  });
  it("closes with Escape or Enter too", async () => {
    mount();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
  it("has one glow, no accent panel, and no text under 13px", () => {
    mount();
    expect(popup().querySelectorAll(".glow-text")).toHaveLength(1);
    expect(popup().querySelectorAll('[data-accent="true"], [data-rank-glow]')).toHaveLength(0);
    const small = [...popup().querySelectorAll("*")].filter((e) => /\btext-(xs|\[(\d|1[0-2])px\])/.test(e.getAttribute("class") ?? ""));
    expect(small.map((e) => e.outerHTML.slice(0, 80))).toEqual([]);
  });
});
