import { describe, expect, it } from 'vitest';
import * as root from '../src/index.js';
import * as learnsets from '../src/learnsets.js';
import * as teams from '../src/teams.js';
import * as calc from '../src/calc.js';
import * as battle from '../src/battle.js';

describe('subpath exports surface', () => {
  it('exports all documented functions and constants from root entrypoint', () => {
    const expected = [
      'toID', 'createRng',
      'TYPES', 'TYPE_COLORS', 'isType', 'effectiveness', 'typeChart', 'matchups', 'coverage',
      'DEX_SIZE', 'allPokemon', 'getPokemon', 'pokemon', 'searchPokemon', 'findPokemon',
      'randomPokemon', 'getFormes', 'getEvolutionChain', 'getEvolutionLine', 'evolutionMethod', 'compareStats',
      'allMoves', 'getMove', 'searchMoves', 'findMoves',
      'allAbilities', 'getAbility', 'searchAbilities', 'getAbilities',
      'allItems', 'getItem', 'searchItems',
      'allNatures', 'getNature', 'natureMultiplier',
      'STATS', 'STAT_NAMES', 'calcStat', 'calcStats', 'statRange', 'hiddenPowerType',
      'parseTeam', 'exportTeam', 'checkTeam', 'randomTeam', 'randomBattlePool',
      'whosThatPokemon', 'shinyOdds', 'pokemonOfTheDay', 'closestByStats',
    ];
    for (const key of expected) {
      expect((root as Record<string, unknown>)[key], `root.${key}`).toBeDefined();
    }
  });

  it('exports expected symbols from ./learnsets, ./teams, ./calc, and ./battle', () => {
    expect(typeof learnsets.getLearnset).toBe('function');
    expect(typeof learnsets.getLevelUpMoves).toBe('function');
    expect(typeof learnsets.canLearn).toBe('function');

    expect(typeof teams.parseTeam).toBe('function');
    expect(typeof teams.exportTeam).toBe('function');
    expect(typeof teams.checkTeam).toBe('function');
    expect(typeof teams.randomTeam).toBe('function');
    expect(typeof teams.randomBattlePool).toBe('function');

    expect(typeof calc.damage).toBe('function');

    expect(typeof battle.battle).toBe('function');
    expect(typeof battle.randomBattle).toBe('function');
    expect(typeof battle.randomTeam).toBe('function');
    expect(typeof battle.parseTeam).toBe('function');
  });
});
