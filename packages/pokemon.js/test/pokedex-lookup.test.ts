import { describe, expect, it } from 'vitest';
import {
  allPokemon,
  compareStats,
  createRng,
  evolutionMethod,
  findPokemon,
  getEvolutionChain,
  getEvolutionLine,
  getFormes,
  getPokemon,
  pikachu,
  pokemon,
  randomPokemon,
  searchPokemon,
  toID,
} from '../src/index.js';
import { distance, pick, shuffle } from '../src/util.js';
import { aliasesData } from '../src/generated/aliases.js';

describe('util: toID, distance, createRng, pick, shuffle', () => {
  it('normalizes strings, accents, punctuation, numbers, objects, and nullish values in toID', () => {
    expect(toID('Mr. Mime')).toBe('mrmime');
    expect(toID('Flabébé')).toBe('flabebe');
    expect(toID('Type: Null')).toBe('typenull');
    expect(toID('Ho-Oh')).toBe('hooh');
    expect(toID('Porygon-Z')).toBe('porygonz');
    expect(toID("Farfetch'd")).toBe('farfetchd');
    expect(toID("Sirfetch'd")).toBe('sirfetchd');
    expect(toID('Tapu Koko')).toBe('tapukoko');
    expect(toID('Jangmo-o')).toBe('jangmoo');
    expect(toID('Mime Jr.')).toBe('mimejr');
    expect(toID('Nidoran-F')).toBe('nidoranf');
    expect(toID('Nidoran-M')).toBe('nidoranm');
    expect(toID('Pokémon!')).toBe('pokemon');
    expect(toID(25)).toBe('25');
    expect(toID(0)).toBe('0');
    expect(toID({ id: 'Pikachu' })).toBe('pikachu');
    expect(toID(pikachu)).toBe('pikachu');
    expect(toID('')).toBe('');
    expect(toID('   ---!!!   ')).toBe('');
    expect(toID(null)).toBe('');
    expect(toID(undefined)).toBe('');
  });

  it('computes optimal string alignment edit distance including transpositions and max cutoffs', () => {
    expect(distance('pikachu', 'pikachu')).toBe(0);
    expect(distance('', '')).toBe(0);
    expect(distance('abc', '')).toBe(3);
    expect(distance('', 'abc')).toBe(3);
    expect(distance('garchomp', 'garchmop')).toBe(1); // adjacent transposition
    expect(distance('pikachu', 'pikach')).toBe(1); // deletion
    expect(distance('pikachu', 'pikachuu')).toBe(1); // insertion
    expect(distance('pikachu', 'pikachx')).toBe(1); // substitution
    expect(distance('abcdef', 'zzzzzz', 2)).toBe(3); // exceeds max -> max + 1
    expect(distance('a', 'abcdef', 2)).toBe(3); // length diff > max -> max + 1
  });

  it('produces deterministic, in-range floats from createRng', () => {
    const r1 = createRng(12345);
    const r2 = createRng(12345);
    const seq1 = Array.from({ length: 50 }, () => r1());
    const seq2 = Array.from({ length: 50 }, () => r2());
    expect(seq1).toEqual(seq2);
    for (const v of seq1) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }

    // String seeds
    const s1 = createRng('hello');
    const s2 = createRng('hello');
    const s3 = createRng('world');
    expect(Array.from({ length: 20 }, () => s1())).toEqual(Array.from({ length: 20 }, () => s2()));
    expect(Array.from({ length: 20 }, () => createRng('hello')())).not.toEqual(Array.from({ length: 20 }, () => s3()));

    // Edge seeds: 0, negative, empty string, undefined
    for (const seed of [0, -1, 2 ** 32 - 1, '', undefined] as const) {
      const rng = createRng(seed);
      for (let i = 0; i < 10; i++) {
        const v = rng();
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThan(1);
      }
    }
  });

  it('pick and shuffle do not mutate input and are deterministic with seeded rng', () => {
    const orig = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const sh1 = shuffle(orig, createRng('shuf'));
    const sh2 = shuffle(orig, createRng('shuf'));
    expect(sh1).toEqual(sh2);
    expect(orig).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(sh1.slice().sort((a, b) => a - b)).toEqual(orig);
    expect(pick(orig, createRng(42))).toBe(pick(orig, createRng(42)));
  });
});

