"use client";
import { useState, type FormEvent } from "react";
import { MusicBar } from "../music/MusicBar";
import { SubmitRow, type SubmitFn } from "./ui";
/** Gym, your way. Train whatever you like and track it in your own app. One tap marks today's gym done. */
export function GymLogForm({ onSubmit }: { onSubmit: SubmitFn }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const err = await onSubmit({ type: "gym_session" });
    setBusy(false);
    if (err) setError(err);
  }
  return (
    <form onSubmit={submit} className="space-y-5">
      <p className="text-sm text-muted">Train whatever you want. Tap when you are done.</p>
      <MusicBar variant="inline" />
      <SubmitRow busy={busy} error={error} label="I trained today" />
    </form>
  );
}
