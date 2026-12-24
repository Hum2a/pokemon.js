/**
 * Original chiptune loops synthesized in the browser (Web Audio). No audio files
 * and no third-party melodies: these patterns are composed for pokemon.js.
 */

export type ChipWave = 'square' | 'triangle' | 'sawtooth' | 'sine';

export interface NoteEvent {
  step: number;
  note: string;
  length: number;
}

export interface DrumEvent {
  step: number;
  hits: string;
}

export interface ChipSong {
  id: string;
  bpm: number;
  stepsPerBar: number;
  leadBars: string[];
  arpBars: string[];
  bassBars: string[];
  drumBars: string[];
  leadWave: ChipWave;
  arpWave: ChipWave;
  bassWave: ChipWave;
}

export interface ParsedChipSong {
  id: string;
  bpm: number;
  stepsPerBar: number;
  totalSteps: number;
  lead: NoteEvent[];
  arp: NoteEvent[];
  bass: NoteEvent[];
  drums: DrumEvent[];
  leadWave: ChipWave;
  arpWave: ChipWave;
  bassWave: ChipWave;
  loopSeconds: number;
}

const SEMITONES: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
};

export function noteToFrequency(note: string): number {
  const match = /^([A-G][#b]?)(-?\d)$/.exec(note);
  if (!match) throw new Error(`Invalid note "${note}"`);
  const semitone = SEMITONES[match[1]];
  if (semitone === undefined) throw new Error(`Invalid note "${note}"`);
  const midi = semitone + (Number(match[2]) + 1) * 12;
  return 440 * 2 ** ((midi - 69) / 12);
}

/** Parse bars of `NOTE[:length]` and `.` rest tokens, one token per step (length expands a held note). */
export function parseVoice(bars: readonly string[], stepsPerBar = 16): NoteEvent[] {
  const events: NoteEvent[] = [];
  let step = 0;
  bars.forEach((bar, barIndex) => {
    const tokens = bar.trim().split(/\s+/).filter(Boolean);
    let local = 0;
    for (const token of tokens) {
      const [note, lengthRaw] = token.split(':');
      const length = lengthRaw === undefined ? 1 : Number(lengthRaw);
      if (!Number.isInteger(length) || length < 1) {
        throw new Error(`Bar ${barIndex + 1}: invalid note length in "${token}"`);
      }
      if (note === '.') {
        local += length;
        continue;
      }
      noteToFrequency(note);
      events.push({ step: step + local, note, length });
      local += length;
    }
    if (local !== stepsPerBar) {
      throw new Error(`Bar ${barIndex + 1}: expected ${stepsPerBar} steps, got ${local}`);
    }
    step += stepsPerBar;
  });
  return events;
}

/** Parse one-character drum tokens per step: k = kick, s = snare, h = hat, . = rest. */
export function parseDrums(bars: readonly string[], stepsPerBar = 16): DrumEvent[] {
  const events: DrumEvent[] = [];
  let step = 0;
  bars.forEach((bar, barIndex) => {
    const tokens = bar.trim().split(/\s+/).filter(Boolean);
    if (tokens.length !== stepsPerBar) {
      throw new Error(`Drum bar ${barIndex + 1}: expected ${stepsPerBar} steps, got ${tokens.length}`);
    }
    tokens.forEach((token, local) => {
      if (token === '.') return;
      if (!/^[ksh]+$/.test(token)) throw new Error(`Drum bar ${barIndex + 1}: invalid hit "${token}"`);
      events.push({ step: step + local, hits: token });
    });
    step += stepsPerBar;
  });
  return events;
}

const DRUM_BASIC = 'k . h . s . h . k . h . s . h .';
const DRUM_DRIVE = 'k h h . s h h . k h h . s h k h';
const DRUM_FILL = 'k . h . s . h . k h s h s s s s';

export const CHIP_SONGS: Record<string, ChipSong> = {
  'chip-showdown': {
    id: 'chip-showdown',
    bpm: 150,
    stepsPerBar: 16,
    leadWave: 'square',
    arpWave: 'square',
    bassWave: 'triangle',
    leadBars: [
      'E5:2 A5:2 G5:1 E5:1 C5:2 D5:1 E5:1 .:6',
      'E5:2 A5:2 B5:1 C6:1 B5:2 A5:1 G5:1 E5:4 .:2',
      'F5:2 A5:2 C6:2 A5:1 G5:1 F5:2 E5:2 D5:4',
      'C5:2 F5:2 A5:2 G5:1 F5:1 E5:4 .:4',
      'G5:2 E5:2 G5:2 C6:2 B5:1 A5:1 G5:2 E5:4',
      'E5:2 G5:2 C6:1 B5:1 A5:2 G5:2 E5:2 D5:2 .:2',
      'D5:2 G5:2 B5:2 A5:1 G5:1 F#5:2 E5:2 D5:4',
      'E5:2 G#5:2 B5:2 A5:1 G#5:1 E5:2 D5:2 B4:4',
    ],
    arpBars: [
      'A3 C4 E4 C4 A3 C4 E4 C4 A3 C4 E4 C4 A3 C4 E4 C4',
      'A3 C4 E4 C4 A3 C4 E4 C4 A3 C4 E4 C4 A3 C4 E4 C4',
      'F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3',
      'F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3',
      'C4 E4 G4 E4 C4 E4 G4 E4 C4 E4 G4 E4 C4 E4 G4 E4',
      'C4 E4 G4 E4 C4 E4 G4 E4 C4 E4 G4 E4 C4 E4 G4 E4',
      'G3 B3 D4 B3 G3 B3 D4 B3 G3 B3 D4 B3 G3 B3 D4 B3',
      'E3 G#3 B3 G#3 E3 G#3 B3 G#3 E3 G#3 B3 G#3 E3 G#3 B3 G#3',
    ],
    bassBars: [
      'A2:2 A2:2 E3:2 A2:2 A2:2 A2:2 G2:2 A2:2',
      'A2:2 A2:2 E3:2 A2:2 A2:2 A2:2 G2:2 A2:2',
      'F2:2 F2:2 C3:2 F2:2 F2:2 F2:2 A2:2 F2:2',
      'F2:2 F2:2 C3:2 F2:2 F2:2 F2:2 A2:2 F2:2',
      'C3:2 C3:2 G3:2 C3:2 C3:2 C3:2 E3:2 C3:2',
      'C3:2 C3:2 G3:2 C3:2 C3:2 C3:2 E3:2 C3:2',
      'G2:2 G2:2 D3:2 G2:2 G2:2 G2:2 B2:2 G2:2',
      'E2:2 E2:2 B2:2 E2:2 E2:2 E2:2 G#2:2 B2:2',
    ],
    drumBars: [DRUM_BASIC, DRUM_BASIC, DRUM_BASIC, DRUM_BASIC, DRUM_BASIC, DRUM_BASIC, DRUM_BASIC, DRUM_FILL],
  },
  'chip-rival': {
    id: 'chip-rival',
    bpm: 168,
    stepsPerBar: 16,
    leadWave: 'square',
    arpWave: 'sawtooth',
    bassWave: 'triangle',
    leadBars: [
      'D5:2 F5:2 A5:2 G5:1 F5:1 E5:2 D5:4 .:2',
      'A5:2 D6:2 C6:1 A5:1 F5:2 G5:1 A5:1 F5:4 .:2',
      'Bb5:2 A5:2 F5:2 D5:1 F5:1 G5:2 A5:2 G5:4',
      'F5:2 Bb5:2 A5:2 G5:1 F5:1 E5:2 D5:4 .:2',
      'C6:2 A5:2 F5:2 G5:2 A5:2 C6:2 A5:2 F5:2',
      'A5:2 G5:2 F5:2 E5:2 F5:4 D5:4',
      'G5:2 C6:2 E6:2 D6:1 C6:1 B5:2 G5:2 E5:4',
      'A5:2 C#6:2 E6:2 D6:1 C#6:1 B5:2 A5:4 .:2',
    ],
    arpBars: [
      'D4 F4 A4 F4 D4 F4 A4 F4 D4 F4 A4 F4 D4 F4 A4 F4',
      'D4 F4 A4 F4 D4 F4 A4 F4 D4 F4 A4 F4 D4 F4 A4 F4',
      'Bb3 D4 F4 D4 Bb3 D4 F4 D4 Bb3 D4 F4 D4 Bb3 D4 F4 D4',
      'Bb3 D4 F4 D4 Bb3 D4 F4 D4 Bb3 D4 F4 D4 Bb3 D4 F4 D4',
      'F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3',
      'F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3',
      'C4 E4 G4 E4 C4 E4 G4 E4 C4 E4 G4 E4 C4 E4 G4 E4',
      'A3 C#4 E4 C#4 A3 C#4 E4 C#4 A3 C#4 E4 C#4 A3 C#4 E4 C#4',
    ],
    bassBars: [
      'D2:2 D2:2 A2:2 D2:2 D2:2 D2:2 C2:2 D2:2',
      'D2:2 D2:2 A2:2 D2:2 D2:2 D2:2 C2:2 D2:2',
      'Bb1:2 Bb1:2 F2:2 Bb1:2 Bb1:2 Bb1:2 D2:2 Bb1:2',
      'Bb1:2 Bb1:2 F2:2 Bb1:2 Bb1:2 Bb1:2 D2:2 Bb1:2',
      'F2:2 F2:2 C3:2 F2:2 F2:2 F2:2 A2:2 F2:2',
      'F2:2 F2:2 C3:2 F2:2 F2:2 F2:2 A2:2 F2:2',
      'C2:2 C2:2 G2:2 C2:2 C2:2 C2:2 E2:2 C2:2',
      'A1:2 A1:2 E2:2 A1:2 A1:2 A1:2 C#2:2 E2:2',
    ],
    drumBars: [DRUM_DRIVE, DRUM_DRIVE, DRUM_DRIVE, DRUM_DRIVE, DRUM_DRIVE, DRUM_DRIVE, DRUM_DRIVE, DRUM_FILL],
  },
};

const parsedCache = new Map<string, ParsedChipSong>();

export function getParsedChipSong(id: string): ParsedChipSong {
  const cached = parsedCache.get(id);
  if (cached) return cached;
  const song = CHIP_SONGS[id];
  if (!song) throw new Error(`Unknown built-in chip song "${id}"`);
  const lead = parseVoice(song.leadBars, song.stepsPerBar);
  const arp = parseVoice(song.arpBars, song.stepsPerBar);
  const bass = parseVoice(song.bassBars, song.stepsPerBar);
  const drums = parseDrums(song.drumBars, song.stepsPerBar);
  const totalSteps = song.leadBars.length * song.stepsPerBar;
  const loopSeconds = (totalSteps / 4) * (60 / song.bpm);
  const parsed: ParsedChipSong = {
    id: song.id,
    bpm: song.bpm,
    stepsPerBar: song.stepsPerBar,
    totalSteps,
    lead,
    arp,
    bass,
    drums,
    leadWave: song.leadWave,
    arpWave: song.arpWave,
    bassWave: song.bassWave,
    loopSeconds,
  };
  parsedCache.set(id, parsed);
  return parsed;
}
