# Deadlock Atlas Desktop

A native Windows companion for **Deadlock** — meta dashboards, hero deep-dives, item win rates, patch impact and player profiles, plus a **live in-game overlay** that shows the current match at a glance.

Built from scratch as an independent fan-made Electron app. It is **not affiliated with, endorsed by, or sponsored by Valve Corporation**. Deadlock is a trademark of Valve.

> **No game integration.** Atlas never touches Deadlock's memory, files, network traffic or input. It only reads public data from the community [deadlock-api.com](https://deadlock-api.com) API and Steam's public news / profile feeds. Nothing is installed into or injected into the game.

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

### Live overlay

A separate transparent, frameless, always-on-top window (500 × 430) designed to sit over Deadlock in **Borderless Windowed** mode. It is a compact counter sheet:

- Every enemy hero in the current match, with threat level vs your hero (last 30 days)
- Up to two **counter items per enemy**, ranked by win rate for your hero against that enemy
- No clock, souls, KDA, form or lineup tracking
- **Click-through when locked**; **unlock** (`Ctrl Shift L`) to drag it anywhere, lock it again to let all clicks pass through to the game
- Toggle show/hide with `Ctrl Shift O` (stops an active demo), or from the tray / sidebar
- Opacity slider, poll interval, auto-show on match start / hide on match end, reset position
- Tray menu with live status, show/hide, pause tracking, launch at login and quit

#### How live tracking finds your match

1. Start Deadlock with `-condebug` in its Steam launch options (Properties → Launch Options). The game then writes `game/citadel/console.log` next to the game files. If you use Deadlock Mod Manager, launch the game from it or turn on its "Automatically add -condebug" setting.
2. When your lobby is created the log names the match: `Lobby <id> for Match <matchId> created`. Atlas finds this line in the Steam library folders automatically.
3. Enemy heroes come from the first source that works:
   - **Mod Manager live bridge** (recommended, local): in Mod Manager open **Stats → Live** and install/enable the **Live Scoreboard Bridge**. Its `[DMM-LIVE]` lines in the same log list both teams with hero ids every two seconds.
   - **Community API live stream**: Atlas asks `/v1/matches/demo/live/query` for that match's roster. This needs the Valve broadcast relay to start for the match, which does not happen for every game.
4. If the match also appears in the public Watch tab feed (`/v1/matches/active`), Atlas uses it as a backup and takes the mode and region from it.

#### Honest limits

- The overlay is a **log and spectator-feed reader**, not a memory reader. Without `-condebug` (or a game log from a Mod Manager launch) Atlas only sees the public `GET /v1/matches/active` feed, which only lists the top ~200 Watch tab matches. The standby card tells you when the game log is missing or stale.
- The community live stream is rate limited for users without an API key, and Valve's broadcast relay only starts for some matches. Without the Mod Manager live bridge, an unlisted match may stay on standby. When the stream fails Atlas keeps the last lineup it saw and retries every 30 seconds.
- The overlay shows the enemy heroes and the best counter items for your hero against each of them. It does **not** show KDA, souls, rounds, form or clock.
- Counter-pick hints are computed from your last-30-day public stats. If samples are thin, the HUD says so instead of guessing.
- **Exclusive Fullscreen hides all overlays on Windows.** Use Borderless Windowed. The Settings page repeats this note.

---

## Getting started

Requires **Node.js 20.19+** (developed on Node 24) and npm on Windows 10/11 x64.

```powershell
npm install
# Some npm versions block Electron's postinstall download script; if node_modules\electron\dist is missing:
node node_modules/electron/install.js

npm run dev        # launch with hot reload
```

### Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Start Electron + Vite dev server with HMR |
| `npm run build` | Build main, preload and renderer into `out/` |
| `npm run preview` | Preview the production build |
| `npm run typecheck` | Type-check the Node and web projects with TypeScript |
| `npm test` | Run the Vitest unit suite |
| `npm run icon` | Regenerate `build/icon.png` / `build/icon.ico` |
| `npm run pack` | Build an unpacked Windows app folder |
| `npm run dist` | Build the NSIS installer into `release/` |

### Installer

```powershell
npm run dist
```

Produces `release/DeadlockAtlas-Setup-<version>.exe` (NSIS, per-user, x64, with desktop and Start Menu shortcuts). App id: `com.deadlockatlas.desktop`.

---

## Hotkeys & controls

| Action | Default shortcut |
| --- | --- |
| Show / hide the overlay (also stops a demo) | `Ctrl + Shift + O` |
| Lock / unlock the overlay (unlocked = draggable, not click-through) | `Ctrl + Shift + L` |
| Command palette | `Ctrl + K` |

Hotkeys are global and editable in **Settings → Shortcuts** (any Electron accelerator string). If Windows refuses to register one (for example another app owns it), the title bar shows a "Hotkey unavailable" badge and Settings explains which failed.

While unlocked, the overlay shows a drag bar with **Lock** and **Hide** buttons; clicks on the card reach the overlay, everything else passes through. Locking restores full click-through.

---

## Data & privacy

