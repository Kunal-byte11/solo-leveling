import { STAT_KEYS, STAT_META, type StatKey } from "@/lib/engine/config";

/** What the stats and level were the last time a level-up was shown (or the first time the app loaded). */
export type Baseline = { level: number; stats: Record<StatKey, number> };
const KEY = "level-baseline";

export function readBaseline(): Baseline | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Partial<Baseline> | null;
    if (!v || typeof v.level !== "number" || typeof v.stats !== "object" || v.stats === null) return null;
    const stats = {} as Record<StatKey, number>;
    for (const k of STAT_KEYS) {
      const n = (v.stats as Record<string, unknown>)[k];
      if (typeof n !== "number" || !Number.isFinite(n)) return null;
      stats[k] = n;
    }
    return { level: v.level, stats };
  } catch {
    return null;
  }
}
export function writeBaseline(b: Baseline): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ level: b.level, stats: b.stats }));
  } catch {
    // Not fatal: the next level-up simply shows no stat changes.
  }
}

export type StatChange = { key: StatKey; code: string; by: number };
/** Only the stats that really went up since the baseline. Empty when there is no baseline or nothing changed. */
export function statChanges(baseline: Baseline | null, now: Record<StatKey, number>): StatChange[] {
  if (!baseline) return [];
  return STAT_KEYS.filter((k) => now[k] > baseline.stats[k]).map((k) => ({ key: k, code: STAT_META[k].code, by: now[k] - baseline.stats[k] }));
}
