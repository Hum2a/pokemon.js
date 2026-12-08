import { describe, expect, it } from 'vitest';
import { damage } from '../src/calc.js';

describe('calc: exhaustive damage calculation tests', () => {
  it('computes accurate damage for string and option inputs with all result invariants', () => {
    const r = damage(
      { species: 'Garchomp', evs: { atk: 252 }, nature: 'Jolly' },
      { species: 'Heatran' },
      'Earthquake',
    );
    expect(r.rolls).toHaveLength(16);
    expect(r.min).toBe(r.rolls[0]);
    expect(r.max).toBe(r.rolls[r.rolls.length - 1]);
    expect(r.min).toBeLessThanOrEqual(r.max);
    expect(r.minPercent).toBeGreaterThan(100);
    expect(r.maxPercent).toBeGreaterThanOrEqual(r.minPercent);
    expect(r.defenderHP).toBe(323);
    expect(r.koChance).toBe('guaranteed OHKO');
    expect(r.description).toContain('Garchomp');
    expect(r.description).toContain('Heatran');
    expect(r.description).toContain('Earthquake');
  });

  it('handles immunities, status moves, fixed damage, multi-hit moves, and Shedinja', () => {
    // Immunity
    const immune = damage('Pikachu', 'Garchomp', 'Thunderbolt');
    expect(immune.min).toBe(0);
    expect(immune.max).toBe(0);
    expect(immune.minPercent).toBe(0);
    expect(immune.maxPercent).toBe(0);

    // Status move
    const status = damage('Pikachu', 'Garchomp', 'Thunder Wave');
    expect(status.max).toBe(0);

    // Fixed damage (Seismic Toss at L100 -> always 100)
    const fixed = damage('Blissey', 'Garchomp', 'Seismic Toss');
    expect(fixed.min).toBe(100);
    expect(fixed.max).toBe(100);
    expect(fixed.rolls).toEqual([100]);

    // Fixed damage at L50 -> 50
    const fixed50 = damage({ species: 'Blissey', level: 50 }, { species: 'Garchomp', level: 50 }, 'Seismic Toss');
    expect(fixed50.min).toBe(50);
    expect(fixed50.max).toBe(50);

    // Multi-hit (Surging Strikes: 3 guaranteed crits)
    const multi = damage('Urshifu-Rapid-Strike', 'Heatran', 'Surging Strikes');
    expect(multi.min).toBeGreaterThan(0);
    expect(multi.max).toBeGreaterThanOrEqual(multi.min);

    // Shedinja (1 HP, Wonder Guard)
    const shedImmune = damage('Pikachu', 'Shedinja', 'Thunderbolt');
    expect(shedImmune.max).toBe(0);
    expect(shedImmune.defenderHP).toBe(1);
    const shedSuper = damage('Charizard', 'Shedinja', 'Flamethrower');
    expect(shedSuper.min).toBeGreaterThanOrEqual(1);
  });

  it('handles all weather, terrain, doubles, screens, crit, boosts, status, teraType, and hpPercent options', () => {
    const base = damage('Charizard', 'Blastoise', 'Flamethrower');
    const sun = damage('Charizard', 'Blastoise', 'Flamethrower', { weather: 'Sun' });
    const rain = damage('Charizard', 'Blastoise', 'Flamethrower', { weather: 'Rain' });
    expect(sun.max).toBeGreaterThan(base.max);
    expect(rain.max).toBeLessThan(base.max);

    // All weather options run without error
    for (const weather of ['Sun', 'Rain', 'Sand', 'Snow', 'Hail', 'Harsh Sunshine', 'Heavy Rain', 'Strong Winds'] as const) {
      const res = damage('Tyranitar', 'Garchomp', 'Ice Beam', { weather });
      expect(res.min).toBeLessThanOrEqual(res.max);
    }

    // All terrain options run without error & Electric Terrain boosts Electric moves on grounded attackers
    const noTerrain = damage('Pikachu', 'Blastoise', 'Thunderbolt');
    const elecTerrain = damage('Pikachu', 'Blastoise', 'Thunderbolt', { terrain: 'Electric' });
    expect(elecTerrain.max).toBeGreaterThan(noTerrain.max);
    for (const terrain of ['Electric', 'Grassy', 'Psychic', 'Misty'] as const) {
      const res = damage('Garchomp', 'Heatran', 'Earthquake', { terrain });
      expect(res.min).toBeLessThanOrEqual(res.max);
    }

    // Doubles spread reduction on Earthquake
    const singlesEq = damage('Garchomp', 'Snorlax', 'Earthquake');
    const doublesEq = damage('Garchomp', 'Snorlax', 'Earthquake', { doubles: true });
    expect(doublesEq.max).toBeLessThan(singlesEq.max);

    // Screens reduce damage; crit ignores screens
    const normal = damage('Garchomp', 'Snorlax', 'Earthquake');
    const screened = damage('Garchomp', 'Snorlax', 'Earthquake', { screens: true });
    const critScreened = damage('Garchomp', 'Snorlax', 'Earthquake', { screens: true, crit: true });
    expect(screened.max).toBeLessThan(normal.max);
    expect(critScreened.max).toBeGreaterThan(normal.max);

    // Burn halves physical damage
    const unburned = damage('Garchomp', 'Snorlax', 'Earthquake');
    const burned = damage({ species: 'Garchomp', status: 'brn' }, 'Snorlax', 'Earthquake');
    expect(burned.max).toBeLessThan(unburned.max);

    // Boosts increase damage
    const boosted = damage({ species: 'Garchomp', boosts: { atk: 2 } }, 'Snorlax', 'Earthquake');
    expect(boosted.max).toBeGreaterThan(unburned.max);

    // Tera Type changes STAB / defensive typing
    const normalEq = damage('Garchomp', 'Heatran', 'Earthquake');
    const teraFlyingDef = damage('Garchomp', { species: 'Heatran', teraType: 'Flying' }, 'Earthquake');
    expect(normalEq.max).toBeGreaterThan(0);
    expect(teraFlyingDef.max).toBe(0);

    // hpPercent changes KO chance
    const fullHp = damage('Pikachu', 'Snorlax', 'Thunderbolt');
    const lowHp = damage('Pikachu', { species: 'Snorlax', hpPercent: 10 }, 'Thunderbolt');
    expect(fullHp.koChance).not.toBe('guaranteed OHKO');
    expect(lowHp.koChance).toBe('guaranteed OHKO');
  });

  it('works across all 9 generations (Gen 1 through Gen 9)', () => {
    for (let gen = 1; gen <= 9; gen++) {
      const r = damage('Pikachu', 'Blastoise', 'Thunderbolt', { gen });
      expect(r.min, `gen ${gen}`).toBeGreaterThan(0);
      expect(r.max, `gen ${gen}`).toBeGreaterThanOrEqual(r.min);
      expect(r.defenderHP, `gen ${gen}`).toBeGreaterThan(0);
    }
  });

  it('works with special-character and multi-forme species names', () => {
    const cases: [string, string, string][] = [
      ['Mr. Mime', 'Machamp', 'Psychic'],
      ['Ho-Oh', 'Ferrothorn', 'Sacred Fire'],
      ['Porygon-Z', 'Blissey', 'Tri Attack'],
      ['Type: Null', 'Gengar', 'Crunch'],
      ['Charizard-Mega-X', 'Ferrothorn', 'Flare Blitz'],
      ['Tapu Koko', 'Gyarados', 'Thunderbolt'],
      ['Chi-Yu', 'Corviknight', 'Overheat'],
      ['Ogerpon-Wellspring', 'Heatran', 'Ivy Cudgel'],
      ['Calyrex-Shadow', 'Mewtwo', 'Astral Barrage'],
    ];
    for (const [atk, def, move] of cases) {
      const r = damage(atk, def, move);
      expect(r.max, `${atk} ${move} vs ${def}`).toBeGreaterThan(0);
    }
  });
});
