import { __allSpecies } from './generated/pokemon.js';
import { fuzzy, resolve, type SearchResult } from './lookup.js';
import type { Pokemon, StatID, TypeName } from './types.js';
import { createRng, pick, toID } from './util.js';

interface Registry { list: Pokemon[]; byId: Record<string, Pokemon>; byNum: Map<number, Pokemon>; byName: Map<string, Pokemon> }
let registry: Registry | undefined;
// Built lazily so that `import { pikachu }` alone tree-shakes the rest of the Pokédex away.
function reg(): Registry {
  if (registry) return registry;
  const list = __allSpecies().slice().sort((a, b) => a.num - b.num || (a.forme ? 1 : 0) - (b.forme ? 1 : 0));
  const byNum = new Map<number, Pokemon>();
  for (const p of list) if (!p.forme && !byNum.has(p.num)) byNum.set(p.num, p);
  registry = { list, byId: Object.fromEntries(list.map((p) => [p.id, p])), byNum, byName: new Map(list.map((p) => [p.name, p])) };
  return registry;
}

/** The highest National Pokédex number covered by this build (1025). */
export const DEX_SIZE = 1025;

/** Every Pokémon and alternate forme (mega, gmax, regional, battle formes...), in dex order. */
export function allPokemon(): readonly Pokemon[] {
  return reg().list;
}

/**
 * Look up a Pokémon by name, Showdown ID, alias, dex number, or a close misspelling.
 * @example getPokemon('Mr. Mime'); getPokemon(25); getPokemon('charizard mega x'); getPokemon('garchomp')
 */
