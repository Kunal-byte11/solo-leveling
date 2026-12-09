import type { Item } from "@/lib/roadmap/schema";

export type ProblemLink = {
  href: string;
  /** What the link opens. Anything but "problem" is a fallback. */
  kind: "problem" | "video" | "article";
  /** True when the problem has no problem link of its own and this opens a video or article instead. */
  fallback: boolean;
};

/**
 * The link for "Open problem": the problem's own page if it has one, else its video, else its article.
 * Returns null only if the problem has none of the three (the tracker data has no such problem).
 */
export function problemLink(item: Pick<Item, "url" | "videoUrl" | "articleUrl">): ProblemLink | null {
  if (item.url) return { href: item.url, kind: "problem", fallback: false };
  if (item.videoUrl) return { href: item.videoUrl, kind: "video", fallback: true };
  if (item.articleUrl) return { href: item.articleUrl, kind: "article", fallback: true };
  return null;
}

export const FALLBACK_NOTE: Readonly<Record<"video" | "article", string>> = {
  video: "No problem link. Opens a video.",
  article: "No problem link. Opens an article.",
};
