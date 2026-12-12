"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  addXp,
  createPlayer,
  gainStat,
  needsPenaltyQuest,
  refreshMonth,
  rankForLevel,
  spendRestToken,
  toLocalDay,
  type DayOutcome,
  type PlayerState,
  type Rank,
  type StatKey,
} from "@/lib/engine";
import { buildAttempts, todaysResults, type DsaRow } from "@/lib/dsa/attempts";
import { DSA_DAILY_RESULTS, MIN_MINUTES_FOR, type DsaResult, type DsaSlot } from "@/lib/dsa/config";
import { dsaProof } from "@/lib/dsa/state";
import { DSA_ROADMAP } from "@/lib/roadmap";
import { workoutHistory } from "@/lib/gym/progress";
import { isRestDay, type Routine } from "@/lib/gym/routine";
import { validateProof } from "@/lib/quests/proof";
import { xpForProof } from "@/lib/quests/xp";
import { applyQuestCompletion } from "@/lib/quests/reward";
import type { CompletionRecord } from "@/lib/roadmap/pick";
import { settleWithStorage } from "@/lib/settle-storage";
import type { CompleteResult, GameStorage, StoredQuest } from "@/lib/storage/types";

export type LevelUpEvent = { id: number; level: number; rank: Rank; rankedUp: boolean };

type Store = {
  player: PlayerState;
  quests: StoredQuest[];
  /** Every finished quest's proof, for roadmap progress. */
  history: CompletionRecord[];
  /** Watched marks for the AI playlist. */
  watched: ReadonlySet<string>;
  /** The user's gym routine, or null before one is chosen. */
  routine: Routine | null;
  /** Saved DSA results and skips. */
  dsaRows: DsaRow[];
  /** False when migrations 0007 and 0008 have not been run, so DSA results cannot be saved. */
  schemaV7: boolean;
  /** Missed days charged on this open. Shown once, then dismissed. */
  penalties: DayOutcome[];
  /** False when migration 0005 has not been run, so marks and penalties are off. */
  schemaReady: boolean;
  day: string | null;
  event: LevelUpEvent | null;
  counter: number;
  error: string | null;
};

type Action =
  | { type: "gain"; xp: number; stat?: StatKey; statAmount?: number }
  | {
      type: "loaded";
      player: PlayerState;
      quests: StoredQuest[];
      history: CompletionRecord[];
      watched: string[];
      routine: Routine | null;
      dsaRows: DsaRow[];
      schemaV7: boolean;
      penalties: DayOutcome[];
      schemaReady: boolean;
      day: string;
    }
  | {
      type: "completed";
      questId: string;
      record: CompletionRecord;
      player: PlayerState;
      levelsGained: number;
      rankedUp: boolean;
    }
  | { type: "player"; player: PlayerState }
  | { type: "routine"; routine: Routine }
  | { type: "dsaRow"; row: DsaRow }
  | { type: "watched"; key: string; on: boolean }
  | { type: "error"; message: string }
  | { type: "dismiss" }
  | { type: "dismissPenalties" }
  | { type: "reset" };

function withEvent(store: Store, player: PlayerState, levelsGained: number, rankedUp: boolean): Store {
  if (levelsGained === 0) return { ...store, player };
  const counter = store.counter + 1;
  return {
    ...store,
    player,
    counter,
    event: { id: counter, level: player.level, rank: rankForLevel(player.level), rankedUp },
  };
}

function reducer(store: Store, action: Action): Store {
  switch (action.type) {
    case "gain": {
      const base = action.stat ? gainStat(store.player, action.stat, action.statAmount ?? 1) : store.player;
      const r = addXp(base, action.xp);
      return withEvent(store, r.state, r.levelsGained, r.rankedUp);
    }
    case "loaded":
      return {
        ...store,
        player: action.player,
        quests: action.quests,
        history: action.history,
        watched: new Set(action.watched),
        routine: action.routine,
        dsaRows: action.dsaRows,
        schemaV7: action.schemaV7,
        penalties: action.penalties,
        schemaReady: action.schemaReady,
        day: action.day,
        error: null,
      };
    case "completed": {
      const quests = store.quests.map((q) =>
        q.id === action.questId ? { ...q, completedAt: new Date().toISOString() } : q,
      );
      return withEvent(
        { ...store, quests, history: [...store.history, action.record], error: null },
        action.player,
        action.levelsGained,
        action.rankedUp,
      );
    }
    case "player":
      return { ...store, player: action.player };
    case "routine":
      return { ...store, routine: action.routine };
    case "dsaRow":
      return { ...store, dsaRows: [...store.dsaRows, action.row] };
    case "watched": {
      const next = new Set(store.watched);
      if (action.on) next.add(action.key);
      else next.delete(action.key);
      return { ...store, watched: next };
    }
    case "error":
      return { ...store, error: action.message };
    case "dismiss":
      return { ...store, event: null };
    case "dismissPenalties":
      return { ...store, penalties: [] };
    case "reset":
      return { ...store, player: createPlayer(), event: null };
  }
}

