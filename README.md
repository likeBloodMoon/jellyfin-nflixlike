# NFlixLike for Jellyfin

A family of cinematic, streaming-app style skins for the **Jellyfin web client**: glass header, artwork-first shelves, rounded cards with hover pop, a proper "hero" detail page, and a themed video player. All of it is plain CSS. Six colourways share one core layer, and there are optional add-ons plus a small optional script.

![CineStream home](docs/screenshots/cinestream-home.webp)

> Tested end-to-end against **Jellyfin 12.4.0**. It uses only class names and theme variables that jellyfin-web has shipped since 10.10, so 10.10 / 10.11 should work too. 12.x is the version we test on.

## The skins

| | |
|---|---|
| **CineStream**: cyan + violet on deep navy (the original look)<br>![CineStream](docs/screenshots/cinestream-home.webp) | **Aurora**: emerald + sky on green-black<br>![Aurora](docs/screenshots/aurora-home.webp) |
| **Midnight**: true black, OLED friendly, calm blue<br>![Midnight](docs/screenshots/midnight-home.webp) | **Ember**: warm amber + orange on charcoal<br>![Ember](docs/screenshots/ember-home.webp) |
| **Orchid**: pink + lavender on deep plum<br>![Orchid](docs/screenshots/orchid-home.webp) | **Slate**: neutral graphite, near-white accent<br>![Slate](docs/screenshots/slate-home.webp) |

<details>
<summary>More screenshots (details page, library, login, dashboard, mobile, hover)</summary>

| | |
|---|---|
| Details (Ember)<br>![](docs/screenshots/ember-details.webp) | Details (CineStream)<br>![](docs/screenshots/cinestream-details.webp) |
| Library<br>![](docs/screenshots/cinestream-library.webp) | Login (Midnight)<br>![](docs/screenshots/midnight-login.webp) |
| Admin dashboard (Aurora, with the optional JS)<br>![](docs/screenshots/aurora-dashboard.webp) | Card hover + shelves add-on<br>![](docs/screenshots/cinestream-home-hover.webp) |
| Mobile (Orchid)<br>![](docs/screenshots/orchid-mobile.webp) | |

The posters and titles are made-up demo content that `scripts/dev-server.sh` generates.
</details>

## Install

### 1. Pick a skin and add it to Custom CSS

- **For everyone on the server:** go to **Dashboard → Branding → Custom CSS**.
- **For just your account:** go to **Settings → Display → Custom CSS**.

Then do **one** of the following.

**Option A: paste (recommended, works offline).** Open the skin file under [`dist/`](dist), copy everything, and paste it in:

| Skin | File |
|---|---|
| CineStream | [`dist/cinestream.css`](dist/cinestream.css) |
| Aurora | [`dist/aurora.css`](dist/aurora.css) |
| Midnight | [`dist/midnight.css`](dist/midnight.css) |
| Ember | [`dist/ember.css`](dist/ember.css) |
| Orchid | [`dist/orchid.css`](dist/orchid.css) |
| Slate | [`dist/slate.css`](dist/slate.css) |

**Option B: import from a CDN (updates automatically).**

```css
@import url("https://cdn.jsdelivr.net/gh/likeBloodMoon/jellyfin-nflixlike@main/dist/cinestream.css");
```

