import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { GymView } from "./GymView";
import { PlayerProvider } from "./PlayerProvider";
import { FakeStorage } from "@/test/fake-storage";
import { renderWithPlayer } from "@/test/render";
import { starterRoutine } from "@/lib/gym/starters";
import type { CompletionRecord } from "@/lib/roadmap/pick";

const UUID = "22222222-2222-4222-8222-222222222222";
const wrap = (s: FakeStorage, ui: ReactNode = <GymView />) => render(<PlayerProvider storage={s}>{ui}</PlayerProvider>);
const num = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

beforeEach(() => {
  vi.useRealTimers();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: () => UUID });
});

describe("choosing a plan", () => {
  it("offers the two starters and a blank routine when there is none, and saves the one you pick", async () => {
    const s = new FakeStorage();
    wrap(s);
    expect(await screen.findByText("Push / Pull / Legs")).toBeInTheDocument();
    expect(screen.getByText("5×5 strength")).toBeInTheDocument();
    expect(screen.getByText(/Barbell, dumbbell and bodyweight only/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Use Push / Pull / Legs" }));
    await waitFor(() => expect(s.routine?.name).toBe("Push / Pull / Legs"));
    expect(s.routine?.id).toBe(UUID);
    expect(await screen.findByRole("region", { name: "Push" })).toBeInTheDocument();
    expect(screen.getByText("dumbbell overhead triceps extension")).toBeInTheDocument();
    expect(screen.getByText("dumbbell bulgarian split squat")).toBeInTheDocument();
    expect(screen.getByText("per leg")).toBeInTheDocument();
  });
  it("replaces the routine only after you confirm", async () => {
    const s = new FakeStorage();
    s.routine = starterRoutine("ppl", UUID);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    wrap(s);
    await screen.findByRole("region", { name: "Push" });
    fireEvent.click(screen.getByRole("button", { name: "5×5 strength" }));
    expect(confirm).toHaveBeenCalled();
    expect(s.routine?.kind).toBe("ppl");
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "5×5 strength" }));
    await waitFor(() => expect(s.routine?.kind).toBe("5x5"));
  });
});

