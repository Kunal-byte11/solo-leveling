"use client";

import Link from "next/link";
import { useMemo } from "react";
import { AI_ROADMAP, DSA_ROADMAP, deriveProgress, nextAiTopic, nextDsaProblems, stageProgress, type Roadmap } from "@/lib/roadmap";
import { dsaView } from "@/lib/dsa/state";
import { PageTitle } from "./PageTitle";
import { usePlayer } from "./PlayerProvider";
import { PlaylistPanel } from "./PlaylistPanel";
import { SystemPanel } from "./SystemPanel";

function RoadmapPanel({
  roadmap,
  progress,
  nextLine,
  extra,
}: {
  roadmap: Roadmap;
  progress: ReturnType<typeof deriveProgress>;
  nextLine: string;
  extra?: string;
}) {
  const stages = stageProgress(roadmap, progress);
  const done = stages.reduce((n, s) => n + s.done, 0);
  const total = stages.reduce((n, s) => n + s.total, 0);
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  const current = stages.find((s) => s.total > 0 && s.done < s.total);

  return (
    <SystemPanel title={roadmap.title}>
      <div className="mb-4 flex items-baseline justify-between font-mono">
        <span className="text-3xl">
          {done}
          <span className="text-lg text-muted"> / {total}</span>
        </span>
        <span className="text-sm text-muted">{pct}%</span>
      </div>
      <div
        role="progressbar"
        aria-label={`${roadmap.title} progress`}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        className="h-2 bg-line"
      >
        <div className="h-full bg-glow" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-4 border border-line p-3 text-sm">
        <span className="mr-2 font-mono text-xs uppercase tracking-widest text-glow">Next</span>
        {nextLine}
      </p>
      {extra ? (
        <p className="mt-2 font-mono text-xs text-muted" data-testid="redo-queue">
          {extra}
        </p>
      ) : null}
      <ol className="mt-4 space-y-3">
        {stages.map(({ stage, done: d, total: t }) => (
          <li key={stage.id} data-current={current?.stage.id === stage.id}>
            <div className="flex items-baseline justify-between gap-3">
              <span className={`text-sm ${current?.stage.id === stage.id ? "text-foreground" : "text-muted"}`}>
                {stage.title}
              </span>
              <span className="shrink-0 font-mono text-xs text-muted">{t === 0 ? "empty" : `${d}/${t}`}</span>
            </div>
            <div className="mt-1 h-1 bg-line">
              <div className="h-full bg-glow/70" style={{ width: `${t === 0 ? 0 : (d / t) * 100}%` }} />
            </div>
            {stage.note && t === 0 ? <p className="mt-1 text-xs text-muted">{stage.note}</p> : null}
          </li>
        ))}
      </ol>
    </SystemPanel>
  );
}

export function TrackerView() {
  const { history, dsaRows, day } = usePlayer();
  const progress = useMemo(() => deriveProgress(history, dsaRows), [history, dsaRows]);
  const view = useMemo(() => (day ? dsaView(DSA_ROADMAP, history, dsaRows, day) : null), [day, history, dsaRows]);
  const dsaNext = nextDsaProblems(DSA_ROADMAP, progress, 1).problems[0];
  const aiNext = nextAiTopic(AI_ROADMAP, progress);

  return (
    <div className="space-y-5">
      <PageTitle kicker="[ Roadmap ]">Tracker</PageTitle>
      <div className="grid gap-5 lg:grid-cols-2">
        <RoadmapPanel
          roadmap={DSA_ROADMAP}
          progress={progress}
          nextLine={dsaNext ? `${dsaNext.topic.title}: ${dsaNext.item.title}` : "Roadmap finished"}
          extra={view ? `Redo queue: ${view.redoDue} due now, ${view.redoWaiting.length} waiting` : undefined}
        />
        <RoadmapPanel
          roadmap={AI_ROADMAP}
          progress={progress}
          nextLine={aiNext ? `${aiNext.topic.title} (${aiNext.stage.title})` : "Every topic is done"}
        />
        <Link
          href="/tracker/gym"
          className="system-panel flex items-center justify-between gap-4 p-4 hover:border-glow lg:col-span-2"
        >
          <span>
            <span className="system-title block text-[11px]">Gym</span>
            <span className="mt-1 block font-medium">Routine, exercise list, weekly muscles and personal bests</span>
          </span>
          <span aria-hidden className="font-mono text-glow">→</span>
        </Link>
        <div className="lg:col-span-2">
          <PlaylistPanel />
        </div>
      </div>
    </div>
  );
}
