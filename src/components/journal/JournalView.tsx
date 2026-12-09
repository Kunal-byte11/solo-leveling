"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { toLocalDay } from "@/lib/engine";
import { resetCount, saveBasics, undoReset } from "@/lib/journal/actions";
import { RELOCK_AFTER_HIDDEN_SECONDS } from "@/lib/journal/config";
import { computeInsights } from "@/lib/journal/insights";
import type { PinRecord, JournalState } from "@/lib/journal/schema";
import { badges, bestStreak, currentStreak, undoable } from "@/lib/journal/streak";
import type { GameStorage } from "@/lib/storage/types";
import { PageTitle } from "../PageTitle";
import { usePlayer } from "../PlayerProvider";
import { smallButton } from "../proof/ui";
import { SystemPanel } from "../SystemPanel";
import { ExportJournal } from "./ExportJournal";
import { BadgesPanel, BasicsForm, InsightsPanel } from "./Panels";
import { ForgotPin, PinConfirm, PinLock, PinSetup } from "./PinScreens";
import { ResetFlow } from "./ResetFlow";
import { WaitItOut, activeWaitEnd, clearEndedWait } from "./WaitItOut";

/** The PIN panel: change it. Changing needs the current PIN. There is no way to have no PIN. */
function PrivacyPanel({ pin, save }: { pin: PinRecord; save: (pin: PinRecord) => Promise<void> }) {
  const [mode, setMode] = useState<null | "confirm" | "change">(null);
  const done = () => setMode(null);
  return (
    <SystemPanel title="Privacy">
      {mode === null ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-muted">A PIN is set.</span>
          <button type="button" className={smallButton} onClick={() => setMode("confirm")}>
            Change PIN
          </button>
        </div>
      ) : null}
      {mode === "confirm" ? <PinConfirm record={pin} label="Continue" onConfirmed={async () => setMode("change")} onCancel={done} /> : null}
      {mode === "change" ? (
        <PinSetup
          submitLabel="Save new PIN"
          onDone={async (r) => {
            await save(r);
            done();
          }}
        />
      ) : null}
    </SystemPanel>
  );
}

function Header({ children }: { children?: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <PageTitle kicker="[ Settings ]">Journal</PageTitle>
      {children}
    </div>
  );
}

/**
 * Settings, then Journal. The title and the nav say nothing about what it tracks.
 *
 * Before the PIN is entered, the only thing read from the database is the PIN record itself (a salted hash). The reason, the start
 * day and the entries are fetched after it is entered, and dropped from memory the moment the page locks.
 */
