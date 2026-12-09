import { z } from "zod";

export const itemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  /** practice = a problem to solve and log. theory = watch or read first. */
  kind: z.enum(["practice", "theory"]),
  url: z.url().optional(),
  videoUrl: z.url().optional(),
  articleUrl: z.url().optional(),
  /** Taken only from the words in the subsection's label. Left out when the label has none. */
  difficulty: z.enum(["easy", "medium", "hard", "medium-hard"]).optional(),
});

export const topicSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  /** Section or group this topic belongs to, for display. */
  group: z.string().optional(),
  /** must = almost every job asks, often = asked often, bonus = differentiator. */
  priority: z.enum(["must", "often", "bonus"]).optional(),
  /** Where the topic came from, so gaps filled from the tutor notes stay visible. */
  source: z.enum(["tracker", "tutor"]).default("tracker"),
  items: z.array(itemSchema).default([]),
});

// ---- Video playlist (AI roadmap) ----

/** A YouTube video id. Links are always built from this, never stored whole. */
export const youtubeIdSchema = z.string().regex(/^[A-Za-z0-9_-]{11}$/, "Not a YouTube video id");

export const chapterSchema = z.object({
  /** Start time in seconds. */
  t: z.number().int().min(0),
  title: z.string().min(1),
  /** Roadmap topic ids this chapter teaches (matched by chapter title, not by watching). */
  topics: z.array(z.string().min(1)).default([]),
});

export const videoEntrySchema = z.object({
  kind: z.literal("video"),
  id: z.string().min(1),
  youtubeId: youtubeIdSchema,
  /** Short name shown in the app. */
  label: z.string().min(1),
  /** The video's real YouTube title. */
  title: z.string().min(1),
  channel: z.string().min(1),
  /** The roadmap topic it teaches. */
  topic: z.string().min(1),
  seconds: z.number().int().positive(),
  /** core = watch it. skim = watch fast for the ideas. optional = only if you want. */
  role: z.enum(["core", "skim", "optional"]),
  note: z.string().optional(),
  /** Topic ids the whole video covers. Only used for videos with no chapter list. */
  topics: z.array(z.string().min(1)).default([]),
  chapters: z.array(chapterSchema).default([]),
});

/** A topic with no dedicated video, or whose content sits in chapters of other videos. */
export const gapEntrySchema = z.object({
  kind: z.literal("gap"),
  id: z.string().min(1),
  title: z.string().min(1),
  note: z.string().optional(),
  see: z
    .array(z.object({ youtubeId: youtubeIdSchema, t: z.number().int().min(0), label: z.string().min(1) }))
    .default([]),
});

export const checkpointEntrySchema = z.object({
  kind: z.literal("checkpoint"),
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
});

export const playlistEntrySchema = z.discriminatedUnion("kind", [
  videoEntrySchema,
  gapEntrySchema,
  checkpointEntrySchema,
]);

export const stageSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  note: z.string().optional(),
  topics: z.array(topicSchema),
  /** Ordered videos, gaps and the build checkpoint that ends the phase. */
  playlist: z.array(playlistEntrySchema).default([]),
});

export const roadmapSchema = z.object({
  id: z.enum(["dsa", "ai"]),
  title: z.string().min(1),
  version: z.literal(1),
  stages: z.array(stageSchema).min(1),
});

export type Chapter = z.infer<typeof chapterSchema>;
export type VideoEntry = z.infer<typeof videoEntrySchema>;
export type GapEntry = z.infer<typeof gapEntrySchema>;
export type CheckpointEntry = z.infer<typeof checkpointEntrySchema>;
export type PlaylistEntry = z.infer<typeof playlistEntrySchema>;
export type Item = z.infer<typeof itemSchema>;
export type Topic = z.infer<typeof topicSchema>;
export type Stage = z.infer<typeof stageSchema>;
export type Roadmap = z.infer<typeof roadmapSchema>;
