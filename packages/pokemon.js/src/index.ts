/**
 * pokemon.js — import any Pokémon and get everything Pokémon Showdown knows about it.
 *
 * @example
 * import { pikachu, getPokemon, effectiveness, calcStats } from '@hum2a/pokemon.js';
 * pikachu.types;               // ['Electric']
 * getPokemon('Mr. Mime')?.num; // 122
 */
export * from './generated/pokemon.js';
// (`__allSpecies` is internal; use `allPokemon()`.)
export * from './types.js';
export { toID, createRng } from './util.js';
export { TYPES, TYPE_COLORS, isType, effectiveness, typeChart, matchups, coverage } from './typechart.js';
export {
  DEX_SIZE, allPokemon, getPokemon, pokemon, searchPokemon, findPokemon, randomPokemon, getFormes,
  getEvolutionChain, getEvolutionLine, evolutionMethod, compareStats,
  type PokemonFilter, type EvolutionNode,
} from './pokedex.js';
export {
  allMoves, getMove, searchMoves, findMoves, allAbilities, getAbility, searchAbilities,
  allItems, getItem, searchItems, allNatures, getNature, natureMultiplier, type MoveFilter,
} from './moves.js';
export { STATS, STAT_NAMES, calcStat, calcStats, statRange, hiddenPowerType, type StatOptions } from './stats.js';
export { parseTeam, exportTeam, checkTeam, randomTeam, randomBattlePool, type PokemonSet, type RandomTeamOptions, type ValidationIssue } from './teams.js';
export { whosThatPokemon, shinyOdds, pokemonOfTheDay, closestByStats, type WhosThatPokemon, type ShinyOddsOptions } from './fun.js';
export type { SearchResult } from './lookup.js';

import type { Pokemon } from './types.js';
import { getAbility } from './moves.js';
/** Full ability objects (with descriptions) for a Pokémon. */
export function getAbilities(p: Pokemon) {
  return p.abilityList.map((name) => getAbility(name)).filter((a): a is NonNullable<typeof a> => !!a);
}
