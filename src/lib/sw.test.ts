// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const sw = readFileSync("public/sw.js", "utf8");
describe("the service worker never brings back an old design", () => {
  it("never saves page HTML: pages come from the network, or the offline page", () => {
    const pages = sw.slice(sw.indexOf('req.mode === "navigate"'));
    expect(pages).toMatch(/fetch\(req\)\.catch\(\(\) => caches\.match\("\/offline\.html"\)\)/);
    expect(pages).not.toMatch(/\.put\(/);
  });
  it("drops every older cache when a new version starts", () => {
    expect(sw).toMatch(/keys\.filter\(\(k\) => k !== CACHE\)/);
  });
});
