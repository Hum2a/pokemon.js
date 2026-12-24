# pokemon.js docs

The docs, Pokédex, teambuilder, playground and live online battles site for pokemon.js, live at https://pokemonjs.humza.website.

The teambuilder lives at `#/teambuilder` (built in `src/teambuilder/`). It uses `parseTeam`, `exportTeam`, `checkTeam`, `randomTeam` and the lazy learnsets straight from the package.

Live battles live at `#/battle` (built in `src/battle/`). The Worker in `worker/index.js` serves the static assets through the `ASSETS` binding and upgrades `/api/match` and `/api/room` to Durable Objects: `Matchmaker` pairs players in the random/team queues, and `BattleRoom` runs one `@pkmn/sim` singles battle per room, relaying protocol chunks over WebSockets. It handles team preview, moves, switches, Tera, forfeits, rematches and reconnects. Battles have an **Animations** toggle in the room header (persisted in `localStorage`, default on unless the browser prefers reduced motion): it switches between animated and static sprites and plays cosmetic move banners, lunge/hit/heal/status/boost/Tera/faint effects from live protocol chunks. To try the full online stack locally, run `npm run docs:build` and then `npx wrangler dev` from `docs/`.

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
- `client-helpers.test.ts` covers team validation, room codes, pending joins, battle tokens, the animations preference (including reduced-motion fallback), battle music settings and storage fallbacks.
- `music.test.ts` covers the built-in chiptune pattern parser/songs, manifest validation and URL resolution, manifest loading failure modes, music settings, and checks `public/music/tracks.json` against the files in `public/music/`.
- `worker.test.ts` boots a real local Worker with `wrangler dev` (Durable Objects + SQLite state + `@pkmn/sim`) and drives it with multiple independent WebSocket clients: matchmaking queues (including 8 concurrent players), room seats and invalid joins, malformed/oversized messages, team preview lead order, moves and PP, voluntary switches, choice lock, forced switches, weather + Aurora Veil, paralysis, Tera, invalid choices, duplicate names, forfeits, rematches, normal wins, full room resets, reconnect transcripts (before choosing, after choosing, after finishing), independent rooms, and four simultaneous 6v6 random-team battles auto-played to completion. It needs Node 22+ for the built-in WebSocket client and a built `docs/dist` (both handled by `npm run test:docs`; CI runs the tests after `docs:build`).

Pushes to `main` deploy the same Worker through `.github/workflows/deploy.yml`, once `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are set. The token scopes and the npm release setup are in [RELEASING.md](./RELEASING.md).
