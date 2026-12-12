import { z } from "zod";
import type { Day } from "@/lib/engine/dates";
import type { PlayerState } from "@/lib/engine/types";
import type { NewQuest } from "@/lib/quests/templates";
import { DSA_MAX_MINUTES, DSA_MIN_MINUTES, DSA_RESULTS, DSA_SLOTS, type DsaResult, type DsaSlot } from "@/lib/dsa/config";
import type { DsaRow } from "@/lib/dsa/attempts";
import { routineSchema, type Routine } from "@/lib/gym/routine";
import type { CompletionRecord } from "@/lib/roadmap/pick";
import { entryTagsSchema, type EntryTags, type JournalData, type JournalEntry, type JournalState, type PinRecord } from "@/lib/journal/schema";
import { WHY_MAX_CHARS } from "@/lib/journal/config";

export type StoredQuest = NewQuest & {
  id: string;
  completedAt: string | null;
};

export type CompleteResult =
  | { ok: true; alreadyDone: false; xpAwarded: number }
  | { ok: true; alreadyDone: true; xpAwarded: 0 }
  | { ok: false; error: string };

/**
 * The only way the app reads or writes game data. Supabase implements it now.
 * An IndexedDB cache can wrap it later (Task 10) without touching the screens.
 */
export type DsaWriteResult =
  | { ok: true; row: DsaRow }
  | { ok: false; error: string; code: "duplicate" | "skip_used" | "not_ready" | "invalid" | "failed" };

/** What the separate Journal export holds. It is never part of the main backup. */
export type JournalExport = {
  version: 1;
  exportedAt: string;
  journal: { why: string; startDay: string | null; best: number; entries: { occurredAt: string; tags: EntryTags }[] };
};
export interface GameStorage {
  loadPlayer(): Promise<PlayerState>;
  savePlayer(player: PlayerState): Promise<void>;

  /**
   * Creates the day's quests if missing. Safe to call on every app open.
   * `penalty` adds the penalty quest (only ever created, never removed).
   */
  ensureDailyQuests(day: Day, level: number, opts?: { penalty?: boolean; gymRest?: boolean }): Promise<StoredQuest[]>;

  /** False until migrations 0007 and 0008 have been run. DSA results cannot be saved until then. */
  hasSchemaV7(): Promise<boolean>;
  /** Every saved DSA result and skip, oldest first. */
  listDsaProgress(): Promise<DsaRow[]>;
  /** Saves one result right away. Fails if that problem already has a result today, or the minutes are too few. */
  logDsaResult(input: { problemId: string; day: Day; result: DsaResult; minutes: number; slot: DsaSlot }): Promise<DsaWriteResult>;
  /** Saves a skip. Fails if a problem was already skipped today. */
  skipDsaProblem(input: { problemId: string; day: Day }): Promise<DsaWriteResult>;

  /** Only the Journal's PIN record (a salted hash), or null if none is set. Nothing else is read, so the page can ask for the PIN first. */
  getJournalLock(): Promise<{ pin: PinRecord | null }>;
  /** Sets or changes the PIN, leaving the rest of the Journal as it is (and unread by the caller). */
  setJournalPin(pin: PinRecord): Promise<void>;
  /** The Journal: its settings (start day, reason, PIN record) and its entries, oldest first. Empty when never used. Read only after the PIN. */
  getJournal(): Promise<JournalState>;
  /** The Journal on its own, for the separate "export journal" button. No PIN in it. A plain-text file. */
  exportJournal(): Promise<JournalExport>;
  /** Saves the Journal's settings, replacing the saved ones. */
  saveJournalData(data: JournalData): Promise<void>;
  /** Adds one entry and returns it with its id. */
  addJournalEntry(input: { occurredAt: string; tags: EntryTags }): Promise<JournalEntry>;
  /** Removes one entry (used by Undo). */
  deleteJournalEntry(id: string): Promise<void>;
  /** True if this is the signed-in account's password. Used before the PIN can be reset. */
  confirmPassword(password: string): Promise<boolean>;
  /** The user's one gym routine, or null if none is saved (or the saved one is unreadable). */
  getRoutine(): Promise<Routine | null>;
  /** Saves the routine, replacing any other. The id must be a UUID. */
  saveRoutine(routine: Routine): Promise<void>;

  /** False until migration 0005 has been run. Watched marks and penalties stay off until then. */
  hasSchemaV5(): Promise<boolean>;
  /** Quests (with completion state) for every day from `from` to `to`, inclusive. */
  questsInRange(from: Day, to: Day): Promise<StoredQuest[]>;
  xpEventsInRange(from: Day, to: Day): Promise<{ day: Day; amount: number; reason: string }[]>;
  /** Records a day's penalty. Returns false if that day was already charged. */
  recordPenalty(day: Day, xpLost: number): Promise<boolean>;

