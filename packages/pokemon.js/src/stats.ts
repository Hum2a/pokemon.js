import { natureMultiplier } from './moves.js';
import { getPokemon } from './pokedex.js';
import type { Nature, Pokemon, StatID, StatsTable } from './types.js';

export const STATS: readonly StatID[] = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
export const STAT_NAMES: Record<StatID, string> = { hp: 'HP', atk: 'Attack', def: 'Defense', spa: 'Sp. Atk', spd: 'Sp. Def', spe: 'Speed' };

/** Single stat using the Gen 3+ formula. */
export function calcStat(stat: StatID, base: number, opts: { iv?: number; ev?: number; level?: number; nature?: string | Nature } = {}): number {
  const { iv = 31, ev = 0, level = 100 } = opts;
  if (stat === 'hp') {
    if (base === 1) return 1; // Shedinja
    return Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100) + level + 10;
  }
  const raw = Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100) + 5;
  return Math.floor(raw * natureMultiplier(opts.nature, stat));
}

export interface StatOptions {
  level?: number;
  ivs?: Partial<StatsTable>;
  evs?: Partial<StatsTable>;
  nature?: string | Nature;
}

/**
 * Actual stats for a Pokémon.
 * @example calcStats('garchomp', { level: 50, nature: 'Jolly', evs: { atk: 252, spe: 252 } })
 */
export function calcStats(p: string | number | Pokemon, opts: StatOptions = {}): StatsTable {
  const mon = typeof p === 'object' ? p : getPokemon(p);
  if (!mon) throw new Error(`No Pokémon matches "${p}"`);
  const evTotal = Object.values(opts.evs ?? {}).reduce((a, b) => a + (b ?? 0), 0);
  if (evTotal > 510) throw new RangeError(`EV total ${evTotal} exceeds 510`);
  const out = {} as StatsTable;
  for (const s of STATS) {
    out[s] = calcStat(s, mon.baseStats[s], { level: opts.level, iv: opts.ivs?.[s] ?? 31, ev: opts.evs?.[s] ?? 0, nature: opts.nature });
  }
  return out;
}

/** Minimum (0 IV, 0 EV, hindering nature) and maximum (31 IV, 252 EV, boosting nature) stats at a level. */
export function statRange(p: string | number | Pokemon, level = 100): Record<StatID, { min: number; max: number }> {
  const mon = typeof p === 'object' ? p : getPokemon(p);
  if (!mon) throw new Error(`No Pokémon matches "${p}"`);
  const out = {} as Record<StatID, { min: number; max: number }>;
  for (const s of STATS) {
    const minus = s === 'hp' ? undefined : ({ name: 'x', id: 'x', minus: s } as Nature);
    const plus = s === 'hp' ? undefined : ({ name: 'x', id: 'x', plus: s } as Nature);
    out[s] = {
      min: calcStat(s, mon.baseStats[s], { level, iv: 0, ev: 0, nature: minus }),
      max: calcStat(s, mon.baseStats[s], { level, iv: 31, ev: 252, nature: plus }),
    };
  }
  return out;
}

/** Hidden Power type from IVs (Gen 3+ formula). */
export function hiddenPowerType(ivs: Partial<StatsTable>): string {
  const order: StatID[] = ['hp', 'atk', 'def', 'spe', 'spa', 'spd'];
  const types = ['Fighting', 'Flying', 'Poison', 'Ground', 'Rock', 'Bug', 'Ghost', 'Steel', 'Fire', 'Water', 'Grass', 'Electric', 'Psychic', 'Ice', 'Dragon', 'Dark'];
  let n = 0;
  order.forEach((s, i) => { n += ((ivs[s] ?? 31) % 2) << i; });
  return types[Math.floor((n * 15) / 63)];
}