export function JournalView() {
  const { storage } = usePlayer();
  // undefined: not known yet. null: no PIN has been set. Otherwise the salted hash.
  const [pin, setPin] = useState<PinRecord | null | undefined>(undefined);
  const [unlocked, setUnlocked] = useState(false);
  // The content. It exists only while the page is unlocked.
  const [state, setState] = useState<JournalState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lockStep, setLockStep] = useState<"pin" | "forgot" | "newpin">("pin");
  // A wait that was running when the page was reloaded or locked comes straight back (after the PIN).
  const [waiting, setWaiting] = useState(() => typeof window !== "undefined" && activeWaitEnd() !== null);
  const [justReset, setJustReset] = useState(false);
  const [editing, setEditing] = useState(false);
  // The time is read only after the page has loaded in the browser, never while it is built (a build-time clock would be wrong).
  const [now, setNow] = useState(0);
  const [today, setToday] = useState("");
  const hiddenAt = useRef<number | null>(null);

  // Step 1: ask only for the PIN record.
  useEffect(() => {
    if (!storage) return;
    let cancelled = false;
    storage
      .getJournalLock()
      .then((l) => !cancelled && setPin(l.pin))
      .catch((e: Error) => !cancelled && setLoadError(e.message));
    return () => {
      cancelled = true;
    };
  }, [storage]);

  // Step 2: only once the page is unlocked, read the content.
  useEffect(() => {
    if (!storage || !unlocked) return;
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
  }, [storage, unlocked]);

  /** Locks the page and drops everything that was read from memory. */
  const lock = useCallback(() => {
    setUnlocked(false);
    setState(null);
    setEditing(false);
    setJustReset(false);
    setWaiting(false);
    setLockStep("pin");
  }, []);
  const unlock = useCallback(() => {
    setLoadError(null);
    setWaiting(activeWaitEnd() !== null);
    setUnlocked(true);
  }, []);

  // Lock again when the app has been in the background for the set time.
  useEffect(() => {
    const onChange = () => {
      if (document.visibilityState === "hidden") hiddenAt.current = Date.now();
      else if (hiddenAt.current !== null) {
        const away = Date.now() - hiddenAt.current;
        hiddenAt.current = null;
        if (away >= RELOCK_AFTER_HIDDEN_SECONDS * 1000) lock();
      }
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, [lock]);

  const open = unlocked && state !== null;
  const undoEntry = state ? undoable(state.entries, now) : null;
  useEffect(() => {
    if (!undoEntry) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [undoEntry]);

  const update = useCallback((next: JournalState) => setState(next), []);
  const choosePin = useCallback(
    async (store: GameStorage, record: PinRecord) => {
      await store.setJournalPin(record);
      setPin(record);
      setState((s) => (s ? { ...s, data: { ...s.data, pin: record } } : s));
    },
    [],
  );

  if (!storage) {
    return (
      <Header>
        <p className="notice-panel p-3 text-sm">Sign in to use this page.</p>
      </Header>
    );
  }
  if (loadError) {
    return (
      <Header>
        <p role="alert" className="border border-danger p-3 text-sm text-danger">
          Could not load: {loadError}
        </p>
      </Header>
    );
  }

  let body: React.ReactNode;
  if (pin === undefined) {
    body = <p className="notice-panel p-3 text-xs">Loading...</p>;
  } else if (pin === null && !unlocked) {
    // A PIN is required. Nothing is shown until one is chosen, and there is no way to skip it.
    body = (
      <div className="max-w-md">
        <SystemPanel title="Set a PIN">
          <PinSetup
            onDone={async (r) => {
              await choosePin(storage, r);
              unlock();
            }}
          />
        </SystemPanel>
      </div>
    );
  } else if (!unlocked) {
    body =
      lockStep === "forgot" ? (
        <ForgotPin confirmPassword={(p) => storage.confirmPassword(p)} onVerified={() => setLockStep("newpin")} onCancel={() => setLockStep("pin")} />
      ) : lockStep === "newpin" ? (
        <div className="max-w-md">
          <SystemPanel title="Choose a new PIN">
            <PinSetup
              submitLabel="Save PIN"
              onDone={async (r) => {
                await choosePin(storage, r);
                unlock();
              }}
            />
          </SystemPanel>
        </div>
      ) : (
        <PinLock record={pin!} onUnlock={unlock} onForgot={() => setLockStep("forgot")} />
      );
  } else if (state === null) {
    body = <p className="notice-panel p-3 text-xs">Loading...</p>;
  } else if (state.data.startDay === null) {
    body = (
      <div className="max-w-md">
        <SystemPanel title="Set up">
          <BasicsForm why={state.data.why} startDay={null} today={today} submitLabel="Start" onSave={async (b) => update(await saveBasics(storage, state, b))} />
        </SystemPanel>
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
            <button
              type="button"
              className="h-12 flex-1 border border-glow font-mono text-sm uppercase tracking-widest text-glow hover:bg-glow/10"
              onClick={() => {
                clearEndedWait();
                setWaiting(true);
              }}
            >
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
        {data.pin ? <PrivacyPanel pin={data.pin} save={(r) => choosePin(storage, r)} /> : null}
        <ExportJournal storage={storage} />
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