type Ctx = {
  player: PlayerState;
  quests: StoredQuest[];
  history: CompletionRecord[];
  watched: ReadonlySet<string>;
  routine: Routine | null;
  dsaRows: DsaRow[];
  schemaV7: boolean;
  penalties: DayOutcome[];
  /** The local calendar day the quests belong to. Null until data has loaded. */
  day: string | null;
  /** Today is covered by a rest token. */
  restToday: boolean;
  schemaReady: boolean;
  /** True while the signed-in user's data is loading. */
  loading: boolean;
  error: string | null;
  /** True when data is saved to the database (not the in-memory demo). */
  connected: boolean;
  storage: GameStorage | null;
  event: LevelUpEvent | null;
  gain: (xp: number, stat?: StatKey, statAmount?: number) => void;
  completeQuest: (questId: string, proof: unknown) => Promise<CompleteResult>;
  /** Saves one DSA result at once. DSA_DAILY_RESULTS results today complete the daily quest. Resolves to an error message, or null. */
  logDsaResult: (problemId: string, result: DsaResult, minutes: number, slot: DsaSlot) => Promise<string | null>;
  /** Skips a problem (once a day): it moves to the end of its topic. Resolves to an error message, or null. */
  skipDsaProblem: (problemId: string) => Promise<string | null>;
  /** Saves the gym routine. Resolves to an error message, or null. */
  saveRoutine: (routine: Routine) => Promise<string | null>;
  /** Marks or unmarks a video or chapter. Resolves to an error message, or null. */
  setWatched: (markKey: string, on: boolean) => Promise<string | null>;
  /** Uses a rest token for today. Resolves to an error message, or null. */
  spendRest: () => Promise<string | null>;
  dismiss: () => void;
  dismissPenalties: () => void;
  reset: () => void;
};

const PlayerContext = createContext<Ctx | null>(null);

type Props = {
  children: ReactNode;
  initial?: PlayerState;
  initialQuests?: StoredQuest[];
  initialHistory?: CompletionRecord[];
  initialWatched?: string[];
  initialRoutine?: Routine | null;
  initialDsaRows?: DsaRow[];
  initialDay?: string;
  /** When set, data loads from and saves to this storage. */
  storage?: GameStorage | null;
  /** Parent is still working out who is signed in. */
  pending?: boolean;
  /** Set when the app cannot reach the server at all, for example while offline. */
  connectionError?: string | null;
};

/** At most one refresh per this many ms when you come back to the app. */
export const REFRESH_MIN_GAP_MS = 5_000;
const DAY_CHECK_MS = 60_000;