Replace `cinestream` with the skin you want. Swap `@main` for a release tag (for example `@v1.0.0`) to pin a version. `@import` lines must be at the very top of the Custom CSS box. Per the [Jellyfin docs](https://jellyfin.org/docs/general/clients/css-customization/), external stylesheets are downloaded by each client, not by the server. Devices without internet access will fall back to the stock look, so use Option A if that matters to you.

### 2. Set the base theme to Dark

Go to **Settings → Display → Theme → Dark**. The skins are tuned on top of Jellyfin's Dark theme.

### 3. Optional add-ons

Add these **after** the skin, either pasted or as extra `@import` lines:

| Add-on | What it does |
|---|---|
| [`addons/shelves.css`](dist/addons/shelves.css) | Streaming-app rows: cards pop over their neighbours on hover, and row edges fade. Desktop/mouse only. |
| [`addons/hide-titles.css`](dist/addons/hide-titles.css) | Artwork-only rows on Home (no titles under posters). |
| [`addons/no-blur.css`](dist/addons/no-blur.css) | Performance mode: no glass blur or heavy shadows. Use it on smart TVs, sticks and old phones. |
| [`addons/accent-from-skin.css`](dist/addons/accent-from-skin.css) | Use **instead of** a skin to recolour only the accent of any other theme. |

```css
@import url("https://cdn.jsdelivr.net/gh/likeBloodMoon/jellyfin-nflixlike@main/dist/cinestream.css");
@import url("https://cdn.jsdelivr.net/gh/likeBloodMoon/jellyfin-nflixlike@main/dist/addons/shelves.css");
```

### 4. Optional JavaScript

The skins need no JavaScript. If you already run a script-injection plugin (for example *JavaScript Injector*, listed on [awesome-jellyfin](https://github.com/awesome-jellyfin/awesome-jellyfin)), you can add [`js/nflixlike.js`](js/nflixlike.js) for two extras:

- **Transparent header on Home** that turns solid when you scroll.
- **Themed admin dashboard.** Jellyfin 10.11+/12 does not load Custom CSS on dashboard pages, so the script re-applies your Branding CSS there.

### Make your own colourway

Load any skin, then override the palette below it:

```css
:root {
  --nf-accent: #22c55e;        /* buttons, focus rings, progress bars */
  --nf-accent-rgb: 34 197 94;  /* the same colour as "R G B" */
  --nf-accent-dark: #16a34a;   /* hover state for stock buttons */
  --nf-on-accent: #04130a;     /* text on accent buttons; keep it readable */
}
```

To add a skin to this repo, drop a palette file in `src/themes/` (copy an existing one) and run `npm run build`. The build generates the `-rgb` values for you, and the tests check contrast.

## Where it works

The Jellyfin docs say: *"Custom CSS is only applied to clients that use Jellyfin Web."* That covers the browser, Jellyfin Media Player / desktop apps, and other apps that wrap the web client. Fully native clients do not use Custom CSS.

There is also a TV layout. Blur is switched off there automatically, and remote-control focus gets a clear accent ring.

## How it works

Jellyfin 12's built-in themes are driven by `--jf-palette-*` CSS variables. They come from MUI and are shared by the classic web UI and the new React dashboard.

- **Every skin first feeds its palette into those variables.** As a result, stock components (buttons, checkboxes, sliders, tabs, progress bars, dialogs) pick up the colours natively, with no fragile per-element overrides.
- **The core layer (`src/core/base.css`) then adds the look.** That means the glass header, rounded cards, hover states, detail-page gradient, OSD, login card, scrollbars, and focus states.
- **It deliberately avoids forcing widths or heights on cards.** Jellyfin sizes cards with aspect-ratio padding, and overriding that breaks layouts.

```
src/themes/*.css   palettes (one per skin)
src/core/base.css  shared look
src/addons/*.css   optional extras
dist/              built, paste-ready files (generated; do not edit)
js/nflixlike.js    optional enhancement script
```

## Development & tests

```bash
npm install
npm test                 # build + static checks (no server needed)
npm run dev:server       # throwaway Jellyfin 12 in Docker with a generated demo library (demo/demo)
npm run test:e2e         # drive every skin through a real Jellyfin with Chromium
npm run test:e2e -- --screens --theme=ember   # also save screenshots to docs/screenshots/
```

**Static tests** (`tests/static.test.mjs`):
- every built file parses as valid CSS and is self-contained (no `@import`/`url()`);
- every skin defines the full palette;
- **WCAG contrast**: body text ≥ 7:1, secondary text ≥ 4.5:1, button labels ≥ 4.5:1, accent UI ≥ 3:1;
- `dist/` matches `src/`;
- the JS compiles.

**End-to-end tests** (`tests/e2e/run.mjs`) work through Jellyfin's real Branding API. For each skin they write it into **Branding → Custom CSS** and log in with Chromium, then check:
- the palette reached Jellyfin's variables;
- cards, titles, buttons and the details page are styled;
- hover works and the page can't be dragged sideways (also on mobile);
- the optional JS tags routes and themes the dashboard;
- there are zero page errors.

The server's original Custom CSS is restored afterwards. CI runs both suites on every push.

`npm run dev:server` needs Docker, ffmpeg, curl and python3. Stop it with `bash scripts/dev-server.sh stop`.
