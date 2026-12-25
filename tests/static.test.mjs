// Static checks — no Jellyfin server needed. Run with `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { parse, walk } from "css-tree";
import { Script } from "node:vm";
import { readPalette, hexToChannels } from "../scripts/build.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (...p) => readFileSync(join(ROOT, ...p), "utf8");
const themes = readdirSync(join(ROOT, "src", "themes")).filter((f) => f.endsWith(".css")).map((f) => basename(f, ".css"));
const addons = readdirSync(join(ROOT, "src", "addons")).filter((f) => f.endsWith(".css")).map((f) => basename(f, ".css"));
const distFiles = [...themes.map((t) => ["dist", `${t}.css`]), ...addons.map((a) => ["dist", "addons", `${a}.css`])];

const REQUIRED = ["--nf-accent", "--nf-accent-dark", "--nf-accent-2", "--nf-on-accent", "--nf-bg", "--nf-surface", "--nf-text", "--nf-text-dim", "--nf-glow-1", "--nf-glow-2"];

// WCAG 2.x relative luminance / contrast ratio
const lum = (hex) => {
  const [r, g, b] = hexToChannels(hex).split(" ").map(Number).map((v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

function parseStrict(css, file) {
  const errors = [];
  const ast = parse(css, { positions: true, onParseError: (e) => errors.push(`${file}:${e.line}:${e.column} ${e.message}`) });
  assert.deepEqual(errors, [], `CSS parse errors:\n${errors.join("\n")}`);
  return ast;
}

test("every dist file is valid CSS", () => {
  for (const f of distFiles) parseStrict(read(...f), f.join("/"));
});

test("dist files are self-contained (no external requests, works offline)", () => {
  for (const f of distFiles) {
    const ast = parseStrict(read(...f), f.join("/"));
    walk(ast, (node) => {
      if (node.type === "Atrule" && node.name === "import") assert.fail(`${f.join("/")} uses @import`);
      if (node.type === "Url") assert.fail(`${f.join("/")} references url(${node.value})`);
    });
  }
});

test("braces are balanced and no rule is empty", () => {
  for (const f of distFiles) {
    const ast = parseStrict(read(...f), f.join("/"));
    walk(ast, { visit: "Rule", enter(node) { assert.ok(node.block.children.size > 0, `${f.join("/")} has an empty rule`); } });
  }
});

for (const t of themes) {
  test(`${t}: defines the full palette`, () => {
    const p = readPalette(read("src", "themes", `${t}.css`));
    for (const v of REQUIRED) assert.ok(p[v], `${t} is missing ${v}`);
  });

  test(`${t}: built file contains generated channel values for every colour`, () => {
    const dist = read("dist", `${t}.css`);
    const p = readPalette(read("src", "themes", `${t}.css`));
    for (const [k, hex] of Object.entries(p)) {
      assert.ok(dist.includes(`${k}-rgb: ${hexToChannels(hex)};`), `${t}: missing ${k}-rgb`);
    }
  });

  test(`${t}: colours meet WCAG contrast targets`, () => {
    const p = readPalette(read("src", "themes", `${t}.css`));
    const checks = [
      ["text on background", p["--nf-text"], p["--nf-bg"], 7],
      ["text on surface", p["--nf-text"], p["--nf-surface"], 7],
      ["dim text on background", p["--nf-text-dim"], p["--nf-bg"], 4.5],
      ["dim text on surface", p["--nf-text-dim"], p["--nf-surface"], 4.5],
      ["button label on accent", p["--nf-on-accent"], p["--nf-accent"], 4.5],
      ["accent on background (UI elements)", p["--nf-accent"], p["--nf-bg"], 3],
      ["accent on surface (UI elements)", p["--nf-accent"], p["--nf-surface"], 3],
    ];
    for (const [label, fg, bg, min] of checks) {
      const r = contrast(fg, bg);
      assert.ok(r >= min, `${t}: ${label} is ${r.toFixed(2)}:1, needs ${min}:1`);
    }
  });
}

test("core layer only uses palette variables that every skin provides", () => {
  const core = read("src", "core", "base.css");
  const coreDefined = new Set([...core.matchAll(/(--nf-[\w-]+)\s*:/g)].map((m) => m[1]));
  const used = new Set([...core.matchAll(/var\((--nf-[\w-]+)/g)].map((m) => m[1]));
  for (const t of themes) {
    const p = readPalette(read("src", "themes", `${t}.css`));
    const provided = new Set([...Object.keys(p), ...Object.keys(p).map((k) => `${k}-rgb`), ...coreDefined]);
    for (const v of used) assert.ok(provided.has(v), `${t}: core uses ${v} but the skin does not define it`);
  }
});

test("core layer feeds Jellyfin's palette variables with enough specificity to win", () => {
  const core = read("src", "core", "base.css");
  assert.match(core, /html:root\s*\{[^}]*--jf-palette-primary-main:\s*var\(--nf-accent\)/s);
  assert.match(core, /html:root\s*\{[^}]*--jf-palette-background-default:\s*var\(--nf-bg\)/s);
});

test("dist is up to date with src (run `npm run build`)", async () => {
  const before = Object.fromEntries(distFiles.map((f) => [f.join("/"), read(...f)]));
  const { build } = await import("../scripts/build.mjs");
  build();
  for (const f of distFiles) assert.equal(read(...f), before[f.join("/")], `${f.join("/")} was stale`);
});

test("optional JS is valid and guards against double loading", async () => {
  const src = read("js", "nflixlike.js");
  assert.doesNotThrow(() => new Script(src, { filename: "nflixlike.js" })); // compile only, never run
  assert.match(src, /window\.__nflixlike/);
});
