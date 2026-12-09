// Converts the roadmap data in ../AI-engineer-tracker into this app's JSON schema,
// reordered to follow the tutor notes (the file was later removed from the tracker repo; see git history there). Read-only on the tracker folder.
//   node scripts/convert-roadmaps.mjs
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "rolldown";
import { PLAYLIST, TOPIC_CHAPTERS, hms } from "./ai-playlist-plan.mjs";

const root = path.resolve(import.meta.dirname, "..");
const tracker = path.resolve(root, "../AI-engineer-tracker/src/data");
const outDir = path.join(root, "src/data/roadmaps");

const tmp = mkdtempSync(path.join(tmpdir(), "roadmap-"));
const entry = path.join(tmp, "entry.ts");
writeFileSync(
  entry,
  `export { DSA_SECTIONS } from ${JSON.stringify(path.join(tracker, "dsa"))};
export { CURRICULUM_SECTIONS } from ${JSON.stringify(path.join(tracker, "curriculum"))};`,
);
const bundle = path.join(tmp, "data.mjs");
await build({ input: entry, output: { file: bundle, format: "esm" }, platform: "node", logLevel: "silent" });
const { DSA_SECTIONS, CURRICULUM_SECTIONS } = await import(pathToFileURL(bundle).href);
rmSync(tmp, { recursive: true, force: true });

