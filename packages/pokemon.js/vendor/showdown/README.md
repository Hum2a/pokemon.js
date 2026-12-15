# Vendored Pokémon Showdown data

Snapshot of `data/` from **[cRz-Shadows/pokemon-showdown](https://github.com/cRz-Shadows/pokemon-showdown)**
(commit `7bd3faaeee2e18edee0b994230bffa8d466c6f20`), the Pokémon Showdown fork used by Humza's *Pokémon Trainer Tournament Simulator*,
itself a fork of [smogon/pokemon-showdown](https://github.com/smogon/pokemon-showdown).

Licensed under the MIT License; see [LICENSE](./LICENSE). Pokémon and all related names are © Nintendo,
Game Freak and The Pokémon Company; this data is used for non-commercial, fan purposes.

Refresh with `npm run sync-data -- <path-to-showdown>` then `npm run data`.
Set `SHOWDOWN_REVISION` to the source commit and the script updates the commit in this file and writes [`SOURCE`](./SOURCE).
GitHub Actions can open that refresh as a pull request (`.github/workflows/data-refresh.yml`).