export function getPokemon(query: string | number): Pokemon | undefined {
  if (typeof query === 'number' || /^\s*#?\d+\s*$/.test(String(query))) {
    return reg().byNum.get(Number(String(query).replace(/[#\s]/g, '')));
  }
  return resolve(reg().byId, query);
}

/** Like {@link getPokemon} but throws for unknown Pokémon. */
export function pokemon(query: string | number): Pokemon {
  const p = getPokemon(query);
  if (!p) throw new Error(`No Pokémon matches "${query}"`);
  return p;
}

/** Fuzzy-search Pokémon by name. */
export function searchPokemon(query: string, limit = 10): SearchResult<Pokemon>[] {
  return fuzzy(reg().byId, query, limit);
}

export interface PokemonFilter {
  type?: TypeName | TypeName[];
  /** Pokémon must have *all* of these types. */
  types?: TypeName[];
  gen?: number | number[];
  ability?: string;
  tier?: string;
  /** Include alternate formes (megas, gmax, regionals...). Default `true`. */
  formes?: boolean;
  /** Include past / unobtainable Pokémon. Default `true`. */
  nonstandard?: boolean;
  fullyEvolved?: boolean;
  legendary?: boolean;
  mythical?: boolean;
  minBst?: number;
  maxBst?: number;
  /** Custom predicate. */
  where?: (p: Pokemon) => boolean;
}

/** Filter the Pokédex. @example findPokemon({ type: 'Dragon', gen: 4, fullyEvolved: true }) */
export function findPokemon(filter: PokemonFilter = {}): Pokemon[] {
  const types = filter.type ? (Array.isArray(filter.type) ? filter.type : [filter.type]) : null;
  const gens = filter.gen ? (Array.isArray(filter.gen) ? filter.gen : [filter.gen]) : null;
  const ability = filter.ability ? toID(filter.ability) : null;
  return reg().list.filter(
    (p) =>
      (!types || p.types.some((t) => types.includes(t))) &&
      (!filter.types || filter.types.every((t) => p.types.includes(t))) &&
      (!gens || gens.includes(p.gen)) &&
      (!ability || p.abilityList.some((a) => toID(a) === ability)) &&
      (!filter.tier || p.tier === filter.tier) &&
      (filter.formes !== false || !p.forme) &&
      (filter.nonstandard !== false || !p.isNonstandard) &&
      (filter.fullyEvolved === undefined || p.fullyEvolved === filter.fullyEvolved) &&
      (filter.legendary === undefined || p.isLegendary === filter.legendary) &&
      (filter.mythical === undefined || p.isMythical === filter.mythical) &&
      (filter.minBst === undefined || p.bst >= filter.minBst) &&
      (filter.maxBst === undefined || p.bst <= filter.maxBst) &&
      (!filter.where || filter.where(p)),
  );
}

/** A random Pokémon. Pass a filter and/or a `seed` for reproducible picks. */
export function randomPokemon(filter: PokemonFilter & { seed?: number | string } = {}): Pokemon {
  const pool = findPokemon({ formes: false, ...filter });
  if (!pool.length) throw new Error('No Pokémon match that filter');
  return pick(pool, createRng(filter.seed));
}

/** All formes of a Pokémon's species, base forme first. */
export function getFormes(query: string | number | Pokemon): Pokemon[] {
  const p = typeof query === 'object' ? query : pokemon(query);
  const { byName, list } = reg();
  const base = byName.get(p.baseSpecies) ?? p;
  const order = base.formeOrder ?? [base.name, ...(base.otherFormes ?? [])];
  const rank = (q: Pokemon) => { const i = order.indexOf(q.name); return i < 0 ? order.length : i; };
  const out = list.filter((q) => q.baseSpecies === base.name).sort((a, b) => rank(a) - rank(b));
  return out.length ? out : [base];
}

export interface EvolutionNode {
  pokemon: Pokemon;
  /** Human-readable description of how this stage is reached from the previous one. */
  method?: string;
  evolvesTo: EvolutionNode[];
}

/** Describe how a Pokémon evolves from its pre-evolution, e.g. "Level 16" or "Use Thunder Stone". */
export function evolutionMethod(p: Pokemon): string | undefined {
  if (!p.prevo) return undefined;
  const cond = p.evoCondition ? ` ${p.evoCondition}` : '';
  switch (p.evoType) {
    case 'useItem': return `Use ${p.evoItem}${cond}`;
    case 'trade': return `Trade${p.evoItem ? ` holding ${p.evoItem}` : ''}${cond}`;
    case 'levelFriendship': return `Level up with high friendship${cond}`;
    case 'levelHold': return `Level up holding ${p.evoItem}${cond}`;
    case 'levelMove': return `Level up knowing ${p.evoMove}${cond}`;
    case 'levelExtra': return `Level up${cond}`;
    case 'other': return p.evoCondition ?? 'Special';
    default: return p.evoLevel ? `Level ${p.evoLevel}${cond}` : `Level up${cond}`;
  }
}

/** The whole evolution family as a tree, rooted at the earliest stage. */
export function getEvolutionChain(query: string | number | Pokemon): EvolutionNode {
  const { byName } = reg();
  let p = typeof query === 'object' ? query : pokemon(query);
  if (p.battleOnly || p.isMega || p.isGmax || p.isPrimal) p = byName.get(p.baseSpecies) ?? p;
  let root = p;
  const seen = new Set<string>();
  while (root.prevo && byName.get(root.prevo) && !seen.has(root.name)) {
    seen.add(root.name);
    root = byName.get(root.prevo)!;
  }
  const build = (node: Pokemon, depth: number): EvolutionNode => ({
    pokemon: node,
    method: evolutionMethod(node),
    evolvesTo: depth > 5 ? [] : (node.evos ?? []).map((e) => byName.get(e)).filter((x): x is Pokemon => !!x).map((e) => build(e, depth + 1)),
  });
  return build(root, 0);
}

/** Flattened evolution family (every Pokémon in the chain). */
export function getEvolutionLine(query: string | number | Pokemon): Pokemon[] {
  const out: Pokemon[] = [];
  const walk = (n: EvolutionNode) => { out.push(n.pokemon); n.evolvesTo.forEach(walk); };
  walk(getEvolutionChain(query));
  return out;
}

/** Side-by-side base stat comparison. Positive numbers mean `a` is higher. */
export function compareStats(a: string | Pokemon, b: string | Pokemon): Record<StatID | 'bst', number> {
  const pa = typeof a === 'object' ? a : pokemon(a);
  const pb = typeof b === 'object' ? b : pokemon(b);
  const out = { bst: pa.bst - pb.bst } as Record<StatID | 'bst', number>;
  for (const k of Object.keys(pa.baseStats) as StatID[]) out[k] = pa.baseStats[k] - pb.baseStats[k];
  return out;
}
