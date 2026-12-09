import type { ReactNode } from "react";
import { PROOF_LABEL } from "@/lib/quests/labels";
import type { StoredQuest } from "@/lib/storage/types";

export type QuestState = "todo" | "next" | "done";

type Props = {
  quest: StoredQuest;
  index: number;
  state: QuestState;
  onSelect: () => void;
  /** One line under the title: what to do next. */
  hint?: string;
  /** How far along a multi-part quest is, for example 3 of 5 DSA results. Shown while the quest is open. */
  count?: { done: number; of: number };
  /** Cannot be started yet (for example, nothing is due for a redo). */
  locked?: boolean;
  /** A video to watch for this quest. Shown as a link under the card. */
  watch?: { href?: string; text: string };
  /** Anything else to show under the card while the quest is open (for example the DSA problem link). */
  children?: ReactNode;
};

export function QuestCard({ quest, index, state, onSelect, hint, count, locked, watch, children }: Props) {
  const done = state === "done";
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        disabled={locked || done}
        aria-pressed={done}
        data-state={state}
        data-accent={state === "next"}
        className={`system-panel flex w-full items-center gap-4 p-4 text-left transition-opacity ${
          done ? "opacity-45" : ""
        }`}
      >
        <span
          aria-hidden
          className={`flex h-7 w-7 shrink-0 items-center justify-center border text-sm ${
            done
              ? "border-glow bg-glow/20 text-glow"
              : state === "next"
                ? "border-glow"
                : "border-line"
          }`}
        >
          {done ? "✓" : ""}
        </span>
        <span className="font-mono text-xs text-muted">{String(index + 1).padStart(2, "0")}</span>
        <span className="min-w-0 flex-1">
          <span className={`block font-medium ${done ? "line-through" : ""}`}>{quest.title}</span>
          {hint && !done ? <span className="mt-1 block text-sm text-muted">{hint}</span> : null}
          <span className="mt-1.5 flex flex-wrap gap-2">
            <span className="border border-line px-1.5 py-0.5 font-mono text-xs uppercase tracking-wider text-muted">
              {PROOF_LABEL[quest.proofType]}
            </span>
            {count && !done ? (
              <span data-testid="quest-count" className="border border-glow px-1.5 py-0.5 font-mono text-xs uppercase tracking-wider text-glow">
                {Math.min(count.done, count.of)}/{count.of} logged
              </span>
            ) : null}
            {quest.required ? null : (
              <span data-testid="quest-badge" className="border border-dashed border-line px-1.5 py-0.5 font-mono text-[13px] uppercase tracking-wider text-muted">
                {quest.slug === "gym" ? "Optional" : "Bonus"}
              </span>
            )}
          </span>
        </span>
        <span className="shrink-0 font-mono text-sm text-gold">+{quest.xp} XP</span>
      </button>
      {watch && !done ? (
        watch.href ? (
          <a
            href={watch.href}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-start gap-2 border border-t-0 border-line bg-panel px-4 py-2.5 font-mono text-[13px] leading-snug text-foreground hover:text-glow"
          >
            <span aria-hidden className="text-glow">
              ▶
            </span>
            <span className="min-w-0 flex-1">{watch.text}</span>
            <span aria-hidden className="text-muted">
              ↗
            </span>
          </a>
        ) : (
          <p className="border border-t-0 border-line bg-panel px-4 py-2.5 font-mono text-[13px] leading-snug text-muted">
            {watch.text}
          </p>
        )
      ) : null}
      {!done ? children : null}
    </li>
  );
}