  listWatched(): Promise<string[]>;
  setWatched(markKey: string, watched: boolean): Promise<void>;

  getReview(weekStart: Day): Promise<Record<string, unknown> | null>;
  saveReview(weekStart: Day, data: Record<string, unknown>): Promise<void>;

  /**
   * Validates raw proof, records the completion once, and awards XP once.
   * `xpAwarded` can be below the quest's XP (DSA hint ladder).
   */
  completeQuest(questId: string, proof: unknown, day: Day): Promise<CompleteResult>;

  /** Every finished quest's proof, used to work out roadmap progress. */
  listCompletions(): Promise<CompletionRecord[]>;

  exportAll(): Promise<ExportFile>;
  /** Replaces the user's data with the file's. Validates before writing. */
  importAll(file: ExportFile): Promise<void>;
  /**
   * Starts over from today: deletes every quest, completion, XP event, weekly review, watched mark and DSA result,
   * and resets the player to level 1 with no streak. The Journal and the gym routine are kept. Cannot be undone.
   */
  startFresh(): Promise<void>;
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const EXPORT_VERSION = 1;
export { DSA_MAX_MINUTES, DSA_MIN_MINUTES };
export const MARK_KEY = /^[A-Za-z0-9_-]{11}(#[0-9]{1,6})?$/;

export const exportFileSchema = z.object({
  version: z.literal(EXPORT_VERSION),
  exportedAt: z.string(),
  player: z.object({
    lastCheckedDay: day.nullable().default(null),
    level: z.number().int().min(1).max(100),
    xp: z.number().int().min(0),
    stats: z.object({
      int: z.number().int().min(0),
      str: z.number().int().min(0),
      end: z.number().int().min(0),
      lng: z.number().int().min(0),
      dis: z.number().int().min(0),
    }),
    streak: z.object({
      current: z.number().int().min(0),
      best: z.number().int().min(0),
      lastCompleteDay: day.nullable(),
      forgiveAvailable: z.boolean(),
    }),
    rest: z.object({
      tokensLeft: z.number().int().min(0),
      monthKey: z.string().nullable(),
      days: z.array(day),
    }),
  }),
  quests: z.array(
    z.object({
      day,
      slug: z.string().min(1),
      title: z.string().min(1),
      stat: z.enum(["int", "str", "end", "lng", "dis"]),
      xp: z.number().int().min(0),
      required: z.boolean(),
      proofType: z.string().min(1),
      params: z.record(z.string(), z.unknown()),
      completedAt: z.string().nullable(),
      proof: z.unknown().nullable(),
    }),
  ),
  xpEvents: z.array(
    z.object({
      day,
      amount: z.number().int(),
      reason: z.string().min(1),
      questSlug: z.string().nullable(),
      /** How the XP was worked out when it was awarded (for example records set). Older backups have none. */
      detail: z.record(z.string(), z.unknown()).default({}),
    }),
  ),
  weeklyReviews: z.array(z.object({ weekStart: day, data: z.record(z.string(), z.unknown()) })),
  /** DSA results and skips. Older backups do not have them. */
  dsaProgress: z
    .array(
      z.object({
        problemId: z.string().regex(/^dsa-\d{1,4}$/),
        day,
        result: z.enum(DSA_RESULTS).nullable(),
        minutes: z.number().int().min(0).max(1440).nullable(),
        skipped: z.boolean(),
        /** What kind of result it was. Backups from before migration 0008 have none. */
        slot: z.enum(DSA_SLOTS).nullable().default(null),
      }),
    )
    .default([]),
  /**
   * The Journal, without its PIN. The main backup no longer includes it (this is null); the separate Journal export has it.
   * Older backups may still have one, and importing a backup without it leaves the current Journal alone.
   */
  journal: z
    .object({
      why: z.string().max(WHY_MAX_CHARS),
      startDay: day.nullable(),
      best: z.number().int().min(0),
      entries: z.array(z.object({ occurredAt: z.string().min(10), tags: entryTagsSchema })),
    })
    .nullable()
    .default(null),
  /** The gym routine. Older backups do not have one, and importing one without it keeps the current routine. */
  routine: routineSchema.nullable().default(null),
  /** Watched marks for the AI playlist. Older backups do not have this. */
  watched: z.array(z.string().regex(MARK_KEY)).default([]),
});
export type ExportFile = z.infer<typeof exportFileSchema>;
