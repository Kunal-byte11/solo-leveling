// Every number and label for DSA practice lives here. Change the rules by editing this file only.
// (The minimums are also in supabase/migrations/0007 and 0008. A test checks the database agrees.)

// --- The daily quest -------------------------------------------------------------------------------------------
/** New problems per day. */
export const DSA_DAILY_NEW = 2;
/** Redo problems per day. The first comes from the most recent day you logged problems, the second from 2 to 7 days ago. */
export const DSA_DAILY_REDO = 2;
/** "Redid it from memory" problems per day: the hardest problem from the most recent day you logged problems (like redo slot 1). */
export const DSA_DAILY_MEMORY = 1;
/**
 * This many logged results complete the daily DSA quest. Holiday setting: 5.
 * To go back to 2 problems after the holiday, set DSA_DAILY_REDO and DSA_DAILY_MEMORY to 0 (2 new + 0 + 0 = 2).
 */
export const DSA_DAILY_RESULTS = DSA_DAILY_NEW + DSA_DAILY_REDO + DSA_DAILY_MEMORY;
/**
 * Redo slot 1 draws from the most recent day you logged problems: yesterday, unless you took a break.
 * Redo slot 2 draws from problems logged between these many days ago.
 */
export const REDO_WINDOW_DAYS = { from: 2, to: 7 } as const;
/** A problem you saw the solution for returns to the redo BONUS queue after this many days. */
export const REDO_AFTER_DAYS = 7;
/** You may skip one problem per day. */
export const SKIPS_PER_DAY = 1;

// --- Results ---------------------------------------------------------------------------------------------------
export const DSA_RESULTS = ["alone", "hints", "solution", "memory"] as const;
export type DsaResult = (typeof DSA_RESULTS)[number];
/** Which kind of result a row is for. "bonus" is the separate redo bonus quest. */
export const DSA_SLOTS = ["new", "redo", "memory", "bonus"] as const;
export type DsaSlot = (typeof DSA_SLOTS)[number];
export const RESULT_LABEL: Readonly<Record<DsaResult, string>> = {
  alone: "Solved alone",
  hints: "Solved with hints",
  solution: "Saw the solution",
  memory: "Redid it from memory",
};
/** Buttons shown on a new problem. "From memory" only makes sense for a problem you have seen before. */
export const NEW_RESULTS: readonly DsaResult[] = ["alone", "hints", "solution"];

// --- Time ------------------------------------------------------------------------------------------------------
/** The usual minimum before a result button unlocks (Solved alone, Solved with hints). */
export const DSA_MIN_MINUTES = 10;
/** The shorter minimum for "Saw the solution" and "Redid it from memory". */
export const DSA_SHORT_MIN_MINUTES = 5;
/** The most minutes one result can record. A timer left running does not inflate it. */
export const DSA_MAX_MINUTES = 600;
export const MIN_MINUTES_FOR: Readonly<Record<DsaResult, number>> = {
  alone: DSA_MIN_MINUTES,
  hints: DSA_MIN_MINUTES,
  solution: DSA_SHORT_MIN_MINUTES,
  memory: DSA_SHORT_MIN_MINUTES,
};

// --- XP --------------------------------------------------------------------------------------------------------
/** The share of the quest's XP each result pays. */
export const RESULT_XP_FACTOR: Readonly<Record<DsaResult, number>> = { alone: 1, hints: 0.75, solution: 0.6, memory: 1 };
/**
 * The hint level each result is stored as (1 = solved alone ... 5 = saw the full solution), so proofs keep
 * their old shape. XP comes from RESULT_XP_FACTOR, not from this level.
 */
export const HINT_LEVEL_FOR_RESULT: Readonly<Record<DsaResult, 1 | 3 | 5>> = { alone: 1, hints: 3, solution: 5, memory: 1 };
/** What a legacy hint level (from the old text form) counts as. 2 to 4 all meant "needed some help". */
export function resultForHintLevel(level: number): DsaResult {
  return level <= 1 ? "alone" : level >= 5 ? "solution" : "hints";
}

// --- Order -----------------------------------------------------------------------------------------------------
/** Inside one subsection: Easy, then unrated, then Medium, then Hard. Also the order used to find "the hardest". */
export const DIFFICULTY_ORDER = { easy: 0, unrated: 1, medium: 2, "medium-hard": 3, hard: 4 } as const;
