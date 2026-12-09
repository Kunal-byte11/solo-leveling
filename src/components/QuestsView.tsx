"use client";

import { useMemo, useState } from "react";
import {
  AI_ROADMAP,
  DSA_ROADMAP,
  deriveProgress,
  findItem,
  nextAiTopic,
  nextWatchForTopic,
  watchLine,
} from "@/lib/roadmap";
import { DSA_DAILY_RESULTS, REDO_AFTER_DAYS } from "@/lib/dsa/config";
import { bonusSlot } from "@/lib/dsa/daily";
import { dsaView } from "@/lib/dsa/state";
import type { StoredQuest } from "@/lib/storage/types";
import { GateBanner } from "./GateBanner";
import { HudHeader } from "./HudHeader";
import { PageTitle } from "./PageTitle";
import { usePlayer } from "./PlayerProvider";
import { DsaCardLine } from "./dsa/DsaCardLine";
import { DsaPracticePanel } from "./dsa/DsaPracticePanel";
import { FocusSessionForm } from "./proof/FocusSessionForm";
import { QuestDialog } from "./proof/QuestDialog";
import { RunForm } from "./proof/RunForm";
import { WordLogForm } from "./proof/WordLogForm";
import { draftKey } from "@/lib/gym/draft";
import { GymQuestForm } from "./proof/GymQuestForm";
import { QuestCard, type QuestState } from "./QuestCard";
import { StatusSummary } from "./StatusSummary";

