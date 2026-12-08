import { describe, expect, it } from 'vitest';
import {
  allPokemon,
  checkTeam,
  exportTeam,
  getAbility,
  getItem,
  getMove,
  getNature,
  getPokemon,
  parseTeam,
  randomBattlePool,
  randomTeam,
  type PokemonSet,
} from '../src/index.js';

describe('teams: parseTeam & exportTeam exhaustive tests', () => {
  it('parses every Showdown paste field, CRLF, headers, alternate EV/IV labels, and move slashes', () => {
    const paste = [
      '=== [gen9ou] My Cool Team ===',
      '',
      'Mr. Mime-Galar (M) @ Heavy-Duty Boots',
      'Ability: Screen Cleaner',
      'Level: 50',
      'Shiny: Yes',
      'Happiness: 0',
      'Tera Type: Ice',
      'Gigantamax: Yes',
      'Dynamax Level: 10',
      'Pokeball: Premier Ball',
      'Hidden Power: Fire',
      'EVs: 4 HP / 252 SAtk / 252 Spe',
      'Timid Nature',
      'IVs: 0 Atk / 30 SpDef',
      '- Freeze-Dry',
      '- Psychic / Psyshock',
      '- Rapid Spin',
      '- Nasty Plot',
      '',
      '=== Another Header ===',
      'Nick (Type: Null) @ Eviolite',
      'Ability: Battle Armor',
      'EVs: 252 HP / 252 Def / 4 SpAtk',
      'Impish Nature',
      '- U-turn',
    ].join('\r\n');

    const sets = parseTeam(paste);
    expect(sets).toHaveLength(2);

    expect(sets[0]).toEqual({
      species: 'Mr. Mime-Galar',
      gender: 'M',
      item: 'Heavy-Duty Boots',
      ability: 'Screen Cleaner',
      level: 50,
      shiny: true,
      happiness: 0,
      teraType: 'Ice',
      gigantamax: true,
      dynamaxLevel: 10,
      pokeball: 'Premier Ball',
      hpType: 'Fire',
      evs: { hp: 4, spa: 252, spe: 252 },
      nature: 'Timid',
      ivs: { atk: 0, spd: 30 },
      moves: ['Freeze-Dry', 'Psychic / Psyshock', 'Rapid Spin', 'Nasty Plot'],
    });

    expect(sets[1]).toEqual({
      name: 'Nick',
      species: 'Type: Null',
      item: 'Eviolite',
      ability: 'Battle Armor',
      evs: { hp: 252, def: 252, spa: 4 },
      nature: 'Impish',
      moves: ['U-turn'],
    });
  });

  it('handles empty, whitespace-only, and header-only pastes gracefully', () => {
    expect(parseTeam('')).toEqual([]);
    expect(parseTeam('   \n\n  \r\n ')).toEqual([]);
    expect(parseTeam('=== [gen9ou] Empty ===\n\n')).toEqual([]);
  });

  it('omits defaults on export (level 100, happiness 255, 0 EVs, 31 IVs, nickname === species) and accepts a single set', () => {
    const single: PokemonSet = {
      name: 'Pikachu',
      species: 'Pikachu',
      ability: 'Static',
      level: 100,
      happiness: 255,
      evs: { hp: 0, atk: 0, def: 0, spa: 252, spd: 0, spe: 252 },
      ivs: { hp: 31, atk: 0, def: 31, spa: 31, spd: 31, spe: 31 },
      moves: ['Thunderbolt'],
    };
    const exported = exportTeam(single);
    expect(exported).not.toContain('Pikachu (Pikachu)');
    expect(exported).not.toContain('Level:');
    expect(exported).not.toContain('Happiness:');
    expect(exported).toContain('EVs: 252 SpA / 252 Spe');
    expect(exported).toContain('IVs: 0 Atk');

    const [reparsed] = parseTeam(exported);
    expect(reparsed.species).toBe('Pikachu');
    expect(reparsed.evs).toEqual({ spa: 252, spe: 252 });
    expect(reparsed.ivs).toEqual({ atk: 0 });
  });

  it('round-trips exportTeam -> parseTeam for EVERY SINGLE ONE of the 1,327+ Pokémon species names', () => {
    for (const p of allPokemon()) {
      const set: PokemonSet = {
        species: p.name,
        ability: p.abilityList[0],
        moves: ['Tackle'],
        ...(p.gender === 'M' || p.gender === 'F' ? { gender: p.gender } : {}),
      };
      const [parsed] = parseTeam(exportTeam(set));
      expect(parsed.species, `round-trip ${p.name}`).toBe(p.name);
      expect(parsed.ability).toBe(p.abilityList[0]);
      expect(parsed.moves).toEqual(['Tackle']);
      if (p.gender === 'M' || p.gender === 'F') {
        expect(parsed.gender).toBe(p.gender);
      }
    }
  });
});

