import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  AI_ROADMAP,
  allVideos,
  chapterMark,
  chapterSeconds,
  formatDuration,
  formatLength,
  formatTimestamp,
  isVideoWatched,
  nextToWatch,
  nextWatchForTopic,
  playlistProgress,
  watchLine,
  videoMark,
  videoUrl,
  type GapEntry,
} from "./index";

const videos = allVideos(AI_ROADMAP);
const byLabel = (needle: string) => videos.find((v) => v.label.includes(needle))!;
const everything = AI_ROADMAP.stages.flatMap((s) => s.playlist);

describe("links are built from ids", () => {
  it("makes a plain watch link and a timestamp link", () => {
    expect(videoUrl("_aWbUudZ5Yo")).toBe("https://www.youtube.com/watch?v=_aWbUudZ5Yo");
    expect(videoUrl("YIv_GDxJqbA", 19405)).toBe("https://www.youtube.com/watch?v=YIv_GDxJqbA&t=19405s");
    expect(videoUrl("YIv_GDxJqbA", 0)).not.toContain("&t=");
    expect(videoUrl("-58TX3yCHI4", 90.9)).toBe("https://www.youtube.com/watch?v=-58TX3yCHI4&t=90s");
  });
  it("refuses anything that is not an 11 character id", () => {
    for (const bad of ["", "short", "has spaces!!", "x&y=1;rm -rf /", "https://evil.test/", "_aWbUudZ5Yo1"]) {
      expect(() => videoUrl(bad)).toThrow();
    }
  });
  it("formats timestamps and durations", () => {
    expect(formatTimestamp(754)).toBe("12:34");
    expect(formatTimestamp(8970)).toBe("2:29:30");
    expect(formatTimestamp(5)).toBe("0:05");
    expect(formatDuration(41700)).toBe("11h 35m");
    expect(formatDuration(1620)).toBe("27m");
  });
  it("never stores a whole URL or the temporary queue link in the data", () => {
    const raw = readFileSync("src/data/roadmaps/ai.json", "utf8");
    expect(raw).not.toContain("watch_videos");
    expect(raw).not.toContain("youtube.com");
    expect(raw).not.toContain("youtu.be");
  });
});

describe("playlist data", () => {
  it("has all 22 videos exactly once, in 9 phases", () => {
    expect(videos).toHaveLength(22);
    expect(new Set(videos.map((v) => v.youtubeId)).size).toBe(22);
    expect(AI_ROADMAP.stages).toHaveLength(9);
  });
  it("ends every phase with exactly one build checkpoint", () => {
    for (const s of AI_ROADMAP.stages) {
      expect(s.playlist.filter((e) => e.kind === "checkpoint"), s.id).toHaveLength(1);
      expect(s.playlist.at(-1)!.kind, s.id).toBe("checkpoint");
    }
  });
  it("keeps chapters in order and inside the video", () => {
    for (const v of videos) {
      v.chapters.forEach((c, i) => {
        expect(c.t, `${v.label} chapter ${i}`).toBeLessThan(v.seconds);
        if (i > 0) expect(c.t).toBeGreaterThan(v.chapters[i - 1].t);
      });
    }
    expect(byLabel("Python full course").chapters.length).toBeGreaterThan(10);
  });
  it("marks the Node.js videos, Pydantic and the extras", () => {
    expect(byLabel("Authentication").role).toBe("skim");
    expect(byLabel("WebSockets").role).toBe("skim");
    for (const l of ["Kafka", "Pydantic crash", "React", "Matplotlib", "Aptitude"]) {
      expect(byLabel(l).role, l).toBe("optional");
    }
    expect(byLabel("Python full course").role).toBe("core");
    expect(byLabel("FastAPI full course").role).toBe("core");
  });
  it("has 'no video yet' entries for every missing topic", () => {
    const gaps = Object.fromEntries(everything.filter((e): e is GapEntry => e.kind === "gap").map((g) => [g.id, g]));
    for (const id of ["gap-chunking", "gap-hybrid", "gap-rerank", "gap-rag-evals", "gap-finetune", "gap-testing",
      "gap-bash", "gap-oauth", "gap-sql-windows", "gap-ml-metrics", "gap-pytorch"]) {
      expect(gaps[id], id).toBeDefined();
      expect(gaps[id].see, `${id} must not point at a video`).toEqual([]);
    }
    expect(gaps["gap-chunking"].title.toLowerCase()).toContain("chunking");
    expect(gaps["gap-rerank"].title.toLowerCase()).toContain("rerank");
  });
  it("only points at chapters that exist in a video in the playlist", () => {
    const ids = new Set(videos.map((v) => v.youtubeId));
    for (const g of everything.filter((e): e is GapEntry => e.kind === "gap")) {
      for (const s of g.see) {
        expect(ids.has(s.youtubeId), `${g.id} -> ${s.youtubeId}`).toBe(true);
        const v = videos.find((x) => x.youtubeId === s.youtubeId)!;
        expect(s.t).toBeLessThan(v.seconds);
      }
    }
  });
  it("labels the three agent videos by what they teach, not 'Gen AI Part N'", () => {
    expect(videos.some((v) => /gen ai part/i.test(v.label))).toBe(false);
    expect(byLabel("part 1").label).toMatch(/agents, LangChain, workflows/);
    expect(byLabel("part 2").label).toMatch(/RAG, deployment/);
    expect(byLabel("part 3").label).toMatch(/guardrails, MCP, evals/);
    const topicGroups = new Set(AI_ROADMAP.stages.flatMap((s) => s.topics).map((t) => t.group));
    expect([...topicGroups].some((g) => /Gen AI Part/.test(g ?? ""))).toBe(false);
  });
  it("shows the RAG chapter of part 2 at 5:23:25", () => {
    const rag = everything.find((e) => e.id === "gap-rag-pipeline") as GapEntry;
    expect(rag.see[0].t).toBe(5 * 3600 + 23 * 60 + 25);
  });
});

