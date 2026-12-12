import type { ProofType } from "./proof";

export const PROOF_LABEL: Record<ProofType, string> = {
  problem_log: "Problem log",
  focus_session: "Timer + summary",
  word_log: "Word log",
  run_entry: "Distance + time",
  workout_log: "Workout log",
  gym_session: "Gym log",
  check: "Check-off",
};

/** Short names for quest slugs, used in the weekly review. */
export const GOAL_LABEL: Record<string, string> = {
  penalty: "Penalty",
  dsa: "DSA",
  ai: "AI",
  english: "English",
  run: "Running",
  gym: "Gym",
  redo: "Redo",
};
