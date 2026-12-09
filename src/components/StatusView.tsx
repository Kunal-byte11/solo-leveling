"use client";

import { STAT_KEYS, STAT_META, nextRank, rankForLevel, xpToNext } from "@/lib/engine";
import { PageTitle } from "./PageTitle";
import { usePlayer } from "./PlayerProvider";
import { SystemPanel } from "./SystemPanel";
import { XpBar } from "./XpBar";

const STAT_BAR_MAX = 100;

export function StatusView() {
  const { player, gain, reset, connected, error } = usePlayer();
  const rank = rankForLevel(player.level);
  const upcoming = nextRank(player.level);
  const need = xpToNext(player.level);

  return (
    <div className="space-y-5">
      <PageTitle kicker="[ Player ]">Status</PageTitle>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <SystemPanel title="Rank" accent>
            <div className="flex items-center gap-6">
              <div
                aria-label={`Rank ${rank}`}
                data-rank={rank}
                data-rank-glow
                className="flex h-32 w-32 shrink-0 items-center justify-center border border-glow font-display text-8xl font-bold text-glow shadow-[0_0_18px_var(--glow-soft)]"
              >
                {rank}
              </div>
              <div className="min-w-0 flex-1 font-mono">
                <p className="text-[13px] uppercase tracking-widest text-muted">Level</p>
                <p className="text-5xl leading-none">{String(player.level).padStart(2, "0")}</p>
                <p className="mt-3 text-[13px] text-muted">
                  {upcoming
                    ? `Rank ${upcoming.rank} at level ${upcoming.minLevel}`
                    : "Top rank reached"}
                </p>
              </div>
            </div>
            <div className="mt-6">
              <div className="mb-2 flex justify-between font-mono text-[13px] uppercase tracking-widest text-muted">
                <span>Experience</span>
                <span>
                  {player.xp} / {need} XP
                </span>
              </div>
              <XpBar xp={player.xp} xpToNext={need} />
            </div>
          </SystemPanel>

          <SystemPanel title="Streak">
            <dl className="grid grid-cols-3 gap-3 font-mono">
              <div>
                <dt className="text-xs uppercase tracking-widest text-muted">Current</dt>
                <dd className="text-3xl">{player.streak.current}d</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-widest text-muted">Best</dt>
                <dd className="text-3xl">{player.streak.best}d</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-widest text-muted">Rest tokens</dt>
                <dd className="text-3xl">{player.rest.tokensLeft}</dd>
              </div>
            </dl>
          </SystemPanel>
        </div>

        <div className="space-y-5">
          <SystemPanel title="Stats">
            <dl className="space-y-5">
              {STAT_KEYS.map((k) => (
                <div key={k}>
                  <div className="flex items-baseline justify-between font-mono">
                    <dt>
                      <span className="text-xl tracking-widest">{STAT_META[k].code}</span>
                      <span className="ml-3 text-[13px] uppercase tracking-wider text-muted">
                        {STAT_META[k].name}
                      </span>
                    </dt>
                    <dd className="text-4xl leading-none">{player.stats[k]}</dd>
                  </div>
                  <div className="mt-2 h-1.5 bg-line">
                    <div
                      className="h-full bg-glow"
                      style={{ width: `${Math.min(100, (player.stats[k] / STAT_BAR_MAX) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </dl>
          </SystemPanel>

          {connected || error ? null : (
          <div className="notice-panel p-4">
            <p className="mb-3 font-mono text-xs uppercase tracking-widest">
              Demo mode. Not saved. Sign in to save progress.
            </p>
            <div className="flex flex-wrap gap-2">
              {[25, 100, 400].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => gain(n, "int", 1)}
                  className="border border-line px-3 py-2 font-mono text-[13px] text-foreground hover:border-glow"
                >
                  +{n} XP
                </button>
              ))}
              <button
                type="button"
                onClick={reset}
                className="border border-line px-3 py-2 font-mono text-[13px] text-foreground hover:border-danger"
              >
                Reset
              </button>
            </div>
          </div>
          )}
        </div>
      </div>
    </div>
  );
}
