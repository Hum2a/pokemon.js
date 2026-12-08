import { useState } from 'react';
import { Code, SectionTitle } from './ui';

const GROUPS: { id: string; title: string; entry: string; blurb: string; code: string; fns: [string, string][] }[] = [
  {
    id: 'pokemon', title: 'Pokémon', entry: '@hum2a/pokemon.js',
    blurb: 'Every Pokémon and forme is a named export, a frozen object with everything Showdown knows about it, plus computed extras.',
    code: `import { pikachu, charizardMegaX, mrMime, getPokemon, findPokemon } from '@hum2a/pokemon.js';

pikachu.baseStats;          // { hp: 35, atk: 55, def: 40, spa: 50, spd: 50, spe: 90 }
pikachu.matchups.weaknesses // { Ground: 2 }
pikachu.sprites.animated    // https://play.pokemonshowdown.com/sprites/ani/pikachu.gif
charizardMegaX.requiredItem // 'Charizardite X'

getPokemon(25);             // by dex number
getPokemon('garchmop');     // typo tolerant → Garchomp
findPokemon({ type: 'Dragon', gen: 4, fullyEvolved: true });`,
    fns: [
      ['getPokemon(query)', 'Name, ID, alias, dex number or near-miss → Pokemon | undefined'],
      ['pokemon(query)', 'Same as getPokemon but throws if nothing matches'],
      ['searchPokemon(q, limit?)', 'Ranked fuzzy search → { item, score }[]'],
      ['findPokemon(filter)', 'Filter by type(s), gen, ability, tier, BST, legendary, formes…'],
      ['randomPokemon(filter?)', 'Random pick; pass seed for reproducibility'],
      ['allPokemon()', 'All 1,327 Pokémon and formes in dex order'],
      ['getFormes(p)', 'Base forme plus megas, gmax, regionals and battle formes'],
      ['getEvolutionChain(p)', 'Evolution tree with human-readable methods'],
      ['getEvolutionLine(p)', 'Flat list of the whole family'],
      ['getAbilities(p)', 'Ability objects with descriptions'],
      ['compareStats(a, b)', 'Per-stat and BST difference'],
    ],
  },
  {
    id: 'types', title: 'Types', entry: '@hum2a/pokemon.js',
    blurb: 'Type effectiveness straight from the Showdown type chart.',
    code: `import { effectiveness, matchups, coverage, typeChart } from '@hum2a/pokemon.js';

effectiveness('Ground', ['Fire', 'Flying']);  // 0
matchups(['Steel', 'Fairy']).immunities;      // ['Dragon', 'Poison']
coverage(['Ice', 'Electric']).Dragon;         // 2
typeChart().Fire.Grass;                       // 2`,
    fns: [
      ['effectiveness(atk, def)', 'Multiplier of an attacking type against one or two types'],
      ['matchups(types)', '{ multipliers, weaknesses, resistances, immunities }'],
      ['coverage(attackTypes)', 'Best multiplier against each defending type'],
      ['typeChart()', 'The full 18×18 chart'],
      ['TYPES / TYPE_COLORS', 'All types and their official colours'],
    ],
  },
  {
    id: 'moves', title: 'Moves, abilities, items, natures', entry: '@hum2a/pokemon.js',
    blurb: '950 moves, 311 abilities, 535 items and 25 natures, with Showdown descriptions.',
    code: `import { getMove, findMoves, getAbility, getItem, getNature } from '@hum2a/pokemon.js';

getMove('tbolt');  // { name: 'Thunderbolt', type: 'Electric', basePower: 90, accuracy: 100, shortDesc: '10% chance to paralyze the target.' }
findMoves({ type: 'Normal', priority: 2 });  // [Extreme Speed]
getAbility('Levitate').shortDesc;
getItem('Choice Scarf').sprite;
getNature('Adamant');  // { plus: 'atk', minus: 'spa' }`,
    fns: [
      ['getMove / searchMoves / findMoves / allMoves', 'Moves with type, category, power, accuracy, PP, priority, flags, descriptions'],
      ['getAbility / searchAbilities / allAbilities', 'Abilities with descriptions and ratings'],
      ['getItem / searchItems / allItems', 'Items with descriptions, mega stones, Z-crystals and sprites'],
      ['getNature / allNatures / natureMultiplier', 'Natures and their stat effects'],
    ],
  },
  {
    id: 'stats', title: 'Stats', entry: '@hum2a/pokemon.js',
    blurb: 'The real Gen 3+ stat formula, including IVs, EVs, natures and levels.',
    code: `import { calcStats, statRange, hiddenPowerType } from '@hum2a/pokemon.js';

calcStats('garchomp', { level: 50, nature: 'Jolly', evs: { atk: 252, spe: 252 } });
// { hp: 183, atk: 182, def: 115, spa: 90, spd: 105, spe: 169 }
statRange('pikachu', 100).spe;     // { min: 166, max: 306 }
hiddenPowerType({ atk: 30, def: 30 }); // 'Ice'`,
    fns: [
      ['calcStats(p, { level, nature, evs, ivs })', 'All six stats'],
      ['calcStat(stat, base, opts)', 'A single stat'],
      ['statRange(p, level?)', 'Min/max for each stat'],
      ['hiddenPowerType(ivs)', 'Hidden Power type'],
    ],
  },
  {
    id: 'learnsets', title: 'Learnsets', entry: '@hum2a/pokemon.js/learnsets',
    blurb: 'Every move from every generation: level-up, TM, egg, tutor and event, inherited from pre-evolutions too. The data comes in chunks loaded on demand.',
    code: `import { getLearnset, getLevelUpMoves, canLearn } from '@hum2a/pokemon.js/learnsets';

await getLevelUpMoves('bulbasaur', 9);  // [{ level: 1, move: Tackle }, …]
await getLearnset('raichu', { gen: 9 });  // [{ move, sources: [{ gen: 9, method: 'tm' }, …] }]
await canLearn('pikachu', 'Surf');  // true`,
    fns: [
      ['getLearnset(p, { gen?, prevos? })', 'All learnable moves with sources'],
      ['getLevelUpMoves(p, gen?)', 'Level-up moves sorted by level'],
      ['canLearn(p, move, gen?)', 'Boolean check'],
    ],
  },
  {
    id: 'teams', title: 'Teams', entry: '@hum2a/pokemon.js',
    blurb: 'Read and write Showdown pastes, sanity-check teams, and generate random teams from Showdown\'s Random Battle sets.',
    code: `import { parseTeam, exportTeam, checkTeam, randomTeam } from '@hum2a/pokemon.js';

const team = parseTeam(\`Garchomp @ Choice Scarf
Ability: Rough Skin
EVs: 252 Atk / 4 SpD / 252 Spe
Jolly Nature
- Earthquake
- Outrage\`);
exportTeam(team);
checkTeam(team);              // []
randomTeam({ seed: 42 });     // 6 battle-ready sets`,
    fns: [
      ['parseTeam(paste)', 'Showdown / PokePaste text → PokemonSet[]'],
      ['exportTeam(sets)', 'PokemonSet[] → paste text'],
      ['checkTeam(sets)', 'Unknown moves/items, illegal abilities, EV limits, Species Clause'],
      ['randomTeam({ seed?, size?, include? })', 'Random Battle sets with roles, items and Tera types'],
    ],
  },
  {
    id: 'calc', title: 'Damage calc', entry: '@hum2a/pokemon.js/calc',
    blurb: 'Uses @smogon/calc, the calculator Showdown itself uses.',
    code: `import { damage } from '@hum2a/pokemon.js/calc';

damage({ species: 'Garchomp', nature: 'Jolly', evs: { atk: 252 } }, 'Heatran', 'Earthquake', { weather: 'Sand' });
// { min, max, minPercent, maxPercent, rolls, koChance: 'guaranteed OHKO', description }`,
    fns: [['damage(attacker, defender, move, { gen, crit, weather, terrain, screens, doubles })', 'Rolls, % range, KO chance and Smogon-style description']],
  },
  {
    id: 'battle', title: 'Battles', entry: '@hum2a/pokemon.js/battle',
    blurb: 'Run complete battles on the real Pokémon Showdown engine (@pkmn/sim) with built-in AIs, in Node or the browser.',
    code: `import { battle, randomBattle } from '@hum2a/pokemon.js/battle';

const r = await battle(
  { name: 'Ash', team: ashPaste, ai: 'greedy' },
  { name: 'Gary', team: randomTeam(), ai: 'random' },
  { seed: 1, format: 'gen9customgame' },
);
r.winner;   // 'Ash'
r.summary;  // play-by-play
r.log;      // raw Showdown protocol`,
    fns: [
      ['battle(p1, p2, opts?)', 'Full simulated battle → { winner, turns, summary, log, remaining }'],
      ['randomBattle(opts?)', 'Two random teams, one call'],
    ],
  },
  {
    id: 'fun', title: 'Fun', entry: '@hum2a/pokemon.js',
    blurb: 'The extras.',
    code: `import { whosThatPokemon, shinyOdds, pokemonOfTheDay, closestByStats } from '@hum2a/pokemon.js';

const round = whosThatPokemon({ gen: 1 });
round.guess('pikachu');
shinyOdds({ gen: 9, shinyCharm: true }).oneIn;  // 1366
pokemonOfTheDay().name;
closestByStats({ atk: 150, spe: 150 });`,
    fns: [
      ['whosThatPokemon(filter?)', '{ silhouette, hints, guess(), answer }'],
      ['shinyOdds({ gen, shinyCharm, masuda })', '{ oneIn, probability, within(n), encountersFor(p) }'],
      ['pokemonOfTheDay(date?)', 'The same Pokémon for everyone on a given day'],
      ['closestByStats(stats)', 'Pokémon with the most similar base stats'],
    ],
  },
];