describe("nextToWatch", () => {
  const none = new Set<string>();

  it("starts with the first chapter of the first core video, with a timestamp link", () => {
    const n = nextToWatch(AI_ROADMAP, none)!;
    expect(n.video.label).toBe("Python full course");
    expect(n.chapter).toEqual(n.video.chapters[0]);
    expect(n.href).toBe(videoUrl(n.video.youtubeId, n.video.chapters[0].t));
  });
  it("moves to the next chapter when a chapter is marked", () => {
    const py = byLabel("Python full course");
    const n = nextToWatch(AI_ROADMAP, new Set([chapterMark(py, py.chapters[0])]))!;
    expect(n.video.youtubeId).toBe(py.youtubeId);
    expect(n.chapter).toEqual(py.chapters[1]);
    expect(n.href).toContain(`&t=${py.chapters[1].t}s`);
  });
  it("moves to the next video when the whole video, or every chapter, is marked", () => {
    const py = byLabel("Python full course");
    expect(nextToWatch(AI_ROADMAP, new Set([videoMark(py)]))!.video.label).toBe("Git and GitHub (Hindi)");
    const all = new Set(py.chapters.map((c) => chapterMark(py, c)));
    expect(isVideoWatched(py, all)).toBe(true);
    expect(nextToWatch(AI_ROADMAP, all)!.video.label).toBe("Git and GitHub (Hindi)");
  });
  it("points at the whole video when it has no chapter list", () => {
    const rest = new Set(videos.filter((v) => v.label !== "REST API primer" && v.role !== "optional").map(videoMark));
    const n = nextToWatch(AI_ROADMAP, rest)!;
    expect(n.video.label).toBe("REST API primer");
    expect(n.chapter).toBeNull();
    expect(n.href).toBe(videoUrl(n.video.youtubeId));
  });
  it("never suggests an optional video, but does suggest skim ones in order", () => {
    const labels: string[] = [];
    const marked = new Set<string>();
    for (let n = nextToWatch(AI_ROADMAP, marked); n; n = nextToWatch(AI_ROADMAP, marked)) {
      labels.push(n.video.label);
      marked.add(videoMark(n.video));
    }
    expect(labels).toHaveLength(17);
    expect(labels).toContain("Authentication: JWT and refresh tokens (Node)");
    expect(labels).toContain("WebSockets vs polling vs SSE");
    const optional = videos.filter((v) => v.role === "optional").map((v) => v.label);
    expect(optional).toHaveLength(5);
    for (const l of optional) expect(labels, l).not.toContain(l);
    expect(labels.indexOf("FastAPI full course (Pydantic, Postgres, Docker)")).toBeLessThan(labels.indexOf("SQL in one shot"));
  });
  it("follows the phases: LLM basics before RAG before ML before agents", () => {
    const order: string[] = [];
    const marked = new Set<string>();
    for (let n = nextToWatch(AI_ROADMAP, marked); n; n = nextToWatch(AI_ROADMAP, marked)) {
      order.push(n.video.label);
      marked.add(videoMark(n.video));
    }
    const at = (needle: string) => order.findIndex((l) => l.includes(needle));
    expect(at("LLM fundamentals")).toBeLessThan(at("Vector databases"));
    expect(at("Vector databases")).toBeLessThan(at("Machine learning"));
    expect(at("Machine learning")).toBeLessThan(at("part 1"));
    expect(at("part 1")).toBeLessThan(at("part 2"));
    expect(at("part 2")).toBeLessThan(at("part 3"));
  });
  it("returns null when everything that counts is watched", () => {
    const all = new Set(videos.map(videoMark));
    expect(nextToWatch(AI_ROADMAP, all)).toBeNull();
  });
});

