import { describe, expect, it } from 'vitest';
import { allPokemon, pikachu } from '../src/index.js';
import { canLearn, getLearnset, getLevelUpMoves, type LearnMethod } from '../src/learnsets.js';

const VALID_METHODS = new Set<LearnMethod>([
  'level', 'tm', 'egg', 'tutor', 'event', 'restricted', 'virtual', 'dreamworld',
]);

describe('learnsets: exhaustive tests across all 1,327+ Pokémon', () => {
  it('loads and validates learnsets for EVERY SINGLE Pokémon without error', async () => {
    const all = allPokemon();
    let totalEntries = 0;

    for (const p of all) {
      const ls = await getLearnset(p);
      expect(Array.isArray(ls), `${p.name} learnset array`).toBe(true);
      expect(ls.length, `${p.name} should learn at least 1 move`).toBeGreaterThanOrEqual(1);
      totalEntries += ls.length;

      // Alphabetical order by move name and unique move IDs
      const seenMoves = new Set<string>();
      for (let i = 0; i < ls.length; i++) {
        const entry = ls[i];
        expect(entry.move, `${p.name} entry move`).toBeDefined();
        expect(seenMoves.has(entry.move.id), `${p.name} duplicate move ${entry.move.id}`).toBe(false);
        seenMoves.add(entry.move.id);

        if (i > 0) {
          expect(ls[i - 1].move.name.localeCompare(entry.move.name)).toBeLessThanOrEqual(0);
        }

        expect(entry.sources.length, `${p.name} ${entry.move.name} sources`).toBeGreaterThanOrEqual(1);
        for (const s of entry.sources) {
          expect(s.gen, `${p.name} ${entry.move.name} gen`).toBeGreaterThanOrEqual(1);
          expect(s.gen, `${p.name} ${entry.move.name} gen`).toBeLessThanOrEqual(9);
          expect(VALID_METHODS.has(s.method), `${p.name} ${entry.move.name} method ${s.method}`).toBe(true);
          expect(s.code.length).toBeGreaterThan(0);
          if (s.method === 'level') {
            expect(typeof s.level).toBe('number');
            expect(Number.isNaN(s.level)).toBe(false);
            expect(s.level!).toBeGreaterThanOrEqual(0);
          } else {
            expect(s.level).toBeUndefined();
          }
        }
      }
    }

    expect(totalEntries).toBeGreaterThan(50000);
  }, 60000);

  it('validates getLevelUpMoves() for EVERY SINGLE Pokémon in Gen 9', async () => {
    const all = allPokemon();
    for (const p of all) {
      const lv = await getLevelUpMoves(p, 9);
      expect(Array.isArray(lv)).toBe(true);
      for (let i = 0; i < lv.length; i++) {
        expect(lv[i].level).toBeGreaterThanOrEqual(0);
        expect(lv[i].move.id.length).toBeGreaterThan(0);
        if (i > 0) {
          const prev = lv[i - 1];
          const curr = lv[i];
          expect(curr.level).toBeGreaterThanOrEqual(prev.level);
          if (curr.level === prev.level) {
            expect(prev.move.name.localeCompare(curr.move.name)).toBeLessThanOrEqual(0);
          }
        }
      }
    }
  });

  it('respects prevos option, gen filter, forme inheritance, and special Pokémon', async () => {
    // Prevo inheritance: Raichu gets Pichu's moves when prevos: true (default), not when prevos: false
    const raichuWith = await getLearnset('raichu');
    const raichuWithout = await getLearnset('raichu', { prevos: false });
    expect(raichuWith.some((e) => e.sources.some((s) => s.via === 'Pichu'))).toBe(true);
    expect(raichuWithout.some((e) => e.sources.some((s) => s.via !== undefined))).toBe(false);
    expect(raichuWith.length).toBeGreaterThanOrEqual(raichuWithout.length);

    // Gen filtering for every gen 3..9 on Pikachu (Showdown learnsets track Gen 3+)
    for (let gen = 3; gen <= 9; gen++) {
      const ls = await getLearnset(pikachu, { gen });
      expect(ls.length, `Pikachu gen ${gen}`).toBeGreaterThan(0);
      for (const e of ls) {
        for (const s of e.sources) expect(s.gen).toBe(gen);
      }
    }

    // Forme inheritance: Mega, Gmax, battleOnly
    expect(await canLearn('Charizard-Mega-X', 'Flamethrower')).toBe(true);
    expect(await canLearn('Pikachu-Gmax', 'Thunderbolt')).toBe(true);
    expect(await canLearn('Aegislash-Blade', 'Shadow Ball')).toBe(true);
    expect(await canLearn('Palafin-Hero', 'Jet Punch', 9)).toBe(true);

    // Iconic restricted movepools
    const ditto = await getLearnset('ditto');
    expect(ditto.map((e) => e.move.name)).toEqual(['Transform']);
    const unown = await getLearnset('unown');
    expect(unown.map((e) => e.move.name)).toEqual(['Hidden Power']);
    const smeargleLv = await getLevelUpMoves('smeargle', 9);
    expect(smeargleLv.length).toBeGreaterThan(0);
    expect(smeargleLv.every((x) => x.move.name === 'Sketch')).toBe(true);

    // Special forme signature moves
    expect(await canLearn('Rotom-Wash', 'Hydro Pump')).toBe(true);
    expect(await canLearn('Rotom-Heat', 'Overheat')).toBe(true);
    expect(await canLearn('Urshifu-Rapid-Strike', 'Surging Strikes')).toBe(true);
    expect(await canLearn('Urshifu', 'Wicked Blow')).toBe(true);

    // Negative cases and errors
    expect(await canLearn('magikarp', 'Hyper Beam')).toBe(false);
    expect(await canLearn('pikachu', 'NotARealMove')).toBe(false);
    expect(await canLearn(25, 'Thunderbolt')).toBe(true);
    await expect(getLearnset('notapokemon')).rejects.toThrow(/No Pokémon matches/);
    await expect(getLevelUpMoves('notapokemon')).rejects.toThrow(/No Pokémon matches/);
    await expect(canLearn('notapokemon', 'Thunderbolt')).rejects.toThrow(/No Pokémon matches/);
  });
});
