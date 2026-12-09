import type { Day } from "@/lib/engine/dates";
import type { GameStorage } from "@/lib/storage/types";
import { afterReset, afterUndo, resetTags, undoable } from "./streak";
import type { EntryTags, JournalData, JournalState } from "./schema";

type Store = Pick<GameStorage, "saveJournalData" | "addJournalEntry" | "deleteJournalEntry">;

/**
 * Resets the count to day 0 today and records an entry. The entry is written first, because it carries the numbers
 * Undo needs. If saving the new start day then fails, the entry is removed again so the two never disagree.
 */
export async function resetCount(
  store: Store,
  state: JournalState,
  today: Day,
  now: Date,
  chosen: Pick<EntryTags, "mood" | "place" | "trigger"> = {},
): Promise<JournalState> {
  const data = afterReset(state.data, today);
  const entry = await store.addJournalEntry({ occurredAt: now.toISOString(), tags: resetTags(state.data, today, chosen) });
  try {
    await store.saveJournalData(data);
  } catch (e) {
    await store.deleteJournalEntry(entry.id).catch(() => undefined);
    throw e;
  }
  return { data, entries: [...state.entries, entry] };
}

/** Takes back the newest reset, if it is still inside the undo window. Restores the old numbers, then removes the entry. */
export async function undoReset(store: Store, state: JournalState, now: Date): Promise<JournalState> {
  const entry = undoable(state.entries, now.getTime());
  if (!entry) throw new Error("It is too late to undo that.");
  const restored = afterUndo(state.data, entry);
  await store.saveJournalData(restored);
  try {
    await store.deleteJournalEntry(entry.id);
  } catch (e) {
    await store.saveJournalData(state.data).catch(() => undefined);
    throw e;
  }
  return { data: restored, entries: state.entries.filter((x) => x.id !== entry.id) };
}

/** Saves the reason and the start day. */
export async function saveBasics(store: Store, state: JournalState, basics: Pick<JournalData, "why" | "startDay">): Promise<JournalState> {
  const data = { ...state.data, ...basics };
  await store.saveJournalData(data);
  return { ...state, data };
}
