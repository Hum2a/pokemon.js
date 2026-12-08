import { randomSetsData } from './generated/random-sets.js';
import { getAbility, getItem, getMove, getNature } from './moves.js';
import { getPokemon } from './pokedex.js';
import type { Pokemon, StatID, StatsTable, TypeName } from './types.js';
import { createRng, pick, shuffle, toID } from './util.js';

/** One team member, in the same shape Pokémon Showdown uses. */
export interface PokemonSet {
  name?: string;
  species: string;
  item?: string;
  ability?: string;
  moves: string[];
  nature?: string;
  gender?: 'M' | 'F' | '';
  evs?: Partial<StatsTable>;
  ivs?: Partial<StatsTable>;
  level?: number;
  shiny?: boolean;
  happiness?: number;
  teraType?: TypeName | string;
  gigantamax?: boolean;
  dynamaxLevel?: number;
  pokeball?: string;
  hpType?: string;
}

const STAT_LABELS: Record<string, StatID> = { hp: 'hp', atk: 'atk', def: 'def', spa: 'spa', spd: 'spd', spe: 'spe', satk: 'spa', sdef: 'spd', spatk: 'spa', spdef: 'spd' };
const STAT_OUT: Record<StatID, string> = { hp: 'HP', atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe' };

function parseSpread(text: string): Partial<StatsTable> {
  const out: Partial<StatsTable> = {};
  for (const part of text.split('/')) {
    const m = part.trim().match(/^(\d+)\s+(.+)$/);
    if (!m) continue;
    const stat = STAT_LABELS[toID(m[2])];
    if (stat) out[stat] = Number(m[1]);
  }
  return out;
}

/** Parse a Showdown / PokePaste export into sets. Accepts one Pokémon or a whole team. */
export function parseTeam(paste: string): PokemonSet[] {
  const sets: PokemonSet[] = [];
  for (const block of paste.replace(/\r/g, '').split(/\n\s*\n/)) {
    const lines = block.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('==='));
    if (!lines.length) continue;
    const set: PokemonSet = { species: '', moves: [] };
    let first = lines[0];
    const at = first.lastIndexOf(' @ ');
    if (at >= 0) { set.item = first.slice(at + 3).trim(); first = first.slice(0, at).trim(); }
    const g = first.match(/\s\((M|F)\)$/);
    if (g) { set.gender = g[1] as 'M' | 'F'; first = first.slice(0, -4).trim(); }
    const nick = first.match(/^(.*)\s\(([^()]+)\)$/);
    if (nick) { set.name = nick[1].trim(); set.species = nick[2].trim(); } else set.species = first;
    for (const line of lines.slice(1)) {
      if (line.startsWith('- ')) set.moves.push(line.slice(2).replace(/\s*\/\s*/g, ' / ').trim());
      else if (/^Ability:/i.test(line)) set.ability = line.split(':')[1].trim();
      else if (/^Level:/i.test(line)) set.level = Number(line.split(':')[1]);
      else if (/^Shiny:/i.test(line)) set.shiny = /yes/i.test(line);
      else if (/^Happiness:/i.test(line)) set.happiness = Number(line.split(':')[1]);
      else if (/^Tera Type:/i.test(line)) set.teraType = line.split(':')[1].trim();
      else if (/^Gigantamax:/i.test(line)) set.gigantamax = /yes/i.test(line);
      else if (/^Dynamax Level:/i.test(line)) set.dynamaxLevel = Number(line.split(':')[1]);
      else if (/^Pokeball:/i.test(line)) set.pokeball = line.split(':')[1].trim();
      else if (/^Hidden Power:/i.test(line)) set.hpType = line.split(':')[1].trim();
      else if (/^EVs:/i.test(line)) set.evs = parseSpread(line.slice(4));
      else if (/^IVs:/i.test(line)) set.ivs = parseSpread(line.slice(4));
      else if (/ Nature$/i.test(line)) set.nature = line.replace(/ Nature$/i, '').trim();
    }
    if (set.species) sets.push(set);
  }
  return sets;
}

function spread(s: Partial<StatsTable> | undefined, skip: number): string | undefined {
  if (!s) return undefined;
  const parts = (Object.keys(STAT_OUT) as StatID[]).filter((k) => s[k] !== undefined && s[k] !== skip).map((k) => `${s[k]} ${STAT_OUT[k]}`);
  return parts.length ? parts.join(' / ') : undefined;
}

/** Export sets to the Showdown paste format. */
export function exportTeam(sets: PokemonSet | PokemonSet[]): string {
  return (Array.isArray(sets) ? sets : [sets])
    .map((s) => {
      let head = s.name && s.name !== s.species ? `${s.name} (${s.species})` : s.species;
      if (s.gender) head += ` (${s.gender})`;
      if (s.item) head += ` @ ${s.item}`;
      const lines = [head];
      if (s.ability) lines.push(`Ability: ${s.ability}`);
      if (s.level && s.level !== 100) lines.push(`Level: ${s.level}`);
      if (s.shiny) lines.push('Shiny: Yes');
      if (s.happiness !== undefined && s.happiness !== 255) lines.push(`Happiness: ${s.happiness}`);
      if (s.teraType) lines.push(`Tera Type: ${s.teraType}`);
      if (s.gigantamax) lines.push('Gigantamax: Yes');
      const evs = spread(s.evs, 0);
      if (evs) lines.push(`EVs: ${evs}`);
      if (s.nature) lines.push(`${s.nature} Nature`);
      const ivs = spread(s.ivs, 31);
      if (ivs) lines.push(`IVs: ${ivs}`);
      for (const m of s.moves) lines.push(`- ${m}`);
      return lines.join('\n');
    })
    .join('\n\n') + '\n';
}

