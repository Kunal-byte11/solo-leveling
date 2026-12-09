"use client";

import { DSA_RESULTS, MIN_MINUTES_FOR, RESULT_LABEL } from "@/lib/dsa/config";
import { FALLBACK_NOTE, problemLink } from "@/lib/dsa/links";
import type { LocatedProblem } from "@/lib/dsa/order";
import { useDsaTimer } from "@/lib/dsa/use-timer";
import { formatCountdown } from "@/lib/time";

/** Each time a result button unlocks at, with the results it unlocks: 5 minutes, then 10 minutes. */
const THRESHOLDS = [...new Set(DSA_RESULTS.map((r) => MIN_MINUTES_FOR[r]))]
  .sort((a, b) => a - b)
  .map((minutes) => ({ minutes, labels: DSA_RESULTS.filter((r) => MIN_MINUTES_FOR[r] === minutes).map((r) => RESULT_LABEL[r]).join(" or ") }));
/** The two links are buttons: at least 44px tall, so they are easy to hit with a thumb. */
const linkButton = "flex min-h-[44px] items-center gap-2 border border-line px-3 text-foreground hover:border-glow hover:text-glow";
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
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border border-t-0 border-line bg-panel px-4 py-2.5 font-mono text-[13px]" data-testid="dsa-card-line">
      <a
        href={link.href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={mark}
        onAuxClick={mark}
        className={linkButton}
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
          className={linkButton}
        >
          Learn this topic <span aria-hidden className="text-muted">↗</span>
        </a>
      ) : null}
      <span data-testid="dsa-card-timer" className="basis-full tabular-nums text-foreground">
        {formatCountdown(t.elapsedMs)}
      </span>
      <div data-testid="dsa-card-thresholds" role="group" aria-label="When results unlock" className="basis-full space-y-0.5 text-[13px]">
        {THRESHOLDS.map(({ minutes, labels }) => {
          const reached = t.unlockedFor(minutes);
          return (
            <p key={minutes} data-reached={reached} className={reached ? "text-glow" : "text-muted"}>
              <span aria-hidden>{reached ? "✓" : "·"}</span> {minutes}:00 {labels}
            </p>
          );
        })}
      </div>
      {link.fallback ? (
        <span data-testid="dsa-card-fallback" className="border border-gold px-1.5 py-0.5 text-xs uppercase tracking-wider text-gold">
          {FALLBACK_NOTE[link.kind === "video" ? "video" : "article"]}
        </span>
      ) : null}
    </div>
  );
}
