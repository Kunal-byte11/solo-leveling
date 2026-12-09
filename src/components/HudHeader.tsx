"use client";

import { useEffect, useState } from "react";
import { rankForLevel, xpToNext } from "@/lib/engine";
import { formatCountdown, msUntilMidnight } from "@/lib/time";
import { usePlayer } from "./PlayerProvider";
import { XpBar } from "./XpBar";

export function HudHeader() {
  const { player } = usePlayer();
  // Null until mounted, so server and client render the same markup.
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setLeft(msUntilMidnight(new Date()));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  const rank = rankForLevel(player.level);
  const need = xpToNext(player.level);

  return (
    <section className="system-panel flex flex-wrap items-center gap-x-6 gap-y-4 p-4">
      <div
        aria-label={`Rank ${rank}`}
        data-rank={rank}
        className="flex h-24 w-24 shrink-0 items-center justify-center border border-glow font-display text-6xl font-bold text-glow"
      >
        {rank}
      </div>
      <div className="min-w-[180px] flex-1">
        <div className="mb-2 flex items-baseline justify-between font-mono">
          <span className="text-[13px] uppercase tracking-widest text-muted">Level</span>
          <span className="text-2xl">{String(player.level).padStart(2, "0")}</span>
        </div>
        <XpBar xp={player.xp} xpToNext={need} />
        <p className="mt-1.5 font-mono text-xs text-muted">
          {player.xp} / {need} XP
        </p>
      </div>
      <dl className="flex gap-6 font-mono">
        <div>
          <dt className="text-xs uppercase tracking-widest text-muted">Streak</dt>
          <dd className="text-xl">{player.streak.current}d</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-widest text-muted">Resets in</dt>
          <dd className="text-xl tabular-nums">{left === null ? "--:--:--" : formatCountdown(left)}</dd>
        </div>
      </dl>
    </section>
  );
}
