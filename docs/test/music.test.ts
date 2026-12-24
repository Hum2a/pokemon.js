import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CHIP_SONGS,
  getParsedChipSong,
  noteToFrequency,
  parseDrums,
  parseVoice,
} from '../src/battle/music/chiptune';
import {
  BUILTIN_TRACKS,
  builtinTrack,
  loadMusicManifest,
  manifestEntriesToTracks,
  MUSIC_MANIFEST_URL,
  resolveMusicFileUrl,
  validateMusicManifest,
} from '../src/battle/music/tracks';

const publicMusicDir = fileURLToPath(new URL('../public/music', import.meta.url));
const manifestPath = join(publicMusicDir, 'tracks.json');
const AUDIO_EXTENSIONS = new Set(['.mp3', '.ogg', '.wav', '.m4a', '.flac', '.opus', '.aac', '.webm']);

function listAudioFiles(dir: string, root = dir): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listAudioFiles(full, root));
    else if (AUDIO_EXTENSIONS.has(name.slice(name.lastIndexOf('.')).toLowerCase())) {
      out.push(relative(root, full).split(sep).join('/'));
    }
  }
  return out;
}

describe('built-in chiptune songs', () => {
  it('parses every built-in song into valid note and drum events', () => {
    for (const [id, song] of Object.entries(CHIP_SONGS)) {
      const parsed = getParsedChipSong(id);
      expect(parsed.id).toBe(id);
      expect(parsed.lead.length).toBeGreaterThan(10);
      expect(parsed.arp.length).toBeGreaterThan(10);
      expect(parsed.bass.length).toBeGreaterThan(4);
      expect(parsed.drums.length).toBeGreaterThan(4);
      expect(parsed.totalSteps).toBe(song.leadBars.length * song.stepsPerBar);
      expect(song.arpBars).toHaveLength(song.leadBars.length);
      expect(song.bassBars).toHaveLength(song.leadBars.length);
      expect(song.drumBars).toHaveLength(song.leadBars.length);
      expect(parsed.loopSeconds).toBeGreaterThan(5);
      for (const ev of [...parsed.lead, ...parsed.arp, ...parsed.bass]) {
        expect(ev.step).toBeGreaterThanOrEqual(0);
        expect(ev.step).toBeLessThan(parsed.totalSteps);
        expect(noteToFrequency(ev.note)).toBeGreaterThan(20);
      }
      for (const ev of parsed.drums) {
        expect(ev.step).toBeGreaterThanOrEqual(0);
        expect(ev.step).toBeLessThan(parsed.totalSteps);
        expect(/^[ksh]+$/.test(ev.hits)).toBe(true);
      }
    }
  });

  it('keeps built-in track metadata ids aligned with playable chip songs', () => {
    expect(BUILTIN_TRACKS.length).toBeGreaterThanOrEqual(2);
    expect(new Set(BUILTIN_TRACKS.map((t) => t.id)).size).toBe(BUILTIN_TRACKS.length);
    for (const track of BUILTIN_TRACKS) {
      expect(track.kind).toBe('builtin');
      expect(track.title.trim()).not.toBe('');
      expect(track.artist.trim()).not.toBe('');
      expect(Object.keys(CHIP_SONGS)).toContain(track.id);
      expect(builtinTrack(track.id)).toBe(track);
    }
    expect(builtinTrack('missing')).toBeUndefined();
  });

  it('converts note names to equal-temperament frequencies', () => {
    expect(noteToFrequency('A4')).toBeCloseTo(440, 6);
    expect(noteToFrequency('C4')).toBeCloseTo(261.6256, 3);
    expect(noteToFrequency('A#4')).toBeCloseTo(noteToFrequency('Bb4'), 6);
    expect(noteToFrequency('C#6')).toBeGreaterThan(noteToFrequency('C6'));
    expect(noteToFrequency('A1')).toBeCloseTo(55, 6);
    expect(() => noteToFrequency('H4')).toThrow(/Invalid note/);
    expect(() => noteToFrequency('C')).toThrow(/Invalid note/);
  });

  it('validates voice and drum bar lengths', () => {
    expect(parseVoice(['C4:2 D4:2 .:12'])).toEqual([
      { step: 0, note: 'C4', length: 2 },
      { step: 2, note: 'D4', length: 2 },
    ]);
    expect(parseVoice(['C4 . . .'], 4)).toEqual([{ step: 0, note: 'C4', length: 1 }]);
    expect(() => parseVoice(['C4 D4'])).toThrow(/expected 16 steps/);
    expect(() => parseVoice(['C4:0 . .'])).toThrow(/invalid note length/);
    expect(() => parseVoice(['H4 . .'])).toThrow(/Invalid note/);

    expect(parseDrums(['k . s . h . . . . . . . . . . .'])).toEqual([
      { step: 0, hits: 'k' },
      { step: 2, hits: 's' },
      { step: 4, hits: 'h' },
    ]);
    expect(() => parseDrums(['k . s'])).toThrow(/expected 16 steps/);
    expect(() => parseDrums(['k x . . . . . . . . . . . . . .'])).toThrow(/invalid hit/);
  });

  it('throws for unknown built-in song ids', () => {
    expect(() => getParsedChipSong('nope')).toThrow(/Unknown built-in/);
  });
});

