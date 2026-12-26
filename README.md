# Deadlock Atlas Desktop

A native Windows companion for **Deadlock** — meta dashboards, hero deep-dives, item win rates, patch impact and player profiles, plus an in-game **counter overlay** that ranks counter items against the enemy team.

Built from scratch as an independent fan-made Electron desktop app. It is **not affiliated with, endorsed by, or sponsored by Valve Corporation**. Deadlock is a trademark of Valve.

> **No game integration.** Atlas never touches Deadlock's memory or network traffic, injects into the game or automates input. It reads public data from [deadlock-api.com](https://deadlock-api.com) and Steam's public feeds, Deadlock's console log when `-condebug` is on, and the bundled `counter-items.json` reference sheet.

---

## Screenshots

![Deadlock Atlas home dashboard](docs/screenshots/home-dashboard.png)

![Deadlock Atlas counter overlay](docs/screenshots/counter-popup.png)

---

## Features

### App

- **Home / meta dashboard** — 30-day snapshot per mode (Ranked, Unranked, Street Brawl): matches analysed, highest win rate, most-picked heroes, top-6 ladder, most-picked grid and live tracker status.
- **Heroes** — every hero ranked by results with search, role filter, tier filter (S–D) and win-rate sorted cards.
- **Hero detail** — splash banner with stats, counters / favoured matchups with win-rate bars, top community builds, ability upgrade order and best items on that hero.
- **Items** — shop upgrade statistics (win rate, pick rate, matches, average buy time, tier and slot colour) with search, slot filter and sorting.
- **Patches** — Steam news feed for Deadlock cleaned into readable text, with a **Patch impact** panel comparing ranked hero and item win rates 14 days before a patch vs up to 7 days after.
- **Players** — search by Steam persona name, account ID, SteamID64 or profile link; tracked player card; full profile page with rank crest, totals, recent matches and hero pool.
- **Counter items** — every hero page shows counter item icons for that hero: 3 items each for Early, Mid and Late game, with a few words on why each works (for example "Cuts healing"). Each hero card on the Heroes page also shows a small row of those icons. Only normal shop items are used: seasonal / holiday items, Street Brawl Legendary stock and Enhanced / Corrupted copies are left out. Data comes from the live Deadlock API assets when the app opens.
- **Themes** — polished dark default and a light theme, switchable in the title bar or Settings.
- **Quick overlay preview** — "Test" / "Preview live overlay" runs a self-contained mock match so you can see the HUD without waiting for a real game.

### Counter overlay

A transparent, frameless, always-on-top Electron window for **Borderless Windowed** play. It lays out at 640 px wide at 100%, opens at a compact **80% (512 px)** by default, and scales from **50% to 100%** in Settings → Counter overlay → Overlay scale. The window height follows the panel content, and the saved top-left corner is restored on the next launch.

#### Layout

1. **Header** — compass mark, `[atlas]` name, `Counters` and `Live` tabs, collapse button. The header is the drag handle.
2. **Enemy row** — six circular slots. Filled slots show the hero portrait with a coloured ring and a small X. Empty slots are dashed circles with `+`. Filter and clear-all buttons sit on the right.
3. **Best vs this team** — 3-column grid of the top 6 counter items. Each card shows the item tile (purple `#7b46a8` or green `#4f7a1f` by primary category), name, coverage such as `2/3`, and a small portrait for every enemy (greyed out when that item does not counter them).
4. **By enemy** — one row per selected hero with portrait, name and up to five counter items in the JSON priority order.
5. **Footer** — `Sample data: deadlockitembuilder.com, Nov 2026`.

#### Interactions

- Click `+` to open a search box that is already focused. Type a hero name and press Enter (or click the suggestion) to add it. The box stays open and keeps focus until six heroes are picked or Esc is pressed.
- Click a hero's X to remove it.
- Click the trash button to clear all heroes. A 5-second **Undo** bar restores them.
- The filter button opens the 13 item categories. Toggle categories to narrow the recommendations; no active category shows everything. **Show all** clears the filter.
- Hover an item tile to read the one-line reason from the data file.
- Results update immediately. There is no save or submit button. Picks are stored in the same `overlay.panel.selectedHeroes` setting that the Settings page edits.
- The `Live` tab shows **Coming soon** for now.
- The collapse button hides the body and leaves the header only.

