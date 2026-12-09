"use client";

import { useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";

export function LoginForm() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.signInWithPassword({
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
    });
    if (error) {
      setError(error.message);
      setBusy(false);
      return;
    }
    // Full load so the game provider picks up the new session.
    window.location.replace(new URL("/", window.location.origin));
  }

  const field =
    "mt-2 w-full border border-line bg-transparent px-4 py-3 font-mono text-base normal-case tracking-normal text-foreground outline-none focus:border-glow";

  return (
    <form onSubmit={onSubmit} className="system-panel space-y-6 p-8">
      <label className="block text-sm uppercase tracking-widest text-muted">
        Email
        <input name="email" type="email" required autoComplete="email" className={field} />
      </label>
      <label className="block text-sm uppercase tracking-widest text-muted">
        Password
        <input name="password" type="password" required autoComplete="current-password" className={field} />
      </label>
      {error ? (
        <p role="alert" className="text-base text-danger">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={busy}
        className="w-full border border-glow px-4 py-3 font-mono text-base uppercase tracking-widest text-glow hover:bg-glow/10 disabled:opacity-50"
      >
        {busy ? "Signing in..." : "Enter"}
      </button>
    </form>
  );
}