const clean = (t) =>
  t
    .replace(/\(.*?\)/g, "")
    .replace(/^\d+(\.\d+)*\.?\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
const opt = (v) => (v ? v : undefined);

// ---------- DSA: the tracker's own order ----------
// Each tracker section becomes one stage, in the tracker's order. Topics are its subsections.

/**
 * The tracker titles section 5 "Strings (please do at last)", because its problems reuse patterns from the
 * other sections. When true, the Strings stage is moved to the very end. Set it to false to leave Strings at
 * its tracker position (section 5). This is the ONLY place that decides it.
 */
const STRINGS_LAST = true;
const STRINGS_SECTION = 5;

/**
 * Difficulty comes ONLY from the words in a subsection's label ("3.1 EASY", "6.3 Medium problems of SLL").
 * Nothing is looked up from LeetCode or anywhere else, and a subsection with no such word stays unrated.
 */
function difficultyOf(label) {
  if (/medium\s*\/\s*hard/i.test(label)) return "medium-hard";
  if (/\beasy\b/i.test(label)) return "easy";
  if (/\bmedium\b/i.test(label)) return "medium";
  if (/\bhard\b/i.test(label)) return "hard";
  return undefined;
}

const sectionOrder = DSA_SECTIONS.map((x) => x.number);
if (STRINGS_LAST) sectionOrder.push(...sectionOrder.splice(sectionOrder.indexOf(STRINGS_SECTION), 1));

const dsa = {
  id: "dsa",
  title: "DSA",
  version: 1,
  stages: sectionOrder.map((n) => {
    const section = DSA_SECTIONS.find((x) => x.number === n);
    if (!section) throw new Error(`No DSA section ${n}`);
    return {
      id: `sec-${n}`,
      title: clean(section.title),
      ...(STRINGS_LAST && n === STRINGS_SECTION
        ? { note: "The tracker says to do Strings last, because these problems reuse patterns from the other sections." }
        : {}),
      topics: section.subsections.map((sub) => ({
        id: sub.id,
        title: clean(sub.title) || clean(section.title),
        group: clean(section.title),
        source: "tracker",
        items: sub.problems.map((p) => {
          const difficulty = difficultyOf(sub.title);
          return {
            id: p.id,
            title: p.title,
            kind: /^theory/i.test(p.practiceLabel ?? "") ? "theory" : "practice",
            url: opt(p.practiceUrl),
            videoUrl: opt(p.youtubeUrl),
            articleUrl: opt(p.articleUrl),
            ...(difficulty ? { difficulty } : {}),
          };
        }),
      })),
    };
  }),
};
const dsaIds = new Set(dsa.stages.flatMap((st) => st.topics).flatMap((t) => t.items).map((i) => i.id));
const trackerIds = DSA_SECTIONS.flatMap((x) => x.subsections).flatMap((x) => x.problems).map((p) => p.id);
if (dsaIds.size !== trackerIds.length || trackerIds.some((id) => !dsaIds.has(id))) throw new Error("Some DSA problems were lost in the conversion");

// ---------- AI: tutor phases ----------
const AI_STAGES = [
  ["p1-foundations", "Phase 1: Python, Git, SQL, FastAPI"],
  ["p2-llm-apis", "Phase 2: LLM APIs, prompting, tool calling"],
  ["p3-rag", "Phase 3: RAG"],
  ["p4-ml", "Phase 4: ML basics"],
  ["p5-agents", "Phase 5: Agents, MCP, LangGraph"],
  ["p6-evals", "Phase 6: Evals, observability, guardrails"],
  ["p7-deploy", "Phase 7: Deployment"],
  ["p8-finetune", "Phase 8: Fine-tuning"],
  ["p9-fde", "Continuous: Forward Deployed Engineer skills and interview prep"],
];

// Tracker group id (or leaf id) -> stage id. Leaf ids win over group ids.
const AI_MAP = {
  "1-python": "p1-foundations", "1-pydantic": "p1-foundations", "1-numpy": "p1-foundations",
  "1-pandas": "p1-foundations", "1-dataviz": "p1-foundations", "2-git": "p1-foundations",
  "2-linux": "p1-foundations", "2-react": "p1-foundations", "3-fastapi": "p1-foundations",
  "3-rest": "p1-foundations", "3-auth": "p1-foundations", "3-kafka": "p1-foundations",
  "3-websocket": "p1-foundations", "4-sql": "p1-foundations",
  "5-llm-params": "p2-llm-apis", "5-llm-prompt": "p2-llm-apis", "5-llm-apis": "p2-llm-apis",
  "5-genai1-foundations": "p2-llm-apis", "5-genai2-tools": "p2-llm-apis",
  "5-genai1-chunking": "p3-rag", "5-genai1-rag": "p3-rag", "4-vectordb": "p3-rag",
  "5-ml": "p4-ml", "5-dl": "p4-ml", "5-llm-arch": "p4-ml",
  "5-genai2-agents": "p5-agents", "5-genai2-frameworks": "p5-agents",
  "5-genai3-evals": "p6-evals", "5-genai3-guardrails": "p6-evals",
  "5-genai3-deploy": "p7-deploy",
  "6-aptitude": "p9-fde",
};

// Gaps in the tracker, filled from the tutor notes only (nothing invented).
const TUTOR_TOPICS = [
  ["p7-deploy", "tutor-docker", "Docker", "must"],
  ["p7-deploy", "tutor-cloud", "One cloud (AWS, GCP or Azure), env vars and secrets", "must"],
  ["p7-deploy", "tutor-cicd", "CI/CD with GitHub Actions", "often"],
  ["p8-finetune", "tutor-ft-choose", "Prompting vs RAG vs fine-tuning: when to use which", "often"],
  ["p8-finetune", "tutor-ft-lora", "LoRA, QLoRA and instruction tuning", "often"],
  ["p8-finetune", "tutor-ft-data", "Dataset prep with Hugging Face Transformers, PEFT and TRL", "often"],
  ["p9-fde", "tutor-fde-scope", "Turn vague asks into scoped tasks", "must"],
  ["p9-fde", "tutor-fde-docs", "READMEs, architecture diagrams and one-page summaries", "must"],
  ["p9-fde", "tutor-fde-demo", "Demo to non-technical people", "must"],
  ["p9-fde", "tutor-fde-integrate", "Integrate with customer systems (REST, SQL, SFTP, CSV, email, Slack, CRMs)", "must"],
];

// The tracker called these groups "Gen AI Part 1/2/3", which suggests they match the three
// agent-course videos. They do not (see docs/ai-playlist.md), so name the groups by topic.
const GROUP_RENAME = {
  "Gen AI Part 1": "Gen AI foundations and RAG",
  "Gen AI Part 2": "Tools, agents and frameworks",
  "Gen AI Part 3": "Evals, guardrails and deployment",
};

const stageTopics = new Map(AI_STAGES.map(([id]) => [id, []]));
const placed = new Set();
for (const section of CURRICULUM_SECTIONS) {
  for (const group of section.groups) {
    for (const sub of group.subtopics) {
      const stageId = AI_MAP[sub.id] ?? AI_MAP[group.id];
      if (!stageId) throw new Error(`AI subtopic ${sub.id} (group ${group.id}) has no stage`);
      stageTopics.get(stageId).push({
        id: sub.id,
        title: sub.title,
        group: GROUP_RENAME[group.title] ?? group.title,
        priority: sub.priority,
        source: "tracker",
        items: [],
      });
      placed.add(sub.id);
    }
  }
}
for (const [stageId, id, title, priority] of TUTOR_TOPICS) {
  stageTopics.get(stageId).push({ id, title, group: "From tutor notes", priority, source: "tutor", items: [] });
}
// ---------- AI playlist: your 22 videos, merged with facts read from YouTube ----------
const meta = JSON.parse(readFileSync(path.join(outDir, "video-meta.json"), "utf8"));
const metaById = new Map(meta.videos.map((v) => [v.youtubeId, v]));
const usedVideos = new Set();

// Topic -> chapters. Fail loudly on a typo: a pattern that matches nothing, or an unknown topic.
const knownTopics = new Set([...stageTopics.values()].flat().map((t) => t.id));
const chapterTopics = new Map(); // `${youtubeId}#${t}` -> topic ids
const wholeTopics = new Map(); // youtubeId -> topic ids (videos with no chapter list)
for (const [topicId, rules] of Object.entries(TOPIC_CHAPTERS)) {
  if (!knownTopics.has(topicId)) throw new Error(`TOPIC_CHAPTERS names unknown topic ${topicId}`);
  for (const rule of rules) {
    const m = metaById.get(rule.yt);
    if (!m) throw new Error(`${topicId}: no metadata for ${rule.yt}`);
    if (rule.whole) {
      if (m.chapters.length > 0) throw new Error(`${topicId}: ${rule.yt} has chapters, use a pattern instead of W()`);
      wholeTopics.set(rule.yt, [...(wholeTopics.get(rule.yt) ?? []), topicId]);
      continue;
    }
    const hits = m.chapters.filter((c) => rule.match.test(c.title));
    if (hits.length === 0) throw new Error(`${topicId}: pattern ${rule.match} matches no chapter of ${rule.yt}`);
    for (const c of hits) {
      const k = `${rule.yt}#${c.t}`;
      chapterTopics.set(k, [...new Set([...(chapterTopics.get(k) ?? []), topicId])]);
    }
  }
}

function playlistFor(stageId) {
  const plan = PLAYLIST[stageId];
  if (!plan) throw new Error(`No playlist for stage ${stageId}`);
  return plan.map((e) => {
    if (e.kind === "video") {
      const m = metaById.get(e.ref);
      if (!m) throw new Error(`No metadata for ${e.ref}. Run: node scripts/fetch-video-meta.mjs`);
      if (usedVideos.has(e.ref)) throw new Error(`Video ${e.ref} is in the playlist twice`);
      usedVideos.add(e.ref);
      return {
        kind: "video", id: `v-${e.ref}`, youtubeId: e.ref, label: e.label, title: m.title, channel: m.channel,
        topic: e.topic, seconds: m.seconds, role: e.role, ...(e.note ? { note: e.note } : {}),
        topics: wholeTopics.get(e.ref) ?? [],
        chapters: m.chapters.map((c) => ({ t: c.t, title: c.title, topics: chapterTopics.get(`${e.ref}#${c.t}`) ?? [] })),
      };
    }
    if (e.kind === "gap") {
      const see = e.see.map((x) => {
        if (!metaById.has(x.youtubeId)) throw new Error(`gap ${e.id} points at unknown video ${x.youtubeId}`);
        return { youtubeId: x.youtubeId, t: hms(x.t), label: x.label };
      });
      return { kind: "gap", id: e.id, title: e.title, note: e.note, see };
    }
    return { kind: "checkpoint", id: e.id, title: e.title, description: e.description };
  });
}

const ai = {
  id: "ai",
  title: "AI Engineer",
  version: 1,
  stages: AI_STAGES.map(([id, title]) => ({
    id,
    title,
    topics: stageTopics.get(id),
    playlist: playlistFor(id),
  })),
};
for (const v of meta.videos) if (!usedVideos.has(v.youtubeId)) throw new Error(`Video ${v.youtubeId} is not in any stage`);

writeFileSync(path.join(outDir, "dsa.json"), JSON.stringify(dsa, null, 2) + "\n");
writeFileSync(path.join(outDir, "ai.json"), JSON.stringify(ai, null, 2) + "\n");
const count = (r) => r.stages.reduce((n, s) => n + s.topics.length, 0);
console.log(`dsa: ${dsa.stages.length} stages, ${count(dsa)} topics, ${dsa.stages.flatMap((s) => s.topics).reduce((n, t) => n + t.items.length, 0)} items`);
console.log(`ai:  ${ai.stages.length} stages, ${count(ai)} topics (${placed.size} from tracker, ${TUTOR_TOPICS.length} from tutor)`);

// ---------- docs/ai-playlist.md, generated from the same data ----------
const dur = (sec) => `${Math.floor(sec / 3600)}h ${String(Math.floor((sec % 3600) / 60)).padStart(2, "0")}m`;
const stamp = (sec) => { const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), x = String(sec % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
const link = (id, t = 0) => `https://www.youtube.com/watch?v=${id}${t ? `&t=${t}s` : ""}`;
const vids = ai.stages.flatMap((st) => st.playlist.filter((e) => e.kind === "video"));
const watchable = vids.filter((v) => v.role !== "optional");
const sum = (xs) => xs.reduce((a, v) => a + v.seconds, 0);
let md = `# AI Engineer playlist

Generated from \`src/data/roadmaps/ai.json\` by \`node scripts/convert-roadmaps.mjs\`. Do not edit by hand.
Titles, channels, durations and chapters were read from YouTube on ${meta.fetchedAt}. I did not watch the videos,
so "covers" means the title and chapter list say it covers.

**${vids.length} videos, ${(sum(vids) / 3600).toFixed(1)} hours.** Core and skim videos: ${watchable.length}, ${(sum(watchable) / 3600).toFixed(1)} hours.
Optional videos are never suggested by the app. Roles: **core** = watch it, **skim** = watch fast for the ideas, **optional** = only if you want.
`;
for (const st of ai.stages) {
  md += `\n## ${st.title}\n\n`;
  for (const e of st.playlist) {
    if (e.kind === "video") {
      md += `- **[${e.label}](${link(e.youtubeId)})** (${e.role}, ${dur(e.seconds)}, ${e.channel})${e.note ? `. ${e.note}` : ""}\n`;
    } else if (e.kind === "gap") {
      const where = e.see.length ? e.see.map((x) => `[${x.label} ${stamp(x.t)}](${link(x.youtubeId, x.t)})`).join(", ") : "";
      md += `- ${e.see.length ? "In other videos" : "**No video yet**"}: ${e.title}${e.note ? `. ${e.note}` : ""}${where ? ` ${where}` : ""}\n`;
    } else {
      md += `- **${e.title}.** ${e.description}\n`;
    }
  }
}
md += `
## Problems found in the original list

1. **The tracker's "Gen AI Part 1/2/3" labels were wrong.** It said part 1 is "foundations, chunking, RAG", part 2 is "tool calling, agents, frameworks" and part 3 is "evals, guardrails, deployment". The chapter lists show one LangGraph agent course:
   part 1 is agents, LangChain and LangGraph workflows with no RAG; part 2 is a chatbot with memory, tools, RAG and deployment; part 3 is multi-agent work, guardrails, MCP and agent evaluation.
   The topic groups in this app were renamed to match. The tracker folder itself was not changed.
2. **Authentication, Kafka and parts of the WebSocket video use Node.js.** Your stack is Python, so they are marked skim or optional.
3. **The separate Pydantic video mostly repeats a section of the FastAPI video**, so it is optional.
4. **The three agent-course videos are each over 10 hours.** Use the chapter timestamps instead of watching straight through.

## Not checked

Whether the videos are current, accurate or well taught, and whether the libraries they use still work as shown.
`;
writeFileSync(path.resolve(root, "docs/ai-playlist.md"), md);
console.log(`playlist: ${vids.length} videos in ${ai.stages.length} stages, doc written to docs/ai-playlist.md`);
