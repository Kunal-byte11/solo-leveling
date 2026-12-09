"use client";

import { useState, type FormEvent } from "react";
import { Checkbox, Field, SubmitRow, inputClass, smallButton, type SubmitFn } from "./ui";

type Row = { word: string; sentence: string };

export function WordLogForm({ count, onSubmit }: { count: number; onSubmit: SubmitFn }) {
  const [done, setDone] = useState(false);
  const [rows, setRows] = useState<Row[]>(() =>
    Array.from({ length: Math.max(1, count) }, () => ({ word: "", sentence: "" })),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const err = await onSubmit({ type: "word_log", duolingoDone: done, words: rows });
    setBusy(false);
    if (err) setError(err);
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <Checkbox label="I finished my Duolingo lesson today" checked={done} onChange={setDone} />
      {rows.map((r, i) => (
        <fieldset key={i} className="space-y-3 border border-line p-3">
          <legend className="px-2 font-mono text-xs uppercase tracking-widest text-glow">Word {i + 1}</legend>
          <Field label="New word or phrase">
            <input
              className={inputClass}
              value={r.word}
              onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, word: e.target.value } : x)))}
            />
          </Field>
          <Field label="Your own sentence" hint="At least 10 characters.">
            <input
              className={inputClass}
              value={r.sentence}
              onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, sentence: e.target.value } : x)))}
            />
          </Field>
        </fieldset>
      ))}
      <button
        type="button"
        className={smallButton}
        disabled={rows.length >= 50}
        onClick={() => setRows((rs) => [...rs, { word: "", sentence: "" }])}
      >
        Add another word
      </button>
      <SubmitRow busy={busy} error={error} />
    </form>
  );
}
