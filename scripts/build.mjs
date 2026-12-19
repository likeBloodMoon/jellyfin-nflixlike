#!/usr/bin/env node
// Bundles each skin (palette + core layer) into a single paste-able file in dist/.
// Every hex --nf-* colour also gets a "-rgb" channel twin for rgb(var(--x-rgb) / a).
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join, basename, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const DIST = join(ROOT, "dist");
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));

export function hexToChannels(hex) {
  let h = hex.replace("#", "");
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  if (!/^[0-9a-f]{6}$/i.test(h)) throw new Error(`Bad hex colour: ${hex}`);
  const n = parseInt(h, 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

export function readPalette(css) {
  const vars = {};
  for (const m of css.matchAll(/(--nf-[\w-]+)\s*:\s*(#[0-9a-f]{3,6})\b/gi)) vars[m[1]] = m[2];
  return vars;
}

export function withChannels(css) {
  const vars = readPalette(css);
  const lines = Object.entries(vars).map(([k, v]) => `  ${k}-rgb: ${hexToChannels(v)};`);
  return css.replace(/\}\s*$/, `  /* generated channel values */\n${lines.join("\n")}\n}\n`);
}

const banner = (title) =>
  `/* NFlixLike for Jellyfin — ${title} — v${pkg.version}\n` +
  `   ${pkg.homepage}\n   Paste into Dashboard → Branding → Custom CSS (or Settings → Display → Custom CSS). */\n`;

export function build() {
  rmSync(DIST, { recursive: true, force: true });
  mkdirSync(join(DIST, "addons"), { recursive: true });
  const core = readFileSync(join(SRC, "core", "base.css"), "utf8");
  const themes = readdirSync(join(SRC, "themes")).filter((f) => f.endsWith(".css")).sort();
  for (const f of themes) {
    const name = basename(f, ".css");
    const palette = withChannels(readFileSync(join(SRC, "themes", f), "utf8").trim());
    writeFileSync(join(DIST, `${name}.css`), `${banner(name)}\n${palette}\n${core}`);
  }
  const addons = readdirSync(join(SRC, "addons")).filter((f) => f.endsWith(".css")).sort();
  for (const f of addons) {
    writeFileSync(join(DIST, "addons", f), `${banner("add-on " + basename(f, ".css"))}\n${readFileSync(join(SRC, "addons", f), "utf8")}`);
  }
  return { themes: themes.map((f) => basename(f, ".css")), addons: addons.map((f) => basename(f, ".css")) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = build();
  console.log(`Built ${r.themes.length} skins (${r.themes.join(", ")}) and ${r.addons.length} add-ons.`);
}