export function PlayerProvider({
  children,
  initial,
  initialQuests,
  initialHistory,
  initialWatched,
  initialRoutine,
  initialDsaRows,
  initialDay,
  storage = null,
  pending = false,
  connectionError = null,
}: Props) {
  const [store, dispatch] = useReducer(reducer, undefined, (): Store => ({
    player: initial ?? createPlayer(),
    quests: initialQuests ?? [],
    history: initialHistory ?? [],
    watched: new Set(initialWatched ?? []),
    routine: initialRoutine ?? null,
    dsaRows: initialDsaRows ?? [],
    schemaV7: true,
    penalties: [],
    schemaReady: true,
    day: initialDay ?? null,
    event: null,
    counter: 0,
    error: null,
  }));
  // The storage whose data has finished loading. Loading is derived from it.
  const [loadedFor, setLoadedFor] = useState<GameStorage | null>(null);
  const storeRef = useRef(store);
  const busy = useRef(false);
  // Copy the latest state into the ref as soon as it is on screen, before the browser can deliver a tap.
  // A normal effect runs later, so a tap in that gap used to see the previous state ("Unknown quest").
  useLayoutEffect(() => {
    storeRef.current = store;
  });

  const load = useCallback(async () => {
    if (!storage) return;
    try {
      const day = toLocalDay(new Date());
      const stored = await storage.loadPlayer();
      let player = refreshMonth(stored, day);
      const schemaReady = await storage.hasSchemaV5();

      let penalties: DayOutcome[] = [];
      if (schemaReady) {
        const settled = await settleWithStorage(storage, player, day);
        player = settled.player;
        penalties = settled.outcomes.filter((o) => o.penalized);
      }
      if (player !== stored) await storage.savePlayer(player);

      const routine = await storage.getRoutine();
      const schemaV7 = await storage.hasSchemaV7();
      const [quests, history, watched, dsaRows] = await Promise.all([
        storage.ensureDailyQuests(day, player.level, {
          penalty: needsPenaltyQuest(penalties),
          gymRest: isRestDay(routine, day),
        }),
        storage.listCompletions(),
        storage.listWatched(),
        storage.listDsaProgress(),
      ]);
      dispatch({ type: "loaded", player, quests, history, watched, routine, dsaRows, schemaV7, penalties, schemaReady, day });
    } catch (e) {
      dispatch({ type: "error", message: (e as Error).message });
    } finally {
      setLoadedFor(storage);
    }
  }, [storage]);

  useEffect(() => {
    if (!storage) return;
    void load();
  }, [storage, load]);

  // Coming back to the app (switching tabs, reopening the installed app on the phone): read the latest data again,
  // so a quest finished on another device shows as done here too. Skipped while a quest is being saved.
  useEffect(() => {
    if (!storage) return;
    let last = Date.now();
    const onVisible = () => {
      if (document.visibilityState !== "visible" || busy.current) return;
      if (Date.now() - last < REFRESH_MIN_GAP_MS) return;
      last = Date.now();
      void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [storage, load]);
  // New calendar day while the app is open: settle yesterday and fetch the new day's quests.
  useEffect(() => {
    if (!storage) return;
    const id = setInterval(() => {
      const day = storeRef.current.day;
      if (day && toLocalDay(new Date()) !== day) void load();
    }, DAY_CHECK_MS);
    return () => clearInterval(id);
  }, [storage, load]);

  const gain = useCallback(
    (xp: number, stat?: StatKey, statAmount?: number) => dispatch({ type: "gain", xp, stat, statAmount }),
    [],
  );
  const dismiss = useCallback(() => dispatch({ type: "dismiss" }), []);
  const dismissPenalties = useCallback(() => dispatch({ type: "dismissPenalties" }), []);
  const reset = useCallback(() => dispatch({ type: "reset" }), []);

  const completeQuest = useCallback(
    async (questId: string, rawProof: unknown): Promise<CompleteResult> => {
      const { quests, player, day } = storeRef.current;
      const quest = quests.find((q) => q.id === questId);
      if (!quest) return { ok: false, error: "Unknown quest" };
      if (quest.completedAt) return { ok: true, alreadyDone: true, xpAwarded: 0 };

      // Check the proof here first for instant feedback. Storage checks it again.
      const checked = validateProof(quest.proofType, quest.params, rawProof);
      if (!checked.ok) return { ok: false, error: checked.error };
      if (busy.current) return { ok: false, error: "Another quest is being saved" };

      busy.current = true;
      try {
        const today = day ?? toLocalDay(new Date());
        const result: CompleteResult = storage
          ? await storage.completeQuest(questId, checked.proof, today)
          : {
              ok: true,
              alreadyDone: false,
              xpAwarded: xpForProof(quest.xp, checked.proof, {
                priorWorkouts: workoutHistory(storeRef.current.history),
                minSets: Number(quest.params.target) || 0,
              }),
            };
        if (!result.ok || result.alreadyDone) return result;

        const after = quests.map((q) => (q.id === questId ? { ...q, completedAt: "now" } : q));
        const reward = applyQuestCompletion(player, quest, result.xpAwarded, after, today);
        if (storage) await storage.savePlayer(reward.player);
        dispatch({
          type: "completed",
          questId,
          record: { slug: quest.slug, day: today, proof: checked.proof },
          ...reward,
        });
        return result;
      } catch (e) {
        return { ok: false, error: (e as Error).message };
      } finally {
        busy.current = false;
      }
    },
    [storage],
  );

  // Enough results today (DSA_DAILY_RESULTS) finish the DSA quest and one finishes the redo bonus quest. Checked after every change, so a
  // result that was saved but whose completion failed (offline, closed tab) is completed the next time.
  const reconcileDsa = useCallback(async () => {
    const s = storeRef.current;
    const today = s.day ?? toLocalDay(new Date());
    const attempts = buildAttempts(s.dsaRows, s.history);
    for (const [slug, kind, need] of [["dsa", "dsa", DSA_DAILY_RESULTS], ["redo", "redo", 1]] as const) {
      const quest = s.quests.find((q) => q.slug === slug);
      if (!quest || quest.completedAt) continue;
      const todays = todaysResults(attempts, today, kind);
      if (todays.length < need) continue;
      await completeQuest(quest.id, dsaProof(DSA_ROADMAP, todays.slice(0, need)));
    }
  }, [completeQuest]);

  useEffect(() => {
    if (storage && loadedFor !== storage) return;
    void reconcileDsa();
  }, [storage, loadedFor, store.dsaRows, store.quests, reconcileDsa]);

  const logDsaResult = useCallback(
    async (problemId: string, result: DsaResult, minutes: number, slot: DsaSlot): Promise<string | null> => {
      const day = storeRef.current.day ?? toLocalDay(new Date());
      if (storage) {
        const w = await storage.logDsaResult({ problemId, day, result, minutes, slot });
        if (!w.ok) return w.error;
        dispatch({ type: "dsaRow", row: w.row });
        return null;
      }
      if (minutes < MIN_MINUTES_FOR[result]) return `Work for at least ${MIN_MINUTES_FOR[result]} minutes first`;
      if (storeRef.current.dsaRows.some((r) => !r.skipped && r.problemId === problemId && r.day === day)) return "That problem already has a result today.";
      dispatch({ type: "dsaRow", row: { problemId, day, result, minutes, skipped: false, slot, at: new Date().toISOString() } });
      return null;
    },
    [storage],
  );

  const skipDsaProblem = useCallback(
    async (problemId: string): Promise<string | null> => {
      const day = storeRef.current.day ?? toLocalDay(new Date());
      if (storage) {
        const w = await storage.skipDsaProblem({ problemId, day });
        if (!w.ok) return w.error;
        dispatch({ type: "dsaRow", row: w.row });
        return null;
      }
      if (storeRef.current.dsaRows.some((r) => r.skipped && r.day === day)) return "You already skipped a problem today.";
      dispatch({ type: "dsaRow", row: { problemId, day, result: null, minutes: null, skipped: true, at: new Date().toISOString() } });
      return null;
    },
    [storage],
  );

  const saveRoutine = useCallback(
    async (routine: Routine): Promise<string | null> => {
      try {
        if (storage) await storage.saveRoutine(routine);
        dispatch({ type: "routine", routine });
        return null;
      } catch (e) {
        return (e as Error).message;
      }
    },
    [storage],
  );

  const setWatched = useCallback(
    async (markKey: string, on: boolean): Promise<string | null> => {
      if (storage && !storeRef.current.schemaReady) return "Run migration 0005 to save watched marks";
      dispatch({ type: "watched", key: markKey, on });
      if (!storage) return null;
      try {
        await storage.setWatched(markKey, on);
        return null;
      } catch (e) {
        dispatch({ type: "watched", key: markKey, on: !on });
        return (e as Error).message;
      }
    },
    [storage],
  );

  const spendRest = useCallback(async (): Promise<string | null> => {
    const { player, day, quests } = storeRef.current;
    const today = day ?? toLocalDay(new Date());
    const required = quests.filter((q) => q.required);
    if (required.length > 0 && required.every((q) => q.completedAt)) return "Today is already complete";
    const next = spendRestToken(player, today);
    if (!next) return player.rest.days.includes(today) ? "Today is already a rest day" : "No rest tokens left this month";
    try {
      if (storage) await storage.savePlayer(next);
      dispatch({ type: "player", player: next });
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }, [storage]);

  const value = useMemo<Ctx>(
    () => ({
      player: store.player,
      quests: store.quests,
      history: store.history,
      watched: store.watched,
      routine: store.routine,
      dsaRows: store.dsaRows,
      schemaV7: store.schemaV7,
      penalties: store.penalties,
      day: store.day,
      restToday: store.day !== null && store.player.rest.days.includes(store.day),
      schemaReady: store.schemaReady,
      loading: pending || (storage !== null && loadedFor !== storage),
      error: store.error ?? connectionError,
      connected: storage !== null,
      storage,
      event: store.event,
      gain,
      completeQuest,
      logDsaResult,
      skipDsaProblem,
      saveRoutine,
      setWatched,
      spendRest,
      dismiss,
      dismissPenalties,
      reset,
    }),
    [store, pending, loadedFor, storage, connectionError, gain, completeQuest, logDsaResult, skipDsaProblem, saveRoutine, setWatched, spendRest, dismiss, dismissPenalties, reset],
  );
  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer(): Ctx {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("usePlayer must be used inside <PlayerProvider>");
  return ctx;
}
