"use client";

import { useEffect, type ReactNode } from "react";
import { PROOF_LABEL } from "@/lib/quests/labels";
import type { StoredQuest } from "@/lib/storage/types";

type Props = { quest: StoredQuest; onClose: () => void; children: ReactNode };

export function QuestDialog({ quest, onClose, children }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-background/85 backdrop-blur-sm sm:items-center"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="quest-dialog-title"
        className="system-panel max-h-[92dvh] w-full max-w-xl overflow-y-auto overflow-x-hidden p-4 sm:p-5"
        data-accent="true"
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <p className="system-title text-xs">{PROOF_LABEL[quest.proofType]}</p>
            <h2 id="quest-dialog-title" className="mt-1 text-xl font-semibold">
              {quest.title}
            </h2>
            <p className="mt-1 font-mono text-sm text-gold">+{quest.xp} XP</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="border border-line px-3 py-1 font-mono text-sm hover:border-glow"
          >
            Esc
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
