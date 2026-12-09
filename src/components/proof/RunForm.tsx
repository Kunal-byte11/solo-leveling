"use client";

import { useState, type FormEvent } from "react";
import { Field, SubmitRow, inputClass, num, type SubmitFn } from "./ui";

export function RunForm({ target, onSubmit }: { target: number; onSubmit: SubmitFn }) {
  const [km, setKm] = useState("");
  const [minutes, setMinutes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const k = num(km);
  const m = num(minutes);
  const pace = k && m && k > 0 ? m / k : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const err = await onSubmit({ type: "run_entry", km: k, minutes: m });
    setBusy(false);
    if (err) setError(err);
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <p className="text-sm text-muted">Target today: {target} km.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Distance (km)">
          <input className={inputClass} inputMode="decimal" value={km} onChange={(e) => setKm(e.target.value)} />
        </Field>
        <Field label="Time (minutes)">
          <input className={inputClass} inputMode="decimal" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        </Field>
      </div>
      {pace ? (
        <p className="font-mono text-sm text-muted">
          Pace: {Math.floor(pace)}:{String(Math.round((pace % 1) * 60)).padStart(2, "0")} min/km
        </p>
      ) : null}
      <SubmitRow busy={busy} error={error} />
    </form>
  );
}
