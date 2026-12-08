import { describe, expect, it } from 'vitest';
import {
  closestByStats,
  pokemonOfTheDay,
  shinyOdds,
  whosThatPokemon,
} from '../src/index.js';

describe('fun: whosThatPokemon, shinyOdds, pokemonOfTheDay, closestByStats', () => {
  it('runs whosThatPokemon with progressive hints, seed determinism, filters, and fuzzy guessing', () => {
    const r1 = whosThatPokemon({ seed: 'quiz-1', gen: 1 });
    const r2 = whosThatPokemon({ seed: 'quiz-1', gen: 1 });
    expect(r1.answer).toBe(r2.answer);
    expect(r1.answer.gen).toBe(1);
    expect(r1.answer.forme).toBe('');
    expect(r1.silhouette).toBe(r1.answer.sprites.artwork);
    expect(r1.hints).toHaveLength(6);
    for (const h of r1.hints) {
      expect(h.length).toBeGreaterThan(5);
      expect(h).not.toContain('undefined');
    }

    // Guess accepts exact name, lowercase, ID, dex number string
    expect(r1.guess(r1.answer.name)).toBe(true);
    expect(r1.guess(r1.answer.name.toLowerCase())).toBe(true);
    expect(r1.guess(r1.answer.id)).toBe(true);
    expect(r1.guess(String(r1.answer.num))).toBe(true);

    // Rejects wrong Pokémon and garbage
    const wrong = r1.answer.name === 'Pikachu' ? 'Bulbasaur' : 'Pikachu';
    expect(r1.guess(wrong)).toBe(false);
    expect(r1.guess('notapokemon')).toBe(false);
    expect(r1.guess('')).toBe(false);

    // Throws cleanly when no Pokémon match the filter
    expect(() => whosThatPokemon({ minBst: 99999 })).toThrow(/No Pokémon match/);
  });

  it('computes shinyOdds across generations 2-9, Shiny Charm, Masuda, extraRolls, within(), and encountersFor()', () => {
    // Gen 2-5 base 1/8192; Gen 6-9 base 1/4096
    for (const gen of [2, 3, 4, 5]) {
      expect(shinyOdds({ gen }).oneIn).toBe(8192);
      expect(shinyOdds({ gen }).rolls).toBe(1);
    }
    for (const gen of [6, 7, 8, 9]) {
      expect(shinyOdds({ gen }).oneIn).toBe(4096);
      expect(shinyOdds({ gen }).rolls).toBe(1);
    }

    // Shiny Charm only exists in Gen 5+
    expect(shinyOdds({ gen: 4, shinyCharm: true }).rolls).toBe(1);
    expect(shinyOdds({ gen: 5, shinyCharm: true }).rolls).toBe(3);
    expect(shinyOdds({ gen: 9, shinyCharm: true }).rolls).toBe(3);

    // Masuda Method: +4 rolls in Gen 4, +5 rolls in Gen 5+
    expect(shinyOdds({ gen: 4, masuda: true }).rolls).toBe(5);
    expect(shinyOdds({ gen: 5, masuda: true }).rolls).toBe(6);
    expect(shinyOdds({ gen: 9, masuda: true, shinyCharm: true }).rolls).toBe(8);
    expect(shinyOdds({ gen: 9, masuda: true, shinyCharm: true }).oneIn).toBe(512);

    // Extra rolls (e.g. outbreaks / sandwiches)
    const boosted = shinyOdds({ gen: 9, shinyCharm: true, extraRolls: 3 });
    expect(boosted.rolls).toBe(6);
    expect(boosted.probability).toBeGreaterThan(shinyOdds({ gen: 9 }).probability);

    // within() and encountersFor() math consistency
    const base = shinyOdds({ gen: 9 });
    expect(base.within(0)).toBe(0);
    expect(base.within(1)).toBeCloseTo(base.probability, 12);
    expect(base.within(4096)).toBeCloseTo(1 - 1 / Math.E, 3);
    const n50 = base.encountersFor(0.5);
    const n90 = base.encountersFor(0.9);
    expect(n90).toBeGreaterThan(n50);
    expect(base.within(n50)).toBeGreaterThanOrEqual(0.5);
    expect(base.within(n50 - 1)).toBeLessThan(0.5);
  });

  it('returns deterministic, varied base-forme Pokémon from pokemonOfTheDay()', () => {
    const morning = new Date('2026-06-15T01:00:00Z');
    const night = new Date('2026-06-15T23:59:59Z');
    expect(pokemonOfTheDay(morning)).toBe(pokemonOfTheDay(night));

    // Over 365 days, always valid base forme and high variety
    const seen = new Set<string>();
    for (let day = 0; day < 365; day++) {
      const d = new Date(Date.UTC(2026, 0, 1 + day));
      const p = pokemonOfTheDay(d);
      expect(p).toBeDefined();
      expect(p.forme).toBe('');
      seen.add(p.id);
    }
    expect(seen.size).toBeGreaterThan(250);
  });

  it('finds closest Pokémon by base stats in non-decreasing distance order', () => {
    // Exact unique stat profiles
    expect(closestByStats({ def: 230, spd: 230 }, 1)[0].name).toBe('Shuckle');
    expect(closestByStats({ hp: 255 }, 1)[0].name).toBe('Blissey');
    expect(closestByStats({ spe: 200 }, 1)[0].name).toBe('Regieleki');

    // Full 6-stat query returns Pikachu first
    const nearPika = closestByStats({ hp: 35, atk: 55, def: 40, spa: 50, spd: 50, spe: 90 }, 5);
    expect(nearPika).toHaveLength(5);
    expect(nearPika[0].name).toBe('Pikachu');

    // Default limit is 5, sorted by squared Euclidean distance
    const query = { atk: 130, spe: 102 };
    const results = closestByStats(query);
    expect(results).toHaveLength(5);
    const dist = (p: (typeof results)[number]) => (p.baseStats.atk - 130) ** 2 + (p.baseStats.spe - 102) ** 2;
    for (let i = 1; i < results.length; i++) {
      expect(dist(results[i])).toBeGreaterThanOrEqual(dist(results[i - 1]));
    }
  });
});
