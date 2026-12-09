// Builds the gym exercise catalogue from the MIT-licensed hasaneyldrm/exercises-dataset,
// pinned to one commit.   node scripts/build-gym-catalogue.mjs
//
// Only text is used: name, body part, equipment, target and secondary muscles, and English
// instruction steps. NO images or animations (they belong to Gym visual and cannot be reused).
// Nothing is taken from openGym's own catalogue, whose descriptions are AGPL.
import { writeFileSync } from "node:fs";
import path from "node:path";

const COMMIT = "7455efae41b330c265e7cd4b78dfa848e7ce5ebd";
const BASE = `https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/${COMMIT}`;
const out = path.resolve(import.meta.dirname, "../src/data/gym");

const text = async (file) => {
  const r = await fetch(`${BASE}/${file}`, { signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`);
  return r.text();
};

const raw = JSON.parse(await text("data/exercises.json"));
const license = await text("LICENSE");
if (!/^MIT License/.test(license)) throw new Error("Upstream LICENSE is not MIT any more. Stop and re-check.");

// Upstream has a few names where "°" was mis-decoded as "в°". Repair them.
const lower = (s) => String(s ?? "").replace(/в°/g, "°").trim().toLowerCase();
const parseJson = (v) => (typeof v === "string" ? JSON.parse(v) : v);
const seen = new Set();
const index = [];
const steps = {};

for (const e of raw) {
  if (!/^\d{4}$/.test(e.id)) throw new Error(`Unexpected id ${e.id}`);
  if (seen.has(e.id)) throw new Error(`Duplicate id ${e.id}`);
  seen.add(e.id);
  const en = parseJson(e.instruction_steps)?.en;
  const list = Array.isArray(en) ? en.map((s) => String(s).trim()).filter(Boolean) : [];
  index.push({
    id: e.id,
    name: lower(e.name),
    bodyPart: lower(e.body_part),
    equipment: lower(e.equipment),
    target: lower(e.target),
    secondary: (e.secondary_muscles ?? []).map(lower).filter(Boolean),
  });
  if (list.length) steps[e.id] = list;
}
index.sort((a, b) => a.id.localeCompare(b.id));

writeFileSync(path.join(out, "exercises.json"), JSON.stringify(index) + "\n");
writeFileSync(path.join(out, "instructions.json"), JSON.stringify(steps) + "\n");
writeFileSync(
  path.join(out, "THIRD_PARTY.md"),
  `# Exercise data

The exercise names, body parts, equipment, muscles and instruction text in \`exercises.json\` and
\`instructions.json\` come from **hasaneyldrm/exercises-dataset** (commit \`${COMMIT}\`), which
states that its instruction text and dataset are released under the MIT licence. That dataset in turn
credits ExerciseDB v1 by AscendAPI. The licence text is reproduced below.

**Not used:** the dataset's images and animations (copyright Gym visual, https://gymvisual.com/), and
anything from openGym's own catalogue (its descriptions are under the AGPL).

\`\`\`
${license.split("\n------")[0].trim()}
\`\`\`
`,
);
writeFileSync(
  path.join(out, "credits.json"),
  JSON.stringify(
    {
      source: "hasaneyldrm/exercises-dataset",
      commit: COMMIT,
      upstream: "ExerciseDB v1 by AscendAPI",
      licence: license.split("\n------")[0].trim(),
    },
    null,
    2,
  ) + "\n",
);
const kb = (f) => Math.round(Buffer.byteLength(JSON.stringify(f)) / 1024);
console.log(`catalogue: ${index.length} exercises (${kb(index)} KB), ${Object.keys(steps).length} with instructions (${kb(steps)} KB)`);
