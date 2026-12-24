# pokemon.js docs

The docs, Pokédex, teambuilder, playground and live online battles site for pokemon.js, live at https://pokemonjs.humza.website.

The teambuilder lives at `#/teambuilder` (built in `src/teambuilder/`). It uses `parseTeam`, `exportTeam`, `checkTeam`, `randomTeam` and the lazy learnsets straight from the package.

Live battles live at `#/battle` (built in `src/battle/`). The Worker in `worker/index.js` serves the static assets through the `ASSETS` binding and upgrades `/api/match` and `/api/room` to Durable Objects: `Matchmaker` pairs players in the random/team queues, and `BattleRoom` runs one `@pkmn/sim` singles battle per room, relaying protocol chunks over WebSockets. It handles team preview, moves, switches, Tera, forfeits, rematches and reconnects. Battles have an **Animations** toggle in the room header (persisted in `localStorage`, default on unless the browser prefers reduced motion): it switches between animated and static sprites and plays cosmetic move banners, lunge/hit/heal/status/boost/Tera/faint effects from live protocol chunks. To try the full online stack locally, run `npm run docs:build` and then `npx wrangler dev` from `docs/`.

### Spectating, chat, timer and shortcuts

- **Watch live battles**: matchmade rooms are listed under **Active matchmade battles** in the lobby (`GET /api/rooms`, served by the `Matchmaker` Durable Object; private rooms are never listed). Click **Watch** or open `#/battle/CODE/watch`. You can also choose **Watch as spectator** on a room's join form or share a `/watch` link to any room, including private ones. Spectators get the public transcript and live public chunks only — never private `|request|`, `|error|` or choice data — plus the result, watcher count and chat. Spectators cannot choose, forfeit, rematch or start the timer.
- **Room chat**: players and spectators can chat in the battle panel (`chat` messages). Text is stripped of control characters, trimmed to 300 chars, rate-limited per sender, kept in room history (last 120 lines) and restored on reconnect. Even when no spectator is present, the transcript sent to spectators filters private protocol lines.
- **Battle timer**: either seated player can press **Start timer** once per battle. Each side starts with 150 seconds and gets 15 more per new decision; the clock only runs while that side owes a choice, stops when they choose and resumes on the next request. Running out of time forfeits (`reason: 'timeout'`, `timedOutBy`), with clear wording for players and spectators. The snapshot is broadcast as `timer` messages (test overrides via `TIMER_BASE_MS` / `TIMER_BONUS_MS` Worker vars). No timer is active by default.
- **Keyboard shortcuts**: while choosing, `1`–`4` pick moves, `T` toggles Terastallize, `S` opens switches, and in team preview / forced switch `1`–`6` pick a lead or replacement. Ignored while typing (chat, sliders, inputs).
- **Copy battle log**: the log header has a copy button that exports the human-readable battle log.

## Battle music

The room header also has a **Music** panel:

- Two original built-in 8-bit battle loops (`Pixel Showdown`, `Neon Rival`) are synthesized live with the Web Audio API (`src/battle/music/chiptune.ts` + `player.ts`), plus win/lose/tie jingles when a built-in loop is selected. No audio files ship for these.
- **Custom tracks**: put audio files in `docs/public/music/` and list them in `docs/public/music/tracks.json` (id, title, artist, source, file, optional volume). The UI fetches that manifest at runtime and shows the metadata; `npm run test:docs` validates the manifest and checks every listed local file exists and every audio file in the folder is listed. See `docs/public/music/README.md`.
- **Local file**: players can pick an audio file from their computer in the panel; it plays via a temporary object URL in their browser and is never uploaded.
- Volume, play/pause and the selected track persist in `localStorage` (`pokemonjs.battle.music`). Only add music you have permission to redistribute.

It's a Vite + React + Tailwind v4 app that imports the package straight from `../packages/pokemon.js/src`.

```bash
npm install          # from the repo root
npm run docs:dev     # http://localhost:5173
npm run docs:build
npm run test:docs    # builds, then runs the protocol + real multi-player Worker tests (Node 22+)
npm run docs:deploy  # wrangler deploy → Worker "pokemonjs" on pokemonjs.humza.website
```

## Battle tests

`docs/test/` uses Vitest:

- `protocol.test.ts` covers request sync, roster/placeholder parsing, switches, HP/status/weather/terrain/boost/field logs, Tera, fainting, win/tie/over controls, forfeits, outcomes, choice builders, log capping and battle animation cues.
- `client-helpers.test.ts` covers team validation, room codes, pending joins (including public and spectator joins), battle tokens, spectator tokens, the animations preference (including reduced-motion fallback), battle music settings and storage fallbacks.
- `music.test.ts` covers the built-in chiptune pattern parser/songs, manifest validation and URL resolution, manifest loading failure modes, music settings, and checks `public/music/tracks.json` against the files in `public/music/`.
- `worker.test.ts` boots a real local Worker with `wrangler dev` (Durable Objects + SQLite state + `@pkmn/sim`) and drives it with multiple independent WebSocket clients: matchmaking queues (including 8 concurrent players), room seats and invalid joins, malformed/oversized messages, team preview lead order, moves and PP, voluntary switches, choice lock, forced switches, weather + Aurora Veil, paralysis, Tera, invalid choices, duplicate names, forfeits, rematches, normal wins, full room resets, reconnect transcripts (before choosing, after choosing, after finishing), independent rooms, and four simultaneous 6v6 random-team battles auto-played to completion. It also covers the live-battles directory (public matchmade rooms listed, private rooms unlisted, turn/watcher updates, removal on finish), spectators (public transcript without requests/errors, live chunks, result, reconnect, waiting rooms, socket replacement, invalid tokens), room chat (sanitization, history, rate limiting, spectator/player broadcasts) and the battle timer (start restrictions, countdown, settle/resume, bonuses, timeout forfeit wording). It needs Node 22+ for the built-in WebSocket client and a built `docs/dist` (both handled by `npm run test:docs`; CI runs the tests after `docs:build`).

Pushes to `main` deploy the same Worker through `.github/workflows/deploy.yml`, once `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are set. The token scopes and the npm release setup are in [RELEASING.md](./RELEASING.md).