export function QuestsView() {
  const {
    quests, history, watched, routine, dsaRows, schemaV7, penalties, player, day, restToday, schemaReady, connected,
    loading, error, completeQuest, logDsaResult, skipDsaProblem, spendRest, dismissPenalties,
  } = usePlayer();
  const [openId, setOpenId] = useState<string | null>(null);
  const [restError, setRestError] = useState<string | null>(null);

  const progress = useMemo(() => deriveProgress(history, dsaRows), [history, dsaRows]);
  const view = useMemo(() => (day ? dsaView(DSA_ROADMAP, history, dsaRows, day) : null), [day, history, dsaRows]);
  // A DSA quest made earlier today, before the holiday setting, still says 2. Show today's real number.
  const shown = (q: StoredQuest): StoredQuest =>
    q.slug === "dsa" && !q.completedAt
      ? { ...q, title: `DSA: solve and log ${DSA_DAILY_RESULTS} problems`, params: { ...q.params, target: DSA_DAILY_RESULTS } }
      : q;
  const required = quests.filter((q) => q.required);
  const requiredDone = required.filter((q) => q.completedAt).length;
  const allDone = required.length > 0 && requiredDone === required.length;
  const nextId = required.find((q) => !q.completedAt)?.id;
  // A quest that just completed (for example the second DSA result) closes its own dialog.
  const open = quests.find((q) => q.id === openId && !q.completedAt) ?? null;
  const aiNext = useMemo(() => nextAiTopic(AI_ROADMAP, progress), [progress]);
  // The video link follows the quest's topic, not the playlist order.
  const watch = useMemo(
    () => (aiNext ? watchLine(nextWatchForTopic(AI_ROADMAP, aiNext.topic.id, watched)) : null),
    [aiNext, watched],
  );
  const xpLost = penalties.reduce((n, p) => n + p.lost, 0);

  const stateOf = (q: StoredQuest): QuestState =>
    q.completedAt ? "done" : q.id === nextId ? "next" : "todo";

  const titleOf = (id: string) => findItem(DSA_ROADMAP, id)?.item.title ?? id;

  function hintFor(q: StoredQuest): { hint?: string; locked?: boolean } {
    if (q.slug === "dsa") {
      const c = view?.current;
      return { hint: c ? `${c.topic.title} · ${c.item.title}` : "Every problem on the list is done." };
    }
    if (q.slug === "penalty") return { hint: "Required, no XP. Study what you missed." };
    if (q.slug === "ai") return { hint: aiNext ? `Topic: ${aiNext.topic.title}` : "Every topic is done. Log what you studied." };
    if (q.slug === "redo") {
      return view?.redoCurrent
        ? { hint: `Due: ${view.redoCurrent.item.title}` }
        : { hint: `Nothing due yet. A problem you saw the solution for comes back after ${REDO_AFTER_DAYS} days.`, locked: true };
    }
    return {};
  }

  async function submit(quest: StoredQuest, proof: unknown): Promise<string | null> {
    const result = await completeQuest(quest.id, proof);
    if (!result.ok) return result.error;
    setOpenId(null);
    return null;
  }

  function form(q: StoredQuest) {
    const send = (proof: unknown) => submit(q, proof);
    switch (q.proofType) {
      case "problem_log": {
        // No typing: results are tapped and saved one by one, and the last one completes the quest.
        const redo = q.slug === "redo";
        return (
          <DsaPracticePanel
            mode={redo ? "redo" : "dsa"}
            slots={redo ? [bonusSlot(view?.redoCurrent ?? null)] : (view?.plan ?? [])}
            needed={redo ? 1 : DSA_DAILY_RESULTS}
            logged={redo ? (view?.todaysRedo ?? []) : (view?.todaysDsa ?? [])}
            canSkip={view?.canSkip ?? false}
            ready={schemaV7 || !connected}
            onResult={logDsaResult}
            onSkip={skipDsaProblem}
            titleOf={titleOf}
          />
        );
      }
      case "focus_session":
        if (q.slug === "penalty") {
          return (
            <FocusSessionForm
              target={q.params.target}
              timerKey={`focus-timer:${q.id}`}
              next={null}
              heading="You missed a day. Spend this time on what you skipped, then write what you covered."
              onSubmit={send}
            />
          );
        }
        return (
          <FocusSessionForm
            target={q.params.target}
            timerKey={`focus-timer:${q.id}`}
            next={aiNext}
            watch={watch}
            onSubmit={send}
          />
        );
      case "word_log":
        return <WordLogForm count={q.params.target} onSubmit={send} />;
      case "run_entry":
        return <RunForm target={q.params.target} onSubmit={send} />;
      case "workout_log":
        return (
          <GymQuestForm
            draftKey={draftKey(q.id)}
            minSets={q.params.target}
            routine={routine}
            day={day ?? ""}
            history={history}
            onSubmit={send}
          />
        );
      case "check":
        return null;
    }
  }

  return (
    <div className="space-y-5">
      <GateBanner allDone={allDone} rest={restToday} />
      {connected && !schemaV7 ? (
        <p role="note" className="notice-panel p-3 text-xs">
          DSA results cannot be saved yet. Run supabase/migrations/0007_dsa_progress.sql, then supabase/migrations/0008_dsa_holiday.sql.
        </p>
      ) : null}
      {connected && !schemaReady ? (
        <p role="note" className="notice-panel p-3 text-xs">
          Migration 0005 has not been run yet, so penalties and watched marks are off. See docs/supabase-setup.md.
        </p>
      ) : null}
      {penalties.length > 0 ? (
        <div role="alert" className="flex items-start justify-between gap-3 border border-danger bg-danger/10 p-4 text-sm text-danger">
          <p>
            <span className="font-mono text-xs uppercase tracking-widest">[ Penalty ]</span>
            <br />
            You missed {penalties.length} {penalties.length === 1 ? "day" : "days"}.
            {xpLost > 0 ? ` ${xpLost} XP was taken.` : " You had no XP to lose."} A penalty quest was added.
            Your level did not change.
          </p>
          <button type="button" onClick={dismissPenalties} className="shrink-0 border border-danger px-2 py-1 font-mono text-xs uppercase">
            Dismiss
          </button>
        </div>
      ) : null}
      <PageTitle kicker="[ System ]">Daily Quests</PageTitle>
      <HudHeader />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          {error ? (
            <p role="alert" className="border border-danger p-3 text-sm text-danger">
              Could not load your data: {error}
            </p>
          ) : null}
          {loading ? (
            <p className="notice-panel p-3 text-xs">Loading quests...</p>
          ) : (
            <ul className="space-y-3">
              {quests.map((q, i) => (
                <QuestCard
                  key={q.id}
                  quest={shown(q)}
                  count={q.slug === "dsa" ? { done: view?.todaysDsa.length ?? 0, of: DSA_DAILY_RESULTS } : undefined}
                  index={i}
                  state={stateOf(q)}
                  onSelect={() => setOpenId(q.id)}
                  watch={q.slug === "ai" ? (watch ?? undefined) : undefined}
                  {...hintFor(q)}
                >
                  {q.slug === "dsa" ? <DsaCardLine problem={view?.current ?? null} /> : null}
                  {q.slug === "redo" ? <DsaCardLine problem={view?.redoCurrent ?? null} /> : null}
                </QuestCard>
              ))}
            </ul>
          )}
          {!loading && !allDone && !restToday ? (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={player.rest.tokensLeft === 0}
                onClick={async () => setRestError(await spendRest())}
                className="border border-line px-3 py-2 font-mono text-[13px] uppercase tracking-widest hover:border-glow disabled:opacity-40"
              >
                Use a rest token
              </button>
              <span className="font-mono text-xs text-muted">
                {player.rest.tokensLeft} left this month. No penalty for today.
              </span>
              {restError ? (
                <span role="alert" className="text-sm text-danger">
                  {restError}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        <aside>
          <StatusSummary done={requiredDone} total={required.length} />
        </aside>
      </div>
      {open ? (
        <QuestDialog key={open.id} quest={shown(open)} onClose={() => setOpenId(null)}>
          {form(open)}
        </QuestDialog>
      ) : null}
    </div>
  );
}
