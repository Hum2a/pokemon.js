import { allPokemon, findPokemon, getPokemon, type PokemonFilter } from './pokedex.js';
import type { Pokemon } from './types.js';
import { createRng, pick, toID } from './util.js';

export interface WhosThatPokemon {
  /** Sprite to render as a silhouette (e.g. CSS `filter: brightness(0)`). */
  silhouette: string;
  /** Progressive hints, vaguest first. */
  hints: string[];
  /** Returns true for a correct (case/punctuation-insensitive, typo-tolerant) guess. */
  guess(name: string): boolean;
  /** The answer. Don't peek. */
  answer: Pokemon;
}

/** Start a "Who's that Pokémon?" round. */
export function whosThatPokemon(filter: PokemonFilter & { seed?: number | string } = {}): WhosThatPokemon {
  const pool = findPokemon({ formes: false, ...filter });
  if (!pool.length) throw new Error('No Pokémon match that filter');
  const answer = pick(pool, createRng(filter.seed));
  const hints = [
    `It was introduced in Generation ${answer.gen}.`,
    `It is ${answer.types.join('/')} type.`,
    `It is ${answer.heightm} m tall and weighs ${answer.weightkg} kg.`,
    `One of its abilities is ${answer.abilityList[0]}.`,
    `Its name starts with "${answer.name[0]}" and has ${answer.name.length} characters.`,
    `It is #${answer.num} in the National Pokédex.`,
  ];
  return {
    silhouette: answer.sprites.artwork,
    hints,
    answer,
    guess(name: string) {
      const g = getPokemon(name);
      return !!g && (g.num === answer.num || toID(name) === answer.id);
    },
  };
}

export interface ShinyOddsOptions {
  /** Game generation (2–9). Gen 2–5 use 1/8192, Gen 6+ use 1/4096. */
  gen?: number;
  shinyCharm?: boolean;
  /** Masuda Method breeding (foreign-language parent). */
  masuda?: boolean;
  /** Extra rerolls from game mechanics (outbreaks, sandwiches, etc). */
  extraRolls?: number;
}

/** Shiny odds for a single encounter. @example shinyOdds({ gen: 9, shinyCharm: true }).oneIn // ≈ 1365 */
export function shinyOdds(opts: ShinyOddsOptions = {}) {
  const gen = opts.gen ?? 9;
  const base = gen < 6 ? 8192 : 4096;
  let rolls = 1 + (opts.shinyCharm && gen >= 5 ? 2 : 0) + (opts.masuda ? (gen >= 5 ? 5 : 4) : 0) + (opts.extraRolls ?? 0);
  const p = 1 - Math.pow(1 - 1 / base, rolls);
  return {
    probability: p,
    oneIn: Math.round(1 / p),
    rolls,
    /** Probability of at least one shiny within `n` encounters. */
    within(n: number) { return 1 - Math.pow(1 - p, n); },
    /** Encounters needed for a given chance (default 50%) of having found one. */
    encountersFor(chance = 0.5) { return Math.ceil(Math.log(1 - chance) / Math.log(1 - p)); },
  };
}

/** Deterministic Pokémon of the day (same answer for everyone on a given date). */
export function pokemonOfTheDay(date: Date = new Date()): Pokemon {
  const key = date.toISOString().slice(0, 10);
  return pick(findPokemon({ formes: false, nonstandard: true }), createRng(`potd:${key}`));
}

/** Silly but fun: which Pokémon's base stats are closest in "shape" to the given ones? */
export function closestByStats(stats: Partial<Pokemon['baseStats']>, limit = 5): Pokemon[] {
  const keys = Object.keys(stats) as (keyof Pokemon['baseStats'])[];
  return allPokemon()
    .map((p) => ({ p, d: keys.reduce((a, k) => a + (p.baseStats[k] - (stats[k] ?? 0)) ** 2, 0) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, limit)
    .map((x) => x.p);
}
