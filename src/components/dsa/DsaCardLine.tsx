"use client";

import { FALLBACK_NOTE, problemLink } from "@/lib/dsa/links";
import type { LocatedProblem } from "@/lib/dsa/order";
/** The two links are buttons: at least 44px tall, so they are easy to hit with a thumb. */
const linkButton = "flex min-h-[44px] items-center gap-2 border border-line px-3 text-foreground hover:border-glow hover:text-glow";
/** Under the DSA quest card: links to the problem and its topic video. No timer. */
export function DsaCardLine({ problem }: { problem: LocatedProblem | null }) {
  const link = problem ? problemLink(problem.item) : null;
  if (!problem || !link) return null;
  // The topic's own video comes first: the first theory item that has one.
  const learn = problem.topic.items.find((i) => i.kind === "theory" && i.videoUrl)?.videoUrl;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border border-t-0 border-line bg-panel px-4 py-2.5 font-mono text-[13px]" data-testid="dsa-card-line">
      <a
        href={link.href}
        target="_blank"
        rel="noopener noreferrer"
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
      {link.fallback ? (
        <span data-testid="dsa-card-fallback" className="border border-gold px-1.5 py-0.5 text-xs uppercase tracking-wider text-gold">
          {FALLBACK_NOTE[link.kind === "video" ? "video" : "article"]}
        </span>
      ) : null}
    </div>
  );
}
