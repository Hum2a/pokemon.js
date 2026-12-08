import { calculate, Field, Generations, Move as CalcMove, Pokemon as CalcPokemon } from '@smogon/calc';
import type { StatsTable } from './types.js';

export interface CalcPokemonOptions {
  species: string;
  level?: number;
  item?: string;
  ability?: string;
  nature?: string;
  evs?: Partial<StatsTable>;
  ivs?: Partial<StatsTable>;
  boosts?: Partial<Omit<StatsTable, 'hp'>>;
  status?: '' | 'brn' | 'par' | 'psn' | 'tox' | 'slp' | 'frz';
  teraType?: string;
  /** Current HP as a percentage (default 100). */
  hpPercent?: number;
}

export interface DamageOptions {
  /** Generation, 1–9 (default 9). */
  gen?: number;
  crit?: boolean;
  weather?: 'Sun' | 'Rain' | 'Sand' | 'Snow' | 'Hail' | 'Harsh Sunshine' | 'Heavy Rain' | 'Strong Winds';
  terrain?: 'Electric' | 'Grassy' | 'Psychic' | 'Misty';
  doubles?: boolean;
  /** Defender's side has Reflect / Light Screen. */
  screens?: boolean;
}

export interface DamageResult {
  /** All 16 damage rolls (or a single number for fixed damage). */
  rolls: number[];
  min: number;
  max: number;
  /** Damage as a % of the defender's max HP. */
  minPercent: number;
  maxPercent: number;
  defenderHP: number;
  /** Smogon-style description, e.g. "252 Atk Garchomp Earthquake vs. 0 HP / 0 Def Heatran: 352-416 (108.6 - 128.3%) -- guaranteed OHKO". */
  description: string;
  /** e.g. "guaranteed OHKO", "56.3% chance to 2HKO". */
  koChance: string;
}

const toCalcStats = (s?: Partial<StatsTable>) => s as any;

/**
 * Damage calculation powered by @smogon/calc (the calculator behind Pokémon Showdown).
 * @example damage({ species: 'Garchomp', evs: { atk: 252 }, nature: 'Jolly' }, { species: 'Heatran' }, 'Earthquake')
 */
export function damage(attacker: CalcPokemonOptions | string, defender: CalcPokemonOptions | string, move: string, opts: DamageOptions = {}): DamageResult {
  const gen = Generations.get((opts.gen ?? 9) as any);
  const mk = (p: CalcPokemonOptions | string) => {
    const o = typeof p === 'string' ? { species: p } : p;
    const mon = new CalcPokemon(gen, o.species, {
      level: o.level ?? 100,
      item: o.item as any,
      ability: o.ability as any,
      nature: o.nature as any,
      evs: toCalcStats(o.evs),
      ivs: toCalcStats(o.ivs),
      boosts: o.boosts as any,
      status: (o.status ?? '') as any,
      teraType: o.teraType as any,
    });
    if (o.hpPercent !== undefined) mon.originalCurHP = Math.max(1, Math.floor((mon.maxHP() * o.hpPercent) / 100));
    return mon;
  };
  const atk = mk(attacker);
  const def = mk(defender);
  const field = new Field({
    gameType: opts.doubles ? 'Doubles' : 'Singles',
    weather: opts.weather as any,
    terrain: opts.terrain as any,
    defenderSide: opts.screens ? { isReflect: true, isLightScreen: true } : undefined,
  });
  const result = calculate(gen, atk, def, new CalcMove(gen, move, { isCrit: opts.crit }), field);
  const dmg = result.damage as number | number[] | number[][];
  const rolls = (Array.isArray(dmg) ? (Array.isArray(dmg[0]) ? (dmg as number[][]).map((r) => r.reduce((a, b) => a + b, 0)) : (dmg as number[])) : [dmg]) as number[];
  const [min, max] = result.range();
  const hp = def.maxHP();
  let description = '';
  let koChance = '';
  try { description = result.desc(); } catch { description = `${atk.name} ${move} vs. ${def.name}: ${min}-${max}`; }
  try { koChance = result.kochance().text; } catch { koChance = ''; }
  const pct = (n: number) => Math.floor((n / hp) * 1000) / 10;
  return { rolls, min, max, minPercent: pct(min), maxPercent: pct(max), defenderHP: hp, description, koChance };
}