describe('getPokemon, pokemon, searchPokemon', () => {
  it('handles special-character names, accents, aliases, and typos', () => {
    expect(getPokemon('Mr. Mime')?.name).toBe('Mr. Mime');
    expect(getPokemon('Mr. Rime')?.name).toBe('Mr. Rime');
    expect(getPokemon('Mime Jr.')?.name).toBe('Mime Jr.');
    expect(getPokemon('Type: Null')?.name).toBe('Type: Null');
    expect(getPokemon('Ho-Oh')?.name).toBe('Ho-Oh');
    expect(getPokemon('Porygon-Z')?.name).toBe('Porygon-Z');
    expect(getPokemon('Porygon2')?.name).toBe('Porygon2');
    expect(getPokemon("Farfetch'd")?.name).toBe('Farfetch’d');
    expect(getPokemon("Sirfetch'd")?.name).toBe('Sirfetch’d');
    expect(getPokemon('Flabébé')?.num).toBe(669);
    expect(getPokemon('flabebe')?.num).toBe(669);
    expect(getPokemon('Flabébé')?.name.normalize('NFC')).toBe('Flabébé');
    expect(getPokemon('Jangmo-o')?.name).toBe('Jangmo-o');
    expect(getPokemon('Hakamo-o')?.name).toBe('Hakamo-o');
    expect(getPokemon('Kommo-o')?.name).toBe('Kommo-o');
    expect(getPokemon('Tapu Koko')?.name).toBe('Tapu Koko');
    expect(getPokemon('Wo-Chien')?.name).toBe('Wo-Chien');
    expect(getPokemon('Chien-Pao')?.name).toBe('Chien-Pao');
    expect(getPokemon('Ting-Lu')?.name).toBe('Ting-Lu');
    expect(getPokemon('Chi-Yu')?.name).toBe('Chi-Yu');
    expect(getPokemon('Nidoran-F')?.name).toBe('Nidoran-F');
    expect(getPokemon('Nidoran-M')?.name).toBe('Nidoran-M');

    // Typos
    expect(getPokemon('garchmop')?.name).toBe('Garchomp');
    expect(getPokemon('pikachuu')?.name).toBe('Pikachu');
    expect(getPokemon('charizrad')?.name).toBe('Charizard');
    expect(getPokemon('rayquza')?.name).toBe('Rayquaza');
  });

  it('resolves every Pokémon alias in aliasesData without crashing', () => {
    const byId = new Set(allPokemon().map((p) => p.id));
    let tested = 0;
    for (const [alias, target] of Object.entries(aliasesData)) {
      if (!byId.has(target)) continue;
      const found = getPokemon(alias);
      expect(found, `alias "${alias}" -> "${target}"`).toBeDefined();
      tested++;
    }
    expect(tested).toBeGreaterThan(200);
  });

  it('returns undefined for out-of-range numbers and non-matching strings, and pokemon() throws', () => {
    for (const bad of [0, -1, -999, 1026, 99999, NaN, Infinity, '#0', '#1026', '', '   ', '!!!', 'notapokemonatall', 'zzzzzzzzzzzz']) {
      expect(getPokemon(bad as string | number), `bad input ${String(bad)}`).toBeUndefined();
      expect(() => pokemon(bad as string | number)).toThrow(/No Pokémon matches/);
    }
  });

  it('ranks exact, prefix, substring, and fuzzy matches properly in searchPokemon', () => {
    expect(searchPokemon('')).toEqual([]);
    expect(searchPokemon('   ')).toEqual([]);
    expect(searchPokemon('pikachu', 0)).toEqual([]);

    const exact = searchPokemon('pikachu', 5);
    expect(exact[0].item.id).toBe('pikachu');
    expect(exact[0].score).toBe(0);

    const prefix = searchPokemon('char', 10);
    expect(prefix.length).toBeLessThanOrEqual(10);
    for (let i = 1; i < prefix.length; i++) {
      expect(prefix[i].score).toBeGreaterThanOrEqual(prefix[i - 1].score);
    }
    expect(prefix.map((r) => r.item.name)).toContain('Charmander');
    expect(prefix.map((r) => r.item.name)).toContain('Charizard');

    const fuzzyRes = searchPokemon('garchmop', 3);
    expect(fuzzyRes[0].item.name).toBe('Garchomp');
    expect(fuzzyRes[0].score).toBeGreaterThanOrEqual(3);
  });
});

