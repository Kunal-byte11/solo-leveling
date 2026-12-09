import { exportFileSchema, type ExportFile } from "./types";
import { MIN_MINUTES_FOR } from "@/lib/dsa/config";
import { PROOF_TYPES, proofSchema } from "@/lib/quests/proof";

export type ImportCheck = { ok: true; file: ExportFile } | { ok: false; error: string };

/**
 * Validates an uploaded backup completely before anything is written:
 * file shape, known proof types, and the proof inside every completed quest.
 */
export function checkImport(raw: unknown): ImportCheck {
  const parsed = exportFileSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: `${issue.path.join(".") || "file"}: ${issue.message}` };
  }
  const file = parsed.data;
  const seen = new Set<string>();
  for (const q of file.quests) {
    const key = `${q.day}/${q.slug}`;
    if (seen.has(key)) return { ok: false, error: `Duplicate quest ${key}` };
    seen.add(key);
    if (!(PROOF_TYPES as readonly string[]).includes(q.proofType)) {
      return { ok: false, error: `Unknown proof type "${q.proofType}" in ${key}` };
    }
    if (q.completedAt && !proofSchema.safeParse(q.proof).success) {
      return { ok: false, error: `Invalid proof in completed quest ${key}` };
    }
  }
  // DSA rows must obey the same rules the database enforces, so a bad backup is refused before anything is written.
  const results = new Set<string>();
  const skipDays = new Set<string>();
  for (const r of file.dsaProgress) {
    if (r.skipped) {
      if (r.result !== null || r.minutes !== null || r.slot !== null) return { ok: false, error: `A skipped problem on ${r.day} has a result` };
      if (skipDays.has(r.day)) return { ok: false, error: `More than one skip on ${r.day}` };
      skipDays.add(r.day);
    } else {
      if (r.result === null || r.minutes === null) return { ok: false, error: `${r.problemId} on ${r.day} has no result` };
      if (r.minutes < MIN_MINUTES_FOR[r.result]) return { ok: false, error: `${r.problemId} on ${r.day} has under ${MIN_MINUTES_FOR[r.result]} minutes` };
      if (r.result === "memory" && !["redo", "memory", "bonus"].includes(r.slot ?? "")) return { ok: false, error: `${r.problemId} on ${r.day} was redone from memory on a new problem` };
      const key = `${r.problemId}|${r.day}`;
      if (results.has(key)) return { ok: false, error: `${r.problemId} is logged twice on ${r.day}` };
      results.add(key);
    }
  }
  return { ok: true, file };
}
