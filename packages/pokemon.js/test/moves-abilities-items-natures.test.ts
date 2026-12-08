import { describe, expect, it } from 'vitest';
import {
  allAbilities,
  allItems,
  allMoves,
  allNatures,
  findMoves,
  getAbility,
  getItem,
  getMove,
  getNature,
  isType,
  natureMultiplier,
  searchAbilities,
  searchItems,
  searchMoves,
  STATS,
} from '../src/index.js';
import { aliasesData } from '../src/generated/aliases.js';

describe('moves: exhaustive invariants, lookup, search, and filtering', () => {
  const moves = allMoves();

  it('validates every single move in allMoves()', () => {
    expect(moves.length).toBeGreaterThan(900);
    const ids = new Set<string>();

    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      if (i > 0) expect(m.num).toBeGreaterThanOrEqual(moves[i - 1].num);
      expect(ids.has(m.id), `duplicate move id ${m.id}`).toBe(false);
      ids.add(m.id);

      expect(m.id).toMatch(/^[a-z0-9]+$/);
      expect(m.name.length).toBeGreaterThan(0);
      expect(['Physical', 'Special', 'Status']).toContain(m.category);
      // Stellar / ??? may exist on Terastar/Tera Blast or Struggle, otherwise standard 18 types
      expect(isType(m.type) || m.type === ('Stellar' as string) || m.type === ('???' as string), `${m.name} type ${m.type}`).toBe(true);
      expect(m.basePower, `${m.name} basePower`).toBeGreaterThanOrEqual(0);
      expect(m.pp, `${m.name} pp`).toBeGreaterThanOrEqual(1);
      expect(Number.isInteger(m.priority), `${m.name} priority`).toBe(true);
      expect(m.priority).toBeGreaterThanOrEqual(-7);
      expect(m.priority).toBeLessThanOrEqual(6);
      if (m.accuracy !== null) {
        expect(m.accuracy, `${m.name} accuracy`).toBeGreaterThan(0);
        expect(m.accuracy, `${m.name} accuracy`).toBeLessThanOrEqual(100);
      }
      expect(m.target.length).toBeGreaterThan(0);

      // Every move resolves by id and name
      expect(getMove(m.id), `getMove(${m.id})`).toBe(m);
      expect(getMove(m.name), `getMove(${m.name})`).toBe(m);
    }
  });

  it('filters moves by every MoveFilter field and combination', () => {
    const standard = findMoves();
    const withNonstandard = findMoves({ nonstandard: true });
    expect(standard.length).toBeGreaterThan(500);
    expect(withNonstandard.length).toBeGreaterThan(standard.length);
    expect(standard.every((m) => !m.isNonstandard && !m.isZ && !m.isMax)).toBe(true);

    const fireSpecial = findMoves({ type: 'Fire', category: 'Special', minPower: 90, maxPower: 120 });
    expect(fireSpecial.length).toBeGreaterThan(0);
    expect(fireSpecial.every((m) => m.type === 'Fire' && m.category === 'Special' && m.basePower >= 90 && m.basePower <= 120)).toBe(true);
    expect(fireSpecial.map((m) => m.name)).toEqual(expect.arrayContaining(['Flamethrower', 'Fire Blast']));

    const soundMoves = findMoves({ flag: 'sound' });
    expect(soundMoves.length).toBeGreaterThan(10);
    expect(soundMoves.every((m) => m.flags?.includes('sound'))).toBe(true);
    expect(soundMoves.map((m) => m.name)).toContain('Hyper Voice');

    const prio = findMoves({ priority: 1 });
    expect(prio.length).toBeGreaterThan(5);
    expect(prio.every((m) => m.priority === 1)).toBe(true);
    expect(prio.map((m) => m.name)).toContain('Quick Attack');

    expect(findMoves({ minPower: 9999 })).toEqual([]);
  });

  it('searches moves with exact, prefix, alias, and fuzzy queries', () => {
    expect(searchMoves('')).toEqual([]);
    expect(searchMoves('thunderbolt', 1)[0].item.name).toBe('Thunderbolt');
    expect(searchMoves('thunderbolt', 1)[0].score).toBe(0);
    expect(getMove('eq')?.name).toBe('Earthquake');
    expect(getMove('tbolt')?.name).toBe('Thunderbolt');
    expect(getMove('swordsdance')?.name).toBe('Swords Dance');
    expect(getMove('thudnerbolt')?.name).toBe('Thunderbolt');
    expect(getMove('definitelynotamove')).toBeUndefined();
  });
});

