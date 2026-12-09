import index from "@/data/gym/exercises.json";

export type Exercise = {
  id: string;
  /** The name shown in the app. */
  name: string;
  /** The dataset's own name, kept searchable, when the app shows a different one. */
  catalogueName?: string;
  bodyPart: string;
  equipment: string;
  target: string;
  secondary: string[];
};

/**
 * The dataset names a few movements differently from how lifters do. These are the same
 * movement (checked against the dataset's written steps), shown under the familiar name.
 */
export const DISPLAY_NAMES: Readonly<Record<string, string>> = {
  "0430": "dumbbell overhead triceps extension", // dataset: "dumbbell standing triceps extension"
  "0410": "dumbbell bulgarian split squat", // dataset: "dumbbell single leg split squat" (back foot on a bench)
  "3562": "barbell hip thrust", // dataset: "barbell glute bridge two legs on bench (male)"
  "0378": "dumbbell rear delt fly", // dataset: "dumbbell rear fly"
  "0314": "dumbbell incline press", // dataset: "dumbbell incline bench press"
  "0292": "dumbbell one-arm row", // dataset: "dumbbell one arm bent-over row"
};

/** Exercises where the reps are counted on each side, so the screen says so. */
export const PER_SIDE: Readonly<Record<string, string>> = {
  "0410": "per leg",
};

// Names, muscles and equipment from the MIT-licensed exercises dataset. See src/data/gym/THIRD_PARTY.md.
export const EXERCISES: readonly Exercise[] = (index as Exercise[]).map((e) =>
  DISPLAY_NAMES[e.id] ? { ...e, name: DISPLAY_NAMES[e.id], catalogueName: e.name } : e,
);

const byId = new Map(EXERCISES.map((e) => [e.id, e]));

export const getExercise = (id: string): Exercise | undefined => byId.get(id);

export const BODY_PARTS: readonly string[] = [...new Set(EXERCISES.map((e) => e.bodyPart))].sort();
export const EQUIPMENT: readonly string[] = [...new Set(EXERCISES.map((e) => e.equipment))].sort();

export type SearchOptions = { text?: string; bodyPart?: string; equipment?: string; limit?: number };

/**
 * Every word you type must appear in the name, target muscle or equipment.
 * Names that start with what you typed come first, then shorter names.
 */
export function searchExercises({ text = "", bodyPart, equipment, limit = 40 }: SearchOptions = {}): Exercise[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const phrase = words.join(" ");
  const hits: { e: Exercise; rank: number }[] = [];
  for (const e of EXERCISES) {
    if (bodyPart && e.bodyPart !== bodyPart) continue;
    if (equipment && e.equipment !== equipment) continue;
    const haystack = `${e.name} ${e.catalogueName ?? ""} ${e.target} ${e.equipment}`;
    if (!words.every((w) => haystack.includes(w))) continue;
    const rank = e.name === phrase ? 0 : e.name.startsWith(phrase) ? 1 : words.every((w) => e.name.includes(w)) ? 2 : 3;
    hits.push({ e, rank });
  }
  hits.sort((a, b) => a.rank - b.rank || a.e.name.length - b.e.name.length || a.e.id.localeCompare(b.e.id));
  return hits.slice(0, limit).map((h) => h.e);
}

let steps: Promise<Record<string, string[]>> | null = null;

/** The written steps for an exercise. The 625 KB file is only fetched the first time it is needed. */
export async function loadInstructions(id: string): Promise<string[]> {
  steps ??= import("@/data/gym/instructions.json").then((m) => (m.default ?? m) as unknown as Record<string, string[]>);
  return (await steps)[id] ?? [];
}

/** Bodyweight exercises log 0 kg unless the lifter adds a belt or vest. */
export const isBodyweight = (e: Pick<Exercise, "equipment"> | undefined): boolean => e?.equipment === "body weight";
