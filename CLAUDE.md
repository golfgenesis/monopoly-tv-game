# CLAUDE.md

Guidance for Claude Code when working in this repo.

## What this is

**เศรษฐีสยาม (Siam Setthi)** — an original 90s-Thai-style property board game. The **TV is the shared board**, each **phone (or the TV remote) is a controller**. Built for couch play on a **TCL 75″ 4K Google TV (75Q6C)**. UI language is **Thai**.

It is **LAN-first**. At home the **Android TV app** (`apps/androidtv`) runs everything on the TV itself, no computer needed; phones join over Wi-Fi. The Node server (`apps/server`) is the other host, for playing from a computer or over the internet (`docs/DEPLOY.md`).

## Commands

```bash
npm install
npm run dev      # server + tv + phone together (concurrently)
npm test         # Vitest — packages/rules + packages/engine
npm run build    # typecheck + build ALL workspaces (run before declaring done)

# single workspace
npm run build --workspace @siamsetthi/tv
npm run dev   --workspace @siamsetthi/server

npm run apk                       # web build + Gradle -> release/SiamSetthi-TV.apk (gitignored)
npm run apk:install -- <tv-ip>    # install on a TV over ADB
```

On Windows run npm from **PowerShell**, not Git Bash at `/f/...`: the `f:`/`F:` path mix crashed `npm install` and once bundled React twice (blank page).

Dev ports: TV `5173`, phone `5174`, server `4000`. This is **npm workspaces**, not pnpm (ignore the pnpm wording in `docs/superpowers/plans/`). In dev the Vite servers proxy `/socket.io` → `:4000`, so clients talk to the server **same-origin** (matching prod).

**Single-origin (prod/Docker):** the server (`apps/server`) also serves the built SPAs — TV at `/`, phone at `/phone` (built with `base=/phone/`), Socket.IO at `/socket.io` — all on **one port** (`PORT`, default 4000). Clients default to `window.location.origin` for the socket (override with `VITE_SERVER_URL`). This is what makes the Cloudflare-tunnel deploy trivial (one hostname, `wss://`).

**Docker (Cloudflare tunnel one-shot):** `.env` (`TUNNEL_TOKEN=…`, gitignored) + `docker compose up -d --build` runs the `app` container (server serving everything on `PORT=3308`, no host ports published) plus `cloudflared`, which shares the app's netns (`network_mode: service:app`). Point the tunnel's public hostname at `http://localhost:3308` — the port must match `PORT`. `scripts/docker-start.sh` just runs the server via `tsx`; the old `scripts/static.mjs` is unused now.

**Auto-deploy:** `scripts/auto-deploy.sh` (git-poll → pull → redeploy) + `scripts/install-auto-deploy.sh` (systemd service+timer, unit name `siamsetthi-auto-deploy`). Same pattern as the `f:\home` project. Lock + log-rotate + dirty/ahead safety guards. Deploy step defaults to `docker compose up -d --build`, override with `AUTO_DEPLOY_CMD`.

## Architecture

| Path | Package | Role |
| --- | --- | --- |
| `packages/rules` | `@siamsetthi/rules` | **Pure** game logic: `reduceGameState(state, action)`, 40-tile `BOARD`, card decks, types. No React/DOM/socket. |
| `packages/engine` | `@siamsetthi/engine` | `GameHub`: rooms, dice/cards, timers, bots. **Authoritative**, transport-agnostic; runs in Node and inside the TV page. |
| `packages/shared` | `@siamsetthi/shared` | Message contracts, links (Socket.IO / WebSocket), animation timings (`pacing.ts`), characters, portraits; React pieces for both screens in `src/ui`. |
| `apps/server` | `@siamsetthi/server` | Express + Socket.IO around `GameHub`; serves the built TV and phone pages. |
| `apps/tv` | `@siamsetthi/tv` | Pre-rendered board picture + live 3D pieces (three.js, `src/world`), React HUD (`src/hud`), picture renderer (`bake.html`, `src/bake`). |
| `apps/phone` | `@siamsetthi/phone` | React controller (Vite). |
| `apps/androidtv` | (Gradle, not npm) | WebView app: hosts the TV page and serves phones over HTTP/WebSocket on port 8080. |

Data flow: phone/TV send a typed **action** → `GameHub` runs the **reducer** → it **broadcasts the whole `GameState`** back. Clients are thin renderers. The reducer lists what happened in `state.fx`; the TV `Director` performs each `fxSeq` once, and phones hold the new state until `fxUntil` so they never spoil the show.

## Rules you MUST follow

