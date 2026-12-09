"use client";
import { useState } from "react";
import { toLocalDay } from "@/lib/engine";
import type { GameStorage } from "@/lib/storage/types";
import { smallButton } from "../proof/ui";
import { SystemPanel } from "../SystemPanel";

/**
 * The Journal's own export. It is never part of the main backup. The button asks first, because the file is plain text:
 * your reason, your start day and every entry, readable by anyone who gets it. The PIN does not protect it.
 */
export function ExportJournal({ storage }: { storage: GameStorage }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  async function download() {
    setBusy(true);
    setNote(null);
    try {
      const file = await storage.exportJournal();
      const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `journal-export-${toLocalDay(new Date())}.json`;
      a.click();
      URL.revokeObjectURL(url);
      const n = file.journal.entries.length;
      setNote({ kind: "ok", text: `Exported ${n} ${n === 1 ? "entry" : "entries"}.` });
      setAsking(false);
    } catch (e) {
      setNote({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }
  return (
    <SystemPanel title="Export">
      <p className="mb-3 text-sm text-muted">The main backup in Settings leaves the Journal out. Export it here, on its own.</p>
      {asking ? (
        <section aria-label="Export warning" className="space-y-3 border border-danger p-3">
          <p data-testid="export-warning" className="text-sm">
            <strong className="text-danger">Warning.</strong> This file holds your reason, your start day and every entry in plain text. The PIN does not
            protect it, and neither does your account password. Anyone who gets the file can read it. Keep it somewhere private, and delete it when you no
            longer need it.
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className={smallButton} disabled={busy} onClick={download}>
              Download anyway
            </button>
            <button type="button" className={smallButton} disabled={busy} onClick={() => setAsking(false)}>
              Cancel
            </button>
          </div>
        </section>
      ) : (
        <button type="button" className={smallButton} onClick={() => setAsking(true)}>
          Export journal
        </button>
      )}
      {note ? (
        <p role="status" className={`mt-3 text-sm ${note.kind === "error" ? "text-danger" : "text-glow"}`}>
          {note.text}
        </p>
      ) : null}
    </SystemPanel>
  );
}
