import { z } from "zod";

// The workout in progress, kept on this device so a reload, a locked phone or a closed tab loses nothing.
// It is only sent to the server when you press Finish.

const setRow = z.object({ reps: z.string().max(12), weight: z.string().max(12), done: z.boolean() });

const block = z.object({
  key: z.string().min(1).max(80),
  exerciseId: z.string().regex(/^\d{4}$/).optional(),
  name: z.string().min(1).max(120),
  restSec: z.number().int().min(15).max(900),
  stepKg: z.number().min(0.25).max(20),
  suggestion: z
    .object({
      weightKg: z.number().nullable(),
      reps: z.number(),
      reason: z.string().max(300),
      short: z.string().max(80).optional(),
      starting: z.boolean().optional(),
      last: z.string().max(120).nullable(),
    })
    .nullable(),
  /** The plan for this exercise, shown under its name. Missing in drafts saved before the redesign. */
  targetSets: z.number().int().min(1).max(30).optional(),
  repMin: z.number().int().min(1).max(50).optional(),
  repMax: z.number().int().min(1).max(50).optional(),
  sets: z.array(setRow).max(30),
});

export const draftSchema = z.object({
  v: z.literal(1),
  sessionId: z.string().max(40),
  blocks: z.array(block).max(30),
  /** Which exercise is on screen. */
  current: z.number().int().min(0).max(30).default(0),
  rest: z.object({ endsAt: z.number(), total: z.number().positive() }).nullable(),
});

export type Draft = z.infer<typeof draftSchema>;
export type DraftBlock = z.infer<typeof block>;

export const draftKey = (questId: string) => `gym-draft:${questId}`;

/** Reads a saved draft. Anything missing, malformed or from another version is ignored. */
export function parseDraft(raw: string | null): Draft | null {
  if (!raw) return null;
  try {
    const parsed = draftSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
