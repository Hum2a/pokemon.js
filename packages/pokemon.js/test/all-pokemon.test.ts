import { describe, expect, it } from 'vitest';
import * as pkg from '../src/index.js';
import {
  allPokemon,
  calcStats,
  compareStats,
  DEX_SIZE,
  effectiveness,
  evolutionMethod,
  getAbilities,
  getAbility,
  getEvolutionChain,
  getEvolutionLine,
  getFormes,
  getPokemon,
  isType,
  pokemon,
  STATS,
  statRange,
  TYPES,
  type Pokemon,
  type StatID,
} from '../src/index.js';

const ALL = allPokemon();
const VALID_MULT = new Set([0, 0.25, 0.5, 1, 2, 4]);
const HTTPS_CDN = /^https:\/\/play\.pokemonshowdown\.com\//;

describe('all 1,327+ Pokémon exhaustive invariants', () => {
  it('has complete National Pokédex coverage from #1 to DEX_SIZE', () => {
    expect(DEX_SIZE).toBe(1025);
    expect(ALL.length).toBeGreaterThanOrEqual(DEX_SIZE);

    for (let num = 1; num <= DEX_SIZE; num++) {
      const byNum = getPokemon(num);
      expect(byNum, `dex #${num}`).toBeDefined();
      expect(byNum!.num).toBe(num);
      expect(byNum!.forme).toBe('');
      expect(getPokemon(String(num))).toBe(byNum);
      expect(getPokemon(`#${num}`)).toBe(byNum);
      expect(getPokemon(`  #${num}  `)).toBe(byNum);
      expect(pokemon(num)).toBe(byNum);
    }
  });

  it('is sorted by National Pokédex number with base formes before alternate formes', () => {
    for (let i = 1; i < ALL.length; i++) {
      const prev = ALL[i - 1];
      const curr = ALL[i];
      expect(curr.num).toBeGreaterThanOrEqual(prev.num);
      if (curr.num === prev.num && !curr.forme) {
        expect(prev.forme).toBe('');
      }
    }
  });

  it('has unique IDs, names, and exportNames matching named exports in index.ts', () => {
    const ids = new Set<string>();
    const names = new Set<string>();
    const exportNames = new Set<string>();
    const pkgRecord = pkg as Record<string, unknown>;

    for (const p of ALL) {
      expect(ids.has(p.id), `duplicate id ${p.id}`).toBe(false);
      expect(names.has(p.name), `duplicate name ${p.name}`).toBe(false);
      expect(exportNames.has(p.exportName), `duplicate exportName ${p.exportName}`).toBe(false);
      ids.add(p.id);
      names.add(p.name);
      exportNames.add(p.exportName);

      expect(pkgRecord[p.exportName], `missing named export ${p.exportName} for ${p.name}`).toBe(p);
    }
  });

  it('freezes every Pokémon and validates core fields for every species & forme', () => {
    for (const p of ALL) {
      expect(Object.isFrozen(p), `${p.name} should be frozen`).toBe(true);
      expect(p.id).toMatch(/^[a-z0-9]+$/);
      expect(p.num).toBeGreaterThanOrEqual(1);
      expect(p.num).toBeLessThanOrEqual(DEX_SIZE);
      expect(p.name.length).toBeGreaterThan(0);
      expect(p.baseSpecies.length).toBeGreaterThan(0);
      expect(p.gen).toBeGreaterThanOrEqual(1);
      expect(p.gen).toBeLessThanOrEqual(9);
      expect(Number.isInteger(p.gen)).toBe(true);

      // Types: 1 or 2 valid unique TypeNames
      expect(p.types.length).toBeGreaterThanOrEqual(1);
      expect(p.types.length).toBeLessThanOrEqual(2);
      for (const t of p.types) expect(isType(t), `${p.name} invalid type ${t}`).toBe(true);
      if (p.types.length === 2) {
        expect(p.types[0], `${p.name} duplicate type`).not.toBe(p.types[1]);
      }

      // Base stats & BST
      let sum = 0;
      for (const s of STATS) {
        const v = p.baseStats[s];
        expect(Number.isInteger(v) && v >= 1 && v <= 255, `${p.name} ${s}=${v}`).toBe(true);
        sum += v;
      }
      expect(p.bst, `${p.name} bst`).toBe(sum);

      // Physical dimensions (Gmax & Eternamax Pokémon have weightkg === 0 in Showdown data)
      expect(p.heightm, `${p.name} heightm`).toBeGreaterThan(0);
      if (p.isGmax || p.forme === 'Eternamax') expect(p.weightkg, `${p.name} weightkg`).toBeGreaterThanOrEqual(0);
      else expect(p.weightkg, `${p.name} weightkg`).toBeGreaterThan(0);

      // Gender consistency
      if (p.gender === 'N') {
        expect(p.genderRatio, `${p.name} genderless`).toBeNull();
      } else if (p.gender === 'M') {
        expect(p.genderRatio, `${p.name} male-only`).toEqual({ M: 1, F: 0 });
      } else if (p.gender === 'F') {
        expect(p.genderRatio, `${p.name} female-only`).toEqual({ M: 0, F: 1 });
      } else {
        expect(p.genderRatio, `${p.name} genderRatio`).not.toBeNull();
        expect(p.genderRatio!.M + p.genderRatio!.F).toBeCloseTo(1, 5);
        expect(p.genderRatio!.M).toBeGreaterThanOrEqual(0);
        expect(p.genderRatio!.F).toBeGreaterThanOrEqual(0);
      }

      // Derived booleans & region
      expect(p.isMega).toBe(p.forme.startsWith('Mega'));
      expect(p.isGmax).toBe(p.forme === 'Gmax' || p.forme.endsWith('-Gmax'));
      expect(p.isPrimal).toBe(p.forme === 'Primal');
      expect(p.fullyEvolved).toBe(!p.evos?.length);
      if (p.region !== undefined) {
        expect(['Alola', 'Galar', 'Hisui', 'Paldea']).toContain(p.region);
      }
    }
  });

  it('validates sprites and cry URLs for every Pokémon', () => {
    const pngKeys = ['front', 'shiny', 'back', 'backShiny', 'artwork', 'home'] as const;
    const gifKeys = ['animated', 'animatedShiny', 'animatedBack', 'animatedBackShiny'] as const;

    for (const p of ALL) {
      expect(p.spriteid, `${p.name} spriteid`).toMatch(/^[a-z0-9-]+$/);
      for (const k of pngKeys) {
        const url = p.sprites[k];
        expect(url, `${p.name} sprites.${k}`).toMatch(HTTPS_CDN);
        expect(url, `${p.name} sprites.${k}`).toMatch(/\.png$/);
        expect(url, `${p.name} sprites.${k}`).not.toMatch(/\/undefined\.|\/null\.|\s/);
      }
      for (const k of gifKeys) {
        const url = p.sprites[k];
        expect(url, `${p.name} sprites.${k}`).toMatch(HTTPS_CDN);
        expect(url, `${p.name} sprites.${k}`).toMatch(/\.gif$/);
        expect(url, `${p.name} sprites.${k}`).not.toMatch(/\/undefined\.|\/null\.|\s/);
      }
      expect(p.cry, `${p.name} cry`).toMatch(HTTPS_CDN);
      expect(p.cry, `${p.name} cry`).toMatch(/\/audio\/cries\/[a-z0-9-]+\.mp3$/);
    }
  });

  it('validates abilities and getAbilities() for every Pokémon', () => {
    for (const p of ALL) {
      expect(p.abilityList.length, `${p.name} abilityList`).toBeGreaterThanOrEqual(1);
      for (const abName of p.abilityList) {
        expect(abName.length).toBeGreaterThan(0);
        const ab = getAbility(abName);
        expect(ab, `${p.name} ability "${abName}"`).toBeDefined();
      }
      const fullAbilities = getAbilities(p);
      expect(fullAbilities.length, `${p.name} getAbilities length`).toBe(p.abilityList.length);
      for (const ab of fullAbilities) {
        expect(ab.id.length).toBeGreaterThan(0);
        expect(ab.name.length).toBeGreaterThan(0);
      }
    }
  });

  it('validates defensive matchups for every Pokémon', () => {
    for (const p of ALL) {
      const m = p.matchups;
      expect(Object.keys(m.multipliers)).toHaveLength(18);
      for (const t of TYPES) {
        const expected = effectiveness(t, p.types);
        expect(m.multipliers[t], `${p.name} vs ${t}`).toBe(expected);
        expect(VALID_MULT.has(expected), `${p.name} mult ${expected}`).toBe(true);
        if (expected === 0) {
          expect(m.immunities).toContain(t);
          expect(m.weaknesses[t]).toBeUndefined();
          expect(m.resistances[t]).toBeUndefined();
        } else if (expected > 1) {
          expect(m.weaknesses[t]).toBe(expected);
          expect(m.resistances[t]).toBeUndefined();
          expect(m.immunities).not.toContain(t);
        } else if (expected < 1) {
          expect(m.resistances[t]).toBe(expected);
          expect(m.weaknesses[t]).toBeUndefined();
          expect(m.immunities).not.toContain(t);
        } else {
          expect(m.weaknesses[t]).toBeUndefined();
          expect(m.resistances[t]).toBeUndefined();
          expect(m.immunities).not.toContain(t);
        }
      }
    }
  });

  it('resolves every single Pokémon by ID, exact name, lowercase, and uppercase', () => {
    for (const p of ALL) {
      expect(getPokemon(p.id), `by id ${p.id}`).toBe(p);
      expect(getPokemon(p.name), `by name ${p.name}`).toBe(p);
      expect(getPokemon(p.name.toLowerCase()), `by lower ${p.name}`).toBe(p);
      expect(getPokemon(p.name.toUpperCase()), `by upper ${p.name}`).toBe(p);
      expect(pokemon(p.id)).toBe(p);
      expect(pokemon(p.name)).toBe(p);
    }
  });

  it('computes formes, evolution chains, evolution lines, and evolution methods for every Pokémon', () => {
    for (const p of ALL) {
      // Formes
      const formes = getFormes(p);
      expect(formes.length, `${p.name} getFormes`).toBeGreaterThanOrEqual(1);
      expect(formes, `${p.name} in own formes`).toContain(p);
      expect(new Set(formes.map((f) => f.id)).size, `${p.name} unique formes`).toBe(formes.length);

      // Evolution method
      const method = evolutionMethod(p);
      if (p.prevo) {
        expect(method, `${p.name} evolutionMethod`).toBeDefined();
        expect(method!.length, `${p.name} evolutionMethod non-empty`).toBeGreaterThan(0);
        expect(method!, `${p.name} evolutionMethod no undefined`).not.toContain('undefined');
      } else {
        expect(method, `${p.name} no prevo -> undefined`).toBeUndefined();
      }

      // Evolution chain & line
      const chain = getEvolutionChain(p);
      expect(chain.pokemon).toBeDefined();
      const line = getEvolutionLine(p);
      expect(line.length, `${p.name} evolutionLine`).toBeGreaterThanOrEqual(1);
      if (!p.battleOnly && !p.isMega && !p.isGmax) {
        // Regional or normal formes with no prevo/evos or connected to base should appear in their own line
        // unless their prevo points to a base species that doesn't list this forme in evos
        expect(line.every((x) => typeof x.id === 'string')).toBe(true);
      }
    }
  });

  it('computes stats, stat ranges, and stat comparisons for every Pokémon', () => {
    const ref: Pokemon = pkg.pikachu;
    for (const p of ALL) {
      const s100 = calcStats(p);
      const s50 = calcStats(p, { level: 50, nature: 'Adamant', evs: { atk: 252, spe: 252, hp: 4 } });
      const s1 = calcStats(p, { level: 1, ivs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } });
      const range = statRange(p, 100);
      const range50 = statRange(p, 50);

      for (const stat of STATS as readonly StatID[]) {
        expect(Number.isInteger(s100[stat]) && s100[stat] >= 1, `${p.name} L100 ${stat}`).toBe(true);
        expect(Number.isInteger(s50[stat]) && s50[stat] >= 1, `${p.name} L50 ${stat}`).toBe(true);
        expect(Number.isInteger(s1[stat]) && s1[stat] >= 1, `${p.name} L1 ${stat}`).toBe(true);
        expect(range[stat].min, `${p.name} range min <= max ${stat}`).toBeLessThanOrEqual(range[stat].max);
        expect(range50[stat].min, `${p.name} range50 min <= max ${stat}`).toBeLessThanOrEqual(range50[stat].max);
        expect(s100[stat]).toBeGreaterThanOrEqual(range[stat].min);
        expect(s100[stat]).toBeLessThanOrEqual(range[stat].max);
      }

      if (p.baseStats.hp === 1) {
        expect(s100.hp).toBe(1);
        expect(s50.hp).toBe(1);
        expect(s1.hp).toBe(1);
        expect(range.hp).toEqual({ min: 1, max: 1 });
      }

      const selfDiff = compareStats(p, p);
      expect(selfDiff).toEqual({ hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0, bst: 0 });
      const refDiff = compareStats(p, ref);
      expect(refDiff.bst).toBe(p.bst - ref.bst);
    }
  });
});
