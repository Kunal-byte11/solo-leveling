"use client";
import { useState, type FormEvent } from "react";
import { MusicBar } from "../music/MusicBar";
import { Field, SubmitRow, inputClass, num, type SubmitFn } from "./ui";
/** Gym, your way. Train however you like (and track it in your own app), then log what you did and for how long. */
export function GymLogForm({ onSubmit }: { onSubmit: SubmitFn }) {
  const [trained, setTrained] = useState("");
  const [minutes, setMinutes] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const mins = num(minutes);
    const err = await onSubmit({ type: "gym_session", trained, ...(mins !== undefined ? { minutes: mins } : {}), ...(note.trim() ? { note } : {}) });
    setBusy(false);
    if (err) setError(err);
  }
  return (
    <form onSubmit={submit} className="space-y-5">
      <p className="text-sm text-muted">Train your own way. Log it here when you are done. No timer needed.</p>
      <MusicBar variant="inline" />
      <Field label="What did you train?">
        <input className={inputClass} value={trained} maxLength={120} placeholder="Chest and triceps" onChange={(e) => setTrained(e.target.value)} />
      </Field>
      <Field label="Time in minutes (optional)">
        <input className={inputClass} inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
      </Field>
      <Field label="Note (optional)">
        <textarea className={`${inputClass} min-h-20`} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <SubmitRow busy={busy} error={error} label="Log workout" />
    </form>
  );
}
