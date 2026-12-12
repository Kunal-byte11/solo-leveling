"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { markExported } from "@/lib/backup";
import { toLocalDay } from "@/lib/engine";
import { checkImport } from "@/lib/storage/export";
import { createClient } from "@/lib/supabase/client";
import credits from "@/data/gym/credits.json";
import { PageTitle } from "./PageTitle";
import { usePlayer } from "./PlayerProvider";
import { PreviewButtons } from "./PreviewButtons";
import { SystemPanel } from "./SystemPanel";
import { VoicePanel } from "./VoicePanel";

const button =
  "border border-line px-3 py-2 font-mono text-[13px] uppercase tracking-widest hover:border-glow disabled:opacity-40";

const FRESH_WORD = "START";
export function SettingsView() {
  const { storage } = usePlayer();
  const fileInput = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  /** Downloads a backup of everything except the Journal. Returns how many quests were in it. */
  async function downloadBackup(): Promise<number> {
    const file = await storage!.exportAll();
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `solo-leveling-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    markExported(toLocalDay(new Date()));
    return file.quests.length;
  }
  async function startFresh() {
    if (!storage) return;
    const typed = window.prompt(
      `This deletes ALL your progress: level, XP, streak, quests and history. You start again at level 1 today.\n\nThe Journal and your gym routine are kept. A backup file is downloaded first.\n\nType ${FRESH_WORD} to go ahead.`,
    );
    if (typed?.trim().toUpperCase() !== FRESH_WORD) {
      if (typed !== null) setNote({ kind: "error", text: `Nothing was changed. Type ${FRESH_WORD} to start fresh.` });
      return;
    }
    setBusy(true);
    try {
      // The backup must succeed first. If it fails, nothing is deleted.
      await downloadBackup();
      await storage.startFresh();
      setNote({ kind: "ok", text: "Done. Starting again from today..." });
      window.location.replace(new URL("/", window.location.origin));
    } catch (e) {
      setNote({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }
  async function exportData() {
    if (!storage) return;
    setBusy(true);
    try {
      const n = await downloadBackup();
      setNote({ kind: "ok", text: `Exported ${n} quests.` });
    } catch (e) {
      setNote({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function importData(file: File) {
    if (!storage) return;
    setBusy(true);
    try {
      const checked = checkImport(JSON.parse(await file.text()));
      if (!checked.ok) throw new Error(checked.error);
      const n = checked.file.quests.length;
      if (!window.confirm(`Replace ALL your current data with this backup (${n} quests)?`)) return;
      await storage.importAll(checked.file);
      setNote({ kind: "ok", text: "Import complete. Reloading..." });
      window.location.reload();
    } catch (e) {
      setNote({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function signOut() {
    await createClient().auth.signOut();
    window.location.replace(new URL("/login", window.location.origin));
  }

  return (
    <div className="space-y-5">
      <PageTitle>Settings</PageTitle>
      <div className="max-w-md space-y-5">
        <SystemPanel title="Backup">
          <p className="mb-4 text-sm text-muted">
            A JSON file on your computer is a second copy of your progress. Export weekly. The Journal is not in it: export that on its own from the Journal page.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} disabled={!storage || busy} onClick={exportData}>
              Export backup
            </button>
            <button
              type="button"
              className={button}
              disabled={!storage || busy}
              onClick={() => fileInput.current?.click()}
            >
              Import backup
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importData(f);
              }}
            />
          </div>
          {!storage ? <p className="mt-3 text-xs text-muted">Sign in to enable backups.</p> : null}
          {note ? (
            <p role="status" className={`mt-3 text-sm ${note.kind === "error" ? "text-danger" : "text-glow"}`}>
              {note.text}
            </p>
          ) : null}
        </SystemPanel>
        <SystemPanel title="Journal">
          <p className="mb-3 text-sm text-muted">Private notes, behind a PIN.</p>
          <Link href="/settings/journal" className={`${button} inline-block`}>
            Open
          </Link>
        </SystemPanel>
        <SystemPanel title="Start fresh">
          <p className="mb-3 text-sm text-muted">
            Back to level 1 from today, with no streak, quests or history. A backup downloads first. The Journal and gym routine stay.
          </p>
          <button type="button" className={`${button} border-danger text-danger`} disabled={!storage || busy} onClick={startFresh}>
            Start fresh
          </button>
        </SystemPanel>
        <SystemPanel title="Music">
          <p className="mb-3 text-sm text-muted">Your own songs, kept on this device. Plays while you train.</p>
          <Link href="/settings/music" className={`${button} inline-block`}>
            Open
          </Link>
        </SystemPanel>
        <SystemPanel title="Credits">
          <p className="text-sm">
            Exercise names, muscles and written steps come from{" "}
            <a className="underline hover:text-glow" href={`https://github.com/${credits.source}/tree/${credits.commit}`} target="_blank" rel="noopener noreferrer">
              {credits.source}
            </a>{" "}
            (MIT licence), which credits {credits.upstream}. No exercise images or animations are used.
          </p>
          <details className="mt-3">
            <summary className="cursor-pointer font-mono text-xs uppercase tracking-wider text-muted hover:text-glow">Licence text</summary>
            <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap border border-line p-3 font-mono text-xs text-muted">{credits.licence}</pre>
          </details>
        </SystemPanel>
        <VoicePanel />
        <PreviewButtons />
        <SystemPanel title="Account">
          <button type="button" className={button} disabled={!storage} onClick={signOut}>
            Sign out
          </button>
        </SystemPanel>
      </div>
    </div>
  );
}
