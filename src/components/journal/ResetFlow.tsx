"use client";
import { useEffect, useState } from "react";
import { UNDO_MINUTES, TAG_CHOICES, TAG_LABEL, type TagKind } from "@/lib/journal/config";
import type { EntryTags, JournalEntry } from "@/lib/journal/schema";
import { undoMsLeft } from "@/lib/journal/streak";
import { formatCountdown } from "@/lib/time";
import { smallButton } from "../proof/ui";

type Chosen = Pick<EntryTags, "mood" | "place" | "trigger">;
type Props = {
  /** The best streak in days, shown after a reset. */
  best: number;
  /** The newest entry, while it can still be undone. Null otherwise. */
  undoEntry: JournalEntry | null;
  /** The entry just made in this visit, to show the "Day 0" message. */
  justReset: boolean;
  onConfirm: (chosen: Chosen) => Promise<void>;
  onUndo: () => Promise<void>;
};

/** Reset the count: a confirm step first, optional tags, and a few minutes to undo. */
export function ResetFlow({ best, undoEntry, justReset, onConfirm, onUndo }: Props) {
  const [step, setStep] = useState<"idle" | "confirm">("idle");
  const [chosen, setChosen] = useState<Chosen>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!undoEntry) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [undoEntry]);
  async function run(fn: () => Promise<void>, after?: () => void) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      after?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      {justReset ? (
        <div role="status" data-testid="reset-message" className="border border-line p-3 text-sm">
          <p>Logged. Your best so far is {best} {best === 1 ? "day" : "days"}.</p>
          <p className="mt-1 font-medium">Day 0 starts now.</p>
        </div>
      ) : null}
      {undoEntry ? (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={smallButton} disabled={busy} onClick={() => run(onUndo)}>
            Undo
          </button>
          <span data-testid="undo-left" className="font-mono text-xs text-muted">
            {formatCountdown(undoMsLeft(undoEntry, now)).slice(3)} left to undo
          </span>
        </div>
      ) : null}
      {step === "idle" ? (
        <button type="button" className={smallButton} onClick={() => setStep("confirm")}>
          Reset count
        </button>
      ) : (
        <section aria-label="Confirm reset" className="space-y-3 border border-line p-3">
          <p className="text-sm font-medium">Reset the count to Day 0?</p>
          <p className="text-sm text-muted">
            This adds an entry and starts again from today. You can undo it for {UNDO_MINUTES} minutes. Details below are optional.
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            {(Object.keys(TAG_CHOICES) as TagKind[]).map((kind) => (
              <label key={kind} className="block">
                <span className="mb-1 block font-mono text-xs uppercase tracking-widest text-muted">{TAG_LABEL[kind]}</span>
                <select
                  value={chosen[kind] ?? ""}
                  onChange={(e) => setChosen((c) => ({ ...c, [kind]: e.target.value || undefined }))}
                  className="w-full border border-line bg-background px-2 py-2 font-mono text-sm"
                >
                  <option value="">Skip</option>
                  {TAG_CHOICES[kind].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex gap-3">
            <button
              type="button"
              className={smallButton}
              disabled={busy}
              onClick={() =>
                run(
                  () => onConfirm(chosen),
                  () => {
                    setStep("idle");
                    setChosen({});
                  },
                )
              }
            >
              Yes, reset
            </button>
            <button type="button" className={smallButton} disabled={busy} onClick={() => setStep("idle")}>
              Cancel
            </button>
          </div>
        </section>
      )}
      {step === "idle" && error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
