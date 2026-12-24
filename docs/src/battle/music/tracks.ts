export interface BuiltinMusicTrack {
  kind: 'builtin';
  id: string;
  title: string;
  artist: string;
  source: string;
}

export interface FileMusicTrack {
  kind: 'file';
  id: string;
  title: string;
  artist: string;
  source: string;
  url: string;
  /** Per-track volume multiplier (0–1), combined with the master music volume. */
  volume: number;
}

export type MusicTrack = BuiltinMusicTrack | FileMusicTrack;

export interface MusicManifestEntry {
  id: string;
  title: string;
  artist: string;
  source: string;
  file: string;
  volume: number;
}

export const BUILTIN_TRACKS: BuiltinMusicTrack[] = [
  {
    kind: 'builtin',
    id: 'chip-showdown',
    title: 'Pixel Showdown',
    artist: 'pokemon.js originals',
    source: 'Built-in 8-bit battle loop',
  },
  {
    kind: 'builtin',
    id: 'chip-rival',
    title: 'Neon Rival',
    artist: 'pokemon.js originals',
    source: 'Built-in 8-bit battle loop',
  },
];

const BUILTIN_IDS = new Set(BUILTIN_TRACKS.map((t) => t.id));

function siteBase(): string {
  let base = '/';
  try {
    base = import.meta.env.BASE_URL || '/';
  } catch {
    base = '/';
  }
  return base.endsWith('/') ? base : `${base}/`;
}

/** `public/music/tracks.json`, served next to the audio files in `public/music/`. */
export const MUSIC_MANIFEST_URL = `${siteBase()}music/tracks.json`;

export function resolveMusicFileUrl(file: string): string {
  const value = file.trim();
  if (/^(https?:)?\/\//i.test(value)) return value;
  if (value.startsWith('/')) return value;
  return `${siteBase()}music/${value.replace(/^\.?\//, '')}`;
}

function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  let out = '';
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    out += code < 32 || code === 127 ? ' ' : ch;
  }
  return out.trim().slice(0, max);
}

/**
 * Validate the JSON manifest in `public/music/tracks.json`.
 * Bad entries are skipped and reported in `errors` instead of breaking the player.
 */
export function validateMusicManifest(raw: unknown): { entries: MusicManifestEntry[]; errors: string[] } {
  const errors: string[] = [];
  const entries: MusicManifestEntry[] = [];
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { tracks?: unknown }).tracks)) {
    return { entries, errors: ['tracks.json must be an object with a "tracks" array.'] };
  }
  const list = (raw as { tracks: unknown[] }).tracks;
  if (list.length > 200) errors.push('tracks.json has more than 200 tracks; only the first 200 are used.');
  const seen = new Set<string>(BUILTIN_IDS);
  list.slice(0, 200).forEach((item, index) => {
    const label = `tracks[${index}]`;
    if (!item || typeof item !== 'object') {
      errors.push(`${label}: expected an object.`);
      return;
    }
    const record = item as Record<string, unknown>;
    const id = cleanText(record.id, 48);
    const title = cleanText(record.title, 100);
    const file = cleanText(record.file, 240);
    if (!id || !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id)) {
      errors.push(`${label}: "id" must start with a letter/number and use only letters, numbers, "-" or "_".`);
      return;
    }
    if (seen.has(id)) {
      errors.push(`${label}: duplicate or reserved track id "${id}".`);
      return;
    }
    if (!title) {
      errors.push(`${label}: "title" is required.`);
      return;
    }
    if (!file) {
      errors.push(`${label}: "file" is required (path inside public/music/ or an absolute URL).`);
      return;
    }
    let volume = 1;
    if (record.volume !== undefined) {
      const n = Number(record.volume);
      if (!Number.isFinite(n) || n < 0 || n > 1) {
        errors.push(`${label}: "volume" must be a number between 0 and 1; using 1.`);
      } else {
        volume = n;
      }
    }
    seen.add(id);
    entries.push({
      id,
      title,
      artist: cleanText(record.artist, 80) || 'Unknown artist',
      source: cleanText(record.source, 80),
      file,
      volume,
    });
  });
  return { entries, errors };
}

export function manifestEntriesToTracks(entries: readonly MusicManifestEntry[]): FileMusicTrack[] {
  return entries.map((entry) => ({
    kind: 'file',
    id: entry.id,
    title: entry.title,
    artist: entry.artist,
    source: entry.source,
    url: resolveMusicFileUrl(entry.file),
    volume: entry.volume,
  }));
}

export async function loadMusicManifest(
  fetchImpl: typeof fetch = fetch,
): Promise<{ tracks: FileMusicTrack[]; errors: string[] }> {
  try {
    const response = await fetchImpl(MUSIC_MANIFEST_URL, { cache: 'no-cache' });
    if (!response.ok) return { tracks: [], errors: [`tracks.json returned HTTP ${response.status}.`] };
    const raw: unknown = await response.json();
    const { entries, errors } = validateMusicManifest(raw);
    return { tracks: manifestEntriesToTracks(entries), errors };
  } catch (err) {
    return { tracks: [], errors: [err instanceof Error ? err.message : 'Could not load tracks.json.'] };
  }
}

export function builtinTrack(id: string): BuiltinMusicTrack | undefined {
  return BUILTIN_TRACKS.find((track) => track.id === id);
}
