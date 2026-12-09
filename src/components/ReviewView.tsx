"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  addDays,
  buildWeekReview,
  daysBetween,
  weekStart,
  type WeekEvent,
  type WeekQuest,
} from "@/lib/engine";
import { BACKUP_REMINDER_DAYS, readLastExport, subscribeExport } from "@/lib/backup";
import { GOAL_LABEL } from "@/lib/quests/labels";
import { CORE_SLUGS } from "@/lib/quests/templates";
import { DSA_ROADMAP, AI_ROADMAP, deriveProgress, nextAiTopic, nextDsaProblems, nextWatchForTopic } from "@/lib/roadmap";
import { PageTitle } from "./PageTitle";
import { usePlayer } from "./PlayerProvider";
import { SystemPanel } from "./SystemPanel";

type Loaded = { key: string; quests: WeekQuest[]; events: WeekEvent[]; focus: string };

const label = (slug: string) => GOAL_LABEL[slug] ?? slug;

export function ReviewView() {
  const { storage, day, quests: todayQuests, player, history, dsaRows, watched, loading, error } = usePlayer();
  const [which, setWhich] = useState<"this" | "last">("this");
  const [data, setData] = useState<Loaded | null>(null);
  const [focusText, setFocusText] = useState<{ key: string; text: string } | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const lastExport = useSyncExternalStore(subscribeExport, readLastExport, () => null);

  const thisWeek = day ? weekStart(day) : null;
  const start = thisWeek ? (which === "this" ? thisWeek : addDays(thisWeek, -7)) : null;
  const key = start && storage ? `${start}` : null;

  useEffect(() => {
    if (!storage || !start) return;
    let cancelled = false;
    const end = addDays(start, 6);
    Promise.all([storage.questsInRange(start, end), storage.xpEventsInRange(start, end), storage.getReview(start)])
      .then(([qs, events, review]) => {
        if (cancelled) return;
        setData({
          key: start,
          quests: qs.map((q) => ({ day: q.day, slug: q.slug, required: q.required, completed: q.completedAt !== null })),
          events,
          focus: typeof review?.focus === "string" ? review.focus : "",
        });
      })
      .catch(() => {
        if (!cancelled) setData({ key: start, quests: [], events: [], focus: "" });
      });
    return () => {
      cancelled = true;
    };
  }, [storage, start]);

  // Without a database (demo mode) only today's quests exist.
  const weekQuests: WeekQuest[] | null = useMemo(() => {
    if (!start) return null;
    if (!storage) return todayQuests.map((q) => ({ day: day!, slug: q.slug, required: q.required, completed: q.completedAt !== null }));
    return data && data.key === start ? data.quests : null;
  }, [storage, start, data, todayQuests, day]);

  const review = useMemo(
    () =>
      start && day && weekQuests
        ? buildWeekReview(start, day, weekQuests, data?.events ?? [], player.rest.days, CORE_SLUGS)
        : null,
    [start, day, weekQuests, data, player.rest.days],
  );

  const progress = useMemo(() => deriveProgress(history, dsaRows), [history, dsaRows]);
  const dsaNext = nextDsaProblems(DSA_ROADMAP, progress, 1).problems[0];
  const aiTopic = nextAiTopic(AI_ROADMAP, progress);
  const aiWatch = aiTopic ? nextWatchForTopic(AI_ROADMAP, aiTopic.topic.id, watched) : null;

  const loaded = data && data.key === start ? data : null;
  const draft = focusText && focusText.key === key ? focusText.text : (loaded?.focus ?? "");
  const daysSinceExport = lastExport && day ? daysBetween(lastExport, day) : null;
  const backupDue = daysSinceExport === null || daysSinceExport >= BACKUP_REMINDER_DAYS;

  async function saveFocus() {
    if (!storage || !start) return;
    try {
      await storage.saveReview(start, { focus: draft });
      setSaved("Saved");
    } catch (e) {
      setSaved((e as Error).message);
    }
  }

  return (
    <div className="space-y-5">
      <PageTitle kicker="[ Review ]">Weekly Review</PageTitle>

      {error ? (
        <p role="alert" className="border border-danger p-3 text-sm text-danger">
          Could not load your data: {error}
        </p>
      ) : null}

      <div className="flex gap-2" role="group" aria-label="Week">
        {(["this", "last"] as const).map((w) => (
          <button
            key={w}
            type="button"
            aria-pressed={which === w}
            onClick={() => setWhich(w)}
            className={`border px-3 py-2 font-mono text-[13px] uppercase tracking-widest ${
              which === w ? "border-glow text-glow" : "border-line text-muted hover:border-glow"
            }`}
          >
            {w === "this" ? "This week" : "Last week"}
          </button>
        ))}
        {start ? <span className="self-center font-mono text-xs text-muted">Week of {start}</span> : null}
      </div>

      {loading || !review ? (
        <p className="notice-panel p-3 text-xs">Loading your week...</p>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-5">
            <SystemPanel title="Done" accent>
              <dl className="grid grid-cols-3 gap-3 font-mono">
                <div>
                  <dt className="text-xs uppercase tracking-widest text-muted">Complete days</dt>
                  <dd className="text-3xl" data-testid="complete-days">
                    {review.completeDays}/{review.countedDays}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-widest text-muted">XP earned</dt>
                  <dd className="text-3xl text-gold">+{review.xpEarned}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-widest text-muted">XP lost</dt>
                  <dd className="text-3xl">{review.xpLost > 0 ? `-${review.xpLost}` : "0"}</dd>
                </div>
              </dl>
              <ol className="mt-4 flex gap-1" aria-label="Days">
                {review.days.map((d) => (
                  <li
                    key={d.day}
                    title={d.day}
                    data-state={d.rest ? "rest" : d.complete ? "complete" : d.missed ? "missed" : "open"}
                    className={`flex h-9 flex-1 items-center justify-center border font-mono text-xs ${
                      d.rest
                        ? "border-glow/50 text-glow"
                        : d.complete
                          ? "border-glow bg-glow/20 text-glow"
                          : d.missed
                            ? "border-danger text-danger"
                            : "border-line text-muted"
                    }`}
                  >
                    {d.rest ? "R" : d.complete ? "✓" : d.missed ? "×" : "·"}
                  </li>
                ))}
              </ol>
              <ul className="mt-4 space-y-3">
                {review.goals.map((g) => (
                  <li key={g.slug}>
                    <div className="flex justify-between font-mono text-xs">
                      <span className="uppercase tracking-wider text-muted">{label(g.slug)}</span>
                      <span>
                        {g.done}/{g.total}
                      </span>
                    </div>
                    <div className="mt-1 h-1 bg-line">
                      <div className="h-full bg-glow" style={{ width: `${g.total === 0 ? 0 : (g.done / g.total) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </SystemPanel>

            <SystemPanel title="Slipped">
              {review.slipped.length === 0 ? (
                <p className="text-sm text-muted">Nothing slipped so far this week.</p>
              ) : (
                <ul className="space-y-2" data-testid="slipped">
                  {review.slipped.map((s) => (
                    <li key={s.slug} className="flex justify-between font-mono text-sm">
                      <span>{label(s.slug)}</span>
                      <span className="text-danger">missed {s.missed}×</span>
                    </li>
                  ))}
                </ul>
              )}
            </SystemPanel>
          </div>

          <div className="space-y-5">
            <SystemPanel title="Next week's focus">
              <ul className="mb-4 space-y-1 text-sm">
                <li>
                  <span className="font-mono text-xs uppercase tracking-widest text-glow">DSA </span>
                  {dsaNext ? `${dsaNext.topic.title}: ${dsaNext.item.title}` : "Roadmap finished"}
                </li>
                <li>
                  <span className="font-mono text-xs uppercase tracking-widest text-glow">AI </span>
                  {aiTopic ? aiTopic.topic.title : "Every topic is done"}
                  {aiWatch?.kind === "chapter" ? ` (${aiWatch.video.label} · ${aiWatch.chapter.title})` : ""}
                </li>
              </ul>
              <label className="block font-mono text-xs uppercase tracking-widest text-muted" htmlFor="focus-note">
                Your note
              </label>
              <textarea
                id="focus-note"
                rows={3}
                disabled={!storage}
                value={draft}
                onChange={(e) => {
                  setSaved(null);
                  setFocusText({ key: key ?? "", text: e.target.value });
                }}
                className="mt-1 w-full border border-line bg-transparent px-3 py-2 font-mono text-sm outline-none focus:border-glow disabled:opacity-50"
              />
              <div className="mt-2 flex items-center gap-3">
                <button
                  type="button"
                  disabled={!storage}
                  onClick={saveFocus}
                  className="border border-line px-3 py-2 font-mono text-[13px] uppercase tracking-widest hover:border-glow disabled:opacity-40"
                >
                  Save note
                </button>
                {saved ? <span role="status" className="text-sm text-muted">{saved}</span> : null}
              </div>
            </SystemPanel>

            <SystemPanel title="Streak and rest">
              <dl className="grid grid-cols-3 gap-3 font-mono">
                <div>
                  <dt className="text-xs uppercase tracking-widest text-muted">Streak</dt>
                  <dd className="text-2xl">{player.streak.current}d</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-widest text-muted">Best</dt>
                  <dd className="text-2xl">{player.streak.best}d</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-widest text-muted">Rest tokens</dt>
                  <dd className="text-2xl">{player.rest.tokensLeft}</dd>
                </div>
              </dl>
            </SystemPanel>

            <div className="notice-panel space-y-2 p-4 text-sm" data-testid="reminders">
              <p data-testid="backup-reminder">
                <span className="font-mono text-xs uppercase tracking-widest">Backup </span>
                {daysSinceExport === null
                  ? "You have not exported a backup on this device. "
                  : backupDue
                    ? `Your last backup was ${daysSinceExport} days ago. `
                    : `Last backup ${daysSinceExport} days ago. `}
                <Link href="/settings" className="underline hover:text-glow">
                  Export one in Settings
                </Link>
                .
              </p>
              <p>
                <span className="font-mono text-xs uppercase tracking-widest">Weekly open </span>
                Open the app at least once a week. A free Supabase project pauses when it sits idle.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
