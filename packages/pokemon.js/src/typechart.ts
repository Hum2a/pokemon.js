import { typechartData } from './generated/typechart.js';
import type { Matchups, TypeName } from './types.js';

/** All 18 types, in canonical order. */
export const TYPES: readonly TypeName[] = [
  'Normal', 'Fire', 'Water', 'Electric', 'Grass', 'Ice', 'Fighting', 'Poison', 'Ground',
  'Flying', 'Psychic', 'Bug', 'Rock', 'Ghost', 'Dragon', 'Dark', 'Steel', 'Fairy',
];

/** Official type colours, handy for UIs. */
export const TYPE_COLORS: Record<TypeName, string> = {
  Normal: '#A8A77A', Fire: '#EE8130', Water: '#6390F0', Electric: '#F7D02C', Grass: '#7AC74C', Ice: '#96D9D6',
  Fighting: '#C22E28', Poison: '#A33EA1', Ground: '#E2BF65', Flying: '#A98FF3', Psychic: '#F95587', Bug: '#A6B91A',
  Rock: '#B6A136', Ghost: '#735797', Dragon: '#6F35FC', Dark: '#705746', Steel: '#B7B7CE', Fairy: '#D685AD',
};

const CODE_TO_MULT = [1, 2, 0.5, 0] as const;

export function isType(name: string): name is TypeName {
  return (TYPES as readonly string[]).includes(name);
}

function normType(t: string): TypeName {
  const n = (t[0]?.toUpperCase() ?? '') + t.slice(1).toLowerCase();
  if (!isType(n)) throw new TypeError(`Unknown type "${t}"`);
  return n;
}

/**
 * Damage multiplier of an attacking type against one or more defending types.
 * @example effectiveness('Ground', ['Fire', 'Flying']) // 0
 */
export function effectiveness(attacking: TypeName | string, defending: TypeName | string | readonly (TypeName | string)[]): number {
  const atk = normType(attacking);
  const defs = (Array.isArray(defending) ? defending : [defending]) as string[];
  let mult = 1;
  for (const d of defs) {
    const row = (typechartData as any)[normType(d)] as Record<string, number>;
    mult *= CODE_TO_MULT[row[atk] as 0 | 1 | 2 | 3] ?? 1;
  }
  return mult;
}

/** The full 18×18 chart: `typeChart().Fire.Grass === 2`. */
export function typeChart(): Record<TypeName, Record<TypeName, number>> {
  const out = {} as Record<TypeName, Record<TypeName, number>>;
  for (const a of TYPES) {
    out[a] = {} as Record<TypeName, number>;
    for (const d of TYPES) out[a][d] = effectiveness(a, d);
  }
  return out;
}

/** Defensive matchups for a type combination. */
export function matchups(types: readonly (TypeName | string)[]): Matchups {
  const multipliers = {} as Record<TypeName, number>;
  const weaknesses: Matchups['weaknesses'] = {};
  const resistances: Matchups['resistances'] = {};
  const immunities: TypeName[] = [];
  for (const a of TYPES) {
    const m = effectiveness(a, types);
    multipliers[a] = m;
    if (m === 0) immunities.push(a);
    else if (m > 1) weaknesses[a] = m;
    else if (m < 1) resistances[a] = m;
  }
  return { multipliers, weaknesses, resistances, immunities };
}

/**
 * Offensive coverage of a set of attacking types: for every defending type, the best multiplier.
 * @example coverage(['Ice', 'Electric']) // { Dragon: 2, Water: 2, Ground: 2, ... }
 */
export function coverage(attackTypes: readonly (TypeName | string)[]): Record<TypeName, number> {
  const out = {} as Record<TypeName, number>;
  for (const d of TYPES) out[d] = Math.max(0, ...attackTypes.map((a) => effectiveness(a, d)));
  return out;
}
