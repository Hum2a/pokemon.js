<p align="center">
  <img src="https://raw.githubusercontent.com/Hum2a/pokemon.js/main/.github/social-preview.png" alt="pokemon.js: Import any Pokémon. Get everything." width="100%">
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@hum2a/pokemon.js"><img src="https://img.shields.io/npm/v/@hum2a/pokemon.js" alt="npm version"></a>
  <a href="https://github.com/Hum2a/pokemon.js/actions/workflows/ci.yml"><img src="https://github.com/Hum2a/pokemon.js/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="license: MIT"></a>
  <a href="https://github.com/Hum2a/pokemon.js/blob/main/packages/pokemon.js/scripts/size.mjs"><img src="https://img.shields.io/badge/bundle_size-~6_kB-brightgreen" alt="tree-shaken bundle size about 6 kB"></a>
</p>

# pokemon.js

**Import any Pokémon and get everything.** Stats, types, matchups, abilities, learnsets, evolutions, formes, sprites, cries, a stat & damage calculator, Showdown team import/export, random teams and full simulated battles, all typed and tree-shakeable.

Built on the data and engine behind [Pokémon Showdown](https://pokemonshowdown.com). **Docs & playground: [pokemonjs.humza.website](https://pokemonjs.humza.website)**

```bash
npm install @hum2a/pokemon.js
```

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

`import { pikachu }` on its own bundles about **6 KB**. Each Pokémon is its own export, and the rest of the Pokédex tree-shakes away.

## What's in a Pokémon

Every one of the 1,327 Pokémon and formes (megas, Gigantamax, regional variants, battle formes, Paradoxes, Ogerpon masks...) is a frozen object with:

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

## API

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

ESM and CommonJS builds, full TypeScript types, `sideEffects: false`.

## Data

The data is compiled at build time from a vendored snapshot of Pokémon Showdown's `data/` directory, taken from [cRz-Shadows/pokemon-showdown](https://github.com/cRz-Shadows/pokemon-showdown). That's the fork used by the Pokémon Trainer Tournament Simulator, and it tracks [smogon/pokemon-showdown](https://github.com/smogon/pokemon-showdown). The battle and calc entry points use the same `@pkmn/sim` and `@smogon/calc` engines as [Encore](https://github.com/Hum2a/Encore).

```bash
npm run sync-data -- /path/to/pokemon-showdown   # refresh the snapshot from any Showdown checkout
npm run data                                     # regenerate src/generated
npm run build && npm test
```

Sprites and cries are URLs on the Pokémon Showdown CDN, not bundled files.

## License

MIT © Humza Butt. Bundled Pokémon Showdown data is MIT © Guangcong Luo and contributors; see [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md). Pokémon is © Nintendo / Creatures / GAME FREAK. This is an unofficial fan project.

Contributing, the changelog, and the release setup live in the [GitHub repository](https://github.com/Hum2a/pokemon.js).
