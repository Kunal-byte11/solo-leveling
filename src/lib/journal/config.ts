// Every number and label for the Journal lives here. Change the rules by editing this file only.
// The words in the Journal are kept neutral on purpose: someone glancing at the screen should not learn what it tracks.

/** The streak badges, in days. They give no XP. */
export const BADGE_DAYS = [7, 30, 90] as const;
/** Patterns are shown only once there are this many entries. */
export const INSIGHTS_MIN_ENTRIES = 5;
/** After resetting the count, it can be undone for this long. */
export const UNDO_MINUTES = 5;
/** The wait-it-out timer: choose between these lengths, in minutes. */
export const WAIT_MINUTES = { min: 10, max: 15 } as const;
export const WAIT_CHOICES = [WAIT_MINUTES.min, 12, WAIT_MINUTES.max] as const;
/** The phone buzzes in this pattern (milliseconds on, off, on, ...) when the wait-it-out timer ends. */
export const WAIT_VIBRATION_MS = [300, 150, 300, 150, 600] as const;
/** A wait that ended while the phone was locked still shows its "time is up" message for this long afterwards. */
export const WAIT_MESSAGE_GRACE_MINUTES = 60;
/** The longest "why I started" line. */
export const WHY_MAX_CHARS = 200;

// --- PIN ---------------------------------------------------------------------------------------------------------
export const PIN_LENGTH = { min: 4, max: 6 } as const;
/** PBKDF2 rounds. Stored with each PIN, so this can go up later without locking anyone out. */
export const PIN_ITERATIONS = 210_000;
/** After this many wrong PINs in a row, entry is paused for PIN_PAUSE_SECONDS. */
export const PIN_MAX_TRIES = 5;
export const PIN_PAUSE_SECONDS = 60;
/** The Journal locks again if the app was in the background for this long or longer. */
export const RELOCK_AFTER_HIDDEN_SECONDS = 120;

// --- Entry tags: fixed choices only, so nothing personal is ever typed into an entry ---------------------------------
export const TAG_CHOICES = {
  mood: ["stressed", "bored", "lonely", "tired", "anxious", "angry", "fine"],
  place: ["home", "work or college", "outside", "travelling"],
  trigger: ["phone", "social media", "an argument", "idle time", "late at night", "something else"],
} as const;
export type TagKind = keyof typeof TAG_CHOICES;
/** The words on screen. */
export const TAG_LABEL: Readonly<Record<TagKind, string>> = { mood: "Mood", place: "Place", trigger: "Trigger" };
