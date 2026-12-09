"use client";

import { DSA_MIN_MINUTES } from "@/lib/dsa/config";
import { FALLBACK_NOTE, problemLink } from "@/lib/dsa/links";
import type { LocatedProblem } from "@/lib/dsa/order";
import { useDsaTimer } from "@/lib/dsa/use-timer";
import { formatCountdown } from "@/lib/time";

/** Under the DSA quest card: the problem link and its timer. Opening the link also starts the timer. */
export function DsaCardLine({ problem }: { problem: LocatedProblem | null }) {
  const id = problem?.item.id ?? null;
  const t = useDsaTimer(id);
  const link = problem ? problemLink(problem.item) : null;
  if (!problem || !link) return null;
  // The topic's own video comes first: the first theory item that has one.
  const learn = problem.topic.items.find((i) => i.kind === "theory" && i.videoUrl)?.videoUrl;

  const mark = () => t.open();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border border-t-0 border-line bg-panel px-4 py-2.5 font-mono text-[13px]" data-testid="dsa-card-line">
      <a
        href={link.href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={mark}
        onAuxClick={mark}
        className="flex items-center gap-2 text-foreground hover:text-glow"
      >
        <span aria-hidden className="text-glow">▶</span>
        Open problem
        <span aria-hidden className="text-muted">↗</span>
      </a>
      {learn ? (
        <a
          href={learn}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="learn-topic"
          className="flex items-center gap-2 text-foreground hover:text-glow"
        >
          Learn this topic <span aria-hidden className="text-muted">↗</span>
        </a>
      ) : null}
      <span data-testid="dsa-card-timer" className="tabular-nums text-foreground">
        {formatCountdown(t.elapsedMs)} <span className="text-muted">/ {DSA_MIN_MINUTES}:00</span>
      </span>
      {link.fallback ? (
        <span data-testid="dsa-card-fallback" className="border border-gold px-1.5 py-0.5 text-xs uppercase tracking-wider text-gold">
          {FALLBACK_NOTE[link.kind === "video" ? "video" : "article"]}
        </span>
      ) : null}
    </div>
  );
}
