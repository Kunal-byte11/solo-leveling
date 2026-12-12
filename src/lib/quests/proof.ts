import { z } from "zod";
import { DSA_MAX_MINUTES, DSA_RESULTS, HINT_LEVEL_FOR_RESULT, MIN_MINUTES_FOR } from "@/lib/dsa/config";

// Proof is stored as jsonb. These schemas are the only gate between user
// input and the database, so every shape is validated here first.

export const PROOF_TYPES = [
  "problem_log",
  "focus_session",
  "word_log",
  "run_entry",
  "workout_log",
  "gym_session",
  "check",
] as const;
export type ProofType = (typeof PROOF_TYPES)[number];

const text = (label: string, min: number, max = 2000) =>
  z
    .string()
    .trim()
    .min(min, `${label} needs at least ${min} characters`)
    .max(max, `${label} is too long (max ${max})`);

/**
 * One problem in a DSA proof. Two shapes are valid:
 * - NEW: you tapped a result. It has `result` and `minutes`, no text, and `hintLevel` must match the result.
 * - OLD: typed in the earlier form. It has `approach` text and no `result`. Kept valid so finished quests,
 *   backups and history still load. New completions must use the new shape (see validateProof).
 */
export const problemEntrySchema = z
  .object({
    /** Set when the problem came from the roadmap, so progress can be tracked. */
    problemId: z.string().min(1).max(100).optional(),
    title: text("Problem title", 2, 200),
    link: z.url("Link must be a full URL like https://...").optional(),
    approach: text("Approach", 10).optional(),
    /** Tutor hint ladder: 1 = solved alone ... 5 = saw the full solution. */
    hintLevel: z.number().int().min(1).max(5),
    result: z.enum(DSA_RESULTS).optional(),
    /** Minutes worked, from the timer. Only with a result. */
    minutes: z.number().int().min(0).max(DSA_MAX_MINUTES).optional(),
  })
  .superRefine((p, ctx) => {
    if (p.result === undefined) {
      if (p.approach === undefined) ctx.addIssue({ code: "custom", message: "Approach needs at least 10 characters", path: ["approach"] });
      return;
    }
    if (p.minutes === undefined) ctx.addIssue({ code: "custom", message: "A result needs the minutes worked", path: ["minutes"] });
    if (p.hintLevel !== HINT_LEVEL_FOR_RESULT[p.result]) ctx.addIssue({ code: "custom", message: "Hint level does not match the result", path: ["hintLevel"] });
  });

export const problemLogSchema = z.object({
  type: z.literal("problem_log"),
  problems: z.array(problemEntrySchema).min(1, "Log at least one problem").max(20),
  taughtTeddy: z.boolean().default(false),
});

export const focusSessionSchema = z.object({
  type: z.literal("focus_session"),
  minutes: z.number().int().min(1).max(600),
  summary: text("Summary", 30),
  topicId: z.string().min(1).max(100).optional(),
  /** True when this session finished the topic. */
  topicDone: z.boolean().default(false),
  taughtTeddy: z.boolean().default(false),
});

export const wordLogSchema = z.object({
  type: z.literal("word_log"),
  duolingoDone: z.literal(true, "Finish your Duolingo lesson first"),
  words: z
    .array(z.object({ word: text("Word", 2, 60), sentence: text("Sentence", 10, 300) }))
    .min(1, "Add at least one word")
    .max(50),
});

export const runEntrySchema = z.object({
  type: z.literal("run_entry"),
  km: z.number("Enter the distance in km").positive("Distance must be above 0").max(100),
  minutes: z.number("Enter the time in minutes").positive("Time must be above 0").max(1000),
});

export const workoutLogSchema = z.object({
  type: z.literal("workout_log"),
  /** The routine session this followed. Absent for a free workout. */
  sessionId: z.string().max(30).optional(),
  exercises: z
    .array(
      z.object({
        /** Set when picked from the exercise catalogue, so progress and records can be tracked. */
        exerciseId: z.string().regex(/^\d{4}$/).optional(),
        name: text("Exercise name", 2, 120),
        sets: z
          .array(
            z.object({
              reps: z.number("Enter reps").int().min(1, "Reps must be at least 1").max(1000),
              weightKg: z.number("Enter weight (0 for bodyweight)").min(0).max(1000),
            }),
          )
          .min(1, "Add at least one set")
          .max(30),
      }),
    )
    .min(1, "Add at least one exercise")
    .max(30),
});

