import type { StatKey } from "@/lib/engine/config";
import { DSA_DAILY_RESULTS } from "@/lib/dsa/config";
import { GYM_MIN_SETS, PENALTY_QUEST_MINUTES } from "@/lib/engine/config";
import { scaledTarget } from "@/lib/engine/difficulty";
import type { Day } from "@/lib/engine/dates";
import type { ProofType } from "./proof";

export type NewQuest = {
  day: Day;
  slug: string;
  title: string;
  stat: StatKey;
  xp: number;
  required: boolean;
  proofType: ProofType;
  /** `target` is the scaled number the proof must reach. */
  params: { target: number; unit: string };
};

type Template = {
  slug: string;
  stat: StatKey;
  xp: number;
  required: boolean;
  proofType: ProofType;
  baseTarget: number;
  unit: string;
  title: (target: number) => string;
};

// Core quests are the five goals. Bonus quests give extra XP and never gate the day.
// The clean streak is NOT a quest: it has no XP and lives in its own section (Task 7).
export const TEMPLATES: Template[] = [
  {
    slug: "dsa",
    stat: "int",
    xp: 40,
    required: true,
    proofType: "problem_log",
    // A fixed number of logged results, whatever your level. See DSA_DAILY_RESULTS (the holiday setting is 5).
    baseTarget: DSA_DAILY_RESULTS,
    unit: "problems",
    title: (n) => `DSA: solve and log ${n} problems`,
  },
  {
    slug: "ai",
    stat: "int",
    xp: 40,
    required: true,
    proofType: "focus_session",
    baseTarget: 60,
    unit: "minutes",
    title: (n) => `AI: ${n} minute focus session`,
  },
  {
    slug: "english",
    stat: "lng",
    xp: 30,
    required: true,
    proofType: "word_log",
    baseTarget: 5,
    unit: "words",
    title: (n) => `English: Duolingo lesson + ${n} new words`,
  },
  {
    slug: "run",
    stat: "end",
    xp: 35,
    required: true,
    proofType: "run_entry",
    baseTarget: 2,
    unit: "km",
    title: (n) => `Running: run ${n} km`,
  },
  {
    slug: "gym",
    stat: "str",
    xp: 45,
    required: true,
    proofType: "workout_log",
    baseTarget: GYM_MIN_SETS,
    unit: "sets",
    title: (n) => `Gym: complete today's workout (${n}+ sets)`,
  },
  {
    slug: "redo",
    stat: "int",
    xp: 20,
    required: false,
    proofType: "problem_log",
    baseTarget: 1,
    unit: "problems",
    title: () => "Bonus: redo a problem from your redo queue",
  },
];

/** Added at the top of the list after a missed day. Required, no XP, not scaled by level. */
export const PENALTY_TEMPLATE: Template = {
  slug: "penalty",
  stat: "dis",
  xp: 0,
  required: true,
  proofType: "focus_session",
  baseTarget: PENALTY_QUEST_MINUTES,
  unit: "minutes",
  title: (n) => `Penalty: ${n} minute focus session on what you missed`,
};

/** Every slug a stored quest may have. Rows with other slugs (removed quests) are ignored. */
export const KNOWN_SLUGS: readonly string[] = [PENALTY_TEMPLATE.slug, ...TEMPLATES.map((t) => t.slug)];

export const CORE_SLUGS: readonly string[] = TEMPLATES.filter((t) => t.required).map((t) => t.slug);

/** The quests for one local day. Pure and deterministic for a given level. */
export function generateDailyQuests(
  day: Day,
  level: number,
  opts: { penalty?: boolean; gymRest?: boolean } = {},
): NewQuest[] {
  const templates = opts.penalty ? [PENALTY_TEMPLATE, ...TEMPLATES] : TEMPLATES;
  return templates.map((t) => {
    const scales = t.slug !== "gym" && t.slug !== "redo" && t.slug !== "penalty" && t.slug !== "dsa" && t.baseTarget > 0;
    const target = scales ? scaledTarget(t.baseTarget, level) : t.baseTarget;
    // On a rest day in the routine the gym quest stays available but never gates the day.
    const restGym = t.slug === "gym" && opts.gymRest === true;
    return {
      day,
      slug: t.slug,
      title: restGym ? "Gym: rest day (optional workout)" : t.title(target),
      stat: t.stat,
      xp: t.xp,
      required: restGym ? false : t.required,
      proofType: t.proofType,
      params: { target, unit: t.unit },
    };
  });
}
