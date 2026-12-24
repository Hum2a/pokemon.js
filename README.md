<p align="center">
  <img src=".github/social-preview.png" alt="pokemon.js: Import any Pokémon. Get everything." width="100%">
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@hum2a/pokemon.js"><img src="https://img.shields.io/npm/v/@hum2a/pokemon.js" alt="npm version"></a>
  <a href="https://github.com/Hum2a/pokemon.js/actions/workflows/ci.yml"><img src="https://github.com/Hum2a/pokemon.js/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="license: MIT"></a>
  <a href="./packages/pokemon.js/scripts/size.mjs"><img src="https://img.shields.io/badge/bundle_size-~6_kB-brightgreen" alt="tree-shaken bundle size about 6 kB"></a>
</p>

# pokemon.js

**Import any Pokémon and get everything.** Stats, types, matchups, abilities, learnsets, evolutions, formes, sprites, cries, a stat and damage calculator, Showdown team import and export, random teams, and full simulated battles. Typed, tree-shakeable, ESM and CommonJS.

Built on the data and engines behind [Pokémon Showdown](https://pokemonshowdown.com). The docs, Pokédex, teambuilder, playground, and live online battles are at **[pokemonjs.humza.website](https://pokemonjs.humza.website)**.

The bundle-size badge is the tree-shaken `import { pikachu }` path (about 6 KB minified, under 2 KB gzip). CI fails the build if that import grows past 8 KB minified or 3 KB gzip. [bundlephobia](https://bundlephobia.com/package/@hum2a/pokemon.js) measures the whole tarball, which is a different number, and it stays empty until the first npm publish.

## Features

- Every one of the 1,327 Pokémon and formes as a frozen, typed object, including megas, Gigantamax, regional variants, battle formes, Paradoxes, and Ogerpon masks
- Named exports that tree-shake: `import { pikachu }` keeps Pikachu and drops the rest of the dex
- Fuzzy lookup, evolution chains, learnsets per generation, natures, items, and abilities
- Showdown / PokePaste team import and export, legality checks, and random teams
- Damage rolls from [@smogon/calc](https://github.com/smogon/damage-calc), on `@hum2a/pokemon.js/calc`
- Real battles on [@pkmn/sim](https://github.com/pkmn/ps), on `@hum2a/pokemon.js/battle`
- Live online battles on the docs site: random matchmaking, private rooms, team preview, Tera, rematches, reconnects, battle animations, spectating, room chat, an optional battle timer with timeout forfeits, keyboard shortcuts, and original chiptune music with a `public/music/tracks.json` track manifest and local-file playback
- Sprites and cries as Pokémon Showdown CDN URLs, not bundled files

## Install

```bash
npm install @hum2a/pokemon.js
```

Node 18 or newer. The package is `@hum2a/pokemon.js` ([npm](https://www.npmjs.com/package/@hum2a/pokemon.js)). It has not been published yet; the version in this repo is `0.1.0`.

## Quick start

```ts
import { pikachu, charizardMegaX, getPokemon, effectiveness, calcStats } from '@hum2a/pokemon.js';

pikachu.types;                  // ['Electric']
pikachu.baseStats.spe;          // 90
pikachu.bst;                    // 320
pikachu.matchups.weaknesses;    // { Ground: 2 }
pikachu.sprites.animatedShiny;  // https://play.pokemonshowdown.com/sprites/ani-shiny/pikachu.gif
pikachu.cry;                    // https://play.pokemonshowdown.com/audio/cries/pikachu.mp3

charizardMegaX.types;           // ['Fire', 'Dragon']
getPokemon('Mr. Mime')?.num;    // 122
getPokemon(445)?.name;          // 'Garchomp'
getPokemon('garchmop')?.name;   // 'Garchomp' (typo tolerant)

effectiveness('Electric', ['Water', 'Flying']); // 4
calcStats('garchomp', { level: 50, nature: 'Jolly', evs: { atk: 252, spe: 252 } });
// { hp: 183, atk: 182, def: 115, spa: 90, spd: 105, spe: 169 }
```

## API overview

The live reference, with a Pokédex, a teambuilder, a playground and live online battles, is [pokemonjs.humza.website](https://pokemonjs.humza.website). The same tour ships in the [package README](./packages/pokemon.js/README.md) on npm.

### What's in a Pokémon

| Field | Example (`garchomp`) |
| --- | --- |
| `num`, `name`, `id`, `exportName` | `445`, `'Garchomp'`, `'garchomp'`, `'garchomp'` |
| `baseSpecies`, `forme`, `gen` | `'Garchomp'`, `''`, `4` |
| `types` | `['Dragon', 'Ground']` |
| `baseStats`, `bst` | `{ hp: 108, atk: 130, ... }`, `600` |
| `abilities`, `abilityList` | `{ 0: 'Sand Veil', H: 'Rough Skin' }` |
| `heightm`, `weightkg`, `color`, `eggGroups` | `1.9`, `95`, `'Blue'`, `['Monster', 'Dragon']` |
| `genderRatio` / `gender` | `{ M: 0.5, F: 0.5 }` (`null` if genderless) |
| `prevo`, `evos`, `evoType`, `evoLevel`, `evoItem`, `evoCondition` | `'Gabite'`, `[]`, ..., `48` |
| `otherFormes`, `formeOrder`, `canGigantamax`, `requiredItem` | `['Garchomp-Mega']` |
| `tier`, `doublesTier`, `natDexTier` | Smogon tiers, e.g. `'OU'` |
| `matchups` | `{ multipliers, weaknesses: { Ice: 4, Dragon: 2, Fairy: 2 }, resistances, immunities: ['Electric'] }` |
| `sprites` | `front`, `shiny`, `back`, `backShiny`, `animated`, `animatedShiny`, `animatedBack`, `animatedBackShiny`, `artwork`, `home` |
| `cry` | MP3 URL |
| `isMega`, `isGmax`, `isPrimal`, `region`, `isLegendary`, `isMythical`, `isParadox`, `fullyEvolved`, `tags` | flags |

### Pokédex

```ts
getPokemon(nameOrNumber)          // name, ID, alias, dex number or near-miss → Pokemon | undefined
pokemon(nameOrNumber)             // same but throws
searchPokemon('char', 5)          // fuzzy search → [{ item, score }]
findPokemon({ type: 'Dragon', gen: 4, fullyEvolved: true, formes: false })
randomPokemon({ type: 'Fire', seed: 'abc' })
allPokemon()
getFormes('charizard')            // Charizard, -Mega-X, -Mega-Y, -Gmax
getEvolutionChain('eevee')        // tree with methods: "Use Water Stone", "Level up with high friendship at night", ...
getEvolutionLine('pichu')         // flat list
compareStats('mewtwo', 'mew')     // { hp: 6, atk: 10, ..., bst: 80 }
getAbilities(pikachu)             // full ability objects with descriptions
```

### Types

```ts
TYPES, TYPE_COLORS
effectiveness('Ground', ['Fire', 'Flying'])  // 0
matchups(['Steel', 'Fairy'])                 // weaknesses / resistances / immunities
typeChart()                                  // full 18×18 chart
coverage(['Ice', 'Electric'])                // best multiplier vs every type
```

### Moves, abilities, items, natures

```ts
getMove('tbolt')      // { name: 'Thunderbolt', type: 'Electric', category: 'Special', basePower: 90, accuracy: 100, pp: 15, desc, shortDesc, ... }
findMoves({ type: 'Normal', priority: 2 })   // [Extreme Speed]
getAbility('Levitate').desc
getItem('Leftovers').sprite
getNature('Adamant')  // { plus: 'atk', minus: 'spa' }
searchMoves / searchAbilities / searchItems / allMoves / allAbilities / allItems / allNatures
```

### Stats

```ts
calcStats('garchomp', { level: 50, nature: 'Jolly', evs: { atk: 252, spe: 252 }, ivs: { spa: 0 } })
calcStat('spe', 90, { level: 100, iv: 31, ev: 252, nature: 'Timid' })
statRange('pikachu', 100)    // { spe: { min: 166, max: 306 }, ... }
hiddenPowerType({ atk: 30, def: 30 })  // 'Ice'
```

### Learnsets (`@hum2a/pokemon.js/learnsets`)

Learnsets for every generation are split into chunks and loaded on demand.

```ts
import { getLearnset, getLevelUpMoves, canLearn } from '@hum2a/pokemon.js/learnsets';

await getLevelUpMoves('bulbasaur', 9)  // [{ level: 1, move: Tackle }, ..., { level: 3, move: Vine Whip }, ...]
await getLearnset('raichu', { gen: 9 }) // [{ move, sources: [{ gen: 9, method: 'tm' }, { gen: 9, method: 'egg', via: 'Pichu' }] }]
await canLearn('pikachu', 'Thunderbolt')  // true
```

### Teams

```ts
import { parseTeam, exportTeam, checkTeam, randomTeam } from '@hum2a/pokemon.js';

const team = parseTeam(showdownPaste);  // Showdown / PokePaste format
exportTeam(team);                       // back to paste text
checkTeam(team);                        // [{ index, species, problem }] (unknown moves, wrong abilities, EVs, Species Clause)
randomTeam({ seed: 42 });               // 6 battle-ready sets from Showdown's Gen 9 Random Battle data
```

### Damage calc (`@hum2a/pokemon.js/calc`)

Powered by [@smogon/calc](https://github.com/smogon/damage-calc).

```ts
import { damage } from '@hum2a/pokemon.js/calc';

damage({ species: 'Garchomp', nature: 'Jolly', evs: { atk: 252 } }, 'Heatran', 'Earthquake');
// { min: 624, max: 736, minPercent: 193.1, maxPercent: 227.8, koChance: 'guaranteed OHKO', description: '252 Atk Garchomp Earthquake vs. ...', rolls: [...] }
```

### Battles (`@hum2a/pokemon.js/battle`)

Real battles on the Pokémon Showdown engine ([@pkmn/sim](https://github.com/pkmn/ps)).

```ts
import { battle, randomBattle } from '@hum2a/pokemon.js/battle';

const result = await battle(
  { name: 'Ash', team: ashPaste, ai: 'greedy' },
  { name: 'Gary', team: randomTeam() },
  { seed: 1 },
);
result.winner;   // 'Ash'
result.summary;  // ["— Turn 1 —", "Ash's Pikachu used Thunderbolt!", "It's super effective!", ...]
result.log;      // raw Showdown protocol

await randomBattle({ seed: 42 });  // Red vs Blue with random teams
```

### Fun

```ts
const round = whosThatPokemon();  // { silhouette, hints, guess(name), answer }
shinyOdds({ gen: 9, shinyCharm: true }).oneIn  // 1366
shinyOdds().encountersFor(0.9)    // encounters for a 90% chance
pokemonOfTheDay()                 // the same for everyone on a given day
closestByStats({ atk: 150, spe: 150 })
```

## Entry points

| Import | Contents | Extra deps |
| --- | --- | --- |
| `@hum2a/pokemon.js` | Pokédex, types, moves, abilities, items, natures, stats, teams, fun | none |
| `@hum2a/pokemon.js/learnsets` | async learnsets (chunked) | none |
| `@hum2a/pokemon.js/teams` | team helpers only | none |
| `@hum2a/pokemon.js/calc` | damage calculator | `@smogon/calc` |
| `@hum2a/pokemon.js/battle` | battle simulator | `@pkmn/sim` |

`sideEffects: false`. Full TypeScript types.

## Releasing

Maintainers publish `@hum2a/pokemon.js` from GitHub: **Actions** → **Release** → **Run workflow**, then pick a `patch`, `minor`, or `major` bump (default `patch`). The workflow builds, tests, lints, bumps `packages/pokemon.js`, pushes the version commit and tag to `main`, publishes to npm, and opens a GitHub Release. Check **dry run** to do all of that except the npm publish, the push, and the GitHub Release.

One-time setup on npmjs.com, after the package exists: open `@hum2a/pokemon.js` → **Settings** → **Trusted publisher** → **GitHub Actions**, with owner `Hum2a`, repository `pokemon.js`, and workflow filename `release.yml`. Leave the environment name empty. Full notes, including the `NPM_TOKEN` fallback, are in [docs/RELEASING.md](./docs/RELEASING.md).

## Development

```bash
npm ci
npm test
npm run lint && npm run typecheck
npm run build
npm run size
npm run test:docs   # battle Worker + protocol tests (Node 22+)
npm run docs:dev    # http://localhost:5173
```

[Contributing](./CONTRIBUTING.md) · [Releasing and the secrets to configure](./docs/RELEASING.md) · [Changelog](./CHANGELOG.md) · [Security](./SECURITY.md) · [Code of conduct](./CODE_OF_CONDUCT.md)

## Data

The data is compiled at build time from a vendored snapshot of Pokémon Showdown's `data/` directory, taken from [cRz-Shadows/pokemon-showdown](https://github.com/cRz-Shadows/pokemon-showdown) at the commit in [`packages/pokemon.js/vendor/showdown/SOURCE`](./packages/pokemon.js/vendor/showdown/SOURCE). That fork is the one used by the Pokémon Trainer Tournament Simulator, and it tracks [smogon/pokemon-showdown](https://github.com/smogon/pokemon-showdown). The battle and calc entry points use the same `@pkmn/sim` and `@smogon/calc` engines as [Encore](https://github.com/Hum2a/Encore).

```bash
npm run sync-data -- /path/to/pokemon-showdown   # refresh the snapshot from any Showdown checkout
npm run data                                     # regenerate src/generated
npm run build && npm test
```

A weekly GitHub Actions workflow can open that refresh as a pull request. See [docs/RELEASING.md](./docs/RELEASING.md).

## Credits and licences

MIT © Humza Butt. See [LICENSE](./LICENSE).

The vendored Pokémon Showdown data is MIT © Guangcong Luo and contributors. The battle engine `@pkmn/sim` and the damage calculator `@smogon/calc` are MIT as well. Notices are in [packages/pokemon.js/THIRD_PARTY_NOTICES.md](./packages/pokemon.js/THIRD_PARTY_NOTICES.md).

Pokémon is © Nintendo / Creatures / GAME FREAK. This is an unofficial fan project and is not affiliated with or endorsed by them. Sprites and cries are not in this repository; the URLs point at the Pokémon Showdown CDN.
