// Draws the app icons from public/icons/logo.svg. Run: node scripts/make-icons.mjs
import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
const svg = readFileSync("public/icons/logo.svg", "utf8");
const full = svg.replace(/<rect width="512" height="512" rx="112"/, '<rect width="512" height="512" rx="0"'); // full-bleed, for maskable and Apple
const png = (s, size) => sharp(Buffer.from(s)).resize(size, size).png().toBuffer();
const out = "public/icons";
writeFileSync(`${out}/icon-192.png`, await png(svg, 192));
writeFileSync(`${out}/icon-512.png`, await png(svg, 512));
writeFileSync(`${out}/icon-maskable-512.png`, await png(full, 512));
writeFileSync(`${out}/apple-touch-icon.png`, await png(full, 180));
writeFileSync("/tmp/favicon-48.png", await png(svg, 48));
writeFileSync("/tmp/favicon-32.png", await png(svg, 32));
writeFileSync("/tmp/favicon-16.png", await png(svg, 16));
console.log("icons written");
