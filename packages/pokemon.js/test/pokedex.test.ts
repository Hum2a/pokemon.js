import { describe, expect, it } from 'vitest';
import {
  allPokemon, charizardMegaX, compareStats, findPokemon, getEvolutionChain, getEvolutionLine, getFormes, getPokemon,
  mrMime, pikachu, pokemon, randomPokemon, searchPokemon, shedinja, getAbilities,
} from '../src/index.js';

describe('named exports', () => {
  it('exposes rich Pokémon objects', () => {
    expect(pikachu.num).toBe(25);
    expect(pikachu.types).toEqual(['Electric']);
    expect(pikachu.bst).toBe(320);
    expect(pikachu.abilityList).toEqual(['Static', 'Lightning Rod']);
    expect(pikachu.sprites.front).toBe('https://play.pokemonshowdown.com/sprites/gen5/pikachu.png');
    expect(pikachu.sprites.animatedShiny).toContain('/ani-shiny/pikachu.gif');
    expect(pikachu.cry).toContain('/audio/cries/pikachu.mp3');
    expect(Object.isFrozen(pikachu)).toBe(true);
  });
  it('handles formes and awkward names', () => {
    expect(charizardMegaX.types).toEqual(['Fire', 'Dragon']);
    expect(charizardMegaX.isMega).toBe(true);
    expect(charizardMegaX.requiredItem).toBe('Charizardite X');
    expect(charizardMegaX.sprites.front).toContain('charizard-megax.png');
    expect(mrMime.name).toBe('Mr. Mime');
    expect(shedinja.genderRatio).toBeNull();
  });
  it('computes matchups', () => {
    expect(pikachu.matchups.weaknesses).toEqual({ Ground: 2 });
    const gyarados = pokemon('gyarados');
    expect(gyarados.matchups.weaknesses.Electric).toBe(4);
    expect(gyarados.matchups.immunities).toContain('Ground');
  });
});

describe('lookup', () => {
  it('finds by name, number, alias and typo', () => {
    expect(getPokemon('Mr. Mime')?.num).toBe(122);
    expect(getPokemon(25)?.name).toBe('Pikachu');
    expect(getPokemon('#6')?.name).toBe('Charizard');
    expect(getPokemon('charizard mega x')?.name).toBe('Charizard-Mega-X');
    expect(getPokemon('garchmop')?.name).toBe('Garchomp');
    expect(getPokemon('flabebe')?.num).toBe(669);
    expect(getPokemon('definitely not a pokemon')).toBeUndefined();
    expect(() => pokemon('zzzzzzzzzzzz')).toThrow();
  });
  it('fuzzy searches', () => {
    const names = searchPokemon('char', 5).map((r) => r.item.name);
    expect(names).toContain('Charizard');
    expect(names).toContain('Charmander');
  });
  it('covers the whole national dex', () => {
    expect(allPokemon().length).toBeGreaterThan(1200);
    for (let n = 1; n <= 1025; n++) expect(getPokemon(n), `#${n}`).toBeDefined();
  });
});

describe('filters & randomness', () => {
  it('filters', () => {
    const dragons = findPokemon({ type: 'Dragon', gen: 4, formes: false });
    expect(dragons.map((p) => p.name)).toEqual(expect.arrayContaining(['Garchomp', 'Gible', 'Dialga', 'Palkia', 'Giratina']));
    expect(findPokemon({ legendary: true, gen: 1, formes: false }).map((p) => p.name)).toEqual(expect.arrayContaining(['Mewtwo', 'Articuno']));
  });
  it('random is seedable', () => {
    expect(randomPokemon({ seed: 'abc' }).id).toBe(randomPokemon({ seed: 'abc' }).id);
    expect(randomPokemon({ type: 'Fire', seed: 1 }).types).toContain('Fire');
  });
});

describe('formes & evolutions', () => {
  it('lists formes', () => {
    expect(getFormes('charizard').map((p) => p.name)).toEqual(expect.arrayContaining(['Charizard', 'Charizard-Mega-X', 'Charizard-Mega-Y', 'Charizard-Gmax']));
  });
  it('builds evolution chains', () => {
    const chain = getEvolutionChain('charizard');
    expect(chain.pokemon.name).toBe('Charmander');
    expect(chain.evolvesTo[0].pokemon.name).toBe('Charmeleon');
    expect(chain.evolvesTo[0].method).toBe('Level 16');
    expect(getEvolutionChain('vaporeon').evolvesTo.length).toBe(8);
    expect(getEvolutionLine('pichu').map((p) => p.name)).toEqual(expect.arrayContaining(['Pichu', 'Pikachu', 'Raichu', 'Raichu-Alola']));
  });
  it('compares stats and resolves abilities', () => {
    expect(compareStats('mewtwo', 'mew').bst).toBe(80);
    expect(getAbilities(pikachu)[0].shortDesc).toMatch(/paralyzed/);
  });
});
