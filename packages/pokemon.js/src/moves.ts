import { abilitiesData } from './generated/abilities.js';
import { itemsData } from './generated/items.js';
import { movesData } from './generated/moves.js';
import { naturesData } from './generated/natures.js';
import { fuzzy, resolve, type SearchResult } from './lookup.js';
import type { Ability, Item, Move, MoveCategory, Nature, TypeName } from './types.js';
import { SHOWDOWN_CDN, toID } from './util.js';

// ---------------- moves ----------------
let moveList: Move[] | undefined;

/** Every move (including Z-Moves and Max Moves). */
export function allMoves(): readonly Move[] { return (moveList ??= Object.values(movesData).sort((a, b) => a.num - b.num)); }
/** Look up a move by name, ID, alias or near-miss. */
export function getMove(query: string): Move | undefined { return resolve(movesData, query); }
export function searchMoves(query: string, limit = 10): SearchResult<Move>[] { return fuzzy(movesData, query, limit); }

export interface MoveFilter {
  type?: TypeName;
  category?: MoveCategory;
  minPower?: number;
  maxPower?: number;
  priority?: number;
  flag?: string;
  /** Include Z/Max/past moves. Default `false`. */
  nonstandard?: boolean;
}
export function findMoves(f: MoveFilter = {}): Move[] {
  return allMoves().filter(
    (m) =>
      (!f.type || m.type === f.type) &&
      (!f.category || m.category === f.category) &&
      (f.minPower === undefined || m.basePower >= f.minPower) &&
      (f.maxPower === undefined || m.basePower <= f.maxPower) &&
      (f.priority === undefined || m.priority === f.priority) &&
      (!f.flag || !!m.flags?.includes(f.flag)) &&
      (f.nonstandard || (!m.isNonstandard && !m.isZ && !m.isMax)),
  );
}

// ---------------- abilities ----------------
let abilityList: Ability[] | undefined;
export function allAbilities(): readonly Ability[] { return (abilityList ??= Object.values(abilitiesData).filter((a) => a.num > 0).sort((a, b) => a.num - b.num)); }
export function getAbility(query: string): Ability | undefined { return resolve(abilitiesData, query); }
export function searchAbilities(query: string, limit = 10): SearchResult<Ability>[] { return fuzzy(abilitiesData, query, limit); }

// ---------------- items ----------------
const withSprite = (i: (typeof itemsData)[string]): Item => ({ ...i, sprite: `${SHOWDOWN_CDN}/sprites/itemicons/${i.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.png` });
let itemTable: Record<string, Item> | undefined;
let itemList: Item[] | undefined;
const items = () => (itemTable ??= Object.fromEntries(Object.entries(itemsData).map(([k, v]) => [k, withSprite(v)])));
export function allItems(): readonly Item[] { return (itemList ??= Object.values(items()).sort((a, b) => a.num - b.num)); }
export function getItem(query: string): Item | undefined { return resolve(items(), query); }
export function searchItems(query: string, limit = 10): SearchResult<Item>[] { return fuzzy(items(), query, limit); }

// ---------------- natures ----------------
export function allNatures(): readonly Nature[] { return Object.values(naturesData); }
export function getNature(query: string): Nature | undefined { return naturesData[toID(query)]; }
/** Multiplier a nature applies to a stat (1.1, 0.9 or 1). */
export function natureMultiplier(nature: string | Nature | undefined, stat: string): number {
  const n = typeof nature === 'string' ? getNature(nature) : nature;
  if (!n) return 1;
  return n.plus === stat && n.minus !== stat ? 1.1 : n.minus === stat && n.plus !== stat ? 0.9 : 1;
}
