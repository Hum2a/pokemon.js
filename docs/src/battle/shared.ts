import {
  exportTeam,
  getAbility,
  getItem,
  getMove,
  getNature,
  getPokemon,
  randomTeam,
  type PokemonSet,
} from '@hum2a/pokemon.js';

export interface PendingJoin {
  token: string;
  name: string;
  team: string;
  /** True when watching the room without taking a seat. */
  spectate?: boolean;
  /** True for matchmade rooms: they appear in the public live-battles list. */
  public?: boolean;
}

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TOKEN_RE = /^[A-Za-z0-9_-]{8,80}$/;

export const pendingKey = (code: string) => `pokemonjs.battle.pending.${code}`;

export function makeRoomCode(): string {
  const bytes = new Uint8Array(6);
  try {
    crypto.getRandomValues(bytes);
  } catch {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (const b of bytes) out += ROOM_ALPHABET[b % ROOM_ALPHABET.length];
  return out;
}

export function getBattleToken(): string {
  try {
    const existing = sessionStorage.getItem('pokemonjs.battle.token');
    if (existing && TOKEN_RE.test(existing)) return existing;
  } catch {
    /* ignore */
  }
  let token = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      token = crypto.randomUUID();
    }
  } catch {
    /* ignore */
  }
  if (!TOKEN_RE.test(token)) {
    token = `b-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }
  try {
    sessionStorage.setItem('pokemonjs.battle.token', token);
  } catch {
    /* ignore */
  }
  return token;
}

/** Stable per-tab token for watching a room without taking a seat. */
export function getSpectatorToken(): string {
  try {
    const existing = sessionStorage.getItem('pokemonjs.battle.spectatorToken');
    if (existing && existing.startsWith('spec-') && TOKEN_RE.test(existing)) return existing;
  } catch {
    /* ignore */
  }
  let token = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      token = crypto.randomUUID();
    }
  } catch {
    /* ignore */
  }
  if (!TOKEN_RE.test(token)) {
    token = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }
  const out = `spec-${token}`.slice(0, 80);
  try {
    sessionStorage.setItem('pokemonjs.battle.spectatorToken', out);
  } catch {
    /* ignore */
  }
  return out;
}

export function readBattleName(): string {
  try {
    const saved = localStorage.getItem('pokemonjs.battle.name');
    if (saved && saved.trim()) return saved.trim().slice(0, 20);
  } catch {
    /* ignore */
  }
  return 'Trainer';
}

export function saveBattleName(name: string) {
  try {
    localStorage.setItem('pokemonjs.battle.name', name.trim().slice(0, 20));
  } catch {
    /* ignore */
  }
}

const ANIMATIONS_KEY = 'pokemonjs.battle.animations';

/** Battle animations are on by default, unless the browser asks for reduced motion. */
export function readAnimationsEnabled(): boolean {
  try {
    const saved = localStorage.getItem(ANIMATIONS_KEY);
    if (saved === '1') return true;
    if (saved === '0') return false;
  } catch {
    /* ignore */
  }
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    }
  } catch {
    /* ignore */
  }
  return true;
}

export function saveAnimationsEnabled(enabled: boolean) {
  try {
    localStorage.setItem(ANIMATIONS_KEY, enabled ? '1' : '0');
  } catch {
    /* ignore */
  }
}

const MUSIC_SETTINGS_KEY = 'pokemonjs.battle.music';

export interface MusicSettings {
  enabled: boolean;
  /** Master volume 0–1. */
  volume: number;
  /** Built-in id, manifest id, or `local` when a local file override is active. */
  trackId: string;
}

export const DEFAULT_MUSIC_SETTINGS: MusicSettings = {
  enabled: true,
  volume: 0.35,
  trackId: 'chip-showdown',
};

export function clampMusicVolume(volume: number): number {
  if (!Number.isFinite(volume)) return DEFAULT_MUSIC_SETTINGS.volume;
  return Math.max(0, Math.min(1, volume));
}

export function readMusicSettings(): MusicSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(MUSIC_SETTINGS_KEY) ?? 'null') as Partial<MusicSettings> | null;
    if (raw && typeof raw === 'object') {
      return {
        enabled: typeof raw.enabled === 'boolean' ? raw.enabled : DEFAULT_MUSIC_SETTINGS.enabled,
        volume:
          typeof raw.volume === 'number' ? clampMusicVolume(raw.volume) : DEFAULT_MUSIC_SETTINGS.volume,
        trackId:
          typeof raw.trackId === 'string' && raw.trackId.trim()
            ? raw.trackId.trim().slice(0, 80)
            : DEFAULT_MUSIC_SETTINGS.trackId,
      };
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_MUSIC_SETTINGS };
}

export function saveMusicSettings(settings: MusicSettings) {
  try {
    localStorage.setItem(
      MUSIC_SETTINGS_KEY,
      JSON.stringify({
        enabled: !!settings.enabled,
        volume: clampMusicVolume(settings.volume),
        trackId: settings.trackId.trim().slice(0, 80) || DEFAULT_MUSIC_SETTINGS.trackId,
      }),
    );
  } catch {
    /* ignore */
  }
}

export function savePending(code: string, join: PendingJoin) {
  try {
    sessionStorage.setItem(pendingKey(code), JSON.stringify(join));
  } catch {
    /* ignore */
  }
}

export function readPending(code: string): PendingJoin | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(pendingKey(code)) ?? 'null') as Partial<PendingJoin> | null;
    if (!raw || typeof raw.token !== 'string' || !TOKEN_RE.test(raw.token)) return null;
    const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 20) : 'Trainer';
    if (raw.spectate === true) {
      const team = typeof raw.team === 'string' ? raw.team : '';
      return { token: raw.token, name, team, spectate: true };
    }
    if (typeof raw.team !== 'string' || !raw.team.trim()) return null;
    return {
      token: raw.token,
      name,
      team: raw.team,
      ...(raw.public === true ? { public: true } : {}),
    };
  } catch {
    return null;
  }
}

export function clearPending(code: string) {
  try {
    sessionStorage.removeItem(pendingKey(code));
  } catch {
    /* ignore */
  }
}

/** Same restrictions the room Worker enforces, checked before matchmaking. */
export function validateTeamSets(sets: readonly PokemonSet[]): string | null {
  if (!sets.length) return 'Add at least one Pokémon to this team.';
  if (sets.length > 6) return 'A team can have at most six Pokémon.';
  for (const set of sets) {
    const p = getPokemon(set.species);
    if (!p) return `Unknown Pokémon “${set.species}”.`;
    if (!set.moves?.length) return `${p.name} has no moves.`;
    if (set.moves.length > 4) return `${p.name} has more than four moves.`;
    for (const m of set.moves) {
      if (!getMove(m)) return `Unknown move “${m}” on ${p.name}.`;
    }
    if (set.item && !getItem(set.item)) return `Unknown item “${set.item}” on ${p.name}.`;
    if (set.ability && !getAbility(set.ability)) return `Unknown ability “${set.ability}” on ${p.name}.`;
    if (set.nature && !getNature(set.nature)) return `Unknown nature “${set.nature}” on ${p.name}.`;
  }
  return null;
}

export function randomTeamPaste(): string {
  return exportTeam(randomTeam());
}

export function cleanRoomCode(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}
