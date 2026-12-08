import { LEARNSET_BUCKET, learnsetLoaders } from './generated/learnset-loaders.js';
import { getMove } from './moves.js';
import { getPokemon } from './pokedex.js';
import type { Move, Pokemon } from './types.js';
import { toID } from './util.js';

export type LearnMethod = 'level' | 'tm' | 'egg' | 'tutor' | 'event' | 'restricted' | 'virtual' | 'dreamworld';

export interface LearnSource {
  gen: number;
  method: LearnMethod;
  /** Level, for level-up moves. */
  level?: number;
  /** Raw Showdown source code, e.g. `9L36`. */
  code: string;
  /** Set when the move is only learned by a pre-evolution. */
  via?: string;
}

export interface LearnsetEntry {
  move: Move;
  sources: LearnSource[];
}

const METHODS: Record<string, LearnMethod> = { L: 'level', M: 'tm', E: 'egg', T: 'tutor', S: 'event', R: 'restricted', V: 'virtual', D: 'dreamworld' };
const cache = new Map<number, Promise<Record<string, Record<string, string>>>>();

function bucket(num: number) {
  const b = Math.floor(num / LEARNSET_BUCKET);
  if (!cache.has(b)) {
    const loader = learnsetLoaders[b];
    cache.set(b, loader ? loader().then((m) => m.default) : Promise.resolve({}));
  }
  return cache.get(b)!;
}

async function raw(p: Pokemon): Promise<Record<string, string> | undefined> {
  const data = await bucket(p.num);
  if (data[p.id]) return data[p.id];
  // Formes without their own learnset share the base forme's.
  for (const alt of [p.changesFrom, Array.isArray(p.battleOnly) ? p.battleOnly[0] : p.battleOnly, p.baseSpecies]) {
    if (alt && data[toID(alt)]) return data[toID(alt)];
  }
  return undefined;
}

function parseSource(code: string, via?: string): LearnSource {
  const gen = Number(code[0]);
  const method = METHODS[code[1]] ?? 'event';
  const s: LearnSource = { gen, method, code };
  if (method === 'level') s.level = Number(code.slice(2));
  if (via) s.via = via;
  return s;
}

export interface LearnsetOptions {
  /** Only sources from this generation. */
  gen?: number;
  /** Include moves only learnable by pre-evolutions (egg moves etc). Default `true`. */
  prevos?: boolean;
}

/**
 * Every move a Pokémon can learn, with how and in which generation.
 * Data is split into chunks and loaded on demand, so this is async.
 * @example const moves = await getLearnset('pikachu', { gen: 9 })
 */
export async function getLearnset(query: string | number | Pokemon, opts: LearnsetOptions = {}): Promise<LearnsetEntry[]> {
  const p = typeof query === 'object' ? query : getPokemon(query);
  if (!p) throw new Error(`No Pokémon matches "${query}"`);
  const map = new Map<string, LearnsetEntry>();
  let cur: Pokemon | undefined = p;
  let depth = 0;
  while (cur && depth < 4) {
    const ls = await raw(cur);
    const via = depth ? cur.name : undefined;
    for (const [moveId, codes] of Object.entries(ls ?? {})) {
      const sources = codes.split(' ').map((c) => parseSource(c, via)).filter((s) => !opts.gen || s.gen === opts.gen);
      if (!sources.length) continue;
      const move = getMove(moveId);
      if (!move) continue;
      const e = map.get(moveId);
      if (e) e.sources.push(...sources.filter((s) => !e.sources.some((x) => x.code === s.code)));
      else map.set(moveId, { move, sources });
    }
    if (opts.prevos === false || !cur.prevo) break;
    cur = getPokemon(cur.prevo);
    depth++;
  }
  return [...map.values()].sort((a, b) => a.move.name.localeCompare(b.move.name));
}

/** Level-up moves for a generation (default 9), sorted by level. */
export async function getLevelUpMoves(query: string | number | Pokemon, gen = 9): Promise<{ level: number; move: Move }[]> {
  const ls = await getLearnset(query, { gen, prevos: false });
  const out: { level: number; move: Move }[] = [];
  for (const e of ls) for (const s of e.sources) if (s.method === 'level') out.push({ level: s.level!, move: e.move });
  return out.sort((a, b) => a.level - b.level || a.move.name.localeCompare(b.move.name));
}

/** Can this Pokémon learn this move (in any generation, or a specific one)? */
export async function canLearn(pokemon: string | number | Pokemon, move: string, gen?: number): Promise<boolean> {
  const m = getMove(move);
  if (!m) return false;
  const ls = await getLearnset(pokemon, { gen });
  return ls.some((e) => e.move.id === m.id);
}