describe("editing the routine", () => {
  const open = async () => {
    const s = new FakeStorage();
    s.routine = starterRoutine("ppl", UUID);
    wrap(s);
    await screen.findByRole("region", { name: "Push" });
    return s;
  };

  it("lets you edit the weight to add per exercise, and keeps the smallest step as it was", async () => {
    const s = await open();
    expect(num("barbell bench press add weight kg").value).toBe("2.5");
    expect(num("dumbbell incline press add weight kg").value).toBe("2");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    fireEvent.change(num("barbell bench press add weight kg"), { target: { value: "5" } });
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
    save();
    await waitFor(() => expect(s.routine!.sessions[0].exercises[0].incrementKg).toBe(5));
    expect(s.routine!.sessions[0].exercises[0].stepKg).toBe(2.5);
    expect(s.routine!.sessions[0].exercises[1].incrementKg).toBe(2); // the others are untouched
    expect(await screen.findByText("Routine saved.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });
  it("lets you edit the smallest loadable step, which suggestions are rounded to", async () => {
    const s = await open();
    fireEvent.change(num("dumbbell lateral raise smallest step kg"), { target: { value: "1" } });
    save();
    await waitFor(() => expect(s.routine!.sessions[0].exercises[3].stepKg).toBe(1));
  });
  it("lets you edit sets, rep range, rest and progression", async () => {
    const s = await open();
    fireEvent.change(num("barbell bench press sets"), { target: { value: "4" } });
    fireEvent.change(num("barbell bench press min reps"), { target: { value: "5" } });
    fireEvent.change(num("barbell bench press max reps"), { target: { value: "8" } });
    fireEvent.change(num("barbell bench press rest seconds"), { target: { value: "180" } });
    fireEvent.change(screen.getByLabelText("barbell bench press progression"), { target: { value: "linear" } });
    save();
    await waitFor(() => expect(s.routine!.sessions[0].exercises[0]).toMatchObject({ sets: 4, repMin: 5, repMax: 8, restSec: 180, progression: "linear" }));
  });
  it("refuses a rep range that makes no sense, says why, and saves nothing", async () => {
    const s = await open();
    fireEvent.change(num("barbell bench press max reps"), { target: { value: "3" } });
    save();
    expect(await screen.findByRole("alert")).toHaveTextContent("Max reps cannot be below min reps");
    expect(s.routine!.sessions[0].exercises[0].repMax).toBe(10);
  });
  it("refuses an empty box rather than saving a blank", async () => {
    const s = await open();
    fireEvent.change(num("barbell bench press sets"), { target: { value: "" } });
    save();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(s.routine!.sessions[0].exercises[0].sets).toBe(3);
  });
  it("discards unsaved edits", async () => {
    await open();
    fireEvent.change(num("barbell bench press add weight kg"), { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(num("barbell bench press add weight kg").value).toBe("2.5");
  });
  it("changes which session runs on a weekday, including turning Sunday into a training day", async () => {
    const s = await open();
    expect(screen.getByLabelText("Sun session")).toHaveValue("");
    fireEvent.change(screen.getByLabelText("Sun session"), { target: { value: "pull" } });
    save();
    await waitFor(() => expect(s.routine!.schedule[6]).toBe("pull"));
    fireEvent.change(screen.getByLabelText("Thu session"), { target: { value: "" } });
    save();
    await waitFor(() => expect(s.routine!.schedule[3]).toBeNull());
  });
  it("explains that a rest day makes the gym quest optional", async () => {
    await open();
    expect(screen.getByText(/rest day makes the gym quest optional/i)).toBeInTheDocument();
  });
  it("moves and removes exercises, and will not remove the last one", async () => {
    const s = await open();
    fireEvent.click(screen.getByRole("button", { name: "Move barbell bench press down" }));
    save();
    await waitFor(() => expect(s.routine!.sessions[0].exercises.map((e) => e.exerciseId).slice(0, 2)).toEqual(["0314", "0025"]));
    fireEvent.click(screen.getByRole("button", { name: "Remove dumbbell overhead triceps extension" }));
    save();
    await waitFor(() => expect(s.routine!.sessions[0].exercises).toHaveLength(4));
    const first = screen.getByRole("button", { name: "Move dumbbell incline press up" });
    expect(first).toBeDisabled();
  });
  it("adds an exercise from the search with that equipment's default step", async () => {
    const s = await open();
    fireEvent.click(screen.getByRole("button", { name: "Add exercise to Push" }));
    fireEvent.change(screen.getAllByLabelText("Search exercises")[0], { target: { value: "goblet" } });
    fireEvent.click(screen.getByRole("button", { name: "Add dumbbell goblet squat" }));
    expect(num("dumbbell goblet squat add weight kg").value).toBe("2");
    expect(num("dumbbell goblet squat smallest step kg").value).toBe("2");
    save();
    await waitFor(() => expect(s.routine!.sessions[0].exercises.at(-1)?.exerciseId).toBe("1760"));
  });
  it("adds and deletes a session, and a deleted session turns its days into rest days", async () => {
    const s = await open();
    fireEvent.click(screen.getByRole("button", { name: "Add session" }));
    expect(screen.getByRole("region", { name: "Day 4" })).toBeInTheDocument();
    const push = screen.getByRole("region", { name: "Push" });
    fireEvent.click(within(push).getByRole("button", { name: "Delete session" }));
    save();
    await waitFor(() => expect(s.routine!.sessions.map((x) => x.id)).toEqual(["pull", "legs", "day-4"]));
    expect(s.routine!.schedule[0]).toBeNull(); // Monday was Push
    expect(s.routine!.schedule[3]).toBeNull(); // Thursday was Push
    expect(s.routine!.schedule[1]).toBe("pull");
  });
  it("shows an error from the server instead of pretending it saved", async () => {
    const s = await open();
    s.saveRoutine = vi.fn().mockRejectedValue(new Error("offline"));
    fireEvent.change(num("barbell bench press add weight kg"), { target: { value: "5" } });
    save();
    expect(await screen.findByRole("alert")).toHaveTextContent("offline");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
  });
});

describe("this week and personal bests", () => {
  const rec = (day: string): CompletionRecord => ({
    slug: "gym",
    day,
    proof: { type: "workout_log", exercises: [{ exerciseId: "0025", name: "barbell bench press", sets: [{ reps: 8, weightKg: 60 }, { reps: 8, weightKg: 60 }, { reps: 8, weightKg: 62.5 }] }] },
  });
  it("counts this week's sets per muscle, with secondary muscles marked as indirect", () => {
    renderWithPlayer(<GymView />, { history: [rec("2026-03-09"), rec("2026-03-02")] }); // the render day is 2026-03-10
    const list = screen.getByTestId("muscle-week");
    expect(within(list).getByText("pectorals")).toBeInTheDocument();
    expect(list).toHaveTextContent("3 sets"); // only this week: not 6
    expect(list).toHaveTextContent(/indirect/);
  });
  it("says so when nothing is logged this week", () => {
    renderWithPlayer(<GymView />, { history: [rec("2026-03-02")] });
    expect(screen.getByText("No workouts logged this week yet.")).toBeInTheDocument();
  });
  it("lists the best set for each exercise", () => {
    renderWithPlayer(<GymView />, { history: [rec("2026-03-02")] });
    expect(screen.getByTestId("bests")).toHaveTextContent("barbell bench press");
    expect(screen.getByTestId("bests")).toHaveTextContent("62.5 kg × 8");
  });
  it("starts empty", () => {
    renderWithPlayer(<GymView />);
    expect(screen.getByText(/Log a workout and your best sets appear here/)).toBeInTheDocument();
  });
});

describe("the exercise list", () => {
  it("searches, filters, and shows the written steps the first time you open How to", async () => {
    renderWithPlayer(<GymView />);
    fireEvent.change(screen.getByLabelText("Search exercises"), { target: { value: "barbell bench press" } });
    const item = document.querySelector('[data-exercise="0025"]') as HTMLElement;
    expect(item).toHaveTextContent("barbell bench press");
    expect(within(item).queryByRole("button")).toBeNull(); // browsing only: no Add button
    const details = item.querySelector("details") as HTMLDetailsElement;
    details.open = true;
    fireEvent(details, new Event("toggle"));
    await waitFor(() => expect(item.querySelectorAll("ol li").length).toBeGreaterThan(2));
    fireEvent.change(screen.getByLabelText("Body part"), { target: { value: "back" } });
    expect(document.querySelector('[data-exercise="0025"]')).toBeNull();
  });
  it("finds an exercise by the name you know it by or the dataset's own name", () => {
    renderWithPlayer(<GymView />);
    fireEvent.change(screen.getByLabelText("Search exercises"), { target: { value: "hip thrust" } });
    expect(document.querySelector('[data-exercise="3562"]')).not.toBeNull();
    fireEvent.change(screen.getByLabelText("Search exercises"), { target: { value: "glute bridge two legs on bench" } });
    expect(document.querySelector('[data-exercise="3562"]')).not.toBeNull();
  });
  it("says when nothing matches", () => {
    renderWithPlayer(<GymView />);
    fireEvent.change(screen.getByLabelText("Search exercises"), { target: { value: "zzzzqq" } });
    expect(screen.getByText("No exercise matches that.")).toBeInTheDocument();
  });
});