describe('music manifest validation', () => {
  it('accepts valid entries and fills optional metadata defaults', () => {
    const result = validateMusicManifest({
      tracks: [
        { id: 'battle-one', title: ' Battle One ', file: 'battle-one.mp3' },
        {
          id: 'battle_two',
          title: 'Battle Two',
          artist: 'Artist',
          source: 'Album',
          file: '/music/two.ogg',
          volume: 0.6,
        },
      ],
    });
    expect(result.errors).toEqual([]);
    expect(result.entries).toEqual([
      { id: 'battle-one', title: 'Battle One', artist: 'Unknown artist', source: '', file: 'battle-one.mp3', volume: 1 },
      { id: 'battle_two', title: 'Battle Two', artist: 'Artist', source: 'Album', file: '/music/two.ogg', volume: 0.6 },
    ]);
  });

  it('reports and skips malformed entries without throwing', () => {
    const result = validateMusicManifest({
      tracks: [
        null,
        { id: 'bad id!', title: 'X', file: 'x.mp3' },
        { id: 'chip-showdown', title: 'Reserved', file: 'x.mp3' },
        { id: 'dup', title: 'First', file: 'one.mp3' },
        { id: 'dup', title: 'Second', file: 'two.mp3' },
        { id: 'no-title', file: 'x.mp3' },
        { id: 'no-file', title: 'No file' },
        { id: 'bad-volume', title: 'Volume', file: 'v.mp3', volume: 2 },
        { id: 'ok', title: 'OK', file: 'ok.mp3' },
      ],
    });
    expect(result.entries.map((e) => e.id)).toEqual(['dup', 'bad-volume', 'ok']);
    expect(result.errors.length).toBe(7);
    expect(result.errors.join('\n')).toMatch(/id/);
    expect(result.errors.join('\n')).toMatch(/duplicate or reserved/);
    expect(result.errors.join('\n')).toMatch(/title/);
    expect(result.errors.join('\n')).toMatch(/file/);
    expect(result.errors.join('\n')).toMatch(/between 0 and 1/);
    expect(result.entries[1].volume).toBe(1);
  });

  it('rejects manifests without a tracks array', () => {
    for (const raw of [null, undefined, 'abc', {}, { tracks: 'nope' }]) {
      const result = validateMusicManifest(raw);
      expect(result.entries).toEqual([]);
      expect(result.errors).toHaveLength(1);
    }
  });

  it('caps the manifest at 200 entries', () => {
    const tracks = Array.from({ length: 205 }, (_, i) => ({ id: `t${i}`, title: `T${i}`, file: `t${i}.mp3` }));
    const result = validateMusicManifest({ tracks });
    expect(result.entries).toHaveLength(200);
    expect(result.errors).toContain('tracks.json has more than 200 tracks; only the first 200 are used.');
  });

  it('converts files to URLs and preserves remote or absolute URLs', () => {
    expect(resolveMusicFileUrl('foo.mp3')).toBe('/music/foo.mp3');
    expect(resolveMusicFileUrl('./sub/foo.ogg')).toBe('/music/sub/foo.ogg');
    expect(resolveMusicFileUrl('/music/foo.mp3')).toBe('/music/foo.mp3');
    expect(resolveMusicFileUrl('https://example.com/foo.mp3')).toBe('https://example.com/foo.mp3');
    expect(resolveMusicFileUrl('//cdn.example.com/foo.mp3')).toBe('//cdn.example.com/foo.mp3');
    expect(MUSIC_MANIFEST_URL).toBe('/music/tracks.json');

    const tracks = manifestEntriesToTracks([
      { id: 'a', title: 'A', artist: 'Artist', source: 'Src', file: 'a.mp3', volume: 0.8 },
    ]);
    expect(tracks).toEqual([
      {
        kind: 'file',
        id: 'a',
        title: 'A',
        artist: 'Artist',
        source: 'Src',
        url: '/music/a.mp3',
        volume: 0.8,
      },
    ]);
  });

  it('loads a manifest over HTTP and handles HTTP/network failures gracefully', async () => {
    const okFetch = (async (url: unknown) => {
      expect(String(url)).toBe('/music/tracks.json');
      return {
        ok: true,
        status: 200,
        json: async () => ({ tracks: [{ id: 'remote', title: 'Remote', file: 'remote.mp3' }] }),
      };
    }) as unknown as typeof fetch;
    const loaded = await loadMusicManifest(okFetch);
    expect(loaded.errors).toEqual([]);
    expect(loaded.tracks).toHaveLength(1);
    expect(loaded.tracks[0]).toMatchObject({ id: 'remote', url: '/music/remote.mp3', volume: 1 });

    const httpFail = (async () => ({ ok: false, status: 404, json: async () => ({}) })) as unknown as typeof fetch;
    expect((await loadMusicManifest(httpFail)).errors[0]).toContain('HTTP 404');

    const throws = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect((await loadMusicManifest(throws)).errors[0]).toContain('offline');
  });
});

describe('repository public/music folder', () => {
  it('has a valid tracks.json and every local file exists and is listed', () => {
    expect(existsSync(manifestPath)).toBe(true);
    const raw = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const { entries, errors } = validateMusicManifest(raw);
    expect(errors).toEqual([]);

    const referenced = new Set<string>();
    for (const entry of entries) {
      if (/^(https?:)?\/\//i.test(entry.file) || entry.file.startsWith('/')) continue;
      const normalized = entry.file.replace(/^\.?\//, '');
      referenced.add(normalized);
      const full = join(publicMusicDir, normalized);
      expect(existsSync(full), `Missing audio file public/music/${normalized} for track "${entry.id}"`).toBe(true);
    }
    const audioFiles = listAudioFiles(publicMusicDir);
    const unreferenced = audioFiles.filter((file) => !referenced.has(file));
    expect(unreferenced, 'Audio files in public/music that are missing from tracks.json').toEqual([]);
  });
});