1. **All game logic lives in `packages/rules`.** Never put rules in a client. Add a Vitest case in `packages/rules/test/` for every new branch. The reducer is pure (clone-then-mutate a draft, never mutate the input).
2. **`GameHub` owns randomness (anti-cheat).** It rolls the dice and draws the cards; client-supplied `dice`/`draw` are discarded. The 3D dice are relabelled so the face that lands up shows its number. Don't move randomness to clients.
3. **The board must stay exactly 40 tiles.** `apps/tv/src/world/layout.ts` places tiles around the perimeter (corners at 0/10/20/30). Changing tile count breaks board geometry.
4. **`GameState` is one serializable object broadcast whole.** Keep new state fields serializable. `rollCount` and `fxSeq` must stay monotonic; `fxSeq` drives the TV animations.
5. **Bots are normal players with `isBot: true`.** Their decisions are heuristics in `packages/engine/src/bots.ts`. The reducer does NOT know about bots. To tune behavior, edit that file, not the reducer.
6. **Reconnect:** phone stores `{roomCode, playerId, seatKey}` in `localStorage` and emits `rejoinRoom` on (re)connect. Don't break this when touching the join flow.

## TV rendering notes (`apps/tv`)

- The whole UI is authored on a **fixed 1920×1080 `.stage`** that is `transform: scale()`d to fill the screen (`useStageScale`). The stage is a 320 px player rail on the left and the 1600×1080 board canvas on the right, which is always sized to real screen pixels. Prefer **px** sizing inside the stage; `vw`/`vh` resolve against the real viewport, not the stage, so avoid them for layout that must scale with the board.
- Animation lengths live in `packages/shared/src/pacing.ts` (`BEAT`) only: the TV, bots and timers all read them.
- **The board and city are a picture** (`world/board.webp`), not live 3D: the home TV (Mali-G52, 1.39 GHz A73) managed only ~10 fps drawing the city live. Only things that move are drawn per frame. Keep it that way: no shadow maps, no post-processing, no full-screen passes. If a TV still can't hold ~38 fps, `World.pace` lowers the canvas resolution by itself.
- Menu icons (`packages/shared/art/icon-*.webp`) are rendered from `src/bake/icons.ts` with `bake.mjs … --only=icons`.
- After changing tiles, prices, names, landmarks or `world/layout.ts`, re-render: `npm run dev --workspace @siamsetthi/tv`, then `node ~/.claude/tools/playwright/scripts/monopoly-tv-game/bake.mjs <outDir> --samples=256 --save`. It writes `board.webp` and the portraits in `packages/shared/art`.
- The camera looks straight down through a shifted lens (`world/lens.ts`): the ground is undistorted (1 unit = 100 px at 1080p) and models are scaled by `SQUASH` in y and z.
- **The board never moves on screen**: no zoom, pan, shake, or full-screen elements that grow, shrink or sweep across. The owner got dizzy from it on the 75" TV. Get excitement from light, particles, sound and small things moving in place.
- HUD animation: `transform` and `opacity` only. No `backdrop-filter`, animated shadows or filters.
- Everything clickable must be a `<button>` reachable with the remote (`hud/remote.ts`, `data-autofocus`, `data-scope`).
- Build target is `chrome87`: old TV WebViews.
- For big moments the board goes dark inside the backdrop shader (`World.setNight`); never lay a full-screen dark layer over the canvas.
- Look: thick ink outlines, chunky keys, player colours. Shared tokens (`--edge`, `--key-*`, `--thin/mid/fat/huge` text outlines) are in `packages/shared/src/ui.css`.
- Settings persist in `localStorage`. In a browser, sound needs a first user gesture to unlock.
- Sound: MP3s in `packages/shared/sound`, made from CC0 recordings by `scripts/sound/bake.py` (Python + ffmpeg; sources in `scripts/sound/CREDITS.md`), played by `Mixer` in `packages/shared/src/audio.ts`. `World` and the HUD ask for sounds by name (`sound.play("coin")`).

## Env vars (build-time, both frontends read them)

- `VITE_SERVER_URL` — Socket.IO server origin. Default: the page's own origin.
- `VITE_PHONE_URL` — (TV only) phone app address used for the QR/join link. Default: `/phone` on the TV's origin (`:5174` in dev).

## Gotchas

- `node_modules/@siamsetthi/*` and `apps/*/dist` are **tracked in git** from the initial commit; source edits show as changes there via workspace symlinks. Don't be alarmed; don't reorganize git history unless asked.
- Don't commit or push unless the user asks.
- Verify changes by building (`npm run build`) and, for behavior, a quick Playwright run. Scripts are in `~/.claude/tools/playwright/scripts/monopoly-tv-game/`: `party.mjs` (TV + 2 phones), `soak.mjs` (dice vs engine), `film.mjs` (a photo of each effect), `show.mjs` (plays chosen effects on demand), `listen.mjs` (records the game's audio), `still.mjs` (proves the board never moves), `screens.mjs`, `recover.mjs`, `artretry.mjs`; `apk.mjs`/`remote.mjs`/`release.mjs` need an Android emulator.

## Docs

- `README.md` — overview + quick start
- `docs/SETUP-TCL-GOOGLE-TV.md` — installing the TV app, playing from a computer, settings, troubleshooting
- `docs/GAMEPLAY.md` — full rules + price/rent tables
- `docs/ARCHITECTURE.md` — internals + how to extend
- `docs/DEPLOY.md` — LAN vs public deploy (Cloudflare Pages frontends + Node server host)
