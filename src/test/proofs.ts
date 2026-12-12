import type { StoredQuest } from "@/lib/storage/types";

/** Smallest REAL-LOOKING proof that satisfies a quest. Tests only. */
export function validProofFor(q: Pick<StoredQuest, "proofType" | "params" | "slug">): unknown {
  const n = Math.max(1, Math.ceil(q.params.target));
  switch (q.proofType) {
    case "problem_log":
      // Tapped results, as the app now records them: no typed text, 12 minutes each.
      return {
        type: "problem_log",
        problems: Array.from({ length: n }, (_, i) => ({
          problemId: `dsa-${i + 1}`,
          title: `Problem ${i + 1}`,
          hintLevel: 1,
          result: "alone",
          minutes: 12,
        })),
      };
    case "focus_session":
      return {
        type: "focus_session",
        minutes: n,
        summary: "Studied how embeddings map text to vectors and compared cosine similarity.",
      };
    case "word_log":
      return {
        type: "word_log",
        duolingoDone: true,
        words: Array.from({ length: n }, (_, i) => ({
          word: `resilient${i}`,
          sentence: "She stayed resilient after the setback.",
        })),
      };
    case "run_entry":
      return { type: "run_entry", km: q.params.target, minutes: Math.round(q.params.target * 7) };
    case "gym_session":
      return { type: "gym_session", trained: "Chest and triceps", minutes: 45 };
    case "workout_log":
      return {
        type: "workout_log",
        // Enough real-looking sets to meet the gym quest's minimum (8 sets, 2 exercises).
        exercises: [
          { name: "Back squat", sets: Array.from({ length: 4 }, () => ({ reps: 5, weightKg: 60 })) },
          { name: "Bench press", sets: Array.from({ length: Math.max(4, n - 4) }, () => ({ reps: 5, weightKg: 40 })) },
        ],
      };
    case "check":
      return { type: "check" };
  }
}