#### Ranking

1. Items are filtered to the active categories (all categories when none are active).
2. Each item counts how many selected enemies list it.
3. Items are sorted by number of enemies countered (descending), then by **average priority position** across those enemies (ascending; 0 is the top pick of a hero's list).
4. Exact ties keep first-seen order: selection order first, then list order in the JSON.
5. Only the top 6 items appear under **Best vs this team**.

For Calico, Mina and Yamato this gives Silence Wave, Spirit Resilience, Cursed Relic, Spellbreaker, Slowing Hex and Dispel Magic — the same order as the design.

#### Data file

Heroes, ordered counter items, one-line reasons, categories, category colours and the source/date footer all come from one JSON file:

- Bundled copy: `src/shared/data/counter-items.json`.
- Editable copy: `%APPDATA%/deadlock-atlas-desktop/counter-items.json`. On first run Atlas copies the bundled file there; the main process watches it and reloads the overlay and Settings when you save a valid edit. Settings → Counter overlay → **Open counter-items.json** opens its folder. If the file is invalid JSON, Atlas keeps the last good data.

Shape (edit freely):

```json
{
  "note": "Sample data. ...",
  "source": "deadlockitembuilder.com",
  "updated": "2026-11",
  "categoryColors": { "Casters": "purple", "Healing": "green" },
  "heroes": {
    "Abrams": [
      { "item": "Rebuttal", "reason": "Sample note: helps against crowd control." }
    ]
  },
  "categories": { "Healing": ["Toxic Bullets", "Decay", "Healbane"] }
}
```

- `heroes`: 44 hero names. Each has an ordered list (highest priority first) of `{ "item", "reason" }` objects. A plain string item is also accepted and gets a placeholder reason.
- `categories`: category name → item names.
- `categoryColors`: category name → `"purple"` or `"green"`. An item uses the colour of its first category in the JSON that has a colour.
- `source` and `updated` (`YYYY-MM`) build the footer line.
- **Sample data:** the hero lists come from the supplied deadlockitembuilder.com sheet (Nov 2026). The reasons are clearly labelled placeholder notes (`"Sample note: ..."`) derived from each item's category — not real matchup claims. Replace them with your own reviewed notes. The footer says `Sample data:` for the same reason.

#### Hero portraits and item icons

Real hero portraits and shop item icons come from the deadlock-api.com assets and are bundled so they work offline. They load from the `/assets` folder so you can replace them without touching code:

- `src/renderer/public/assets/heroes/<hero-slug>.webp` — 44 hero portraits.
- `src/renderer/public/assets/items/<item-slug>.webp` — 33 item icons.
- The matching `.svg` files are simple fallback art, used only if a `.webp` file cannot load.

Slugs are lower-case with spaces and symbols replaced by hyphens (`mo-krill.webp`, `dispel-magic.webp`). Keep the same file names when you replace a file with your own art; see `src/renderer/public/assets/README.md`. The UI draws the coloured hero ring and the rounded item tile behind each image.

#### Window controls

- Drag the panel by its header. Position is saved between sessions; **Reset position** puts it back at the top-centre.
- **Scale (50–100%)** and **opacity (20–100%)** sliders live in Settings → Counter overlay.
- Show or hide with `Ctrl + Shift + O`, the tray menu or the sidebar buttons.
- **Test overlay** starts a 90-second demo with the sample roster (Calico, Mina, Yamato); the previous picks return when the demo ends.
- The panel opens with `showInactive` so it does not take focus from the game. Clicking it focuses it for typing. It is interactive while visible (there is no click-through lock).
- Live tracking still runs for the sidebar status card and the rest of the app: it reads Deadlock's `console.log` (start the game with `-condebug`) and public spectator feeds. The overlay itself shows manual picks; real-time enemy suggestions are planned for the `Live` tab. Atlas never reads game memory, injects code or automates input.

#### Honest limits

- **Exclusive Fullscreen hides all overlays on Windows.** Use Borderless Windowed.
- The overlay shows counter suggestions from the local JSON file. It does not read or show KDA, souls, rounds, form or clock.
- The `Live` tab is a placeholder. The sidebar live status still depends on `-condebug` and the community feeds described in the app; without them it stays in standby.
- Reasons and item order are sample data until you edit the file. Verify any pick before you rely on it.

---

## Getting started

Requires **Node.js 20.19+** and npm on Windows 10/11 x64.

```powershell
npm install
npm run dev
```

### Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Start Vite dev server with HMR and launch Electron |
| `npm run build` | Build main, preload and renderer into `out/` |
| `npm run preview` | Preview the production build in Electron |
| `npm run typecheck` | Type-check the Node and web projects with TypeScript |
| `npm test` | Run the Vitest unit suite |
| `npm run icon` | Regenerate `build/icon.png` / `build/icon.ico` |
| `npm run pack` | Build an unpacked Windows folder in `release/win-unpacked` |
| `npm run dist` | Build the NSIS installer into `release/` |

### Installer

```powershell
npm run dist
```

Produces `release/DeadlockAtlas-Setup-<version>.exe` (NSIS, per-user, x64, with desktop and Start Menu shortcuts) with `electron-builder`. App id: `com.deadlockatlas.desktop`. Code signing is optional.

---

## Hotkeys & controls

| Action | Default shortcut |
| --- | --- |
| Show / hide the overlay (also stops a demo) | `Ctrl + Shift + O` |
| Command palette | `Ctrl + K` |

The shortcut is global and editable in **Settings → Shortcuts** (any Electron accelerator string). If Windows refuses to register it (for example another app owns it), the title bar shows a "Hotkey unavailable" badge and Settings explains why.

Drag the overlay by its header. Scale (50–100%) and opacity (20–100%) are in Settings → Counter overlay.

---

## Data & privacy

- **No login, no API key, no Atlas telemetry.** Settings, cached API responses and the last resolved profiles are stored locally under the runtime's `userData` folder.
- Atlas stores only the tracked account's `accountId`; names, avatars and stats are fetched on demand from public endpoints.
- Network requests are made from the Electron main process (not from renderer pages) and cached on disk with TTLs: assets for 24 h, stats for ~10–30 min, active feed kept fresh (not cached).
- **Sources**
  - [deadlock-api.com](https://api.deadlock-api.com) (community API): `/v1/analytics/hero-stats`, `/v1/analytics/item-stats`, `/v1/analytics/hero-counter-stats`, `/v1/analytics/hero-build-stats`, `/v1/analytics/ability-order-stats`, `/v1/assets/heroes`, `/v1/assets/items`, `/v1/players/steam-search`, `/v1/players/steam`, `/v1/players/{id}/rank`, `/v1/players/hero-stats`, `/v1/players/{id}/match-history`, `/v1/matches/active`, `/v1/matches/demo/live/query`.
  - Steam Web API `ISteamNews/GetNewsForApp` (app id `1422450`) for patch notes.
  - Steam Community public profile / vanity XML for resolving custom profile links.
  - `src/shared/data/counter-items.json` (copied to `%APPDATA%/deadlock-atlas-desktop/counter-items.json` and watched for edits) for the overlay — reference sheet from deadlockitembuilder.com, dated Nov 2026 in the file, with clearly labelled sample reasons. It is bundled locally and never fetched at runtime. The hero portraits and item icons are bundled in `src/renderer/public/assets/` from the deadlock-api.com assets.
- The Hero page uses the official API's 30-day mode windows. "Ranked" = normal game mode + ranked match mode, "Unranked" = normal + unranked, "Street Brawl" = Street Brawl mode.
- Tier buckets (S/A/B/C/D) are Atlas's own labels derived from win rate, not Valve ranks. Ranked badge numbers are decoded into tier + roman sub-rank (e.g. `83 → Oracle III`).

---

## Controls, theme & onboarding

- First launch opens a three-step onboarding: what Atlas does, connect a Steam account (name search, ID or link, or skip), then overlay preferences / demo.
- The sidebar hosts the live tracker card (Show / Test / Hide).
- Tray icon: status line, Show/hide overlay, Pause/Resume live tracking, Launch at login, Quit. Closing the window hides it to the tray when **Minimize to tray** is on.
- **Settings** covers tracked account, shortcuts, counter overlay (auto-show, scale 50–100%, opacity, position reset, demo, enemy picks, data file), theme, launch at login, close-to-tray and a **Replay setup tour** button.

---

## Architecture

```
src/
  shared/          Pure TypeScript shared by main + renderer (no DOM/Node deps)
    types.ts       View models, settings, defaults, IPC result types
    live.ts        deriveLiveMatch, rankHints, recentForm, mode/region labels
    counter.ts     Shop-item filter, ability/item threat tags, counter pick planner
    counterItems.ts Counter sheet parsing, ranking by coverage + average priority, categories/colours, assets
    gameLog.ts     Console.log queue / match state + live roster parsing
    data/
      counter-items.json  Bundled counter sheet (editable copy seeded to userData)
    steam.ts       SteamID64 <-> account id conversion + input parser
    ranks.ts       Rank badge decoding, tiers, colours
    tiers.ts       S–D tier thresholds / styles / slot colours
    format.ts      Number, percent, duration, date, relative-time helpers
  main/            Electron main process
    index.ts       Windows, tray, global hotkeys, IPC, overlay show/hide/scale/position logic
    atlas.ts       Data layer: API client, cache, stat/patch/profile builders
    counters.ts    Editable counter-items.json: seed, read, watch, broadcast
    live.ts        LiveService: polling, demo mock match, hints, form
    store.ts       JSON settings persistence + sanitisation (position, scale, panel state)
    api.ts         HTTP client with timeouts, retries and disk cache
  preload/         contextBridge (window.atlasBridge: invoke/on/platform)
  renderer/src/
    App.tsx        Picks main shell vs overlay window (index.html#overlay)
    overlay/       OverlayApp — loads the editable data, saves picks, reports content height
                   CounterPopup — pure Atlas panel (header, slots, search, filter, cards, rows)
                   overlay.css — overlay surface, 640 px design, item tiles, tooltip styles
    public/assets/ Replaceable hero portraits (heroes/) and item icons (items/)
    pages/         Home, Heroes, HeroDetail, Items, Patches, Find, Player, Settings
    components/    Sidebar, TitleBar, CommandPalette, Onboarding, ModeSwitch…
      ui/          Button, Badge, effects, Feedback/skeletons, Toast, Switch…
    state/         AtlasContext — settings, live state, overlay config, mode
    lib/           bridge/api wrappers, hash router, hooks, data, formatting
    styles.css     Tailwind v4 theme tokens, glass/motion utilities, overlay surface
tests/             Vitest unit tests (steam, ranks, tiers, format, live, counter items)
build/             App icons
scripts/           Icon generator
```

- **Runtime and process model:** the app runs on Electron. The renderer never talks to the network directly. Network requests occur in the main process and are delivered over typed IPC. `contextIsolation` is on and `nodeIntegration` is off.
- **Data envelope:** data-channel IPC handlers return `{ ok, data?, error? }`; `api<T>()` in the renderer unwraps it.
- **Routing:** lightweight hash router (`#/`, `#/heroes`, `#/heroes/:id`, `#/items`, `#/patches`, `#/find?q=`, `#/players/:id`, `#/settings`).
  - **Overlay show logic:** the overlay shows in demo mode, while a match is active (unless hidden) or when toggled from the hotkey/tray/sidebar. The renderer reports its natural content height over `overlay:setContentHeight`; main sets the window to `round(640 × scale)` wide and `round(contentHeight × scale)` tall, using Electron page zoom for the 50–100% scale.
- **Overlay position:** the header is an `-webkit-app-region` drag handle; `moved` events persist `{ x, y }` into `settings.overlay.position` (debounced). Old `bounds` boxes are ignored and the panel starts centred near the top.
- **UI:** React 19 + Tailwind CSS v4 + Motion (app pages only; the counter overlay is static, with no animation). Bundled fonts (Inter for the overlay; Sora, Inter, JetBrains Mono in the app). No runtime CSS or font CDNs.

---

## Tests

```powershell
npm test
```

The suite covers Steam ID parsing and conversion, rank decoding, tier boundaries, number/time formatting, live-overlay derivation (perspective flipping, brawl scores, missing souls, abandoned players, hint ranking, recent form) against trimmed real rows from `/v1/matches/active` in `tests/fixtures/active-sample.json`, counter-sheet parsing, ranking (coverage then average priority, category filter, ties), editable-JSON validation and Atlas overlay rendering (`tests/counterItems.test.ts`), and the console.log queue/match fallback (`tests/gameLog.test.ts`).

---

## License

MIT. Data belongs to its respective sources (Valve / Steam / deadlock-api.com contributors / deadlockitembuilder.com). Use at your own risk.