- **No login, no API key, no telemetry.** Settings, cached API responses and the last resolved profiles are stored locally under Electron's `userData` folder.
- Atlas stores only the tracked account's `accountId`; names, avatars and stats are fetched on demand from public endpoints.
- Network requests are made from the Electron main process (not from renderer pages) and cached on disk with TTLs: assets for 24 h, stats for ~10–30 min, active feed kept fresh (not cached).
- **Sources**
  - [deadlock-api.com](https://api.deadlock-api.com) (community API): `/v1/analytics/hero-stats`, `/v1/analytics/item-stats`, `/v1/analytics/hero-counter-stats`, `/v1/analytics/hero-build-stats`, `/v1/analytics/ability-order-stats`, `/v1/assets/heroes`, `/v1/assets/items`, `/v1/players/steam-search`, `/v1/players/steam`, `/v1/players/{id}/rank`, `/v1/players/hero-stats`, `/v1/players/{id}/match-history`, `/v1/matches/active`, `/v1/matches/demo/live/query`.
  - Steam Web API `ISteamNews/GetNewsForApp` (app id `1422450`) for patch notes.
  - Steam Community public profile / vanity XML for resolving custom profile links.
- The Hero page uses the official API's 30-day mode windows. "Ranked" = normal game mode + ranked match mode, "Unranked" = normal + unranked, "Street Brawl" = Street Brawl mode.
- Tier buckets (S/A/B/C/D) are Atlas's own labels derived from win rate, not Valve ranks. Ranked badge numbers are decoded into tier + roman sub-rank (e.g. `83 → Oracle III`).

---

## Controls, theme & onboarding

- First launch opens a three-step onboarding: what Atlas does, connect a Steam account (name search, ID or link, or skip), then overlay preferences / demo.
- The sidebar hosts the live tracker card (Show / Test / Hide).
- Tray icon: status line, Show/hide overlay, Pause/Resume live tracking, Launch at login, Quit. Closing the window hides it to the tray when **Minimize to tray** is on.
- **Settings** covers tracked account, shortcuts, live overlay (enabled, opacity, poll interval, lock, position reset, demo), theme, launch at login, close-to-tray and a **Replay setup tour** button.

---

## Architecture

```
src/
  shared/          Pure TypeScript shared by main + renderer (no DOM/Node deps)
    types.ts       View models, settings, defaults, IPC result types
    live.ts        deriveLiveMatch, rankHints, recentForm, mode/region labels
    counter.ts     Shop-item filter, ability/item threat tags, counter pick planner
    steam.ts       SteamID64 <-> account id conversion + input parser
    ranks.ts       Rank badge decoding, tiers, colours
    tiers.ts       S–D tier thresholds / styles / slot colours
    format.ts      Number, percent, duration, date, relative-time helpers
  main/            Electron main process
    index.ts       Windows, tray, global hotkeys, IPC, overlay show/hide logic
    atlas.ts       Data layer: API client, cache, stat/patch/profile builders
    live.ts        LiveService: polling, demo mock match, hints, form
    store.ts       JSON settings persistence + sanitisation
    api.ts         HTTP client with timeouts, retries and disk cache
  preload/         contextBridge (window.atlasBridge: invoke/on/platform)
  renderer/src/
    App.tsx        Picks main shell vs overlay window (index.html#overlay)
    overlay/       OverlayApp — HUD, standby, drag toolbar
    pages/         Home, Heroes, HeroDetail, Items, Patches, Find, Player, Settings
    components/    Sidebar, TitleBar, CommandPalette, Onboarding, ModeSwitch…
      ui/          Button, Badge, effects, Feedback/skeletons, Toast, Switch…
    state/         AtlasContext — settings, live state, overlay config, mode
    lib/           bridge/api wrappers, hash router, hooks, data, formatting
    styles.css     Tailwind v4 theme tokens, glass/motion utilities
tests/             Vitest unit tests (steam, ranks, tiers, format, live logic)
build/             App icons
scripts/           Icon generator
```

- **Process model:** the renderer never talks to the network directly. Network requests occur in the main process and are delivered over typed IPC. `contextIsolation` is on and `nodeIntegration` is off.
- **Data envelope:** data-channel IPC handlers return `{ ok, data?, error? }`; `api<T>()` in the renderer unwraps it.
- **Routing:** lightweight hash router (`#/`, `#/heroes`, `#/heroes/:id`, `#/items`, `#/patches`, `#/find?q=`, `#/players/:id`, `#/settings`).
- **Overlay show logic:** the overlay window is shown when a demo is running, or when live tracking is enabled and either a tracked player is in an active match or the user forced it on; hiding is reset when a new match starts or the previous one ends.
- **UI:** React 19 + Tailwind CSS v4 + framer-motion. Bundled fonts (Sora, Inter, JetBrains Mono). No runtime CSS or font CDNs.

---

## Tests

```powershell
npm test
```

The suite covers Steam ID parsing/conversion, rank decoding, tier boundaries, number/time formatting, live-overlay derivation (perspective flipping, brawl scores, missing souls, abandoned players, hint ranking, recent form) against trimmed real rows from `/v1/matches/active` in `tests/fixtures/active-sample.json`, and the counter item logic (shop item filter, threat and counter tags, early / mid / late picks).

---

## License

MIT. Data belongs to its respective sources (Valve / Steam / deadlock-api.com contributors). Use at your own risk.
"# deadlock-atlas" 
