import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { PlayerProvider } from "@/components/PlayerProvider";
import { generateDailyQuests } from "@/lib/quests/templates";
import type { DsaRow } from "@/lib/dsa/attempts";
import type { Routine } from "@/lib/gym/routine";
import type { CompletionRecord } from "@/lib/roadmap";
import type { StoredQuest } from "@/lib/storage/types";

/** The seven daily quests with ids; `doneSlugs` are already completed. */
export function makeQuests(doneSlugs: string[] = [], level = 1): StoredQuest[] {
  return generateDailyQuests("2026-03-02", level).map((q) => ({
    ...q,
    id: `id-${q.slug}`,
    completedAt: doneSlugs.includes(q.slug) ? "2026-03-02T08:00:00Z" : null,
  }));
}

export function renderWithPlayer(ui: ReactElement, opts: { quests?: StoredQuest[]; history?: CompletionRecord[]; watched?: string[]; routine?: Routine | null; dsaRows?: DsaRow[] } = {}) {
  return render(<PlayerProvider initialQuests={opts.quests ?? makeQuests()} initialHistory={opts.history} initialWatched={opts.watched} initialRoutine={opts.routine} initialDsaRows={opts.dsaRows} initialDay="2026-03-10">{ui}</PlayerProvider>);
}