describe("playlistProgress", () => {
  it("counts core and skim videos only", () => {
    const p = playlistProgress(AI_ROADMAP.stages, new Set());
    expect(p).toMatchObject({ watched: 0, total: 17 });
    expect(p.secondsLeft).toBe(p.seconds);
  });
  it("ignores marks on optional videos and shrinks the time left", () => {
    const py = byLabel("Python full course");
    const kafka = byLabel("Kafka");
    const p = playlistProgress(AI_ROADMAP.stages, new Set([videoMark(py), videoMark(kafka)]));
    expect(p.watched).toBe(1);
    expect(p.secondsLeft).toBe(p.seconds - py.seconds);
  });
});

describe("chapter length", () => {
  const v = { seconds: 1000, chapters: [{ t: 0, title: "a", topics: [] }, { t: 100, title: "b", topics: [] }, { t: 400, title: "c", topics: [] }] };
  it("runs until the next chapter starts, or the end of the video", () => {
    expect(chapterSeconds(v, v.chapters[0])).toBe(100);
    expect(chapterSeconds(v, v.chapters[1])).toBe(300);
    expect(chapterSeconds(v, v.chapters[2])).toBe(600);
  });
  it("is written for people", () => {
    expect(formatLength(45)).toBe("45s");
    expect(formatLength(1080)).toBe("18 min");
    expect(formatLength(2045)).toBe("34 min");
    expect(formatLength(4140)).toBe("1h 09m");
    expect(formatLength(0)).toBe("0s");
  });
});

describe("topic data", () => {
  const topicIds = new Set(AI_ROADMAP.stages.flatMap((s) => s.topics).map((t) => t.id));
  it("only refers to topics that exist", () => {
    for (const v of videos) {
      for (const t of v.topics) expect(topicIds.has(t), `${v.label} -> ${t}`).toBe(true);
      for (const c of v.chapters) for (const t of c.topics) expect(topicIds.has(t), `${v.label}/${c.title} -> ${t}`).toBe(true);
    }
  });
  it("only gives a whole-video topic to videos that have no chapter list", () => {
    for (const v of videos) if (v.topics.length > 0) expect(v.chapters, v.label).toHaveLength(0);
  });
  it("has video material for most topics and none for the known gaps", () => {
    const covered = (id: string) => nextWatchForTopic(AI_ROADMAP, id, new Set()).kind !== "none";
    const ids = [...topicIds];
    expect(ids.filter(covered).length).toBeGreaterThanOrEqual(65);
    for (const gap of ["5-genai1-chunking", "4-sql-windows", "5-ml-metrics", "3-auth-oauth", "tutor-ft-lora"]) {
      expect(covered(gap), gap).toBe(false);
    }
  });
});

