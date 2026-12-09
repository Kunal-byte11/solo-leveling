"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { toLocalDay } from "@/lib/engine";
import { resetCount, saveBasics, undoReset } from "@/lib/journal/actions";
import { RELOCK_AFTER_HIDDEN_SECONDS } from "@/lib/journal/config";
import { computeInsights } from "@/lib/journal/insights";
import type { PinRecord, JournalState } from "@/lib/journal/schema";
import { badges, bestStreak, currentStreak, undoable } from "@/lib/journal/streak";
import { PageTitle } from "../PageTitle";
import { usePlayer } from "../PlayerProvider";
import { smallButton } from "../proof/ui";
import { SystemPanel } from "../SystemPanel";
import { BadgesPanel, BasicsForm, InsightsPanel } from "./Panels";
import { ForgotPin, PinConfirm, PinLock, PinSetup } from "./PinScreens";
import { ResetFlow } from "./ResetFlow";
import { WaitItOut, activeWaitEnd } from "./WaitItOut";

/** The PIN panel: set one, change it, or remove it. Changing or removing needs the current PIN. */
function PrivacyPanel({ pin, save }: { pin: PinRecord | null; save: (pin: PinRecord | null) => Promise<void> }) {
  const [mode, setMode] = useState<null | "set" | "change-confirm" | "change" | "remove">(null);
  const done = () => setMode(null);
  return (
    <SystemPanel title="Privacy">
      {mode === null ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-muted">{pin ? "A PIN is set." : "No PIN is set."}</span>
          {pin ? (
            <>
              <button type="button" className={smallButton} onClick={() => setMode("change-confirm")}>
                Change PIN
              </button>
              <button type="button" className={smallButton} onClick={() => setMode("remove")}>
                Remove PIN
              </button>
            </>
          ) : (
            <button type="button" className={smallButton} onClick={() => setMode("set")}>
              Set a PIN
            </button>
          )}
        </div>
      ) : null}
      {mode === "set" || mode === "change" ? (
        <PinSetup
          onDone={async (r) => {
            await save(r);
            done();
          }}
          onSkip={done}
        />
      ) : null}
      {mode === "change-confirm" && pin ? <PinConfirm record={pin} label="Continue" onConfirmed={async () => setMode("change")} onCancel={done} /> : null}
      {mode === "remove" && pin ? (
        <PinConfirm
          record={pin}
          label="Remove PIN"
          onConfirmed={async () => {
            await save(null);
            done();
          }}
          onCancel={done}
        />
      ) : null}
    </SystemPanel>
  );
}

