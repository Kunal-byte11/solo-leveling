"use client";

import { STAT_KEYS, STAT_META } from "@/lib/engine";
import { usePlayer } from "./PlayerProvider";
import { SystemPanel } from "./SystemPanel";

/** Compact side panel for the Quests page. Rank and streak live in the HUD. */
export function StatusSummary({ done, total }: { done: number; total: number }) {
  const { player } = usePlayer();
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);

  return (
    <SystemPanel title="Status">
      <dl className="space-y-3">
        {STAT_KEYS.map((k) => (
          <div key={k} className="flex items-baseline justify-between font-mono">
            <dt className="text-[13px] uppercase tracking-wider text-muted">
              {STAT_META[k].code}
            </dt>
            <dd className="text-lg">{player.stats[k]}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 border-t border-line pt-4 font-mono">
        <div className="mb-2 flex items-baseline justify-between">
          <span className="text-[13px] uppercase tracking-widest text-muted">Today</span>
          <span className="text-xl">
            {done}/{total}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Today's quests"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          className="h-2 bg-line"
        >
          <div className="h-full bg-glow transition-[width]" style={{ width: `${pct}%` }} />
        </div>
      </div>
    </SystemPanel>
  );
}