describe('findPokemon & randomPokemon', () => {
  it('returns all Pokémon with empty filter', () => {
    expect(findPokemon()).toHaveLength(allPokemon().length);
    expect(findPokemon({})).toHaveLength(allPokemon().length);
  });

  it('filters by single type, array of types (OR), and required types (AND)', () => {
    const fires = findPokemon({ type: 'Fire' });
    expect(fires.length).toBeGreaterThan(50);
    expect(fires.every((p) => p.types.includes('Fire'))).toBe(true);

    const fireOrWater = findPokemon({ type: ['Fire', 'Water'] });
    expect(fireOrWater.every((p) => p.types.includes('Fire') || p.types.includes('Water'))).toBe(true);
    expect(fireOrWater.length).toBeGreaterThan(fires.length);

    const fireAndWater = findPokemon({ types: ['Fire', 'Water'] });
    expect(fireAndWater.length).toBeGreaterThanOrEqual(1);
    expect(fireAndWater.every((p) => p.types.includes('Fire') && p.types.includes('Water'))).toBe(true);
    expect(fireAndWater.map((p) => p.name)).toContain('Volcanion');
  });

  it('filters by gen (single & array), ability, tier, formes, nonstandard, fullyEvolved, legendary, mythical, BST, and where', () => {
    const gen1Base = findPokemon({ gen: 1, formes: false });
    expect(gen1Base).toHaveLength(151);
    expect(gen1Base.every((p) => p.gen === 1 && !p.forme)).toBe(true);

    const gen1And2 = findPokemon({ gen: [1, 2], formes: false });
    expect(gen1And2).toHaveLength(251);

    const levitators = findPokemon({ ability: 'levitate' });
    expect(levitators.length).toBeGreaterThan(20);
    expect(levitators.every((p) => p.abilityList.some((a) => toID(a) === 'levitate'))).toBe(true);

    const ou = findPokemon({ tier: 'OU' });
    expect(ou.length).toBeGreaterThan(10);
    expect(ou.every((p) => p.tier === 'OU')).toBe(true);

    const standardOnly = findPokemon({ nonstandard: false });
    expect(standardOnly.length).toBeGreaterThan(0);
    expect(standardOnly.length).toBeLessThan(allPokemon().length);
    expect(standardOnly.every((p) => !p.isNonstandard)).toBe(true);

    const nfe = findPokemon({ fullyEvolved: false });
    expect(nfe.length).toBeGreaterThan(100);
    expect(nfe.every((p) => !p.fullyEvolved)).toBe(true);

    const legs = findPokemon({ legendary: true });
    expect(legs.length).toBeGreaterThan(50);
    expect(legs.every((p) => p.isLegendary)).toBe(true);

    const myths = findPokemon({ mythical: true });
    expect(myths.length).toBeGreaterThan(15);
    expect(myths.every((p) => p.isMythical)).toBe(true);

    const pseudos = findPokemon({ minBst: 600, maxBst: 600, legendary: false, mythical: false, formes: false });
    expect(pseudos.every((p) => p.bst === 600 && !p.isLegendary && !p.isMythical && !p.forme)).toBe(true);
    expect(pseudos.map((p) => p.name)).toEqual(expect.arrayContaining(['Dragonite', 'Tyranitar', 'Salamence', 'Metagross', 'Garchomp']));

    const heavy = findPokemon({ where: (p) => p.weightkg >= 900 });
    expect(heavy.length).toBeGreaterThan(0);
    expect(heavy.every((p) => p.weightkg >= 900)).toBe(true);

    expect(findPokemon({ minBst: 9999 })).toEqual([]);
  });

  it('randomPokemon respects filters, seed determinism, formes default, and throws on empty pool', () => {
    const a = randomPokemon({ seed: 'test-seed', type: 'Ghost' });
    const b = randomPokemon({ seed: 'test-seed', type: 'Ghost' });
    expect(a).toBe(b);
    expect(a.types).toContain('Ghost');
    expect(a.forme).toBe(''); // defaults to formes: false

    const withFormes = randomPokemon({ seed: 1, formes: true, where: (p) => p.isMega });
    expect(withFormes.isMega).toBe(true);

    expect(() => randomPokemon({ minBst: 99999 })).toThrow(/No Pokémon match/);
  });
});