describe('abilities: exhaustive invariants, lookup, and search', () => {
  const abilities = allAbilities();

  it('validates every single ability in allAbilities()', () => {
    expect(abilities.length).toBeGreaterThan(300);
    const ids = new Set<string>();
    for (let i = 0; i < abilities.length; i++) {
      const a = abilities[i];
      if (i > 0) expect(a.num).toBeGreaterThanOrEqual(abilities[i - 1].num);
      expect(a.num).toBeGreaterThan(0);
      expect(ids.has(a.id), `duplicate ability ${a.id}`).toBe(false);
      ids.add(a.id);
      expect(a.id).toMatch(/^[a-z0-9]+$/);
      expect(a.name.length).toBeGreaterThan(0);
      expect(getAbility(a.id), `getAbility(${a.id})`).toBe(a);
      expect(getAbility(a.name), `getAbility(${a.name})`).toBe(a);
    }
    // No Ability (num 0) is excluded from allAbilities() but resolvable via getAbility()
    expect(getAbility('No Ability')).toBeDefined();
    expect(getAbility('zzzzzzzzzzzz')).toBeUndefined();
  });

  it('searches abilities with exact, prefix, and fuzzy queries', () => {
    expect(searchAbilities('')).toEqual([]);
    expect(searchAbilities('intimidate', 3)[0].item.name).toBe('Intimidate');
    expect(searchAbilities('levit', 5).map((r) => r.item.name)).toContain('Levitate');
  });
});

describe('items: exhaustive invariants, lookup, sprites, and search', () => {
  const items = allItems();

  it('validates every single item in allItems()', () => {
    expect(items.length).toBeGreaterThan(500);
    const ids = new Set<string>();
    for (let i = 0; i < items.length; i++) {
      const itm = items[i];
      if (i > 0) expect(itm.num).toBeGreaterThanOrEqual(items[i - 1].num);
      expect(ids.has(itm.id), `duplicate item ${itm.id}`).toBe(false);
      ids.add(itm.id);
      expect(itm.id).toMatch(/^[a-z0-9]+$/);
      expect(itm.name.length).toBeGreaterThan(0);
      expect(itm.gen).toBeGreaterThanOrEqual(1);
      expect(itm.gen).toBeLessThanOrEqual(9);
      expect(itm.sprite).toMatch(/^https:\/\/play\.pokemonshowdown\.com\/sprites\/itemicons\/[a-z0-9-]+\.png$/);

      expect(getItem(itm.id), `getItem(${itm.id})`).toBe(itm);
      expect(getItem(itm.name), `getItem(${itm.name})`).toBe(itm);
    }
    expect(getItem('zzzzzzzzzzzz')).toBeUndefined();
  });

  it('searches items with exact, prefix, alias, and fuzzy queries', () => {
    expect(searchItems('')).toEqual([]);
    expect(searchItems('leftovers', 3)[0].item.name).toBe('Leftovers');
    expect(searchItems('choice', 10).map((r) => r.item.name)).toEqual(
      expect.arrayContaining(['Choice Band', 'Choice Scarf', 'Choice Specs']),
    );
    expect(getItem('lefties')?.name).toBe('Leftovers');
    expect(getItem('hdb')?.name).toBe('Heavy-Duty Boots');
  });
});

describe('natures: all 25 natures and natureMultiplier()', () => {
  it('contains exactly 25 natures (5 neutral + all 20 stat pairs)', () => {
    const natures = allNatures();
    expect(natures).toHaveLength(25);

    const nonHpStats = STATS.filter((s) => s !== 'hp');
    const neutral: string[] = [];
    const pairs = new Set<string>();

    for (const n of natures) {
      expect(getNature(n.id)).toBe(n);
      expect(getNature(n.name)).toBe(n);
      expect(getNature(n.name.toUpperCase())).toBe(n);

      // HP is never boosted or hindered
      expect(natureMultiplier(n, 'hp')).toBe(1);
      expect(natureMultiplier(n.name, 'hp')).toBe(1);

      if (!n.plus && !n.minus) {
        neutral.push(n.name);
        for (const s of nonHpStats) expect(natureMultiplier(n, s)).toBe(1);
      } else {
        expect(n.plus).toBeDefined();
        expect(n.minus).toBeDefined();
        expect(n.plus).not.toBe(n.minus);
        pairs.add(`${n.plus}:${n.minus}`);
        for (const s of nonHpStats) {
          const expected = s === n.plus ? 1.1 : s === n.minus ? 0.9 : 1;
          expect(natureMultiplier(n, s)).toBe(expected);
          expect(natureMultiplier(n.name, s)).toBe(expected);
        }
      }
    }

    expect(neutral.sort()).toEqual(['Bashful', 'Docile', 'Hardy', 'Quirky', 'Serious']);
    expect(pairs.size).toBe(20); // 5 * 4 ordered pairs

    expect(getNature('NotANature')).toBeUndefined();
    expect(natureMultiplier(undefined, 'atk')).toBe(1);
    expect(natureMultiplier('NotANature', 'atk')).toBe(1);
  });
});

describe('aliases integrity across moves, abilities, and items', () => {
  it('resolves every move, ability, and item alias cleanly', () => {
    const moveIds = new Set(allMoves().map((m) => m.id));
    const abilityIds = new Set(allAbilities().map((a) => a.id));
    const itemIds = new Set(allItems().map((i) => i.id));
    let checked = 0;

    for (const [alias, target] of Object.entries(aliasesData)) {
      if (moveIds.has(target)) {
        expect(getMove(alias), `move alias ${alias} -> ${target}`).toBeDefined();
        checked++;
      } else if (abilityIds.has(target)) {
        expect(getAbility(alias), `ability alias ${alias} -> ${target}`).toBeDefined();
        checked++;
      } else if (itemIds.has(target)) {
        expect(getItem(alias), `item alias ${alias} -> ${target}`).toBeDefined();
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});
