import { z } from "zod";
import { PIN_ITERATIONS, TAG_CHOICES, WHY_MAX_CHARS } from "./config";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** A salted, slow hash of the PIN. The PIN itself is never stored. */
export const pinRecordSchema = z.object({
  salt: z.string().min(8).max(64),
  hash: z.string().min(8).max(128),
  iterations: z.number().int().min(1).max(10_000_000).default(PIN_ITERATIONS),
});
export type PinRecord = z.infer<typeof pinRecordSchema>;

/** Stored in clean_streak.data (a jsonb column, so no migration is needed). Anything missing gets a safe default. */
export const journalDataSchema = z.object({
  why: z.string().max(WHY_MAX_CHARS).catch(""),
  startDay: day.nullable().catch(null),
  /** The longest finished streak, in days. The current streak is worked out from startDay. */
  best: z.number().int().min(0).catch(0),
  pin: pinRecordSchema.nullable().catch(null),
});
export type JournalData = z.infer<typeof journalDataSchema>;
export const EMPTY_JOURNAL: JournalData = { why: "", startDay: null, best: 0, pin: null };
/** Reads whatever is in the column. A damaged value becomes an empty journal instead of breaking the page. */
export const parseJournalData = (raw: unknown): JournalData => {
  const r = journalDataSchema.safeParse(raw ?? {});
  return r.success ? r.data : EMPTY_JOURNAL;
};

const choice = <K extends keyof typeof TAG_CHOICES>(k: K) => z.enum(TAG_CHOICES[k] as unknown as [string, ...string[]]).optional();
/** What an entry stores. Short fixed choices, the streak it ended, and what to restore if it is undone. */
export const entryTagsSchema = z.object({
  mood: choice("mood"),
  place: choice("place"),
  trigger: choice("trigger"),
  /** The streak, in days, when the count was reset. */
  streak: z.number().int().min(0).catch(0),
  /** The start day and best streak from before the reset, so Undo can put them back. */
  before: z.object({ start: day.nullable(), best: z.number().int().min(0) }).optional(),
});
export type EntryTags = z.infer<typeof entryTagsSchema>;

export type JournalEntry = { id: string; occurredAt: string; tags: EntryTags };
export type JournalState = { data: JournalData; entries: JournalEntry[] };