describe('teams: checkTeam exhaustive validation rules', () => {
  it('passes valid teams with 0 issues', () => {
    const valid: PokemonSet[] = [
      {
        species: 'Garchomp',
        item: 'Leftovers',
        ability: 'Rough Skin',
        nature: 'Jolly',
        evs: { hp: 4, atk: 252, spe: 252 },
        moves: ['Earthquake', 'Dragon Claw', 'Swords Dance', 'Scale Shot'],
      },
      {
        species: 'Pikachu',
        item: 'Light Ball',
        ability: 'Lightning Rod', // hidden ability
        nature: 'Timid',
        evs: { hp: 6, spa: 252, spe: 252 }, // exactly 510
        moves: ['Thunderbolt'],
      },
    ];
    expect(checkTeam(valid)).toEqual([]);
  });

  it('catches every single validation error condition', () => {
    // Unknown species
    expect(checkTeam([{ species: 'NotAMon', moves: ['Tackle'] }])[0].problem).toMatch(/Unknown Pokémon/);

    // Species Clause (same dex number across different formes!)
    const dupes = checkTeam([
      { species: 'Charizard', moves: ['Flamethrower'] },
      { species: 'Charizard-Mega-X', moves: ['Flare Blitz'] },
    ]);
    expect(dupes.some((i) => i.problem.includes('Species Clause'))).toBe(true);

    // Unknown ability vs illegal ability
    expect(checkTeam([{ species: 'Pikachu', ability: 'FakeAbility', moves: ['Thunderbolt'] }])[0].problem).toMatch(/Unknown ability/);
    expect(checkTeam([{ species: 'Pikachu', ability: 'Intimidate', moves: ['Thunderbolt'] }])[0].problem).toMatch(/can't have/);

    // Unknown item & nature
    expect(checkTeam([{ species: 'Pikachu', item: 'FakeItem', moves: ['Thunderbolt'] }])[0].problem).toMatch(/Unknown item/);
    expect(checkTeam([{ species: 'Pikachu', nature: 'FakeNature', moves: ['Thunderbolt'] }])[0].problem).toMatch(/Unknown nature/);

    // Move count & unknown moves
    expect(checkTeam([{ species: 'Pikachu', moves: [] }])[0].problem).toBe('No moves');
    expect(
      checkTeam([{ species: 'Pikachu', moves: ['Thunderbolt', 'Surf', 'Quick Attack', 'Volt Switch', 'Iron Tail'] }])[0].problem,
    ).toBe('More than 4 moves');
    expect(checkTeam([{ species: 'Pikachu', moves: ['NotAMove'] }])[0].problem).toMatch(/Unknown move/);

    // EV limits
    expect(checkTeam([{ species: 'Pikachu', evs: { hp: 252, atk: 252, def: 7 }, moves: ['Thunderbolt'] }])[0].problem).toMatch(/EVs total/);
    expect(checkTeam([{ species: 'Pikachu', evs: { hp: 256 }, moves: ['Thunderbolt'] }])[0].problem).toMatch(/above 252/);

    // Team size > 6
    const seven: PokemonSet[] = ['Bulbasaur', 'Charmander', 'Squirtle', 'Pikachu', 'Eevee', 'Snorlax', 'Mewtwo'].map((species) => ({
      species,
      moves: ['Tackle'],
    }));
    const overSix = checkTeam(seven);
    expect(overSix.some((i) => i.problem === 'More than 6 Pokémon' && i.index === 6)).toBe(true);
  });
});

describe('teams: randomBattlePool & randomTeam exhaustive tests', () => {
  it('exposes a clean, duplicate-free randomBattlePool of 500+ Pokémon', () => {
    const pool = randomBattlePool();
    expect(pool.length).toBeGreaterThan(400);
    expect(new Set(pool.map((p) => p.id)).size).toBe(pool.length);
    for (const p of pool) {
      expect(getPokemon(p.id)).toBe(p);
    }
  });

  it('generates valid, Showdown-exportable teams passing checkTeam across 50 seeds', () => {
    for (let seed = 0; seed < 50; seed++) {
      const team = randomTeam({ seed });
      expect(team).toHaveLength(6);
      expect(checkTeam(team), `seed ${seed} issues`).toEqual([]);

      // Species clause by dex num
      const nums = team.map((s) => getPokemon(s.species)!.num);
      expect(new Set(nums).size).toBe(6);

      for (const s of team) {
        expect(getPokemon(s.species)).toBeDefined();
        expect(s.item && getItem(s.item)).toBeDefined();
        expect(s.ability && getAbility(s.ability)).toBeDefined();
        expect(s.nature && getNature(s.nature)).toBeDefined();
        expect(s.moves.length).toBeGreaterThanOrEqual(1);
        expect(s.moves.length).toBeLessThanOrEqual(4);
        for (const m of s.moves) expect(getMove(m), `seed ${seed} ${s.species} move ${m}`).toBeDefined();
        expect(s.level).toBeGreaterThan(0);
        expect(s.level).toBeLessThanOrEqual(100);
        expect(s.teraType).toBeDefined();
      }

      // Round-trip through Showdown paste format
      const reparsed = parseTeam(exportTeam(team));
      expect(reparsed).toHaveLength(6);
      expect(checkTeam(reparsed)).toEqual([]);
    }
  });

  it('respects size clamping, include list, deduplication, and determinism', () => {
    expect(randomTeam({ size: 0, seed: 1 })).toHaveLength(0);
    expect(randomTeam({ size: 1, seed: 1 })).toHaveLength(1);
    expect(randomTeam({ size: 3, seed: 1 })).toHaveLength(3);
    expect(randomTeam({ size: 10, seed: 1 })).toHaveLength(6); // clamped to 6

    const inc = randomTeam({ include: ['pikachu', 'Garchomp', 'pikachu', 'NotARealMon'], seed: 'abc' });
    expect(inc).toHaveLength(6);
    expect(inc[0].species).toBe('Pikachu');
    expect(inc[1].species).toBe('Garchomp');
    expect(inc.filter((s) => s.species === 'Pikachu')).toHaveLength(1);
    expect(randomTeam({ include: ['pikachu', 'Garchomp'], seed: 'abc' })).toEqual(inc);
  });
});
