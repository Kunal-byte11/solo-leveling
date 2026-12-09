// @vitest-environment node
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { RANKS } from "@/lib/engine/config";
import manifest from "@/app/manifest";
import { THEME_BACKGROUND } from "./theme";

const root = path.resolve(import.meta.dirname, "../..");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
const css = read("src/app/globals.css");
const rootBlock = css.match(/:root\s*{([^}]*)}/)![1];
const tokens = Object.fromEntries([...rootBlock.matchAll(/--([\w-]+):\s*([^;]+?);/g)].map((m) => [m[1], m[2].trim()]));

describe("the palette", () => {
  it("has exactly the colours asked for", () => {
    expect(tokens).toMatchObject({
      background: "#07050f",
      foreground: "#ece6ff",
      panel: "rgba(20, 12, 40, 0.75)",
      border: "#6d3df0",
      line: "#2a1d5c",
      glow: "#a78bfa",
      "glow-soft": "rgba(167, 139, 250, 0.4)",
      "glow-bottom": "rgba(109, 61, 240, 0.18)",
      muted: "#a79bc9",
      danger: "#ff4d5e",
      gold: "#ffc94d",
    });
  });
  it("has the six rank colours", () => {
    expect(["e", "d", "c", "b", "a", "s"].map((r) => tokens[`rank-${r}`])).toEqual(["#8a94a6", "#4ade80", "#4cc9ff", "#f472b6", "#fb923c", "#ffc94d"]);
  });
  it("gives every rank in the game a colour rule", () => {
    for (const { rank } of RANKS) expect(css, rank).toMatch(new RegExp(`\\[data-rank="${rank}"\\]\\s*{\\s*--rank:\\s*var\\(--rank-${rank.toLowerCase()}\\)`));
  });
  it("colours only the rank letter, so the badge's thin border stays the accent colour", () => {
    const rule = css.match(/\n\[data-rank\]\s*{([^}]*)}/)![1];
    expect(rule).toMatch(/color:\s*var\(--rank\)/);
    expect(rule).not.toMatch(/border/);
  });
  it("gives pop-up windows a solid panel (no transparency) and all four brackets", () => {
    expect(tokens["panel-solid"]).toMatch(/^#[0-9a-f]{6}$/i);
    expect(css).toMatch(/\.system-panel\[data-opaque="true"\]\s*{\s*background:\s*var\(--panel-solid\)/);
    expect(css).toMatch(/\.system-panel\[data-brackets="all"\]::before/);
    for (const c of ["tl", "tr", "bl", "br"]) expect(css).toContain(`.bracket[data-corner="${c}"]`);
  });
  it("draws keyboard focus as a 2px ring in the accent colour, on everything that can take focus", () => {
    const rule = css.match(/\n:focus-visible:not\(\.outline-none\)\s*{([^}]*)}/)![1];
    expect(rule).toMatch(/outline:\s*2px solid var\(--glow\)/);
    expect(rule).not.toMatch(/#|rgb|blue/i);
    // the ring is not part of a colour transition, so it is the accent from the first frame
    expect(rule).toMatch(/transition-property:[^;]*\bcolor\b/);
    expect(rule).not.toMatch(/transition-property:[^;]*outline/);
  });
  it("uses no Tailwind blue anywhere, and no other focus colour", () => {
    const bad: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(path.join(root, dir))) {
        const rel = path.join(dir, f);
        if (statSync(path.join(root, rel)).isDirectory()) walk(rel);
        else if (/\.tsx?$/.test(f) && !/\.test\./.test(f) && /(?:ring|outline|border|bg|text|accent|fill|stroke|shadow)-(?:blue|sky|cyan|indigo)-|focus(?:-visible)?:(?:ring|outline)-/.test(readFileSync(path.join(root, rel), "utf8"))) bad.push(rel);
      }
    };
    walk("src");
    expect(bad).toEqual([]);
  });
  it("lets Tailwind use the border colour (for outlines such as the empty XP blocks)", () => {
    expect(css).toMatch(/--color-border:\s*var\(--border\)/);
  });
  it("puts the soft glow on the bottom edge, from the bottom glow token and nothing else", () => {
    const body = css.match(/\nbody\s*{([^}]*)}/)![1];
    expect(body).toMatch(/radial-gradient\(ellipse [\d.]+% [\d.]+% at 50% 10\d%, var\(--glow-bottom\)/);
    expect(body).not.toMatch(/at 50% -/);
    expect(body.match(/radial-gradient/g)).toHaveLength(1);
  });
  it("leaves no part of the old blue palette in the theme", () => {
    expect(css).not.toMatch(/#050914|#3b9cff|#d8e6ff|#9fb6da|#ffcf5a|#ff4d6d|#2a7fff|#050a18|59, 156, 255|120, 160, 220/i);
  });
});

describe("everything reads from the theme", () => {
  it("the browser bar colour and the installed app's colours match the page background", () => {
    expect(THEME_BACKGROUND).toBe(tokens.background);
    const m = manifest();
    expect(m.background_color).toBe(tokens.background);
    expect(m.theme_color).toBe(tokens.background);
  });
  it("the offline page uses the same values as the theme, through the same variable names", () => {
    const html = read("public/offline.html");
    const vars = Object.fromEntries([...html.match(/:root\s*{([^}]*)}/)![1].matchAll(/--([\w-]+):\s*([^;]+?);/g)].map((m) => [m[1], m[2].trim()]));
    for (const [name, value] of Object.entries(vars)) expect(tokens[name], `--${name}`).toBe(value);
    expect(Object.keys(vars).length).toBeGreaterThanOrEqual(6);
    const rules = html.replace(/:root\s*{[^}]*}/, "");
    expect(rules).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });
  it("has no colour written into a component, a page or a script: only in the theme", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(path.join(root, dir))) {
        const rel = path.join(dir, f);
        if (statSync(path.join(root, rel)).isDirectory()) walk(rel);
        else if (/\.(tsx?|css|html|js)$/.test(f) && !/\.test\./.test(f) && !["src/app/globals.css", "src/lib/theme.ts", "public/offline.html"].includes(rel)) {
          if (/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\(\s*\d/.test(readFileSync(path.join(root, rel), "utf8"))) hits.push(rel);
        }
      }
    };
    walk("src");
    expect(hits).toEqual([]);
  });
  it("the service worker drops the old cache, so installed phones do not keep the old blue icons", () => {
    expect(read("public/sw.js")).toMatch(/const CACHE = "shell-v2"/);
  });
});
