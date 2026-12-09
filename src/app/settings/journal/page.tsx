import type { Metadata } from "next";
import { JournalView } from "@/components/journal/JournalView";

// A plain title: the tab, the history and the app switcher say nothing about what is inside.
export const metadata: Metadata = { title: "Journal" };

export default function JournalPage() {
  return <JournalView />;
}
