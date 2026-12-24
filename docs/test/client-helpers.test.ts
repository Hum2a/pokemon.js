import { parseTeam, type PokemonSet } from '@hum2a/pokemon.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanRoomCode,
  clearPending,
  clampMusicVolume,
  DEFAULT_MUSIC_SETTINGS,
  getBattleToken,
  getSpectatorToken,
  makeRoomCode,
  pendingKey,
  readAnimationsEnabled,
  readBattleName,
  readMusicSettings,
  readPending,
  saveAnimationsEnabled,
  saveBattleName,
  saveMusicSettings,
  savePending,
  validateTeamSets,
} from '../src/battle/shared';
import {
  TEAM_ABOMASNOW,
  TEAM_FISH,
  TEAM_JOLTEON,
  TEAM_MEWTWO,
  TEAM_STURDY,
  TEAM_TWO_A,
  TEAM_TWO_B,
} from './battle-harness';

class MemoryStorage {
  private data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.has(key) ? this.data.get(key)! : null;
  }
  setItem(key: string, value: string) {
    this.data.set(key, String(value));
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  clear() {
    this.data.clear();
  }
  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }
  get length() {
    return this.data.size;
  }
}

let sessionStore: MemoryStorage;
let localStore: MemoryStorage;

beforeEach(() => {
  sessionStore = new MemoryStorage();
  localStore = new MemoryStorage();
  vi.stubGlobal('sessionStorage', sessionStore);
  vi.stubGlobal('localStorage', localStore);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function oneSet(overrides: Partial<PokemonSet> = {}): PokemonSet {
  return {
    species: 'Pikachu',
    item: 'Light Ball',
    ability: 'Static',
    nature: 'Timid',
    moves: ['Thunderbolt', 'Volt Switch', 'Surf', 'Grass Knot'],
    ...overrides,
  };
}

describe('validateTeamSets (mirrors the room Worker rules)', () => {
  it('accepts every full fixture team', () => {
    for (const paste of [TEAM_STURDY, TEAM_FISH, TEAM_MEWTWO, TEAM_ABOMASNOW, TEAM_JOLTEON, TEAM_TWO_A, TEAM_TWO_B]) {
      expect(validateTeamSets(parseTeam(paste))).toBeNull();
    }
    expect(validateTeamSets(parseTeam(TEAM_STURDY))).toBeNull();
  });

  it('accepts a minimal set with only species and moves', () => {
    expect(validateTeamSets([{ species: 'Pikachu', moves: ['Thunderbolt'] }])).toBeNull();
  });

  it('rejects empty teams and teams over six Pokémon', () => {
    expect(validateTeamSets([])).toBe('Add at least one Pokémon to this team.');
    const seven = Array.from({ length: 7 }, () => oneSet());
    expect(validateTeamSets(seven)).toBe('A team can have at most six Pokémon.');
  });

  it('rejects unknown species, missing moves, and more than four moves', () => {
    expect(validateTeamSets([oneSet({ species: 'Zzzzzz' })])).toBe('Unknown Pokémon “Zzzzzz”.');
    expect(validateTeamSets([oneSet({ moves: [] })])).toBe('Pikachu has no moves.');
    expect(
      validateTeamSets([oneSet({ moves: ['Thunderbolt', 'Volt Switch', 'Surf', 'Grass Knot', 'Quick Attack'] })]),
    ).toBe('Pikachu has more than four moves.');
  });

  it('rejects unknown moves, items, abilities, and natures', () => {
    expect(validateTeamSets([oneSet({ moves: ['Zzzzzz'] })])).toBe('Unknown move “Zzzzzz” on Pikachu.');
    expect(validateTeamSets([oneSet({ item: 'Zzzzzz' })])).toBe('Unknown item “Zzzzzz” on Pikachu.');
    expect(validateTeamSets([oneSet({ ability: 'Zzzzzz' })])).toBe('Unknown ability “Zzzzzz” on Pikachu.');
    expect(validateTeamSets([oneSet({ nature: 'Zzzzzz' })])).toBe('Unknown nature “Zzzzzz” on Pikachu.');
  });

  it('ignores empty optional item/ability/nature fields', () => {
    expect(validateTeamSets([oneSet({ item: '', ability: '', nature: '' })])).toBeNull();
  });
});

describe('room codes and pending joins', () => {
  it('cleans user-entered room codes to uppercase alphanumerics, max 8 chars', () => {
    expect(cleanRoomCode('ab-cd efgh12345')).toBe('ABCDEFGH');
    expect(cleanRoomCode('  xy z! ')).toBe('XYZ');
    expect(cleanRoomCode('')).toBe('');
    expect(cleanRoomCode('k7pqf3')).toBe('K7PQF3');
  });

  it('generates readable six-character room codes with no ambiguous characters', () => {
    const codes = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const code = makeRoomCode();
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
      expect(code).not.toMatch(/[IO01]/);
      codes.add(code);
    }
    expect(codes.size).toBeGreaterThanOrEqual(295);
  });

  it('saves, reads and clears pending joins in sessionStorage', () => {
    const join = { token: 'test-token-123', name: '  Ash  ', team: 'Pikachu\n- Thunderbolt' };
    savePending('ABC123', join);
    expect(sessionStore.getItem(pendingKey('ABC123'))).toBeTruthy();
    expect(readPending('ABC123')).toEqual({ token: 'test-token-123', name: 'Ash', team: 'Pikachu\n- Thunderbolt' });
    expect(readPending('ABC123')?.public).toBeUndefined();
    savePending('PUB123', { token: 'test-token-123', name: 'Ash', team: 'Pikachu\n- Thunderbolt', public: true });
    expect(readPending('PUB123')).toEqual({
      token: 'test-token-123',
      name: 'Ash',
      team: 'Pikachu\n- Thunderbolt',
      public: true,
    });
    expect(readPending('OTHER')).toBeNull();
    clearPending('ABC123');
    expect(readPending('ABC123')).toBeNull();
  });

  it('truncates names and defaults an empty name to Trainer', () => {
    savePending('A', { token: 'valid-token-123', name: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', team: 'x' });
    expect(readPending('A')?.name).toBe('ABCDEFGHIJKLMNOPQRST');
    savePending('B', { token: 'valid-token-123', name: '   ', team: 'x' });
    expect(readPending('B')?.name).toBe('Trainer');
  });

  it('rejects corrupted, invalid or incomplete pending joins', () => {
    sessionStore.setItem(pendingKey('BAD1'), '{oops');
    expect(readPending('BAD1')).toBeNull();
    sessionStore.setItem(pendingKey('BAD2'), JSON.stringify({ token: 'short', name: 'Ash', team: 'x' }));
    expect(readPending('BAD2')).toBeNull();
    sessionStore.setItem(pendingKey('BAD3'), JSON.stringify({ token: 'valid-token-123', name: 'Ash', team: '   ' }));
    expect(readPending('BAD3')).toBeNull();
    sessionStore.setItem(pendingKey('BAD4'), JSON.stringify({ token: 'valid-token-123', name: 'Ash' }));
    expect(readPending('BAD4')).toBeNull();
    sessionStore.setItem(pendingKey('BAD5'), 'null');
    expect(readPending('BAD5')).toBeNull();
  });

  it('creates a stable per-tab battle token and replaces invalid ones', () => {
    const first = getBattleToken();
    expect(first).toMatch(/^[A-Za-z0-9_-]{8,80}$/);
    expect(getBattleToken()).toBe(first);
    expect(sessionStore.getItem('pokemonjs.battle.token')).toBe(first);

    sessionStore.setItem('pokemonjs.battle.token', 'not valid!!');
    const second = getBattleToken();
    expect(second).toMatch(/^[A-Za-z0-9_-]{8,80}$/);
    expect(second).not.toBe('not valid!!');
    expect(sessionStore.getItem('pokemonjs.battle.token')).toBe(second);
  });

  it('keeps a stable spectator token separate from player tokens', () => {
    const token = getSpectatorToken();
    expect(token).toMatch(/^spec-[A-Za-z0-9_-]{8,80}$/);
    expect(token.length).toBeLessThanOrEqual(80);
    expect(token).not.toBe(getBattleToken());
    expect(getSpectatorToken()).toBe(token);
    expect(sessionStore.getItem('pokemonjs.battle.spectatorToken')).toBe(token);

    sessionStore.setItem('pokemonjs.battle.spectatorToken', 'bad token');
    const replaced = getSpectatorToken();
    expect(replaced).toMatch(/^spec-[A-Za-z0-9_-]{8,80}$/);
    expect(replaced).not.toBe('bad token');
  });

  it('saves and reads spectator pending joins without a team', () => {
    savePending('WATCH1', { token: 'spec-valid-token-123', name: 'Watcher', team: '', spectate: true });
    expect(readPending('WATCH1')).toEqual({
      token: 'spec-valid-token-123',
      name: 'Watcher',
      team: '',
      spectate: true,
    });
    sessionStore.setItem(
      pendingKey('WATCH2'),
      JSON.stringify({ token: 'spec-valid-token-123', name: '', spectate: true }),
    );
    expect(readPending('WATCH2')).toEqual({
      token: 'spec-valid-token-123',
      name: 'Trainer',
      team: '',
      spectate: true,
    });
    // Non-spectator joins still require a team.
    sessionStore.setItem(
      pendingKey('WATCH3'),
      JSON.stringify({ token: 'valid-token-123', name: 'Ash', team: '', spectate: false }),
    );
    expect(readPending('WATCH3')).toBeNull();
  });

  it('stores the trainer name in localStorage with safe defaults', () => {
    expect(readBattleName()).toBe('Trainer');
    saveBattleName('  Ash  ');
    expect(localStore.getItem('pokemonjs.battle.name')).toBe('Ash');
    expect(readBattleName()).toBe('Ash');
    saveBattleName('   ');
    expect(readBattleName()).toBe('Trainer');
    saveBattleName('12345678901234567890EXTRA');
    expect(localStore.getItem('pokemonjs.battle.name')).toBe('12345678901234567890');
    expect(readBattleName()).toBe('12345678901234567890');
  });

  it('persists the battle animations option and respects reduced motion by default', () => {
    // No stored preference and no window.matchMedia: animations default on.
    expect(readAnimationsEnabled()).toBe(true);

    saveAnimationsEnabled(false);
    expect(localStore.getItem('pokemonjs.battle.animations')).toBe('0');
    expect(readAnimationsEnabled()).toBe(false);
    saveAnimationsEnabled(true);
    expect(localStore.getItem('pokemonjs.battle.animations')).toBe('1');
    expect(readAnimationsEnabled()).toBe(true);

    // Without a stored choice, prefers-reduced-motion defaults the option off.
    localStore.removeItem('pokemonjs.battle.animations');
    vi.stubGlobal('window', {
      matchMedia: (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }),
    });
    expect(readAnimationsEnabled()).toBe(false);
    // An explicit saved choice always wins over the OS preference.
    saveAnimationsEnabled(true);
    expect(readAnimationsEnabled()).toBe(true);
    saveAnimationsEnabled(false);
    expect(readAnimationsEnabled()).toBe(false);

    // matchMedia that throws or reports no preference falls back to on.
    localStore.removeItem('pokemonjs.battle.animations');
    vi.stubGlobal('window', {
      matchMedia: () => {
        throw new Error('unsupported');
      },
    });
    expect(readAnimationsEnabled()).toBe(true);
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    expect(readAnimationsEnabled()).toBe(true);
  });

  it('reads, clamps and saves battle music settings', () => {
    expect(readMusicSettings()).toEqual(DEFAULT_MUSIC_SETTINGS);
    expect(DEFAULT_MUSIC_SETTINGS).toEqual({ enabled: true, volume: 0.35, trackId: 'chip-showdown' });
    expect(clampMusicVolume(-1)).toBe(0);
    expect(clampMusicVolume(2)).toBe(1);
    expect(clampMusicVolume(Number.NaN)).toBe(DEFAULT_MUSIC_SETTINGS.volume);

    saveMusicSettings({ enabled: false, volume: 0.8, trackId: 'my-track' });
    expect(JSON.parse(localStore.getItem('pokemonjs.battle.music')!)).toEqual({
      enabled: false,
      volume: 0.8,
      trackId: 'my-track',
    });
    expect(readMusicSettings()).toEqual({ enabled: false, volume: 0.8, trackId: 'my-track' });

    // Out-of-range volume is clamped on save and read.
    saveMusicSettings({ enabled: true, volume: 5, trackId: '  chip-rival  ' });
    expect(readMusicSettings()).toEqual({ enabled: true, volume: 1, trackId: 'chip-rival' });
    saveMusicSettings({ enabled: true, volume: -3, trackId: '' });
    expect(readMusicSettings()).toEqual({ enabled: true, volume: 0, trackId: 'chip-showdown' });

    // Partial / malformed stored objects fall back per field.
    localStore.setItem(
      'pokemonjs.battle.music',
      JSON.stringify({ enabled: 'yes', volume: 9, trackId: 'x'.repeat(120) }),
    );
    expect(readMusicSettings()).toEqual({
      enabled: DEFAULT_MUSIC_SETTINGS.enabled,
      volume: 1,
      trackId: 'x'.repeat(80),
    });
    localStore.setItem('pokemonjs.battle.music', '{broken');
    expect(readMusicSettings()).toEqual(DEFAULT_MUSIC_SETTINGS);
    localStore.setItem('pokemonjs.battle.music', 'null');
    expect(readMusicSettings()).toEqual(DEFAULT_MUSIC_SETTINGS);
  });

  it('survives storage throwing (private mode / disabled storage)', () => {
    const throwing = {
      getItem() {
        throw new Error('denied');
      },
      setItem() {
        throw new Error('denied');
      },
      removeItem() {
        throw new Error('denied');
      },
      clear() {
        throw new Error('denied');
      },
    };
    vi.stubGlobal('localStorage', throwing);
    vi.stubGlobal('sessionStorage', throwing);
    expect(readBattleName()).toBe('Trainer');
    expect(readPending('ABC')).toBeNull();
    expect(() => savePending('ABC', { token: 'valid-token-123', name: 'Ash', team: 'x' })).not.toThrow();
    expect(() => clearPending('ABC')).not.toThrow();
    expect(() => saveBattleName('Ash')).not.toThrow();
    expect(() => saveAnimationsEnabled(false)).not.toThrow();
    expect(typeof readAnimationsEnabled()).toBe('boolean');
    expect(readMusicSettings()).toEqual(DEFAULT_MUSIC_SETTINGS);
    expect(() => saveMusicSettings({ enabled: false, volume: 0.2, trackId: 'chip-rival' })).not.toThrow();
    expect(getBattleToken()).toMatch(/^[A-Za-z0-9_-]{8,80}$/);
    expect(getSpectatorToken()).toMatch(/^spec-[A-Za-z0-9_-]{8,80}$/);
  });
});