/** Settings, then Journal. The title and the nav say nothing about what it tracks. */
export function JournalView() {
  const { storage } = usePlayer();
  const [state, setState] = useState<JournalState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [forgot, setForgot] = useState(false);
  // A wait that was running when the page was reloaded or the phone was locked comes straight back (after the PIN).
  const [waiting, setWaiting] = useState(() => typeof window !== "undefined" && activeWaitEnd() !== null);
  const [justReset, setJustReset] = useState(false);
  const [editing, setEditing] = useState(false);
  const [skippedPin, setSkippedPin] = useState(false);
  // The time is read only after the page has loaded in the browser, never while it is built (a build-time clock would be wrong).
  const [now, setNow] = useState(0);
  const [today, setToday] = useState("");
  const hiddenAt = useRef<number | null>(null);

  useEffect(() => {
    if (!storage) return;
    let cancelled = false;
    storage
      .getJournal()
      .then((s) => {
        if (cancelled) return;
        setNow(Date.now());
        setToday(toLocalDay(new Date()));
        setState(s);
      })
      .catch((e: Error) => !cancelled && setLoadError(e.message));
    return () => {
      cancelled = true;
    };
  }, [storage]);

  const pin = state?.data.pin ?? null;
  // Lock again when the app has been in the background for a while.
  useEffect(() => {
    const onChange = () => {
      if (document.visibilityState === "hidden") hiddenAt.current = Date.now();
      else if (hiddenAt.current !== null) {
        const away = Date.now() - hiddenAt.current;
        hiddenAt.current = null;
        if (away > RELOCK_AFTER_HIDDEN_SECONDS * 1000 && !activeWaitEnd()) setUnlocked(false);
      }
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);
  const open = state !== null && (pin === null || unlocked);
  const undoEntry = state ? undoable(state.entries, now) : null;
  useEffect(() => {
    if (!undoEntry) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [undoEntry]);

  const update = useCallback((next: JournalState) => setState(next), []);
  const saveData = useCallback(
    async (patch: Partial<JournalState["data"]>) => {
      if (!storage || !state) return;
      const data = { ...state.data, ...patch };
      await storage.saveJournalData(data);
      setState({ ...state, data });
    },
    [storage, state],
  );

  if (!storage) {
    return (
      <div className="space-y-5">
        <PageTitle kicker="[ Settings ]">Journal</PageTitle>
        <p className="notice-panel p-3 text-sm">Sign in to use this page.</p>
      </div>
    );
  }
  if (loadError) {
    return (
      <div className="space-y-5">
        <PageTitle kicker="[ Settings ]">Journal</PageTitle>
        <p role="alert" className="border border-danger p-3 text-sm text-danger">
          Could not load: {loadError}
        </p>
      </div>
    );
  }

  let body: React.ReactNode;
  if (!state) {
    body = <p className="notice-panel p-3 text-xs">Loading...</p>;
  } else if (pin !== null && !unlocked) {
    body = forgot ? (
      <ForgotPin
        confirmPassword={(p) => storage.confirmPassword(p)}
        onReset={async () => {
          await saveData({ pin: null });
          setForgot(false);
          setUnlocked(true);
        }}
        onCancel={() => setForgot(false)}
      />
    ) : (
      <PinLock record={pin} onUnlock={() => setUnlocked(true)} onForgot={() => setForgot(true)} />
    );
  } else if (state.data.startDay === null) {
    // First time: an optional PIN, then the reason and start day.
    body = (
      <div className="max-w-md space-y-5">
        {pin === null && !skippedPin ? (
          <SystemPanel title="Step 1: PIN (optional)">
            <PinSetup
              onDone={async (r) => {
                await saveData({ pin: r });
                setUnlocked(true);
              }}
              onSkip={() => setSkippedPin(true)}
            />
          </SystemPanel>
        ) : (
          <SystemPanel title="Set up">
            <BasicsForm
              why={state.data.why}
              startDay={null}
              today={today}
              submitLabel="Start"
              onSave={async (b) => update(await saveBasics(storage, state, b))}
            />
          </SystemPanel>
        )}
      </div>
    );
  } else {
    const data = state.data;
    const current = currentStreak(data, today);
    const best = bestStreak(data, today);
    body = (
      <div className="max-w-md space-y-5">
        <SystemPanel title="Count" accent>
          <p data-testid="day-count" className="font-display text-5xl font-bold leading-none">
            Day {current}
          </p>
          <p data-testid="best-count" className="mt-2 font-mono text-sm text-muted">
            Best: {best} {best === 1 ? "day" : "days"} · Started {data.startDay}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" className="h-12 flex-1 border border-glow font-mono text-sm uppercase tracking-widest text-glow hover:bg-glow/10" onClick={() => setWaiting(true)}>
              Wait it out
            </button>
            <button type="button" className={smallButton} onClick={() => setEditing((e) => !e)}>
              {editing ? "Close" : "Edit start day"}
            </button>
          </div>
          {editing ? (
            <div className="mt-4 border-t border-line pt-4">
              <BasicsForm
                why={data.why}
                startDay={data.startDay}
                today={today}
                onSave={async (b) => {
                  update(await saveBasics(storage, state, b));
                  setEditing(false);
                }}
                onCancel={() => setEditing(false)}
              />
            </div>
          ) : null}
        </SystemPanel>
        <SystemPanel title="Reset">
          <ResetFlow
            best={best}
            undoEntry={undoEntry}
            justReset={justReset}
            onConfirm={async (chosen) => {
              const at = new Date();
              update(await resetCount(storage, state, toLocalDay(at), at, chosen));
              setNow(at.getTime());
              setToday(toLocalDay(at));
              setJustReset(true);
            }}
            onUndo={async () => {
              update(await undoReset(storage, state, new Date()));
              setJustReset(false);
            }}
          />
        </SystemPanel>
        <SystemPanel title="Badges">
          <BadgesPanel badges={badges(data, today)} />
        </SystemPanel>
        <SystemPanel title="Patterns">
          <InsightsPanel insights={computeInsights(state.entries)} entries={state.entries.length} />
        </SystemPanel>
        <PrivacyPanel pin={data.pin} save={(p) => saveData({ pin: p })} />
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <PageTitle kicker="[ Settings ]">Journal</PageTitle>
      {body}
      {waiting && open && state ? <WaitItOut why={state.data.why} onClose={() => setWaiting(false)} /> : null}
    </div>
  );
}
