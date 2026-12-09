"use client";
import { STAT_KEYS, STAT_META, nextRank, rankForLevel, xpToNext, type StatKey } from "@/lib/engine";
import { PageTitle } from "./PageTitle";
import { usePlayer } from "./PlayerProvider";
import { SystemPanel } from "./SystemPanel";
import { XpBar } from "./XpBar";
const STAT_BAR_MAX = 100;

/** A faint emblem behind the rank letter: a hexagon, a diamond and four rays. Drawn in the accent colour, very light. */
function Emblem() {
  return (
    <svg
      data-testid="rank-emblem"
      aria-hidden
      viewBox="0 0 100 100"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      className="pointer-events-none absolute inset-0 h-full w-full text-glow opacity-[0.16]"
    >
      <polygon points="50,6 88,28 88,72 50,94 12,72 12,28" />
      <polygon points="50,20 76,50 50,80 24,50" />
      <path d="M50 6V20M50 80V94M12 50H24M76 50H88" />
      <circle cx="50" cy="50" r="30" strokeDasharray="2 4" />
    </svg>
  );
}

/** The one highest stat, or null when two or more share the top value (nothing stands out, so nothing is gold). */
function topStat(stats: Record<StatKey, number>): StatKey | null {
  const max = Math.max(...STAT_KEYS.map((k) => stats[k]));
  const top = STAT_KEYS.filter((k) => stats[k] === max);
  return top.length === 1 ? top[0] : null;
}

export function StatusView() {
  const { player, gain, reset, connected, error } = usePlayer();
  const rank = rankForLevel(player.level);
  const upcoming = nextRank(player.level);
  const need = xpToNext(player.level);
  const top = topStat(player.stats);
  return (
    <div className="space-y-5">
      <PageTitle kicker="[ Player ]">Status</PageTitle>
      <SystemPanel title="Hunter">
        <div className="grid gap-8 md:grid-cols-2">
          <div className="space-y-6">
            <div className="flex items-center gap-5">
              {/* The rank letter carries this screen's one glow. */}
              <div
                aria-label={`Rank ${rank}`}
                data-rank={rank}
                data-rank-glow
                className="relative flex h-32 w-32 shrink-0 items-center justify-center overflow-hidden border border-glow font-display text-[96px] font-bold leading-none sm:h-44 sm:w-44 sm:text-[140px]"
              >
                <Emblem />
                <span className="relative">{rank}</span>
              </div>
              <div className="min-w-0 font-mono">
                <p className="text-[13px] uppercase tracking-widest text-muted">Level</p>
                <p data-testid="level-numerals" className="text-[60px] leading-none sm:text-[68px]">
                  {String(player.level).padStart(2, "0")}
                </p>
                <p className="mt-2 text-[13px] text-muted">
                  {upcoming ? `Rank ${upcoming.rank} at level ${upcoming.minLevel}` : "Top rank reached"}
                </p>
              </div>
            </div>
            <div>
              <div className="mb-2 flex justify-between font-mono text-[13px] uppercase tracking-widest text-muted">
                <span>Experience</span>
                <span>
                  {player.xp} / {need} XP
                </span>
              </div>
              <XpBar xp={player.xp} xpToNext={need} />
            </div>
          </div>
          <ul aria-label="Stats" className="grid grid-rows-5 gap-2">
            {STAT_KEYS.map((k) => {
              const isTop = k === top;
              return (
                <li key={k} data-stat={k} data-top={isTop} className="grid h-16 grid-cols-[3.5rem_1fr_auto] items-center gap-3 font-mono">
                  <span className="text-xl tracking-widest">{STAT_META[k].code}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] uppercase tracking-wider text-muted">{STAT_META[k].name}</span>
                    <span className="mt-1.5 block h-1.5 bg-line">
                      <span
                        className={`block h-full ${isTop ? "bg-gold" : "bg-glow"}`}
                        style={{ width: `${Math.min(100, (player.stats[k] / STAT_BAR_MAX) * 100)}%` }}
                      />
                    </span>
                  </span>
                  <span data-testid={`stat-value-${k}`} className={`text-4xl leading-none ${isTop ? "text-gold" : ""}`}>
                    {player.stats[k]}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </SystemPanel>
      <SystemPanel title="Streak">
        <dl className="grid grid-cols-3 gap-3 font-mono">
          <div>
            <dt className="text-[13px] uppercase tracking-widest text-muted">Current</dt>
            <dd className="text-3xl">{player.streak.current}d</dd>
          </div>
          <div>
            <dt className="text-[13px] uppercase tracking-widest text-muted">Best</dt>
            <dd className="text-3xl">{player.streak.best}d</dd>
          </div>
          <div>
            <dt className="text-[13px] uppercase tracking-widest text-muted">Rest tokens</dt>
            <dd className="text-3xl">{player.rest.tokensLeft}</dd>
          </div>
        </dl>
      </SystemPanel>
      {connected || error ? null : (
        <div className="notice-panel p-4">
          <p className="mb-3 font-mono text-[13px] uppercase tracking-widest">Demo mode. Not saved. Sign in to save progress.</p>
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
            <button type="button" onClick={reset} className="border border-line px-3 py-2 font-mono text-[13px] text-foreground hover:border-danger">
              Reset
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
