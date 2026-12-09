"use client";
import { previewDaily, previewLevel, previewPenalty } from "@/lib/overlay-state";
import { SystemPanel } from "./SystemPanel";

const button = "border border-line px-3 py-2 font-mono text-[13px] uppercase tracking-widest hover:border-glow";

/**
 * Buttons to look at the full-screen messages without waiting for them to happen. They show your own level, rank and
 * quests, and save nothing. Development only: in a production build this renders nothing, and the buttons are not in the code.
 */
export function PreviewButtons() {
  if (process.env.NODE_ENV === "production") return null;
  return (
    <SystemPanel title="Preview (development only)">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={previewDaily}>
          Daily quest popup
        </button>
        <button type="button" className={button} onClick={() => previewLevel("levelup")}>
          Level-up
        </button>
        <button type="button" className={button} onClick={() => previewLevel("rankup")}>
          Rank-up
        </button>
        <button type="button" className={button} onClick={() => previewPenalty(true)}>
          Penalty screen
        </button>
      </div>
    </SystemPanel>
  );
}
