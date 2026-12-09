"use client";
import { playVoice, setVoiceEnabled, useVoiceEnabled } from "@/lib/voice/play";
import { Checkbox, smallButton } from "./proof/ui";
import { SystemPanel } from "./SystemPanel";

/** The voice switch. It is off until you turn it on. */
export function VoicePanel() {
  const on = useVoiceEnabled();
  return (
    <SystemPanel title="Voice">
      <div className="space-y-3">
        <Checkbox label="Voice announcements" checked={on} onChange={setVoiceEnabled} />
        <p className="text-sm text-muted">
          A short motivational line, in a deep voice, when the daily quests arrive, on level-up and rank-up, when a penalty is issued, and when the wait-it-out timer ends. Phones play
          web sound only after you have tapped the page, and silent mode can mute it.
        </p>
        <button type="button" className={smallButton} onClick={() => playVoice("daily", { force: true })}>
          Play a sample
        </button>
      </div>
    </SystemPanel>
  );
}
