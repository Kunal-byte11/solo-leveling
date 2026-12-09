"use client";

import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import { SupabaseStorage } from "@/lib/storage/supabase";
import type { GameStorage } from "@/lib/storage/types";
import { PlayerProvider } from "./PlayerProvider";

const OFFLINE_MESSAGE =
  "You appear to be offline. Your quests and progress are stored online, so they need a connection.";
/** Supabase retries a failed login check for a long time. Give up waiting after this. */
const AUTH_TIMEOUT_MS = 10_000;

function subscribeOnline(onChange: () => void): () => void {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** Connects the game to the signed-in user's Supabase data. */
export function SupabaseGame({ children }: { children: ReactNode }) {
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const [storage, setStorage] = useState<GameStorage | null>(null);
  const [pending, setPending] = useState(true);
  const [authFailed, setAuthFailed] = useState(false);

  // Runs again by itself when the connection comes back.
  useEffect(() => {
    if (!online) return;
    let cancelled = false;
    const supabase = createClient();
    const timer = setTimeout(() => {
      if (cancelled) return;
      setAuthFailed(true);
      setPending(false);
    }, AUTH_TIMEOUT_MS);

    supabase.auth
      .getUser()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (data.user) {
          setStorage(new SupabaseStorage(supabase, data.user.id));
          setAuthFailed(false);
        } else if (error && isAuthRetryableFetchError(error)) {
          // No network is different from "not signed in": say so instead of showing an empty app.
          setAuthFailed(true);
        }
      })
      .finally(() => {
        clearTimeout(timer);
        if (!cancelled) setPending(false);
      });

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [online]);

  const unreachable = !storage && (!online || authFailed);

  return (
    <PlayerProvider
      storage={storage}
      pending={pending && online}
      connectionError={unreachable ? OFFLINE_MESSAGE : null}
    >
      {children}
    </PlayerProvider>
  );
}
