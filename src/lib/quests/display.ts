import { DSA_DAILY_RESULTS } from "@/lib/dsa/config";
import type { StoredQuest } from "@/lib/storage/types";

/**
 * A quest as it should be shown today. A DSA quest made earlier in the day, before the holiday setting changed,
 * still says 2 in the database. It is shown with today's real number (DSA_DAILY_RESULTS). Finished quests stay as recorded.
 */
export const displayQuest = (q: StoredQuest): StoredQuest =>
  q.slug === "dsa" && !q.completedAt
    ? { ...q, title: `DSA: solve and log ${DSA_DAILY_RESULTS} problems`, params: { ...q.params, target: DSA_DAILY_RESULTS } }
    : q;
