import { describe, expect, it } from 'vitest';
import {
  allNatures,
  calcStat,
  calcStats,
  coverage,
  effectiveness,
  hiddenPowerType,
  isType,
  matchups,
  pikachu,
  shedinja,
  STAT_NAMES,
  statRange,
  STATS,
  TYPE_COLORS,
  typeChart,
  TYPES,
  type StatID,
} from '../src/index.js';

describe('typechart: TYPES, TYPE_COLORS, isType, effectiveness, typeChart, matchups, coverage', () => {
  it('defines all 18 canonical types and valid hex colors', () => {
    expect(TYPES).toHaveLength(18);
    expect(new Set(TYPES).size).toBe(18);
    for (const t of TYPES) {
      expect(isType(t)).toBe(true);
      expect(TYPE_COLORS[t]).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
    for (const bad of ['', 'fire', 'FIRE', 'Stellar', '???', 'Bird', 'Sound', 'Shadow', 'Normal ']) {
      expect(isType(bad), `isType("${bad}")`).toBe(false);
    }
  });

  it('verifies all 18x18 single-type and all 18x18x18 dual-type effectiveness calculations', () => {
    const chart = typeChart();
    expect(Object.keys(chart)).toHaveLength(18);

    // Known immunities in Gen 6+
    const immunities: [string, string][] = [
      ['Normal', 'Ghost'],
      ['Fighting', 'Ghost'],
      ['Ghost', 'Normal'],
      ['Ground', 'Flying'],
      ['Electric', 'Ground'],
      ['Poison', 'Steel'],
      ['Psychic', 'Dark'],
      ['Dragon', 'Fairy'],
    ];
    for (const [atk, def] of immunities) {
      expect(effectiveness(atk, def), `${atk} vs ${def}`).toBe(0);
      expect(chart[atk as keyof typeof chart][def as keyof typeof chart]).toBe(0);
    }

    // All 324 single-type pairs: case-insensitivity + single-element array parity
    for (const a of TYPES) {
      for (const d of TYPES) {
        const m = effectiveness(a, d);
        expect([0, 0.5, 1, 2]).toContain(m);
        expect(chart[a][d]).toBe(m);
        expect(effectiveness(a.toLowerCase(), d.toUpperCase())).toBe(m);
        expect(effectiveness(a, [d])).toBe(m);
      }
    }

    // All 18 * 18 * 18 = 5,832 dual-type checks: commutativity & multiplicative property
    for (const a of TYPES) {
      for (let i = 0; i < TYPES.length; i++) {
        for (let j = i + 1; j < TYPES.length; j++) {
          const d1 = TYPES[i];
          const d2 = TYPES[j];
          const expected = chart[a][d1] * chart[a][d2];
          expect(effectiveness(a, [d1, d2])).toBe(expected);
          expect(effectiveness(a, [d2, d1])).toBe(expected);
        }
      }
    }

    // Edge cases: empty defending array, triple type (e.g., Trick-or-Treat / Forest's Curse)
    expect(effectiveness('Fire', [])).toBe(1);
    expect(effectiveness('Fire', ['Grass', 'Bug', 'Ice'])).toBe(8);
    expect(effectiveness('Ground', ['Fire', 'Steel', 'Flying'])).toBe(0);

    // Invalid types throw TypeError
    expect(() => effectiveness('Sound', 'Normal')).toThrow(TypeError);
    expect(() => effectiveness('Fire', 'Sound')).toThrow(TypeError);
    expect(() => effectiveness('Fire', ['Grass', 'Invalid'])).toThrow(TypeError);
    expect(() => effectiveness('', 'Normal')).toThrow(TypeError);
  });

  it('partitions all 18 types cleanly in matchups()', () => {
    const combos: readonly (readonly string[])[] = [
      ['Normal'],
      ['Ghost', 'Dark'],
      ['Steel', 'Fairy'],
      ['Bug', 'Steel'],
      ['Water', 'Ground'],
      ['Fire', 'Flying'],
      ['Grass', 'Ice'],
      ['Dragon', 'Flying'],
      ['Normal', 'Ghost'],
      [],
    ];

    for (const combo of combos) {
      const m = matchups(combo);
      const weakKeys = Object.keys(m.weaknesses);
      const resKeys = Object.keys(m.resistances);
      const neutralCount = TYPES.filter((t) => m.multipliers[t] === 1).length;
      expect(weakKeys.length + resKeys.length + m.immunities.length + neutralCount).toBe(18);
      for (const t of weakKeys) expect(m.weaknesses[t as keyof typeof m.weaknesses]).toBeGreaterThan(1);
      for (const t of resKeys) {
        const v = m.resistances[t as keyof typeof m.resistances]!;
        expect(v).toBeGreaterThan(0);
        expect(v).toBeLessThan(1);
      }
      for (const t of m.immunities) expect(m.multipliers[t]).toBe(0);
    }

    // Spiritomb / Sableye (Ghost/Dark) has only Fairy weakness and 3 immunities
    const ghostDark = matchups(['Ghost', 'Dark']);
    expect(ghostDark.weaknesses).toEqual({ Fairy: 2 });
    expect(ghostDark.immunities.sort()).toEqual(['Fighting', 'Normal', 'Psychic']);
  });

  it('computes offensive coverage accurately', () => {
    // Empty attack list -> 0 against everything
    const empty = coverage([]);
    for (const t of TYPES) expect(empty[t]).toBe(0);

    // Ghost + Fighting hits every single type for at least neutral
    const gf = coverage(['Ghost', 'Fighting']);
    for (const t of TYPES) expect(gf[t]).toBeGreaterThanOrEqual(1);

    // BoltBeam (Ice + Electric)
    const bb = coverage(['ice', 'ELECTRIC']);
    expect(bb.Dragon).toBe(2);
    expect(bb.Water).toBe(2);
    expect(bb.Flying).toBe(2);
    expect(bb.Ground).toBe(2);
    expect(bb.Grass).toBe(2);

    // All 18 types -> 2x against every single type (every type has at least 1 weakness)
    const all = coverage(TYPES);
    for (const t of TYPES) expect(all[t]).toBe(2);

    expect(() => coverage(['NotAType'])).toThrow(TypeError);
  });
});

describe('stats: STATS, STAT_NAMES, calcStat, calcStats, statRange, hiddenPowerType', () => {
  it('exports STATS and STAT_NAMES accurately', () => {
    expect(STATS).toEqual(['hp', 'atk', 'def', 'spa', 'spd', 'spe']);
    for (const s of STATS) expect(STAT_NAMES[s].length).toBeGreaterThan(0);
  });

  it('computes calcStat accurately across levels, IVs, EVs, natures, and Shedinja HP', () => {
    // Shedinja HP is always 1 regardless of level, IV, EV, nature
    for (const level of [1, 50, 100]) {
      for (const iv of [0, 31]) {
        for (const ev of [0, 252]) {
          expect(calcStat('hp', 1, { level, iv, ev, nature: 'Adamant' })).toBe(1);
        }
      }
    }

    // EV flooring: 0..3 -> +0, 4..7 -> +1
    expect(calcStat('atk', 100, { level: 100, iv: 31, ev: 0 })).toBe(236);
    expect(calcStat('atk', 100, { level: 100, iv: 31, ev: 3 })).toBe(236);
    expect(calcStat('atk', 100, { level: 100, iv: 31, ev: 4 })).toBe(237);
    expect(calcStat('atk', 100, { level: 100, iv: 31, ev: 252 })).toBe(299);
    expect(calcStat('atk', 100, { level: 100, iv: 31, ev: 252, nature: 'Adamant' })).toBe(328);
    expect(calcStat('atk', 100, { level: 100, iv: 31, ev: 252, nature: 'Modest' })).toBe(269);

    // Nature object works identically to nature string; unknown nature defaults to 1x
    for (const nat of allNatures()) {
      for (const s of STATS) {
        expect(calcStat(s, 100, { level: 50, iv: 31, ev: 252, nature: nat })).toBe(
          calcStat(s, 100, { level: 50, iv: 31, ev: 252, nature: nat.name }),
        );
      }
    }
    expect(calcStat('atk', 100, { nature: 'NonexistentNature' })).toBe(calcStat('atk', 100));
  });

  it('computes calcStats for known competitive spreads and enforces EV limit', () => {
    // Blissey L100 0 EVs -> 651 HP; 252 HP EVs -> 714 HP
    expect(calcStats('blissey').hp).toBe(651);
    expect(calcStats('blissey', { evs: { hp: 252 } }).hp).toBe(714);

    // Garchomp L50 Jolly 252 Atk / 252 Spe / 4 HP
    expect(calcStats('garchomp', { level: 50, nature: 'Jolly', evs: { hp: 4, atk: 252, spe: 252 } })).toEqual({
      hp: 184, atk: 182, def: 115, spa: 90, spd: 105, spe: 169,
    });

    // Accepts dex number and Pokemon object
    expect(calcStats(25)).toEqual(calcStats(pikachu));
    expect(calcStats(shedinja).hp).toBe(1);

    // EV total == 510 is allowed; 511 throws RangeError
    expect(() => calcStats('pikachu', { evs: { hp: 252, atk: 252, def: 6 } })).not.toThrow();
    expect(() => calcStats('pikachu', { evs: { hp: 252, atk: 252, def: 7 } })).toThrow(RangeError);
    expect(() => calcStats('notapokemon')).toThrow(/No Pokémon matches/);
  });

  it('computes statRange for strings, numbers, Pokemon objects, and throws on unknown', () => {
    expect(statRange('pikachu', 100)).toEqual(statRange(25, 100));
    expect(statRange(pikachu, 100)).toEqual(statRange('pikachu', 100));
    expect(statRange('shedinja', 100).hp).toEqual({ min: 1, max: 1 });
    expect(statRange('blissey', 100).hp).toEqual({ min: 620, max: 714 });
    expect(statRange('shuckle', 100).def).toEqual({ min: 418, max: 614 });
    expect(() => statRange('notapokemon')).toThrow(/No Pokémon matches/);
  });

  it('exhaustively tests all 64 Hidden Power IV parity combinations', () => {
    const validHpTypes = new Set([
      'Fighting', 'Flying', 'Poison', 'Ground', 'Rock', 'Bug', 'Ghost', 'Steel',
      'Fire', 'Water', 'Grass', 'Electric', 'Psychic', 'Ice', 'Dragon', 'Dark',
    ]);
    const seen = new Set<string>();
    const order: StatID[] = ['hp', 'atk', 'def', 'spe', 'spa', 'spd'];

    for (let mask = 0; mask < 64; mask++) {
      const ivs: Partial<Record<StatID, number>> = {};
      order.forEach((stat, bit) => {
        ivs[stat] = (mask >> bit) & 1 ? 31 : 30;
      });
      const t = hiddenPowerType(ivs);
      expect(validHpTypes.has(t), `mask ${mask} -> ${t}`).toBe(true);
      seen.add(t);
    }

    // All 16 valid Hidden Power types must be reachable (never Normal or Fairy)
    expect(seen.size).toBe(16);
    expect(seen.has('Normal')).toBe(false);
    expect(seen.has('Fairy')).toBe(false);

    // Classic competitive spreads
    expect(hiddenPowerType({})).toBe('Dark'); // all 31
    expect(hiddenPowerType({ atk: 30, spa: 30, spe: 30 })).toBe('Fire');
    expect(hiddenPowerType({ atk: 30, def: 30 })).toBe('Ice');
    expect(hiddenPowerType({ hp: 30, spa: 30 })).toBe('Grass');
    expect(hiddenPowerType({ spa: 30, spd: 30 })).toBe('Ground');
  });
});