export function Api() {
  const [active, setActive] = useState(GROUPS[0].id);
  const g = GROUPS.find((x) => x.id === active)!;
  return (
    <section id="api" className="mx-auto max-w-7xl scroll-mt-20 px-5 py-20 md:px-8">
      <SectionTitle kicker="03 · API reference" title={<>The whole <span className="text-dex">toolkit.</span></>}>
        TypeScript-first, ESM + CJS, <code className="rounded bg-ink/10 px-1.5 font-mono text-base">sideEffects: false</code>. Heavy parts (learnsets, calc, battle) live behind their own entry points.
      </SectionTitle>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[220px_1fr]">
        <nav className="flex gap-2 overflow-x-auto lg:flex-col">
          {GROUPS.map((x) => (
            <button key={x.id} onClick={() => setActive(x.id)} className={`shrink-0 cursor-pointer rounded-xl border-[3px] border-ink px-3 py-2 text-left font-bold transition ${active === x.id ? 'bg-dex text-white shadow-pop' : 'bg-white hover:bg-cream'}`}>
              {x.title}
            </button>
          ))}
        </nav>
        <div className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-baseline gap-3">
            <h3 className="text-3xl font-black">{g.title}</h3>
            <code className="rounded-lg border-2 border-ink bg-gold px-2 py-0.5 font-mono text-sm font-bold">{g.entry}</code>
          </div>
          <p className="text-lg text-ink/70">{g.blurb}</p>
          <Code title={`${g.id}.ts`} code={g.code} />
          <div className="card overflow-hidden">
            <table className="w-full text-sm">
              <tbody>
                {g.fns.map(([sig, desc]) => (
                  <tr key={sig} className="border-b-2 border-ink/10 last:border-0">
                    <td className="p-3 align-top font-mono text-[13px] font-bold whitespace-nowrap text-dex-dark">{sig}</td>
                    <td className="p-3 text-ink/80">{desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