describe("nextWatchForTopic", () => {
  const none = new Set<string>();
  const py = byLabel("Python full course");
  const topic = "1-python-basics";
  const mine = py.chapters.filter((c) => c.topics.includes(topic));

  it("starts at the first chapter that teaches the topic, not the start of the video", () => {
    const w = nextWatchForTopic(AI_ROADMAP, topic, none);
    expect(w.kind).toBe("chapter");
    if (w.kind !== "chapter") return;
    expect(w.chapter.title).toBe("Loops concept in Python");
    expect(w.chapter.t).toBe(8174);
    expect(w.seconds).toBe(2045);
    expect(w.href).toBe(`https://www.youtube.com/watch?v=${py.youtubeId}&t=8174s`);
    expect(mine.map((c) => c.title)).not.toContain("Introduction & course overview");
  });
  it("walks through the topic's chapters in order, then reports it watched", () => {
    const seen = new Set<string>();
    const titles: string[] = [];
    for (let w = nextWatchForTopic(AI_ROADMAP, topic, seen); w.kind === "chapter"; w = nextWatchForTopic(AI_ROADMAP, topic, seen)) {
      titles.push(w.chapter.title);
      seen.add(chapterMark(w.video, w.chapter));
    }
    expect(titles).toEqual(mine.map((c) => c.title));
    expect(titles.length).toBeGreaterThanOrEqual(5);
    expect(nextWatchForTopic(AI_ROADMAP, topic, seen)).toEqual({ kind: "watched" });
  });
  it("treats a whole-video mark as every chapter watched", () => {
    expect(nextWatchForTopic(AI_ROADMAP, topic, new Set([videoMark(py)]))).toEqual({ kind: "watched" });
  });
  it("is not moved by marks on chapters of other topics", () => {
    const other = py.chapters.find((c) => c.title === "Introduction & course overview")!;
    const w = nextWatchForTopic(AI_ROADMAP, topic, new Set([chapterMark(py, other)]));
    expect(w.kind === "chapter" && w.chapter.title).toBe("Loops concept in Python");
  });
  it("returns none for a topic no video covers", () => {
    expect(nextWatchForTopic(AI_ROADMAP, "4-sql-windows", none)).toEqual({ kind: "none" });
    expect(watchLine({ kind: "none" }).href).toBeUndefined();
  });
  it("uses the whole video when it has no chapter list, then moves on to a chapter elsewhere", () => {
    const w = nextWatchForTopic(AI_ROADMAP, "3-rest-design", none);
    expect(w.kind === "video" && w.video.label).toBe("REST API primer");
    const rest = byLabel("REST API primer");
    const next = nextWatchForTopic(AI_ROADMAP, "3-rest-design", new Set([videoMark(rest)]));
    expect(next.kind === "chapter" && next.chapter.title).toMatch(/^What is an API/);
  });
  it("prefers core videos, and never falls back to the optional Pydantic video once those are done", () => {
    const first = nextWatchForTopic(AI_ROADMAP, "1-pydantic-nested", none);
    expect(first.kind === "chapter" && first.video.label).toContain("FastAPI");
    const fastapi = byLabel("FastAPI full course");
    const marks = new Set(fastapi.chapters.filter((c) => c.topics.includes("1-pydantic-nested")).map((c) => chapterMark(fastapi, c)));
    expect(nextWatchForTopic(AI_ROADMAP, "1-pydantic-nested", marks)).toEqual({ kind: "watched" });
  });
  it("offers an optional video only when nothing else covers the topic, and says so", () => {
    const w = nextWatchForTopic(AI_ROADMAP, "2-react-hooks", none);
    expect(w.kind === "video" && w.optional).toBe(true);
    expect(watchLine(w).text).toContain("Watch next (optional): React crash course");
  });
  it("writes the line with the chapter, its length and where it starts", () => {
    const line = watchLine(nextWatchForTopic(AI_ROADMAP, topic, none));
    expect(line.text).toBe("Watch next: Python full course · Loops concept in Python · 34 min (from 2:16:14)");
  });
  it("finds the RAG chapter at 5:23:25 for the RAG topic, and Docker for the deploy topic", () => {
    const rag = nextWatchForTopic(AI_ROADMAP, "5-genai1-rag", none);
    expect(rag.kind === "chapter" && rag.chapter.t).toBe(19405);
    const docker = nextWatchForTopic(AI_ROADMAP, "tutor-docker", none);
    expect(docker.kind === "chapter" && docker.chapter.title).toMatch(/Containerization with Docker/);
  });
});
