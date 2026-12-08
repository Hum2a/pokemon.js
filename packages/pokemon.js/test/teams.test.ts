import { describe, expect, it } from 'vitest';
import { checkTeam, exportTeam, parseTeam, randomTeam } from '../src/index.js';
import { canLearn, getLearnset, getLevelUpMoves } from '../src/learnsets.js';
import { damage } from '../src/calc.js';
import { battle, randomBattle } from '../src/battle.js';

const PASTE = `Sparky (Pikachu) (F) @ Light Ball
Ability: Lightning Rod
Level: 50
Shiny: Yes
Tera Type: Electric
EVs: 4 HP / 252 SpA / 252 Spe
Timid Nature
IVs: 0 Atk
- Thunderbolt
- Volt Switch
- Grass Knot
- Surf

Garchomp @ Choice Scarf
Ability: Rough Skin
EVs: 252 Atk / 4 SpD / 252 Spe
Jolly Nature
- Earthquake
- Outrage
- Stone Edge
- Fire Fang
`;

describe('paste format', () => {
  it('parses', () => {
    const [a, b] = parseTeam(PASTE);
    expect(a).toMatchObject({ name: 'Sparky', species: 'Pikachu', gender: 'F', item: 'Light Ball', level: 50, shiny: true, nature: 'Timid', teraType: 'Electric' });
    expect(a.evs).toEqual({ hp: 4, spa: 252, spe: 252 });
    expect(a.ivs).toEqual({ atk: 0 });
    expect(b.moves).toEqual(['Earthquake', 'Outrage', 'Stone Edge', 'Fire Fang']);
  });
  it('round-trips', () => {
    expect(parseTeam(exportTeam(parseTeam(PASTE)))).toEqual(parseTeam(PASTE));
  });
  it('validates', () => {
    expect(checkTeam(parseTeam(PASTE))).toEqual([]);
    const issues = checkTeam([{ species: 'Pikachu', ability: 'Levitate', moves: ['Thunderbolt', 'Fakemove'] }]);
    expect(issues.map((i) => i.problem).join()).toMatch(/Levitate.*Fakemove|Fakemove.*Levitate/);
  });
});

describe('random teams', () => {
  it('is deterministic and valid', () => {
    const t = randomTeam({ seed: 99 });
    expect(t).toHaveLength(6);
    expect(randomTeam({ seed: 99 })).toEqual(t);
    expect(new Set(t.map((s) => s.species)).size).toBe(6);
    for (const s of t) expect(s.moves.length).toBeGreaterThan(0);
    expect(randomTeam({ include: ['Pikachu'], seed: 1 })[0].species).toBe('Pikachu');
  });
});

describe('learnsets', () => {
  it('loads lazily', async () => {
    const lv = await getLevelUpMoves('bulbasaur', 9);
    expect(lv[0].level).toBe(1);
    expect(lv.map((x) => x.move.name)).toContain('Vine Whip');
    expect(await canLearn('pikachu', 'Thunderbolt')).toBe(true);
    expect(await canLearn('magikarp', 'Thunderbolt')).toBe(false);
    const raichu = await getLearnset('raichu');
    expect(raichu.some((e) => e.sources.some((s) => s.via === 'Pichu'))).toBe(true);
  });
});

describe('damage calc', () => {
  it('wraps @smogon/calc', () => {
    const r = damage({ species: 'Garchomp', evs: { atk: 252 }, nature: 'Jolly' }, 'Heatran', 'Earthquake');
    expect(r.rolls).toHaveLength(16);
    expect(r.koChance).toBe('guaranteed OHKO');
    expect(damage('Pikachu', 'Garchomp', 'Thunderbolt').max).toBe(0);
  });
});

describe('battle', () => {
  it('simulates a full battle with Showdown', async () => {
    const r = await randomBattle({ seed: 42 });
    expect(['Red', 'Blue', null]).toContain(r.winner);
    expect(r.turns).toBeGreaterThan(0);
    expect(r.log.some((l) => l.startsWith('|switch|'))).toBe(true);
    expect(r.summary.at(-1)).toMatch(/wins|tie/);
  }, 30000);
  it('accepts paste teams', async () => {
    const r = await battle({ name: 'Ash', team: PASTE }, { name: 'Gary', team: randomTeam({ size: 2, seed: 3 }) }, { seed: 1 });
    expect(r.winner === 'Ash' || r.winner === 'Gary').toBe(true);
  }, 30000);
});