describe('formes, evolutions, and stat comparisons', () => {
  it('handles multi-forme species with base forme first', () => {
    for (const name of ['Charizard', 'Rotom', 'Deoxys', 'Arceus', 'Ogerpon', 'Urshifu', 'Pikachu', 'Kyurem', 'Necrozma', 'Calyrex', 'Zygarde']) {
      const formes = getFormes(name);
      expect(formes.length, `${name} should have multiple formes`).toBeGreaterThan(1);
      expect(formes[0].forme, `${name} base forme first`).toBe('');
      // Calling getFormes on an alternate forme gives the same full list
      expect(getFormes(formes[1])).toEqual(formes);
    }
    expect(() => getFormes('nonexistentmon')).toThrow();
  });

  it('handles branching, regional, Mega, Gmax, Primal, and battleOnly evolution chains', () => {
    // Eevee 8-way branch
    const eevee = getEvolutionChain('umbreon');
    expect(eevee.pokemon.name).toBe('Eevee');
    expect(eevee.evolvesTo).toHaveLength(8);
    expect(getEvolutionLine('sylveon')).toHaveLength(9);

    // Tyrogue 3-way branch
    expect(getEvolutionChain('hitmontop').evolvesTo).toHaveLength(3);

    // Wurmple nested branch (Silcoon -> Beautifly, Cascoon -> Dustox)
    const wurmple = getEvolutionChain('dustox');
    expect(wurmple.pokemon.name).toBe('Wurmple');
    expect(wurmple.evolvesTo).toHaveLength(2);
    expect(getEvolutionLine('wurmple')).toHaveLength(5);

    // Applin 3-way with Dipplin -> Hydrapple
    expect(getEvolutionLine('applin').map((p) => p.name)).toEqual(
      expect.arrayContaining(['Applin', 'Flapple', 'Appletun', 'Dipplin', 'Hydrapple']),
    );

    // Mega, Gmax, Primal, battleOnly resolve to base species chain
    expect(getEvolutionChain('Charizard-Mega-X').pokemon.name).toBe('Charmander');
    expect(getEvolutionChain('Pikachu-Gmax').pokemon.name).toBe('Pichu');
    expect(getEvolutionChain('Aegislash-Blade').pokemon.name).toBe('Honedge');
    expect(getEvolutionChain('Palafin-Hero').pokemon.name).toBe('Finizen');
    expect(getEvolutionChain('Kyogre-Primal').pokemon.name).toBe('Kyogre');

    // Numeric dex lookup works
    expect(getEvolutionChain(6).pokemon.name).toBe('Charmander');
    expect(getEvolutionLine(25).map((p) => p.name)).toContain('Pikachu');

    expect(() => getEvolutionChain('nope')).toThrow();
    expect(() => getEvolutionLine('nope')).toThrow();
  });

  it('formats all EvoType variants cleanly in evolutionMethod', () => {
    expect(evolutionMethod(pokemon('Charmander'))).toBeUndefined();
    expect(evolutionMethod(pokemon('Charmeleon'))).toBe('Level 16');
    expect(evolutionMethod(pokemon('Raichu'))).toMatch(/^Use Thunder Stone/);
    expect(evolutionMethod(pokemon('Alakazam'))).toBe('Trade');
    expect(evolutionMethod(pokemon('Scizor'))).toMatch(/^Trade holding Metal Coat/);
    expect(evolutionMethod(pokemon('Crobat'))).toMatch(/^Level up with high friendship/);
    expect(evolutionMethod(pokemon('Weavile'))).toMatch(/^Level up holding Razor Claw/);
    expect(evolutionMethod(pokemon('Mamoswine'))).toMatch(/^Level up knowing Ancient Power/);
    expect(evolutionMethod(pokemon('Leafeon'))).toBeDefined();
    expect(evolutionMethod(pokemon('Shedinja'))).toBeDefined();
  });

  it('compares stats symmetrically and throws on invalid names', () => {
    const ab = compareStats('mewtwo', 'mew');
    const ba = compareStats('mew', 'mewtwo');
    expect(ab.bst).toBe(80);
    expect(ba.bst).toBe(-80);
    expect(ab.hp).toBe(-ba.hp);
    expect(ab.spa).toBe(54);
    expect(() => compareStats('pikachu', 'notreal')).toThrow();
    expect(() => compareStats('notreal', 'pikachu')).toThrow();
  });
});
