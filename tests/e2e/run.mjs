#!/usr/bin/env node
// End-to-end check against a real Jellyfin server.
//
//   JF_URL=http://localhost:8096 JF_USER=demo JF_PASS=demo node tests/e2e/run.mjs [--screens] [--theme=name] [--addons=shelves,no-blur]
//
// For every skin it:
//   1. writes dist/<skin>.css into Dashboard → Branding → Custom CSS through the API,
//   2. logs in with Chromium and visits Login, Home, Library, Details, Player-free settings, Dashboard,
//   3. asserts the palette reached Jellyfin's own variables and key components,
//   4. fails on page errors, and optionally saves screenshots to docs/screenshots/.
// The server's original Custom CSS is restored at the end.
import { readFileSync, readdirSync, mkdirSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { readPalette, hexToChannels } from "../../scripts/build.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const URL_ = (process.env.JF_URL || "http://localhost:8096").replace(/\/$/, "");
const USER = process.env.JF_USER || "demo";
const PASS = process.env.JF_PASS || "demo";
const SCREENS = process.argv.includes("--screens");
const ONLY = (process.argv.find((a) => a.startsWith("--theme=")) || "").split("=")[1];
const ADDONS = ((process.argv.find((a) => a.startsWith("--addons=")) || "--addons=shelves").split("=")[1] || "").split(",").filter(Boolean);
const SHOTS = join(ROOT, "docs", "screenshots");
const AUTH = 'MediaBrowser Client="nflixlike-e2e", Device="ci", DeviceId="nflixlike-e2e", Version="1.0"';

let failures = 0;
const ok = (cond, msg) => {
  if (cond) console.log(`  ✓ ${msg}`);
  else { failures++; console.log(`  ✗ ${msg}`); }
};

async function api(path, { token, method = "GET", body } = {}) {
  const res = await fetch(URL_ + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: token ? `${AUTH}, Token="${token}"` : AUTH,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${await res.text()}`);
  const t = await res.text();
  return t ? JSON.parse(t) : null;
}

const rgb = (hex) => `rgb(${hexToChannels(hex).split(" ").join(", ")})`;

async function login(page) {
  await page.goto(`${URL_}/web/#/login`);
  await page.waitForSelector("#txtManualName, .btnManual", { timeout: 30000 });
  const manual = await page.$(".btnManual");
  if (manual && (await manual.isVisible())) await manual.click();
  await page.fill("#txtManualName", USER);
  await page.fill("#txtManualPassword", PASS);
  await page.click(".manualLoginForm button[type=submit]");
  await page.waitForSelector(".homePage .card", { timeout: 30000 });
}

async function settle(page, ms = 1800) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(ms);
}

async function main() {
  const { AccessToken: token, User } = await api("/Users/AuthenticateByName", {
    method: "POST",
    body: { Username: USER, Pw: PASS },
  });
  const original = await api("/System/Configuration/branding", { token });
  const items = await api(`/Items?Recursive=true&IncludeItemTypes=Movie&Limit=1&userId=${User.Id}`, { token });
  const movieId = items.Items[0]?.Id;
  if (SCREENS) mkdirSync(SHOTS, { recursive: true });

  const themes = readdirSync(join(ROOT, "dist"))
    .filter((f) => f.endsWith(".css"))
    .map((f) => basename(f, ".css"))
    .filter((t) => !ONLY || t === ONLY);

  const browser = await chromium.launch();
  try {
    for (const theme of themes) {
      console.log(`\n${theme}`);
      const css = readFileSync(join(ROOT, "dist", `${theme}.css`), "utf8");
      const addons = ADDONS.map((a) => readFileSync(join(ROOT, "dist", "addons", `${a}.css`), "utf8"));
      const palette = readPalette(css);
      await api("/System/Configuration/branding", {
        token, method: "POST", body: { ...original, CustomCss: [css, ...addons].join("\n") },
      });

      const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
      await ctx.addInitScript({ content: readFileSync(join(ROOT, "js", "nflixlike.js"), "utf8") });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const shot = (name) => SCREENS && page.screenshot({ path: join(SHOTS, `${theme}-${name}.png`) });

      // Login screen
      await page.goto(`${URL_}/web/#/login`);
      await page.waitForSelector("#txtManualName, .btnManual", { timeout: 30000 });
      await settle(page);
      await shot("login");

      await login(page);
      await settle(page, 2500);

      const probe = await page.evaluate(() => {
        const cs = (sel, prop) => { const el = document.querySelector(sel); return el ? getComputedStyle(el)[prop] : null; };
        const root = getComputedStyle(document.documentElement);
        return {
          primary: root.getPropertyValue("--jf-palette-primary-main").trim(),
          bgDefault: root.getPropertyValue("--jf-palette-background-default").trim(),
          htmlBg: getComputedStyle(document.documentElement).backgroundColor,
          progress: cs(".itemProgressBarForeground", "backgroundImage"),
          cardRadius: cs(".homePage .cardScalable", "borderTopLeftRadius"),
          sectionTitle: cs(".homePage .sectionTitle", "color"),
          header: cs(".skinHeader", "backgroundColor"),
          jsLoaded: document.documentElement.classList.contains("nf-js"),
          homeRoute: document.documentElement.classList.contains("nf-route-home"),
          overflowX: (() => { const se = document.scrollingElement; se.scrollLeft = 9999; const x = se.scrollLeft; se.scrollLeft = 0; return x > 0; })(),
        };
      });
      ok(probe.primary.toLowerCase() === palette["--nf-accent"].toLowerCase(), `Jellyfin primary colour is the skin accent (${probe.primary})`);
      ok(probe.bgDefault.toLowerCase() === palette["--nf-bg"].toLowerCase(), `Jellyfin background is the skin background (${probe.bgDefault})`);
      ok(probe.htmlBg === rgb(palette["--nf-bg"]), `page canvas painted with skin background (${probe.htmlBg})`);
      ok(probe.progress === null || probe.progress.includes("linear-gradient"), "progress bars use the accent gradient");
      ok(probe.cardRadius === "12px", `cards are rounded (${probe.cardRadius})`);
      ok(probe.sectionTitle === rgb(palette["--nf-text"]), `shelf titles use skin text colour (${probe.sectionTitle})`);
      ok(probe.jsLoaded && probe.homeRoute, "optional JS tagged the Home route");
      ok(!probe.overflowX, "page cannot be scrolled sideways on Home");
      await shot("home");

      // Hover a card: ring + lift must not break layout
      const card = await page.$(".homePage .card[data-type=Episode], .homePage .card[data-type=Movie]");
      if (card) {
        await card.hover();
        await page.waitForTimeout(500);
        const t = await card.$eval(".cardScalable", (el) => getComputedStyle(el).transform);
        ok(t && t !== "none", `hovered card animates (${t})`);
        const fab = await card.evaluate((el) => {
          const f = el.querySelector(".cardOverlayFab-primary");
          const i = f && f.querySelector(".cardOverlayButtonIcon");
          return f && i ? { bg: getComputedStyle(f).backgroundColor, icon: getComputedStyle(i).color } : null;
        });
        ok(!!fab && fab.icon === rgb(palette["--nf-on-accent"]), `play icon on hovered card is readable (${fab && fab.icon} on ${fab && fab.bg})`);
        await shot("home-hover");
        await page.mouse.move(5, 450);
      }

      await page.mouse.wheel(0, 650);
      await settle(page, 900);
      ok(await page.evaluate(() => document.documentElement.classList.contains("nf-scrolled")), "header switches to solid after scrolling (JS)");
      await page.mouse.wheel(0, -2000);

      // Library
      await page.goto(`${URL_}/web/#/movies`);
      await page.waitForSelector(".itemsContainer .card", { timeout: 20000 });
      await settle(page);
      const lib = await page.evaluate(() => ({
        submitBg: (() => { const b = document.querySelector(".button-submit"); return b && getComputedStyle(b).backgroundColor; })(),
        overflowX: (() => { const se = document.scrollingElement; se.scrollLeft = 9999; const x = se.scrollLeft; se.scrollLeft = 0; return x > 0; })(),
      }));
      ok(lib.submitBg === null || lib.submitBg === rgb(palette["--nf-accent"]), `primary buttons use the accent (${lib.submitBg})`);
      ok(!lib.overflowX, "page cannot be scrolled sideways on Library");
      await shot("library");

      // Details
      if (movieId) {
        await page.goto(`${URL_}/web/#/details?id=${movieId}`);
        await page.waitForSelector(".itemName, .detailPagePrimaryContainer", { timeout: 20000 });
        await settle(page, 2500);
        const det = await page.evaluate(() => {
          const n = document.querySelector(".detailPagePrimaryContainer .itemName, .itemName");
          return { nameWeight: n && getComputedStyle(n).fontWeight, route: document.documentElement.classList.contains("nf-route-details") };
        });
        ok(Number(det.nameWeight) >= 700, `title is bold on details (${det.nameWeight})`);
        ok(det.route, "optional JS tagged the Details route");
        await shot("details");
      }

      // User settings & admin dashboard (MUI) should inherit the palette
      await page.goto(`${URL_}/web/#/mypreferencesdisplay`);
      await settle(page);
      await shot("settings");
      await page.goto(`${URL_}/web/#/dashboard`);
      await settle(page, 2500);
      const dashPrimary = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--jf-palette-primary-main").trim());
      ok(dashPrimary.toLowerCase() === palette["--nf-accent"].toLowerCase(), "admin dashboard inherits the skin accent (via optional JS)");
      await shot("dashboard");

      // Mobile layout
      const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      const mp = await m.newPage();
      mp.on("pageerror", (e) => errors.push(e.message));
      await login(mp);
      await settle(mp, 2500);
      ok(!(await mp.evaluate(() => { const se = document.scrollingElement; se.scrollLeft = 9999; return se.scrollLeft > 0; })), "page cannot be scrolled sideways on mobile Home");
      if (SCREENS) await mp.screenshot({ path: join(SHOTS, `${theme}-mobile.png`) });
      await m.close();

      ok(errors.length === 0, `no page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
      await ctx.close();
    }
  } finally {
    await browser.close();
    await api("/System/Configuration/branding", { token, method: "POST", body: original }).catch(() => {});
  }

  console.log(failures ? `\n${failures} check(s) failed` : "\nAll e2e checks passed");
  process.exit(failures ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
