import { describe, expect, it } from 'vitest';
import { battle, randomBattle, randomTeam } from '../src/battle.js';
import type { PokemonSet } from '../src/teams.js';

describe('battle: exhaustive Showdown simulator wrapper tests', () => {
  it('simulates greedy vs greedy, random vs random, and greedy vs random battles', async () => {
    const t1 = randomTeam({ size: 2, seed: 10 });
    const t2 = randomTeam({ size: 2, seed: 20 });

    for (const [ai1, ai2] of [['greedy', 'greedy'], ['random', 'random'], ['greedy', 'random']] as const) {
      const r = await battle(
        { name: 'Alice', team: t1, ai: ai1 },
        { name: 'Bob', team: t2, ai: ai2 },
        { seed: 7 },
      );
      expect(['Alice', 'Bob', null]).toContain(r.winner);
      expect(r.turns).toBeGreaterThanOrEqual(0);
      expect(r.log.length).toBeGreaterThan(0);
      expect(r.summary.length).toBeGreaterThan(0);
      expect(r.remaining.Alice).toBeGreaterThanOrEqual(0);
      expect(r.remaining.Alice).toBeLessThanOrEqual(2);
      expect(r.remaining.Bob).toBeGreaterThanOrEqual(0);
      expect(r.remaining.Bob).toBeLessThanOrEqual(2);
      if (r.winner === 'Alice') expect(r.remaining.Bob).toBe(0);
      if (r.winner === 'Bob') expect(r.remaining.Alice).toBe(0);
    }
  }, 30000);

  it('uses default trainer names when omitted and supports 1v1 paste teams with special characters', async () => {
    const p1Paste = `Mr. Mime @ Choice Specs\nAbility: Filter\n- Psychic\n`;
    const p2Paste = `Ho-Oh @ Leftovers\nAbility: Pressure\n- Sacred Fire\n`;
    const r = await battle({ team: p1Paste }, { team: p2Paste }, { seed: 42 });
    expect(['Player 1', 'Player 2', null]).toContain(r.winner);
    expect(Object.keys(r.remaining).sort()).toEqual(['Player 1', 'Player 2']);
    expect(r.summary.some((s) => s.includes("Player 1's") || s.includes("Player 2's"))).toBe(true);
    expect(r.summary.at(-1)).toMatch(/wins|tie/);
  }, 30000);

  it('enforces maxTurns and forces a tie when exceeded', async () => {
    const splasher: PokemonSet[] = [{ species: 'Magikarp', ability: 'Swift Swim', moves: ['Splash'] }];
    const r = await battle(
      { name: 'Karp1', team: splasher, ai: 'random' },
      { name: 'Karp2', team: splasher, ai: 'random' },
      { seed: 1, maxTurns: 3 },
    );
    expect(r.winner).toBeNull();
    expect(r.turns).toBeLessThanOrEqual(4);
    expect(r.summary.at(-1)).toBe('The battle ended in a tie.');
    expect(r.remaining).toEqual({ Karp1: 1, Karp2: 1 });
  }, 30000);

  it('runs randomBattle() with custom names and returns both 6-Pokémon teams', async () => {
    const r = await randomBattle({ seed: 'demo-seed', names: ['Cynthia', 'Leon'] });
    expect(r.teams).toHaveLength(2);
    expect(r.teams[0]).toHaveLength(6);
    expect(r.teams[1]).toHaveLength(6);
    expect(['Cynthia', 'Leon', null]).toContain(r.winner);
    expect(Object.keys(r.remaining).sort()).toEqual(['Cynthia', 'Leon']);
    expect(r.turns).toBeGreaterThan(0);
    expect(r.log.some((l) => l.startsWith('|move|'))).toBe(true);
    expect(r.summary.some((s) => s.includes('— Turn 1 —'))).toBe(true);
  }, 30000);
});