export interface ValidationIssue { index: number; species: string; problem: string }

/** Light sanity checks (known species/moves/items/abilities, EV limits, Species Clause). */
export function checkTeam(sets: PokemonSet[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const seen = new Set<number>();
  sets.forEach((s, index) => {
    const p = getPokemon(s.species);
    const add = (problem: string) => issues.push({ index, species: s.species, problem });
    if (!p) { add(`Unknown Pokémon "${s.species}"`); return; }
    if (seen.has(p.num)) add(`Species Clause: more than one ${p.baseSpecies}`);
    seen.add(p.num);
    if (s.ability && !getAbility(s.ability)) add(`Unknown ability "${s.ability}"`);
    else if (s.ability && !p.abilityList.some((a) => toID(a) === toID(s.ability))) add(`${p.name} can't have ${s.ability}`);
    if (s.item && !getItem(s.item)) add(`Unknown item "${s.item}"`);
    if (s.nature && !getNature(s.nature)) add(`Unknown nature "${s.nature}"`);
    if (!s.moves.length) add('No moves');
    if (s.moves.length > 4) add('More than 4 moves');
    for (const m of s.moves) if (!getMove(m)) add(`Unknown move "${m}"`);
    const evs = Object.values(s.evs ?? {}).reduce((a, b) => a + (b ?? 0), 0);
    if (evs > 510) add(`EVs total ${evs} > 510`);
    if (Object.values(s.evs ?? {}).some((v) => (v ?? 0) > 252)) add('An EV is above 252');
  });
  if (sets.length > 6) issues.push({ index: 6, species: sets[6].species, problem: 'More than 6 Pokémon' });
  return issues;
}

// ---------------- random teams ----------------
const ROLE_ITEMS: Record<string, string[]> = {
  'Fast Attacker': ['Life Orb', 'Choice Specs', 'Choice Band', 'Choice Scarf'],
  'Wallbreaker': ['Choice Band', 'Choice Specs', 'Life Orb'],
  'Setup Sweeper': ['Life Orb', 'Leftovers', 'Lum Berry', 'Weakness Policy'],
  'Bulky Attacker': ['Leftovers', 'Heavy-Duty Boots', 'Assault Vest'],
  'Bulky Setup': ['Leftovers', 'Lum Berry', 'Sitrus Berry'],
  'Bulky Support': ['Leftovers', 'Heavy-Duty Boots', 'Rocky Helmet'],
  'Fast Support': ['Focus Sash', 'Light Clay', 'Heavy-Duty Boots'],
  'Tera Blast user': ['Life Orb', 'Leftovers'],
  'AV Pivot': ['Assault Vest'],
  'Fast Bulky Setup': ['Leftovers', 'Lum Berry'],
};

export interface RandomTeamOptions {
  /** Team size, default 6. */
  size?: number;
  seed?: number | string;
  /** Force these species onto the team. */
  include?: string[];
}

/** Species that have Random Battle sets. */
export function randomBattlePool(): Pokemon[] {
  return Object.keys(randomSetsData).map((id) => getPokemon(id)!).filter(Boolean);
}

/**
 * A random, battle-ready team built from Pokémon Showdown's Gen 9 Random Battle sets
 * (roles, movepools, levels and Tera types). Deterministic when a `seed` is given.
 */
export function randomTeam(opts: RandomTeamOptions = {}): PokemonSet[] {
  const rng = createRng(opts.seed);
  const size = Math.min(opts.size ?? 6, 6);
  const team: PokemonSet[] = [];
  const nums = new Set<number>();
  const order = [...(opts.include ?? []).map(toID), ...shuffle(Object.keys(randomSetsData), rng)];
  for (const id of order) {
    if (team.length >= size) break;
    const p = getPokemon(id);
    const entry = randomSetsData[p?.id ?? ''];
    if (!p || !entry || nums.has(p.num)) continue;
    nums.add(p.num);
    const set = pick(entry.sets, rng);
    const moves = shuffle(set.movepool, rng).slice(0, 4);
    const ability = set.abilities?.length ? pick(set.abilities, rng) : pick(p.abilityList.filter((a) => a !== 'No Ability'), rng) ?? p.abilities[0];
    const itemPool = p.requiredItem ? [p.requiredItem] : ROLE_ITEMS[set.role] ?? ['Leftovers'];
    team.push({
      species: p.name,
      item: pick(itemPool, rng),
      ability,
      moves,
      nature: 'Hardy',
      evs: { hp: 84, atk: 84, def: 84, spa: 84, spd: 84, spe: 84 },
      ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
      level: entry.level,
      teraType: set.teraTypes?.length ? pick(set.teraTypes, rng) : p.types[0],
      gender: p.gender === 'M' || p.gender === 'F' ? p.gender : '',
    });
  }
  return team;
}
