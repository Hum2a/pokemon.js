import { describe, expect, it } from 'vitest';
import {
  calcStat, calcStats, coverage, effectiveness, findMoves, getAbility, getItem, getMove, getNature, hiddenPowerType,
  matchups, natureMultiplier, statRange, typeChart, TYPES, shinyOdds, whosThatPokemon, pokemonOfTheDay,
} from '../src/index.js';

describe('types', () => {
  it('computes effectiveness', () => {
    expect(effectiveness('Fire', 'Grass')).toBe(2);
    expect(effectiveness('Ground', ['Fire', 'Flying'])).toBe(0);
    expect(effectiveness('Electric', ['Water', 'Flying'])).toBe(4);
    expect(effectiveness('fire', ['water', 'rock'])).toBe(0.25);
    expect(() => effectiveness('Sound', 'Normal')).toThrow();
  });
  it('builds the chart', () => {
    const chart = typeChart();
    expect(Object.keys(chart)).toHaveLength(18);
    expect(chart.Dragon.Fairy).toBe(0);
    expect(TYPES).toHaveLength(18);
    expect(matchups(['Steel', 'Fairy']).immunities).toEqual(expect.arrayContaining(['Dragon', 'Poison']));
    expect(coverage(['Ice', 'Electric']).Dragon).toBe(2);
  });
});

describe('stats', () => {
  it('matches known values', () => {
    expect(calcStats('garchomp', { level: 50, nature: 'Jolly', evs: { atk: 252, spe: 252 } })).toEqual({ hp: 183, atk: 182, def: 115, spa: 90, spd: 105, spe: 169 });
    expect(calcStat('hp', 1, { level: 100 })).toBe(1);
    expect(calcStats('blissey').hp).toBe(651);
    expect(statRange('pikachu', 100).spe).toEqual({ min: 166, max: 306 });
    expect(() => calcStats('pikachu', { evs: { hp: 252, atk: 252, def: 252 } })).toThrow();
  });
  it('natures', () => {
    expect(getNature('adamant')).toMatchObject({ plus: 'atk', minus: 'spa' });
    expect(natureMultiplier('Modest', 'spa')).toBe(1.1);
    expect(natureMultiplier('Modest', 'atk')).toBe(0.9);
    expect(natureMultiplier('Hardy', 'atk')).toBe(1);
  });
  it('hidden power', () => {
    expect(hiddenPowerType({})).toBe('Dark');
    expect(hiddenPowerType({ atk: 30, def: 30 })).toBe('Ice');
  });
});

describe('moves, abilities, items', () => {
  it('looks things up with descriptions', () => {
    expect(getMove('Thunderbolt')).toMatchObject({ type: 'Electric', basePower: 90, category: 'Special', pp: 15, secondaryChance: 10 });
    expect(getMove('tbolt')?.name).toBe('Thunderbolt');
    expect(getMove('Swift')?.accuracy).toBeNull();
    expect(getAbility('Levitate')?.shortDesc).toMatch(/Ground/);
    expect(getItem('Leftovers')?.sprite).toMatch(/itemicons\/leftovers\.png$/);
    expect(getItem('Choice Specs')?.sprite).toMatch(/choice-specs\.png$/);
  });
  it('filters moves', () => {
    const prio = findMoves({ type: 'Normal', priority: 2 });
    expect(prio.map((m) => m.name)).toContain('Extreme Speed');
  });
});

describe('fun', () => {
  it('shiny odds', () => {
    expect(shinyOdds({ gen: 9 }).oneIn).toBe(4096);
    expect(shinyOdds({ gen: 4 }).oneIn).toBe(8192);
    expect(shinyOdds({ gen: 9, shinyCharm: true }).oneIn).toBe(1366);
    expect(shinyOdds().encountersFor(0.5)).toBe(2839);
  });
  it("who's that Pokémon", () => {
    const round = whosThatPokemon({ seed: 7 });
    expect(round.guess(round.answer.name)).toBe(true);
    expect(round.guess('missingno')).toBe(false);
    expect(round.hints.length).toBeGreaterThan(3);
  });
  it('pokemon of the day is stable', () => {
    const d = new Date('2026-12-08T12:00:00Z');
    expect(pokemonOfTheDay(d).id).toBe(pokemonOfTheDay(d).id);
  });
});