/** Gym, your way: one tap marks it done. You track the workout itself in your own app. Older logs may carry details. */
export const gymSessionSchema = z.object({
  type: z.literal("gym_session"),
  trained: z.string().trim().max(120, "Too long (max 120)").optional(),
  minutes: z.number("Enter the minutes").int("Minutes must be a whole number").min(1).max(600).optional(),
  note: z.string().trim().max(500, "Note is too long (max 500)").optional(),
});
export const checkSchema = z.object({ type: z.literal("check") });

export const proofSchema = z.discriminatedUnion("type", [
  problemLogSchema,
  focusSessionSchema,
  wordLogSchema,
  runEntrySchema,
  workoutLogSchema,
  gymSessionSchema,
  checkSchema,
]);
export type Proof = z.infer<typeof proofSchema>;
/** What a form builds before validation (defaults not yet applied). */
export type ProofInput = z.input<typeof proofSchema>;

export type ProofCheck = { ok: true; proof: Proof } | { ok: false; error: string };

/**
 * Text that only the old development shortcut ever produced. Rejected so a
 * real account can never be credited with fake proof.
 */
const PLACEHOLDER = /\bdebug (problem|session|squat)\b|placeholder (approach|sentence|summary)/i;

function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  const index = issue.path.find((p) => typeof p === "number");
  const prefix = typeof index === "number" ? `Entry ${index + 1}: ` : "";
  return `${prefix}${issue.message}`;
}

/**
 * Validates raw proof against the quest it is for. Besides the shape, the
 * proof must meet the quest's scaled target (problems solved, minutes, km, words).
 */
export function validateProof(
  proofType: ProofType,
  params: Record<string, unknown>,
  raw: unknown,
): ProofCheck {
  if (PLACEHOLDER.test(JSON.stringify(raw ?? null))) {
    return { ok: false, error: "Placeholder proof is not accepted" };
  }
  const parsed = proofSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const proof = parsed.data;
  // Gym quests made before the simple log still ask for a workout_log. They accept the simple log too, with no minimum.
  const legacyGym = proofType === "workout_log" && proof.type === "gym_session";
  // One tap: every quest can be marked done with a plain check, with no form, timer or minimum.
  if (proof.type === "check") return { ok: true, proof };
  if (proof.type !== proofType && !legacyGym) return { ok: false, error: `Expected ${proofType} proof` };

  const target = typeof params.target === "number" ? params.target : 0;
  switch (proof.type) {
    case "problem_log": {
      if (proof.problems.length < target) return { ok: false, error: `Log at least ${target} problems` };
      // A NEW completion must come from tapped results with the minimum time. Old typed entries stay valid
      // everywhere else (history, backups) but cannot be used to finish a quest today.
      const bad = proof.problems.find((p) => p.result === undefined || p.problemId === undefined);
      if (bad) return { ok: false, error: "Pick a result for each problem" };
      const short = proof.problems.find((p) => (p.minutes ?? 0) < MIN_MINUTES_FOR[p.result!]);
      if (short) return { ok: false, error: `Work on each problem for at least ${MIN_MINUTES_FOR[short.result!]} minutes` };
      if (new Set(proof.problems.map((p) => p.problemId)).size !== proof.problems.length) return { ok: false, error: "Each problem can count once" };
      break;
    }
    case "focus_session":
      if (proof.minutes < target) return { ok: false, error: `Focus for at least ${target} minutes` };
      break;
    case "word_log":
      if (proof.words.length < target) return { ok: false, error: `Add at least ${target} words` };
      break;
    case "run_entry":
      if (proof.km < target) return { ok: false, error: `Run at least ${target} km` };
      break;
    case "workout_log": {
      const sets = proof.exercises.reduce((n, e) => n + e.sets.length, 0);
      if (sets < target) return { ok: false, error: `Log at least ${target} sets` };
      // A real session has more than one exercise. Small targets (older quests) skip this.
      if (target >= 8 && proof.exercises.length < 2) return { ok: false, error: "Log at least 2 exercises" };
      break;
    }
    default:
      break;
  }
  return { ok: true, proof };
}
